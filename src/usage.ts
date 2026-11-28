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
 * Tyxter: R$ 0,05 transport fee per WhatsApp send; payment R$ 0,10 on create + R$ 1,00 when paid, https://tyxter.com/docs/billing
 * AbacatePay: R$ 0,80 per paid Pix, https://abacatepay.com (tarifas)
 */
export const PRICE = {
	"places.searchNearby": 0.04,
	"places.searchText": 0.04,
	"places.geocode": 0.032,
	"places.leads": 0.035,
	"places.photo": 0.007,
	"apify.instagram": 0.0026,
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

type Row = { service: string; op: string; units: number; costUsd: number };
export type ServiceCost = { service: string; units: number; costUsd: number; series: Series; ops: Row[]; error?: string };

/** Tracked usage over a range: per service (ops + cost series) and the Cloudflare estimate. */
export async function costs(env: Env, range: Range) {
	const now = Date.now();
	const f = frame(range, now);
	const [ops, points, cloudflare, tyxter] = await Promise.all([
		env.DB.prepare(`SELECT service, op, SUM(units) AS units, SUM(cost_usd) AS costUsd FROM usage WHERE at > ? GROUP BY 1, 2 ORDER BY 4 DESC`)
			.bind(f.start)
			.all<Row>()
			.then((r) => r.results),
		env.DB.prepare(`SELECT service, ?1 + CAST((at - ?1) / ?2 AS INTEGER) * ?2 AS t, SUM(cost_usd) AS v FROM usage WHERE at > ?1 GROUP BY 1, 2`)
			.bind(f.start, f.step)
			.all<{ service: string; t: number; v: number }>()
			.then((r) => r.results),
		cloudflareCosts(env, range, now),
		tyxterBalance(env),
	]);
	const byService = new Map<string, ServiceCost>();
	for (const r of ops) {
		const s = byService.get(r.service) ?? { service: r.service, units: 0, costUsd: 0, series: bucketize(range, [], now), ops: [] };
		s.units += Number(r.units);
		s.costUsd += Number(r.costUsd);
		s.ops.push({ ...r, units: Number(r.units), costUsd: Number(r.costUsd) });
		byService.set(r.service, s);
	}
	for (const s of byService.values()) s.series = bucketize(range, points.filter((p) => p.service === s.service).map((p) => [Number(p.t), Number(p.v)]), now);
	if (!("error" in cloudflare)) byService.set("cloudflare", { service: "cloudflare", units: cloudflare.workers.requests, costUsd: cloudflare.totalUsd, series: cloudflare.series, ops: cloudflare.ops });
	const list = [...byService.values()].sort((a, b) => b.costUsd - a.costUsd);
	return { totalUsd: list.reduce((n, s) => n + s.costUsd, 0), usdBrl: USD_BRL, byService: list, cloudflare, tyxter };
}

/** Tyxter's prepaid wallet (real, from its billing API); null without a key, {error} on 403 etc. */
async function tyxterBalance(env: Env) {
	if (!env.TYXTER_API_KEY) return null;
	return tyxter<{ balance_brl: string; held_brl: string }>(env, "GET", "/v1/billing/balance")
		.then((b) => ({ balanceBrl: Number(b.balance_brl), heldBrl: Number(b.held_brl) }))
		.catch((err) => ({ error: String(err?.message ?? err) }));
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

const ACCOUNT_QUERY = `query($a:String!,$s:String!,$b:String!,$db:String!,$since:Time!,$until:Time!,$sd:Date!,$ud:Date!){viewer{accounts(filter:{accountTag:$a}){
w:workersInvocationsAdaptive(limit:1000,filter:{scriptName:$s,datetime_geq:$since,datetime_leq:$until}){sum{requests errors cpuTimeUs} dimensions{datetimeHour}}
r2:r2OperationsAdaptiveGroups(limit:1000,filter:{bucketName:$b,datetime_geq:$since,datetime_leq:$until}){sum{requests} dimensions{actionType}}
st:r2StorageAdaptiveGroups(limit:1,filter:{bucketName:$b,datetime_geq:$since,datetime_leq:$until},orderBy:[datetime_DESC]){max{payloadSize objectCount} dimensions{datetime}}
d1:d1AnalyticsAdaptiveGroups(limit:1000,filter:{databaseId:$db,date_geq:$sd,date_leq:$ud}){sum{readQueries writeQueries rowsRead rowsWritten}}}}}`;
const ZONE_QUERY = `query($z:String!,$since:Time!,$until:Time!){viewer{zones(filter:{zoneTag:$z}){h:httpRequestsAdaptiveGroups(limit:1,filter:{datetime_geq:$since,datetime_leq:$until}){count sum{edgeResponseBytes}}}}}`;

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

async function queryCloudflare(token: string, range: Range, now: number) {
	const since = new Date(now - RANGES[range].span).toISOString();
	const until = new Date(now).toISOString();
	const vars = { since, until, sd: since.slice(0, 10), ud: until.slice(0, 10) };
	const bandwidth = (async () => {
		if (!zoneId) {
			const r = await fetch(`https://api.cloudflare.com/client/v4/zones?name=${CF_ZONE}`, { headers: { authorization: `Bearer ${token}` } });
			zoneId = ((await r.json()) as any)?.result?.[0]?.id;
			if (!zoneId) throw new Error(`zone ${r.status}`);
		}
		const h = (await graphql(token, ZONE_QUERY, { z: zoneId, since, until })).viewer.zones[0]?.h?.[0];
		return { requests: Number(h?.count ?? 0), bytes: Number(h?.sum?.edgeResponseBytes ?? 0) };
	})().catch((err) => ({ error: `sem acesso: ${String(err?.message ?? err).slice(0, 120)}` }));
	const a = (await graphql(token, ACCOUNT_QUERY, { a: CF_ACCOUNT, s: CF_SCRIPT, b: CF_BUCKET, db: CF_D1, ...vars })).viewer.accounts[0] ?? {};

	const w = (a.w ?? []) as { sum: { requests: number; errors: number; cpuTimeUs: number }; dimensions: { datetimeHour: string } }[];
	const workers = w.reduce((n, x) => ({ requests: n.requests + x.sum.requests, errors: n.errors + x.sum.errors, cpuMs: n.cpuMs + x.sum.cpuTimeUs / 1000 }), { requests: 0, errors: 0, cpuMs: 0 });
	const r2ops = { classA: 0, classB: 0 };
	for (const o of (a.r2 ?? []) as { sum: { requests: number }; dimensions: { actionType: string } }[]) {
		if (/^(List|Put|Copy|Create|Complete|Upload)/.test(o.dimensions.actionType)) r2ops.classA += o.sum.requests;
		else if (/^(Get|Head)/.test(o.dimensions.actionType)) r2ops.classB += o.sum.requests; // deletes are free
	}
	const st = a.st?.[0]?.max ?? {};
	const storage = { bytes: Number(st.payloadSize ?? 0), objects: Number(st.objectCount ?? 0) };
	const d1 = ((a.d1 ?? []) as { sum: Record<string, number> }[]).reduce(
		(n, x) => ({ readQueries: n.readQueries + x.sum.readQueries, writeQueries: n.writeQueries + x.sum.writeQueries, rowsRead: n.rowsRead + x.sum.rowsRead, rowsWritten: n.rowsWritten + x.sum.rowsWritten }),
		{ readQueries: 0, writeQueries: 0, rowsRead: 0, rowsWritten: 0 },
	);
	const months = RANGES[range].span / (30 * 86_400_000);
	const ops: Row[] = [
		{ service: "cloudflare", op: "workers.requests", units: workers.requests, costUsd: workers.requests * CF.request },
		{ service: "cloudflare", op: "workers.cpu_ms", units: Math.round(workers.cpuMs), costUsd: workers.cpuMs * CF.cpuMs },
		{ service: "cloudflare", op: "r2.class_a", units: r2ops.classA, costUsd: r2ops.classA * CF.r2ClassA },
		{ service: "cloudflare", op: "r2.class_b", units: r2ops.classB, costUsd: r2ops.classB * CF.r2ClassB },
		{ service: "cloudflare", op: "r2.storage_gb", units: +(storage.bytes / 1e9).toFixed(4), costUsd: (storage.bytes / 1e9) * CF.r2GbMonth * months },
		{ service: "cloudflare", op: "d1.rows_read", units: d1.rowsRead, costUsd: d1.rowsRead * CF.d1RowRead },
		{ service: "cloudflare", op: "d1.rows_written", units: d1.rowsWritten, costUsd: d1.rowsWritten * CF.d1RowWritten },
	];
	// ponytail: hourly Workers points only (R2/D1 are in the total, not the chart); 30m/1h land in one bar.
	const series = bucketize(range, w.map((x) => [Date.parse(x.dimensions.datetimeHour), x.sum.requests * CF.request + (x.sum.cpuTimeUs / 1000) * CF.cpuMs]), now);
	return { totalUsd: ops.reduce((n, o) => n + o.costUsd, 0), workers, r2: { ...r2ops, storage }, d1, bandwidth: await bandwidth, ops, series };
}
