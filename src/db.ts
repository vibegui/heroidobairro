export interface Env {
	DB: D1Database;
	TYXTER_API_KEY?: string;
	TYXTER_WEBHOOK_SIGNING_SECRET?: string;
	TYXTER_PHONE_NUMBER_ID?: string;
	TYXTER_API_BASE_URL?: string;
	MCP_AUTH_TOKEN?: string;
	OPENROUTER_API_KEY?: string;
	OPENROUTER_MODEL?: string;
	DEV_CHAT?: string;
	GOOGLE_PLACES_API_KEY?: string;
	ADMIN_EMAILS?: string;
	ABACATEPAY_API_KEY?: string;
	/** Generated sites (src/site): sites/<slug>/pages-home.json + index.html. */
	SITES?: R2Bucket;
	/** public/ (the landing), for `/` once the Worker runs first there. */
	ASSETS?: Fetcher;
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
	await db.batch([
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
