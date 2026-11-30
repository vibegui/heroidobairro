import { hashContact } from "./funnel.ts";
export interface Env {
	DB: D1Database;
	TYXTER_API_KEY?: string;
	TYXTER_WEBHOOK_SIGNING_SECRET?: string;
	TYXTER_PHONE_NUMBER_ID?: string;
	TYXTER_API_BASE_URL?: string;
	MCP_AUTH_TOKEN?: string;
	OPENROUTER_API_KEY?: string;
	OPENROUTER_MODEL?: string;
	/** The intent router's model (src/router.ts), fast and cheap. */
	OPENROUTER_ROUTER_MODEL?: string;
	OPENROUTER_CHAT_MODEL?: string; // the conversation (default: the router model, Haiku)
	/** Transcribes inbound voice notes (src/media.ts); default AUDIO_MODEL. */
	OPENROUTER_AUDIO_MODEL?: string;
	/** Describes inbound photos (src/media.ts); default the router model. */
	OPENROUTER_VISION_MODEL?: string;
	DEV_CHAT?: string;
	GOOGLE_PLACES_API_KEY?: string;
	ADMIN_EMAILS?: string;
	ABACATEPAY_API_KEY?: string;
	/** Free credits on a contact's first message ("0" = off). */
	PROMO_CREDITS?: string;
	/** Instagram profiles in the raio-x (Apify's instagram-profile-scraper); without it, just the handle. */
	APIFY_API_TOKEN?: string;
	/** Firecrawl: reads the business's current site for the raio-x's score + problems (src/sitecheck.ts). */
	FIRECRAWL_API_KEY?: string;
	/** Cloudflare GraphQL Analytics (Account Analytics read + Zone Analytics read): the Cloudflare cost in Status. */
	CF_ANALYTICS_TOKEN?: string;
	/** Cloudflare for SaaS custom hostnames (src/domains.ts): API token with SSL and Certificates: Edit (+ DNS: Edit for scripts/saas-setup.ts) on the zone. */
	CF_SAAS_TOKEN?: string;
	/** The heroidobairro.com.br zone id (wrangler.jsonc var), for the custom hostnames API. */
	CF_ZONE_ID?: string;
	/** Generated sites (src/site): sites/<slug>/pages-home.json + index.html. */
	SITES?: R2Bucket;
	/** Cloudflare Browser Rendering: the proposal PDF (src/proposal.ts). Without it, just the page. */
	BROWSER?: Fetcher;
	/** Inbound messages, worked after the webhook's ack by the queue consumer (src/index.ts work()). Without it, waitUntil. */
	REPLIES?: Queue<import("./index.ts").Job>;
	/** public/ (the landing), for `/` once the Worker runs first there. */
	ASSETS?: Fetcher;
	/** Per-IP limit on /h/* (src/hero.ts). Unbound (tests) = no limit. */
	HERO_RATE_LIMIT?: RateLimit;
	/** Workers rate limit (per IP) on POST /e and page-view recording (src/funnel.ts). Without it, no limit. */
	EVENTS_LIMIT?: RateLimit;
}

export interface Message {
	id: number;
	contact: string;
	direction: "in" | "out";
	text: string;
	at: number;
}

const schemaReady = new WeakMap<D1Database, Promise<unknown>>();

/** Once per database per isolate. `CREATE ... IF NOT EXISTS` until migrations actually hurt. */
export function ensureSchema(db: D1Database) {
	let ready = schemaReady.get(db);
	if (ready) return ready;
	ready = db
		.batch(
			[
				`CREATE TABLE IF NOT EXISTS contacts (phone TEXT PRIMARY KEY, name TEXT, last_at INTEGER NOT NULL)`,
				`CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, contact TEXT NOT NULL, direction TEXT NOT NULL CHECK (direction IN ('in','out')), text TEXT NOT NULL, at INTEGER NOT NULL)`,
				`CREATE INDEX IF NOT EXISTS messages_contact_at ON messages (contact, at)`,
				// Webhook envelope ids already handled: Tyxter delivers at-least-once.
				`CREATE TABLE IF NOT EXISTS webhook_events (id TEXT PRIMARY KEY, at INTEGER NOT NULL)`,
				`CREATE INDEX IF NOT EXISTS messages_at ON messages (at)`,
				// Credits ledger (src/credits.ts): balance = SUM(delta). One promo per contact, one grant per payment.
				`CREATE TABLE IF NOT EXISTS credits (id INTEGER PRIMARY KEY AUTOINCREMENT, contact TEXT NOT NULL, delta INTEGER NOT NULL, reason TEXT NOT NULL CHECK (reason IN ('promo_builders_day','purchase','site_generated','refund','admin')), ref TEXT, at INTEGER NOT NULL)`,
				`CREATE INDEX IF NOT EXISTS credits_contact ON credits (contact)`,
				`CREATE INDEX IF NOT EXISTS credits_reason_at ON credits (reason, at)`,
				`CREATE UNIQUE INDEX IF NOT EXISTS credits_once ON credits (reason, ref) WHERE reason IN ('promo_builders_day','purchase')`,
				// Pix we created for "comprar N"; id = the Tyxter payment_request id (older rows: AbacatePay bill_...).
				`CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, contact TEXT NOT NULL, package TEXT NOT NULL, credits INTEGER NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL, url TEXT, pix_code TEXT, at INTEGER NOT NULL, paid_at INTEGER)`,
				`CREATE INDEX IF NOT EXISTS payments_contact ON payments (contact, at)`,
				// The businesses last shown to a contact (src/pick.ts), so "2" maps back to the full Business.
				`CREATE TABLE IF NOT EXISTS nearby (contact TEXT PRIMARY KEY, businesses TEXT NOT NULL, at INTEGER NOT NULL)`,
				// Sales pipeline per hero+business (src/sales.ts); data = the Business JSON (facts for the kit).
				// Edits per site (src/site/edit.ts): FREE_EDITS included, +5 per credit. No row = none used.
				`CREATE TABLE IF NOT EXISTS site_edits (slug TEXT PRIMARY KEY, used INTEGER NOT NULL DEFAULT 0, allowed INTEGER NOT NULL)`,
				`CREATE TABLE IF NOT EXISTS deals (id INTEGER PRIMARY KEY AUTOINCREMENT, contact TEXT NOT NULL, business TEXT NOT NULL, slug TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('site_pronto','abordado','objecao','fechado','perdido')), price INTEGER, notes TEXT, data TEXT, updated_at INTEGER NOT NULL, UNIQUE (contact, slug))`,
				`CREATE INDEX IF NOT EXISTS deals_updated ON deals (updated_at)`,
				// The shop's brand read in the raio-x (src/brand.ts): colors, logo and posts for its site.
				// Paid API calls (src/usage.ts track): the cost panel in Status.
				`CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, service TEXT NOT NULL, op TEXT NOT NULL, units REAL NOT NULL, cost_usd REAL NOT NULL, meta TEXT)`,
				`CREATE INDEX IF NOT EXISTS usage_service_at ON usage (service, at)`,
				// Funnel events (src/funnel.ts): no raw phones (contact_hash), test=1 excluded. Read by (name, ts).
				`CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, name TEXT NOT NULL, slug TEXT, contact_hash TEXT, session TEXT, props TEXT, test INTEGER NOT NULL DEFAULT 0)`,
				`CREATE INDEX IF NOT EXISTS events_name_ts ON events (name, ts)`,
				`CREATE TABLE IF NOT EXISTS brands (key TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)`,
				// The raw WhatsApp id each contact last wrote from (tyxter.contactKey/sendTo): the key adds the BR 9th digit.
				// The ~20h "mostrou pro dono?" nudge (src/followup.ts): one per deal, ever.
				// A published site (20 credits) stays official until `until`; then the cron puts the ribbon back.
				`CREATE TABLE IF NOT EXISTS publications (slug TEXT PRIMARY KEY, contact TEXT NOT NULL, until INTEGER NOT NULL, expired_at INTEGER)`,
				`CREATE INDEX IF NOT EXISTS publications_until ON publications (expired_at, until)`,
				// The owner's own domain on a published site (src/domains.ts): Cloudflare custom hostname → slug. One per site.
				`CREATE TABLE IF NOT EXISTS domains (host TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, contact TEXT NOT NULL, cf_id TEXT NOT NULL, status TEXT NOT NULL, at INTEGER NOT NULL, checked_at INTEGER NOT NULL)`,
				`CREATE INDEX IF NOT EXISTS domains_contact ON domains (contact, at)`,
				`CREATE INDEX IF NOT EXISTS domains_pending ON domains (status, checked_at)`,
				`CREATE TABLE IF NOT EXISTS followups (deal_id INTEGER PRIMARY KEY, at INTEGER NOT NULL)`,
				// The contact's newest search (src/reply.ts): an older one still running stops sending.
				`CREATE TABLE IF NOT EXISTS searches (contact TEXT PRIMARY KEY, gen TEXT NOT NULL, at INTEGER NOT NULL)`,
				`CREATE TABLE IF NOT EXISTS wa_ids (contact TEXT PRIMARY KEY, wa_id TEXT NOT NULL)`,
				// The hero's page (src/hero.ts): one-time links and sessions, SHA-256 of the token only.
				`CREATE TABLE IF NOT EXISTS hero_links (hash TEXT PRIMARY KEY, contact TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER)`,
				`CREATE INDEX IF NOT EXISTS hero_links_expires ON hero_links (expires_at)`,
				`CREATE TABLE IF NOT EXISTS hero_sessions (hash TEXT PRIMARY KEY, contact TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
				`CREATE INDEX IF NOT EXISTS hero_sessions_expires ON hero_sessions (expires_at)`,
				// Two versions per site (src/choice.ts): which one the hero liked. chosen NULL = still choosing; the
				// directions + category are what we learn from (which art direction wins, per kind of business);
				// auto = nobody chose in ~20h and A was taken (not a preference); nudged_at = the one "1 ou 2?" reminder.
				`CREATE TABLE IF NOT EXISTS site_choices (id INTEGER PRIMARY KEY AUTOINCREMENT, contact TEXT NOT NULL, slug TEXT NOT NULL, slug_b TEXT NOT NULL, dir_a TEXT, dir_b TEXT, category TEXT, business TEXT NOT NULL, chosen INTEGER CHECK (chosen IN (1,2)), auto INTEGER NOT NULL DEFAULT 0, nudged_at INTEGER, at INTEGER NOT NULL, decided_at INTEGER)`,
				`CREATE INDEX IF NOT EXISTS site_choices_contact ON site_choices (contact, at)`,
			].map((sql) => db.prepare(sql)),
		)
		.catch((err) => {
			schemaReady.delete(db);
			throw err;
		});
	schemaReady.set(db, ready);
	return ready;
}

/** True the first time an id is seen, false on a redelivery. */
export async function firstDelivery(db: D1Database, id: string): Promise<boolean> {
	const r = await db
		.prepare(`INSERT OR IGNORE INTO webhook_events (id, at) VALUES (?, ?)`)
		.bind(id, Date.now())
		.run();
	return r.meta.changes > 0;
}

export async function saveMessage(
	db: D1Database,
	contact: string,
	direction: "in" | "out",
	text: string,
	name?: string,
) {
	const at = Date.now();
	// The funnel's first step: an event before the first inbound message is stored (same transaction, so exactly once).
	const first =
		direction === "in"
			? [
					db
						.prepare(`INSERT INTO events (ts, name, contact_hash, test) SELECT ?, 'wa_first_message', ?, ? WHERE NOT EXISTS (SELECT 1 FROM messages WHERE contact = ? AND direction = 'in')`)
						.bind(at, await hashContact(contact), contact === "dev" ? 1 : 0, contact),
				]
			: [];
	await db.batch([
		...first,
		db.prepare(`INSERT INTO messages (contact, direction, text, at) VALUES (?, ?, ?, ?)`).bind(contact, direction, text, at),
		db
			.prepare(
				`INSERT INTO contacts (phone, name, last_at) VALUES (?, ?, ?)
				 ON CONFLICT(phone) DO UPDATE SET last_at = excluded.last_at, name = COALESCE(excluded.name, contacts.name)`,
			)
			.bind(contact, name ?? null, at),
	]);
}

export async function listConversations(db: D1Database, limit = 50) {
	const { results } = await db
		.prepare(
			`SELECT c.phone AS contact, c.name, c.last_at,
			   (SELECT text FROM messages m WHERE m.contact = c.phone ORDER BY at DESC, id DESC LIMIT 1) AS last_text
			 FROM contacts c ORDER BY c.last_at DESC LIMIT ?`,
		)
		.bind(limit)
		.all<{ contact: string; name: string | null; last_at: number; last_text: string | null }>();
	return results;
}

/** Last `limit` messages, oldest first. */
export async function getConversation(db: D1Database, contact: string, limit = 100) {
	const { results } = await db
		.prepare(`SELECT * FROM messages WHERE contact = ? ORDER BY at DESC, id DESC LIMIT ?`)
		.bind(contact, limit)
		.all<Message>();
	return results.reverse();
}

/**
 * A new search for this contact (a location, a CEP, a name): returns `live()`, false once a newer one started.
 * 29/nov: a CEP sent while the first nearby search ran got two lists (6 cards) back to back.
 */
export async function claimSearch(db: D1Database, contact: string): Promise<() => Promise<boolean>> {
	const gen = crypto.randomUUID();
	try {
		await db.prepare(`INSERT INTO searches (contact, gen, at) VALUES (?, ?, ?) ON CONFLICT(contact) DO UPDATE SET gen = excluded.gen, at = excluded.at`).bind(contact, gen, Date.now()).run();
	} catch {
		return async () => true; // no table (old tests): never superseded
	}
	return async () => {
		const r = await db.prepare(`SELECT gen FROM searches WHERE contact = ?`).bind(contact).first<{ gen: string }>().catch(() => null);
		return !r || r.gen === gen;
	};
}

/** WhatsApp only takes free-form sends within 24h of the contact's last inbound; 30 min of margin. */
export const WINDOW_MS = 24 * 3_600_000 - 30 * 60_000;

/** The raw id a contact wrote from, so replies go where Tyxter's 24h window is open. */
export async function rememberWaId(db: D1Database, contact: string, waId: string) {
	await db.prepare(`INSERT INTO wa_ids (contact, wa_id) VALUES (?, ?) ON CONFLICT(contact) DO UPDATE SET wa_id = excluded.wa_id`).bind(contact, waId).run();
}

/** Names a contact once we learn it (WhatsApp profile name). */
export async function setName(db: D1Database, contact: string, name: string) {
	await db
		.prepare(`INSERT INTO contacts (phone, name, last_at) VALUES (?, ?, ?) ON CONFLICT(phone) DO UPDATE SET name = COALESCE(contacts.name, excluded.name)`)
		.bind(contact, name, Date.now())
		.run();
}

/** Chart ranges: total span and bucket size. */
export const RANGES = {
	"30m": { span: 30 * 60_000, step: 60_000 },
	"1h": { span: 3_600_000, step: 5 * 60_000 },
	"1d": { span: 86_400_000, step: 3_600_000 },
	"7d": { span: 7 * 86_400_000, step: 6 * 3_600_000 },
	"30d": { span: 30 * 86_400_000, step: 86_400_000 },
} as const;
export type Range = keyof typeof RANGES;
export type Series = { range: Range; start: number; step: number; buckets: number[]; total: number };

/** Empty buckets for a range, aligned so the last one ends now. */
export function frame(range: Range, now = Date.now()) {
	const { span, step } = RANGES[range];
	return { start: now - span, step, buckets: new Array<number>(Math.round(span / step)).fill(0) };
}

/** Puts (time, value) points into a range's buckets. */
export function bucketize(range: Range, points: Iterable<[number, number]>, now = Date.now()): Series {
	const f = frame(range, now);
	for (const [t, v] of points) {
		const i = Math.floor((t - f.start) / f.step);
		if (i >= 0 && i < f.buckets.length) f.buckets[i] += v;
	}
	return { range, ...f, total: f.buckets.reduce((x, y) => x + y, 0) };
}

/** SUM(value) per bucket over a range. `from` is a table + WHERE, internal constants only (no input). */
export async function series(db: D1Database, range: Range, from: string, value = "1", time = "at"): Promise<Series> {
	const now = Date.now();
	const f = frame(range, now);
	const { results } = await db
		.prepare(`SELECT ?1 + CAST((${time} - ?1) / ?2 AS INTEGER) * ?2 AS t, SUM(${value}) AS v FROM ${from} AND ${time} > ?1 GROUP BY 1`)
		.bind(f.start, f.step)
		.all<{ t: number; v: number }>();
	return bucketize(range, results.map((r) => [Number(r.t), Number(r.v)]), now);
}
