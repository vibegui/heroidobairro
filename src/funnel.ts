// Funnel: product events in D1 `events` (name, ts indexed) + the WhatsApp steps derived from the tables
// we already keep (messages, credits, deals, payments), so the Funil tab shows history from before events.
// Server-side wherever possible; the static landing sends a beacon to POST /e.
import { type Env, ensureSchema } from "./db.ts";

/** WhatsApp steps, recorded at their choke points with the hero's hashed phone. */
const CONTACT_EVENTS = [
	"wa_first_message", "location_sent", "list_shown", "business_picked", "site_generated", "proposal_sent", "kit_asked",
	"deal_abordado", "deal_objecao", "deal_fechado", "deal_perdido", "credits_bought", "versions_redone",
] as const;
/** Anonymous page events: the landing beacon (/e) and the generated sites / proposals (server-side). */
export const BEACON_EVENTS = ["landing_view", "whatsapp_click"] as const;
const PAGE_EVENTS = [...BEACON_EVENTS, "site_view", "proposal_view"] as const;
export type EventName = (typeof CONTACT_EVENTS)[number] | (typeof PAGE_EVENTS)[number];

/** Phones never go into events: a salted SHA-256, 16 hex chars (enough to join, not to read). */
export async function hashContact(phone: string) {
	const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`heroidobairro:${phone}`));
	return [...new Uint8Array(d).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** One event. Never throws (analytics must not break a reply). The /dev playground's contact is test traffic. */
export async function record(
	db: D1Database | undefined,
	name: EventName,
	e: { slug?: string; contact?: string; session?: string; props?: Record<string, unknown>; test?: boolean } = {},
) {
	if (!db) return;
	try {
		await ensureSchema(db);
		await db
			.prepare(`INSERT INTO events (ts, name, slug, contact_hash, session, props, test) VALUES (?, ?, ?, ?, ?, ?, ?)`)
			.bind(Date.now(), name, e.slug ?? null, e.contact ? await hashContact(e.contact) : null, e.session ?? null, e.props ? JSON.stringify(e.props).slice(0, 1000) : null, e.test || e.contact === "dev" ? 1 : 0)
			.run();
	} catch (err) {
		console.error("event record failed", { name, err: String(err) });
	}
}

/** Link previews, crawlers, monitors, scripts: not a person looking at the page. */
export const isBot = (ua: string | null | undefined) =>
	!ua || /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|slack|skype|curl|wget|python|axios|node-fetch|go-http|headless|lighthouse|pingdom|uptime|monitor|scan/i.test(ua);

/** utm_source=test or the x-hdb-test header: smoke/load tests, excluded from the funnel. */
export const isTest = (req: Request, utm?: string | null) => utm === "test" || new URL(req.url).searchParams.get("utm_source") === "test" || req.headers.get("x-hdb-test") === "1";

/** Per IP via the Workers rate-limit binding. Fails open (local dev has no binding; a limiter error never blocks). */
export async function allowed(env: Env, key: string) {
	if (!env.EVENTS_LIMIT) return true;
	try {
		return (await env.EVENTS_LIMIT.limit({ key })).success;
	} catch {
		return true;
	}
}
const ip = (req: Request) => req.headers.get("cf-connecting-ip") ?? "local";

/** A human page view of a generated site or a proposal, recorded after the response (waitUntil). */
export async function pageView(env: Env, req: Request, name: "site_view" | "proposal_view", slug: string, props?: Record<string, unknown>) {
	if (isBot(req.headers.get("user-agent")) || !(await allowed(env, `view:${ip(req)}`))) return;
	const url = new URL(req.url);
	const ref = req.headers.get("referer");
	await record(env.DB, name, {
		slug,
		test: isTest(req),
		props: { ...props, ...(url.searchParams.get("utm_source") && { utm: url.searchParams.get("utm_source") }), ...(ref && { ref: safeHost(ref) }) },
	});
}
const safeHost = (u: string) => {
	try {
		return new URL(u).hostname;
	} catch {
		return undefined;
	}
};

const MAX_BODY = 1024;

/**
 * POST /e: the landing's beacon (`navigator.sendBeacon`, text/plain JSON {n, s, u, r, c}).
 * Same origin only, allowlisted names, ≤1 KB, 60/min per IP. Cheap filters, not a security boundary.
 */
export async function beacon(req: Request, env: Env): Promise<Response> {
	if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
	const host = new URL(req.url).host;
	const origin = req.headers.get("origin");
	const site = req.headers.get("sec-fetch-site");
	if (origin ? safeHostPort(origin) !== host : site !== "same-origin") return new Response(null, { status: 403 });
	if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return new Response(null, { status: 413 });
	if (!(await allowed(env, `beacon:${ip(req)}`))) return new Response(null, { status: 429 });
	const raw = await req.text();
	if (raw.length > MAX_BODY) return new Response(null, { status: 413 });
	let b: { n?: unknown; s?: unknown; u?: unknown; r?: unknown; c?: unknown };
	try {
		b = JSON.parse(raw);
	} catch {
		return new Response(null, { status: 400 });
	}
	if (!(BEACON_EVENTS as readonly unknown[]).includes(b.n)) return new Response(null, { status: 400 });
	const str = (v: unknown, max = 80) => (typeof v === "string" && v ? v.slice(0, max) : undefined);
	const utm = str(b.u);
	const ref = str(b.r, 300);
	const refHost = ref && safeHost(ref);
	await record(env.DB, b.n as EventName, {
		session: str(b.s, 40),
		test: isTest(req, utm),
		props: { ...(utm && { utm }), ...(refHost && refHost !== new URL(req.url).hostname && { ref: refHost }), ...(str(b.c) && { cta: str(b.c) }) },
	});
	return new Response(null, { status: 204 });
}
const safeHostPort = (u: string) => {
	try {
		return new URL(u).host;
	} catch {
		return undefined;
	}
};

// ---- the funnel

export const PERIODS = ["24h", "7d", "30d", "tudo"] as const;
export type Period = (typeof PERIODS)[number];

/** People stages, in order. A contact counts in every stage up to the furthest one it reached. */
export const STAGES = [
	{ key: "started", label: "mandaram mensagem" },
	{ key: "location", label: "disseram onde estão" },
	{ key: "list", label: "viram os negócios" },
	{ key: "picked", label: "escolheram um negócio" },
	{ key: "site", label: "receberam o site" },
	{ key: "proposal", label: "receberam a proposta" },
	{ key: "kit", label: "pediram o kit de venda" },
	{ key: "approached", label: "voltaram contando que falaram com o dono" },
	{ key: "closed", label: "fecharam a venda" },
] as const;
type Stage = (typeof STAGES)[number]["key"];

const EVENT_STAGE: Partial<Record<EventName, Stage>> = {
	wa_first_message: "started", location_sent: "location", list_shown: "list", business_picked: "picked", site_generated: "site",
	proposal_sent: "proposal", kit_asked: "kit", deal_abordado: "approached", deal_objecao: "approached", deal_perdido: "approached", deal_fechado: "closed",
};

const DAY = 86_400_000;
const SP = -3 * 3_600_000; // America/Sao_Paulo, no DST since 2019
const spMidnight = (t: number) => Math.floor((t + SP) / DAY) * DAY - SP;

/** The window and its chart buckets: 24h by hour, otherwise by São Paulo calendar day (today included). */
export function periodWindow(period: Period, now = Date.now(), first = now) {
	if (period === "24h") {
		const hour = Math.floor(now / 3_600_000) * 3_600_000;
		return { since: now - DAY, until: now, start: hour - 23 * 3_600_000, step: 3_600_000, n: 24 };
	}
	const today = spMidnight(now);
	// ponytail: "tudo" charts at most the last 90 days (the counts cover everything).
	const days = period === "7d" ? 7 : period === "30d" ? 30 : Math.min(90, Math.floor((today - spMidnight(first)) / DAY) + 1);
	const start = today - (days - 1) * DAY;
	return { since: period === "tudo" ? 0 : start, until: now, start, step: DAY, n: days };
}

/** Messages that mark a step (same strings reply.ts / proposal.ts / sales.ts send). Filtered by `at`, so the messages_at index bounds it. */
const MESSAGE_STEP = `CASE
	WHEN direction = 'in' AND text LIKE '[localização enviada:%' THEN 'location'
	WHEN direction = 'in' AND text LIKE '[escolheu o negócio%' THEN 'picked'
	WHEN direction = 'out' AND (text LIKE 'Qual desses você quer ajudar?%' OR text LIKE 'É esse? Toca pra confirmar%') THEN 'list'
	WHEN direction = 'out' AND (text LIKE '*Proposta pro dono de %' OR text LIKE '*Proposta pronta!*%' OR text LIKE 'Proposta · %') THEN 'proposal'
	WHEN direction = 'out' AND (text LIKE '*Kit de venda%' OR text LIKE '*1. Abordagem*%') THEN 'kit'
END`;

export type Funnel = Awaited<ReturnType<typeof funnel>>;

/**
 * The funnel for a window: cohort = people whose first WhatsApp message is in it, each counted up to the
 * furthest stage it reached (events ∪ derived from messages/credits/deals). Every query is bounded by the
 * window on an indexed time column; the cohort is one index seek per contact (capped at 5000).
 */
export async function funnel(db: D1Database, period: Period, now = Date.now()) {
	await ensureSchema(db);
	const first = await db.prepare(`SELECT MIN(at) AS t FROM messages`).all<{ t: number | null }>();
	const w = periodWindow(period, now, Number(first.results[0]?.t ?? now));
	const { since, until } = w;
	const contactNames = Object.keys(EVENT_STAGE);
	const [contacts, steps, sites, deals, paid, evContacts, evPages] = await Promise.all([
		db
			.prepare(`SELECT phone, (SELECT MIN(at) FROM messages m WHERE m.contact = c.phone AND m.direction = 'in') AS first FROM contacts c LIMIT 5000`)
			.all<{ phone: string; first: number | null }>(),
		db
			.prepare(`SELECT contact, step, MIN(at) AS at FROM (SELECT contact, at, ${MESSAGE_STEP} AS step FROM messages WHERE at >= ?1 AND at <= ?2) WHERE step IS NOT NULL GROUP BY 1, 2`)
			.bind(since, until)
			.all<{ contact: string; step: Stage; at: number }>(),
		db
			.prepare(`SELECT contact, MIN(at) AS at FROM credits WHERE reason = 'site_generated' AND at >= ?1 AND at <= ?2 GROUP BY 1`)
			.bind(since, until)
			.all<{ contact: string; at: number }>(),
		db
			.prepare(`SELECT contact, status, updated_at AS at FROM deals WHERE updated_at >= ?1 AND updated_at <= ?2 LIMIT 5000`)
			.bind(since, until)
			.all<{ contact: string; status: string; at: number }>(),
		// ponytail: payments has no paid_at index; it is a few rows per buyer. Add one past ~10k payments.
		db
			.prepare(`SELECT COUNT(*) AS n, COUNT(DISTINCT contact) AS people, COALESCE(SUM(amount), 0) AS cents FROM payments WHERE status = 'paid' AND paid_at >= ?1 AND paid_at <= ?2`)
			.bind(since, until)
			.all<{ n: number; people: number; cents: number }>(),
		db
			.prepare(`SELECT name, contact_hash AS hash, MIN(ts) AS at FROM events WHERE name IN (SELECT value FROM json_each(?3)) AND ts >= ?1 AND ts <= ?2 AND test = 0 AND contact_hash IS NOT NULL GROUP BY 1, 2 LIMIT 50000`)
			.bind(since, until, JSON.stringify(contactNames))
			.all<{ name: EventName; hash: string; at: number }>(),
		db
			.prepare(`SELECT name, COUNT(*) AS n, COUNT(DISTINCT COALESCE(session, slug)) AS uniq, COUNT(DISTINCT slug) AS slugs FROM events WHERE name IN (SELECT value FROM json_each(?3)) AND ts >= ?1 AND ts <= ?2 AND test = 0 GROUP BY 1`)
			.bind(since, until, JSON.stringify(PAGE_EVENTS))
			.all<{ name: EventName; n: number; uniq: number; slugs: number }>(),
	]);

	// Everyone keyed by the hashed phone, so derived rows and events join.
	const hashes = new Map<string, string>();
	const key = async (phone: string) => hashes.get(phone) ?? (hashes.set(phone, await hashContact(phone)), hashes.get(phone)!);
	const reached = new Map<string, Map<Stage, number>>();
	const hit = (h: string, stage: Stage, at: number) => {
		const m = reached.get(h) ?? new Map<Stage, number>();
		if (!m.has(stage) || at < m.get(stage)!) m.set(stage, at);
		reached.set(h, m);
	};
	const cohort = new Set<string>();
	for (const c of contacts.results) {
		if (c.first == null || c.phone === "dev" || c.first < since || c.first > until) continue;
		const h = await key(c.phone);
		cohort.add(h);
		hit(h, "started", Number(c.first));
	}
	for (const e of evContacts.results) {
		const stage = EVENT_STAGE[e.name];
		if (!stage) continue;
		if (stage === "started") cohort.add(e.hash);
		hit(e.hash, stage, Number(e.at));
	}
	for (const s of steps.results) hit(await key(s.contact), s.step, Number(s.at));
	for (const s of sites.results) hit(await key(s.contact), "site", Number(s.at));
	let lost = 0;
	for (const d of deals.results) {
		const h = await key(d.contact);
		hit(h, "site", Number(d.at));
		if (d.status === "fechado") hit(h, "closed", Number(d.at));
		else if (d.status !== "site_pronto") hit(h, "approached", Number(d.at));
		if (d.status === "perdido") lost++;
	}

	// Furthest stage per person in the cohort → "reached at least" counts; first time per stage → the chart.
	const counts = STAGES.map(() => 0);
	const series = Object.fromEntries((["started", "site", "kit", "closed"] as const).map((k) => [k, new Array<number>(w.n).fill(0)])) as Record<"started" | "site" | "kit" | "closed", number[]>;
	for (const h of cohort) {
		const m = reached.get(h)!;
		const furthest = Math.max(...[...m.keys()].map((k) => STAGES.findIndex((s) => s.key === k)));
		for (let i = 0; i <= furthest; i++) counts[i]!++;
		for (const k of Object.keys(series) as (keyof typeof series)[]) {
			const at = m.get(k);
			const i = at == null ? -1 : Math.floor((at - w.start) / w.step);
			if (i >= 0 && i < w.n) series[k][i]!++;
		}
	}
	// Also: everyone who did the step in the window, whatever day they started (a hero from yesterday who got a site today).
	const did = STAGES.map((s) => (s.key === "started" ? cohort.size : [...reached.values()].filter((m) => m.has(s.key)).length));
	const stages = STAGES.map((s, i) => ({ ...s, n: counts[i]!, did: did[i]!, ofTop: counts[0] ? counts[i]! / counts[0] : 0, ofPrev: i === 0 ? 1 : counts[i - 1] ? counts[i]! / counts[i - 1]! : 0 }));

	const pages = Object.fromEntries(PAGE_EVENTS.map((n) => [n, { views: 0, unique: 0, slugs: 0 }])) as Record<(typeof PAGE_EVENTS)[number], { views: number; unique: number; slugs: number }>;
	for (const p of evPages.results) if (p.name in pages) pages[p.name as keyof typeof pages] = { views: Number(p.n), unique: Number(p.uniq), slugs: Number(p.slugs) };
	const pay = paid.results[0];

	return {
		period,
		since,
		until,
		landing: { views: pages.landing_view.unique, clicks: pages.whatsapp_click.unique, rawViews: pages.landing_view.views, rawClicks: pages.whatsapp_click.views },
		stages,
		drop: biggestDrop(stages),
		side: {
			lost,
			creditsBought: { payments: Number(pay?.n ?? 0), people: Number(pay?.people ?? 0), cents: Number(pay?.cents ?? 0) },
			siteViews: pages.site_view,
			proposalViews: pages.proposal_view,
		},
		chart: { start: w.start, step: w.step, series },
	};
}

/** The step that loses the most, weighing people lost by the share lost (lost²/prev): 4→0 beats 9→4, 50→10 beats 1→0. */
export function biggestDrop(stages: { label: string; n: number }[]) {
	let best: { from: number; to: number; lost: number; text: string } | null = null;
	let score = 0;
	for (let i = 1; i < stages.length; i++) {
		const prev = stages[i - 1]!, cur = stages[i]!;
		const lost = prev.n - cur.n;
		if (lost <= 0) continue;
		const s = (lost * lost) / prev.n;
		if (s > score) {
			score = s;
			best = { from: i - 1, to: i, lost, text: `A maior perda: ${prev.n} ${prev.label}, ${cur.n} ${cur.label}.` };
		}
	}
	return best;
}
