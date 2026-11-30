// Cost of every paid API, for the admin Status tab. Per-call services are recorded in D1 `usage`
// at their single choke point (track); Cloudflare comes from its GraphQL Analytics API instead.
import { tyxter } from "./tyxter.ts";
import { bucketize, type Env, frame, RANGES, type Range, type Series } from "./db.ts";

/** USD → BRL for display and BRL fees → USD. ponytail: a constant; fetch a rate if precision ever matters. */
export const USD_BRL = 5.4;

/**
 * List prices, USD per call. Estimates: free monthly caps and volume tiers are ignored (upper bound).
 * Google: Places API (New), 0–100k tier, https://developers.google.com/maps/billing-and-pricing/pricing
 *   (our nearby/text field mask has `reviews` → Enterprise + Atmosphere; geocode is Pro; leads is Enterprise).
 * Apify: instagram-profile-scraper, ~US$ 2.60 / 1000 profiles (pay per result), https://apify.com/apify/instagram-profile-scraper
 * Firecrawl: scrape = 1 credit, Hobby plan US$ 16 / 3000 credits (upper bound), https://firecrawl.dev/pricing
 * Tyxter: R$ 0,05 transport fee per WhatsApp send; payment R$ 0,10 on create + R$ 1,00 when paid, https://tyxter.com/docs/billing
 * AbacatePay: R$ 0,80 per paid Pix, https://abacatepay.com (tarifas)
 */
export const PRICE = {
	"places.searchNearby": 0.04,
	"places.searchText": 0.04,
	"places.geocode": 0.032,
	"places.leads": 0.035,
	"places.photo": 0.007,
	"places.details": 0.025, // Place Details with photos + reviews (Enterprise + Atmosphere SKU)
	"apify.instagram": 0.0026,
	"firecrawl.scrape": 16 / 3000,
	"tyxter.message": 0.05 / USD_BRL,
	"tyxter.payment_create": 0.1 / USD_BRL,
	"tyxter.payment_paid": 1.0 / USD_BRL,
	"abacatepay.pix": 0.8 / USD_BRL,
} as const;

/** Records one paid call. Never throws (no DB, a failed insert: logged, swallowed), so it can sit in any path. */
export async function track(env: { DB?: D1Database }, service: string, op: string, units: number, costUsd: number, meta?: unknown) {
	if (!env.DB) return;
	try {
		await env.DB.prepare(`INSERT INTO usage (at, service, op, units, cost_usd, meta) VALUES (?, ?, ?, ?, ?, ?)`)
			.bind(Date.now(), service, op, units, costUsd, meta === undefined ? null : JSON.stringify(meta))
			.run();
	} catch (err) {
		console.error("usage track failed", { service, op, err: String(err) });
	}
}

/** A priced call: one unit at the list price. */
export const trackCall = (env: { DB?: D1Database }, key: keyof typeof PRICE, units = 1) => {
	const [service, op] = key.split(".");
	return track(env, service, op, units, PRICE[key] * units);
};

type Row = { service: string; op: string; units: number; costUsd: number; series?: Series };
export type ServiceCost = { service: string; units: number; costUsd: number; series: Series; ops: Row[]; error?: string };

/** Tracked usage over a range: per service (ops + cost series) and the Cloudflare estimate. */
export async function costs(env: Env, range: Range) {
	const now = Date.now();
	const f = frame(range, now);
	const [ops, points, cloudflare, tyxter, openrouter, firecrawl, apify] = await Promise.all([
		env.DB.prepare(`SELECT service, op, SUM(units) AS units, SUM(cost_usd) AS costUsd FROM usage WHERE at > ? GROUP BY 1, 2 ORDER BY 4 DESC`)
			.bind(f.start)
			.all<Row>()
			.then((r) => r.results),
		env.DB.prepare(`SELECT service, op, ?1 + CAST((at - ?1) / ?2 AS INTEGER) * ?2 AS t, SUM(cost_usd) AS v FROM usage WHERE at > ?1 GROUP BY 1, 2, 3`)
			.bind(f.start, f.step)
			.all<{ service: string; op: string; t: number; v: number }>()
			.then((r) => r.results),
		cloudflareCosts(env, range, now),
		tyxterBalance(env),
		openrouterBalance(env),
		firecrawlBalance(env),
		apifyBalance(env),
	]);
	const byService = new Map<string, ServiceCost>();
	for (const r of ops) {
		const s = byService.get(r.service) ?? { service: r.service, units: 0, costUsd: 0, series: bucketize(range, [], now), ops: [] };
		s.units += Number(r.units);
		s.costUsd += Number(r.costUsd);
		const mine = points.filter((p) => p.service === r.service && p.op === r.op).map((p) => [Number(p.t), Number(p.v)] as [number, number]);
		s.ops.push({ ...r, units: Number(r.units), costUsd: Number(r.costUsd), series: bucketize(range, mine, now) });
		byService.set(r.service, s);
	}
	for (const s of byService.values()) s.series = bucketize(range, points.filter((p) => p.service === s.service).map((p) => [Number(p.t), Number(p.v)]), now);
	if (!("error" in cloudflare)) byService.set("cloudflare", { service: "cloudflare", units: cloudflare.workers.requests, costUsd: cloudflare.totalUsd, series: cloudflare.series, ops: cloudflare.ops });
	const list = [...byService.values()].sort((a, b) => b.costUsd - a.costUsd);
	return { totalUsd: list.reduce((n, s) => n + s.costUsd, 0), usdBrl: USD_BRL, byService: list, cloudflare, tyxter, openrouter, firecrawl, apify };
}

/** Tyxter's prepaid wallet (real, from its billing API); null without a key, {error} on 403 etc. */
async function tyxterBalance(env: Env) {
	if (!env.TYXTER_API_KEY) return null;
	return tyxter<{ balance_brl: string; held_brl: string }>(env, "GET", "/v1/billing/balance")
		.then((b) => ({ balanceBrl: Number(b.balance_brl), heldBrl: Number(b.held_brl) }))
		.catch((err) => ({ error: String(err?.message ?? err) }));
}

let orCache: { at: number; value: Promise<{ balanceUsd: number; creditsUsd: number; usageUsd: number } | { error: string }> } | undefined;
/** OpenRouter account balance (real): total_credits - total_usage, USD. Cached 60s per isolate. */
function openrouterBalance(env: Env, now = Date.now()) {
	if (!env.OPENROUTER_API_KEY) return Promise.resolve(null);
	if (orCache && now - orCache.at < 60_000) return orCache.value;
	const value = fetch("https://openrouter.ai/api/v1/credits", { headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(5_000) })
		.then(async (r) => {
			if (!r.ok) throw new Error(`openrouter ${r.status}`);
			const { data } = (await r.json()) as { data: { total_credits: number; total_usage: number } };
			return { balanceUsd: data.total_credits - data.total_usage, creditsUsd: data.total_credits, usageUsd: data.total_usage };
		})
		.catch((err) => ({ error: String(err?.message ?? err) }));
	orCache = { at: now, value };
	return value;
}

let fcCache: { at: number; value: Promise<{ remaining: number; plan: number; periodEnd: string } | { error: string }> } | undefined;
/** Firecrawl team credits (real): remaining of the plan this billing period. Cached 60s per isolate. */
function firecrawlBalance(env: Env, now = Date.now()) {
	if (!env.FIRECRAWL_API_KEY) return Promise.resolve(null);
	if (fcCache && now - fcCache.at < 60_000) return fcCache.value;
	const value = fetch("https://api.firecrawl.dev/v2/team/credit-usage", { headers: { authorization: `Bearer ${env.FIRECRAWL_API_KEY}` }, signal: AbortSignal.timeout(5_000) })
		.then(async (r) => {
			if (!r.ok) throw new Error(`firecrawl ${r.status}`);
			const { data } = (await r.json()) as { data: { remainingCredits: number; planCredits: number; billingPeriodEnd: string } };
			return { remaining: data.remainingCredits, plan: data.planCredits, periodEnd: data.billingPeriodEnd };
		})
		.catch((err) => ({ error: String(err?.message ?? err) }));
	fcCache = { at: now, value };
	return value;
}

let apCache: { at: number; value: Promise<{ usedUsd: number; limitUsd: number; cycleEnd: string } | { error: string }> } | undefined;
/** Apify (real): no prepaid wallet, a monthly plan; what this cycle used of the plan's limit. Cached 60s per isolate. */
function apifyBalance(env: Env, now = Date.now()) {
	if (!env.APIFY_API_TOKEN) return Promise.resolve(null);
	if (apCache && now - apCache.at < 60_000) return apCache.value;
	const value = fetch("https://api.apify.com/v2/users/me/limits", { headers: { authorization: `Bearer ${env.APIFY_API_TOKEN}` }, signal: AbortSignal.timeout(5_000) })
		.then(async (r) => {
			if (!r.ok) throw new Error(`apify ${r.status}`);
			const { data } = (await r.json()) as { data: { limits: { maxMonthlyUsageUsd: number }; current: { monthlyUsageUsd: number }; monthlyUsageCycle: { endAt: string } } };
			return { usedUsd: data.current.monthlyUsageUsd, limitUsd: data.limits.maxMonthlyUsageUsd, cycleEnd: data.monthlyUsageCycle.endAt };
		})
		.catch((err) => ({ error: String(err?.message ?? err) }));
	apCache = { at: now, value };
	return value;
}

// Cloudflare: Workers Paid list prices (https://developers.cloudflare.com/workers/platform/pricing/,
// .../r2/pricing/, .../d1/platform/pricing/). Marginal prices, the included monthly allowance and the
// US$ 5/month base are ignored, so this is what the period would cost past the allowance. Egress is free.
const CF = {
	request: 0.3 / 1e6,
	cpuMs: 0.02 / 1e6,
	r2ClassA: 4.5 / 1e6,
	r2ClassB: 0.36 / 1e6,
	r2GbMonth: 0.015,
	d1RowRead: 0.001 / 1e6,
	d1RowWritten: 1.0 / 1e6,
};
const CF_ACCOUNT = "55dd6d847f366735ef6e0f860c7bdc51";
const CF_SCRIPT = "builders-day-2026";
const CF_BUCKET = "heroidobairro-sites";
const CF_D1 = "011a0016-5b0d-4365-bd9d-4119f61c1e90";
const CF_ZONE = "heroidobairro.com.br";

/** GraphQL time dimension per range, so 30m/1h get real minute buckets. */
const DIM: Record<Range, string> = { "30m": "datetimeMinute", "1h": "datetimeFiveMinutes", "1d": "datetimeHour", "7d": "datetimeHour", "30d": "datetimeHour" };
const accountQuery = (t: string) => `query($a:String!,$s:String!,$b:String!,$db:String!,$since:Time!,$until:Time!){viewer{accounts(filter:{accountTag:$a}){
w:workersInvocationsAdaptive(limit:10000,filter:{scriptName:$s,datetime_geq:$since,datetime_leq:$until}){sum{requests errors cpuTimeUs} dimensions{t:${t}}}
r2:r2OperationsAdaptiveGroups(limit:10000,filter:{bucketName:$b,datetime_geq:$since,datetime_leq:$until}){sum{requests} dimensions{actionType t:${t}}}
st:r2StorageAdaptiveGroups(limit:1,filter:{bucketName:$b,datetime_geq:$since,datetime_leq:$until},orderBy:[datetime_DESC]){max{payloadSize objectCount} dimensions{datetime}}
d1:d1AnalyticsAdaptiveGroups(limit:10000,filter:{databaseId:$db,datetimeMinute_geq:$since,datetimeMinute_leq:$until}){sum{readQueries writeQueries rowsRead rowsWritten} dimensions{t:${t}}}
q:queueMessageOperationsAdaptiveGroups(limit:10000,filter:{datetime_geq:$since,datetime_leq:$until}){count dimensions{queueId actionType t:${t}}}}}}`;
const zoneQuery = (t: string) => `query($z:String!,$since:Time!,$until:Time!){viewer{zones(filter:{zoneTag:$z}){h:httpRequestsAdaptiveGroups(limit:10000,filter:{datetime_geq:$since,datetime_leq:$until}){count sum{edgeResponseBytes} dimensions{t:${t}}}}}}`;
const CF_QUEUE = "heroidobairro-replies";

async function graphql(token: string, query: string, variables: object): Promise<any> {
	const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
		method: "POST",
		signal: AbortSignal.timeout(8_000),
		headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
		body: JSON.stringify({ query, variables }),
	});
	const body = (await res.json().catch(() => ({}))) as { data?: any; errors?: { message: string }[] };
	if (!res.ok || body.errors?.length || !body.data) throw new Error(body.errors?.[0]?.message ?? `graphql ${res.status}`);
	return body.data;
}

let zoneId: string | undefined;
const cfCache = new Map<Range, { at: number; value: Promise<CloudflareCosts | { error: string }> }>();
type CloudflareCosts = Awaited<ReturnType<typeof queryCloudflare>>;

/** Cached per isolate for 60s per range (the Status tab refreshes; GraphQL has its own rate limit). */
export function cloudflareCosts(env: Env, range: Range, now = Date.now()): Promise<CloudflareCosts | { error: string }> {
	if (!env.CF_ANALYTICS_TOKEN) return Promise.resolve({ error: "sem CF_ANALYTICS_TOKEN" });
	const hit = cfCache.get(range);
	if (hit && now - hit.at < 60_000) return hit.value;
	const value = queryCloudflare(env.CF_ANALYTICS_TOKEN, range, now).catch((err) => ({ error: `sem acesso: ${String(err?.message ?? err).slice(0, 120)}` }));
	cfCache.set(range, { at: now, value });
	return value;
}

export type CfChart = { name: string; unit: string; lines: { name: string; series: Series }[] };

async function queryCloudflare(token: string, range: Range, now: number) {
	const since = new Date(now - RANGES[range].span).toISOString();
	const until = new Date(now).toISOString();
	const t = DIM[range];
	const sb = (points: [string, number][]) => bucketize(range, points.map(([d, v]) => [Date.parse(d), v]), now);
	const bandwidth = (async () => {
		if (!zoneId) {
			const r = await fetch(`https://api.cloudflare.com/client/v4/zones?name=${CF_ZONE}`, { headers: { authorization: `Bearer ${token}` } });
			zoneId = ((await r.json()) as any)?.result?.[0]?.id;
			if (!zoneId) throw new Error(`zone ${r.status}`);
		}
		const h = ((await graphql(token, zoneQuery(t), { z: zoneId, since, until })).viewer.zones[0]?.h ?? []) as { count: number; sum: { edgeResponseBytes: number }; dimensions: { t: string } }[];
		return { requests: sb(h.map((x) => [x.dimensions.t, x.count])), mb: sb(h.map((x) => [x.dimensions.t, x.sum.edgeResponseBytes / 1e6])) };
	})().catch((err) => ({ error: `sem acesso: ${String(err?.message ?? err).slice(0, 120)}` }));
	const queueId = (async () => {
		const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT}/queues?name=${CF_QUEUE}`, { headers: { authorization: `Bearer ${token}` } });
		return ((await r.json()) as any)?.result?.find((q: any) => q.queue_name === CF_QUEUE)?.queue_id as string | undefined;
	})().catch(() => undefined);
	const a = (await graphql(token, accountQuery(t), { a: CF_ACCOUNT, s: CF_SCRIPT, b: CF_BUCKET, db: CF_D1, since, until })).viewer.accounts[0] ?? {};

	const w = (a.w ?? []) as { sum: { requests: number; errors: number; cpuTimeUs: number }; dimensions: { t: string } }[];
	const workers = w.reduce((n, x) => ({ requests: n.requests + x.sum.requests, errors: n.errors + x.sum.errors, cpuMs: n.cpuMs + x.sum.cpuTimeUs / 1000 }), { requests: 0, errors: 0, cpuMs: 0 });
	const r2 = (a.r2 ?? []) as { sum: { requests: number }; dimensions: { actionType: string; t: string } }[];
	const classA = r2.filter((o) => /^(List|Put|Copy|Create|Complete|Upload)/.test(o.dimensions.actionType));
	const classB = r2.filter((o) => /^(Get|Head)/.test(o.dimensions.actionType)); // deletes are free
	const r2ops = { classA: classA.reduce((n, o) => n + o.sum.requests, 0), classB: classB.reduce((n, o) => n + o.sum.requests, 0) };
	const st = a.st?.[0]?.max ?? {};
	const storage = { bytes: Number(st.payloadSize ?? 0), objects: Number(st.objectCount ?? 0) };
	const d1rows = (a.d1 ?? []) as { sum: Record<string, number>; dimensions: { t: string } }[];
	const d1 = d1rows.reduce(
		(n, x) => ({ readQueries: n.readQueries + x.sum.readQueries, writeQueries: n.writeQueries + x.sum.writeQueries, rowsRead: n.rowsRead + x.sum.rowsRead, rowsWritten: n.rowsWritten + x.sum.rowsWritten }),
		{ readQueries: 0, writeQueries: 0, rowsRead: 0, rowsWritten: 0 },
	);
	const months = RANGES[range].span / (30 * 86_400_000);
	const ops: Row[] = [
		{ service: "cloudflare", op: "workers.requests", units: workers.requests, costUsd: workers.requests * CF.request, series: sb(w.map((x) => [x.dimensions.t, x.sum.requests * CF.request])) },
		{ service: "cloudflare", op: "workers.cpu_ms", units: Math.round(workers.cpuMs), costUsd: workers.cpuMs * CF.cpuMs, series: sb(w.map((x) => [x.dimensions.t, (x.sum.cpuTimeUs / 1000) * CF.cpuMs])) },
		{ service: "cloudflare", op: "r2.class_a", units: r2ops.classA, costUsd: r2ops.classA * CF.r2ClassA, series: sb(classA.map((o) => [o.dimensions.t, o.sum.requests * CF.r2ClassA])) },
		{ service: "cloudflare", op: "r2.class_b", units: r2ops.classB, costUsd: r2ops.classB * CF.r2ClassB, series: sb(classB.map((o) => [o.dimensions.t, o.sum.requests * CF.r2ClassB])) },
		// ponytail: storage is a level, not a flow: in the total, flat zero in the chart.
		{ service: "cloudflare", op: "r2.storage_gb", units: +(storage.bytes / 1e9).toFixed(4), costUsd: (storage.bytes / 1e9) * CF.r2GbMonth * months, series: sb([]) },
		{ service: "cloudflare", op: "d1.rows_read", units: d1.rowsRead, costUsd: d1.rowsRead * CF.d1RowRead, series: sb(d1rows.map((x) => [x.dimensions.t, x.sum.rowsRead * CF.d1RowRead])) },
		{ service: "cloudflare", op: "d1.rows_written", units: d1.rowsWritten, costUsd: d1.rowsWritten * CF.d1RowWritten, series: sb(d1rows.map((x) => [x.dimensions.t, x.sum.rowsWritten * CF.d1RowWritten])) },
	];
	const series = bucketize(range, [], now);
	for (const o of ops) o.series!.buckets.forEach((v, i) => (series.buckets[i] += v));
	series.total = series.buckets.reduce((x, y) => x + y, 0);

	const qid = await queueId;
	const q = ((a.q ?? []) as { count: number; dimensions: { queueId: string; actionType: string; t: string } }[]).filter((x) => x.dimensions.queueId === qid);
	const bw = await bandwidth;
	// Usage over time, one chart each (units, not USD).
	const charts: CfChart[] = [
		{ name: "Worker · requests", unit: "", lines: [{ name: "requests", series: sb(w.map((x) => [x.dimensions.t, x.sum.requests])) }] }, // errors are a subset: a stacked line would double count
		{ name: "Worker · CPU", unit: "ms", lines: [{ name: "CPU ms", series: sb(w.map((x) => [x.dimensions.t, x.sum.cpuTimeUs / 1000])) }] },
		...("error" in bw ? [] : [{ name: "Banda (zona)", unit: "MB", lines: [{ name: "MB servidos", series: bw.mb }] }]),
		{ name: "R2 · operações", unit: "", lines: [{ name: "classe A", series: sb(classA.map((o) => [o.dimensions.t, o.sum.requests])) }, { name: "classe B", series: sb(classB.map((o) => [o.dimensions.t, o.sum.requests])) }] },
		{ name: "D1 · linhas", unit: "", lines: [{ name: "lidas", series: sb(d1rows.map((x) => [x.dimensions.t, x.sum.rowsRead])) }, { name: "escritas", series: sb(d1rows.map((x) => [x.dimensions.t, x.sum.rowsWritten])) }] },
		...(qid ? [{ name: "Queue · mensagens", unit: "", lines: [...new Set(q.map((x) => x.dimensions.actionType))].map((k) => ({ name: k, series: sb(q.filter((x) => x.dimensions.actionType === k).map((x) => [x.dimensions.t, x.count])) })) }] : []),
	];
	return {
		totalUsd: ops.reduce((n, o) => n + o.costUsd, 0),
		workers,
		r2: { ...r2ops, storage },
		d1,
		bandwidth: "error" in bw ? bw : { requests: bw.requests.total, bytes: bw.mb.total * 1e6 },
		queue: qid ? null : { error: "sem acesso à fila (Queues read)" },
		ops,
		series,
		charts,
	};
}
