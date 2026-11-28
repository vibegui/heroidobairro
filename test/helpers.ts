import { Database } from "bun:sqlite";

export const SECRET = "whsec_test";

/** Just enough of D1 over bun:sqlite for our queries. */
export function fakeD1() {
	const db = new Database(":memory:");
	const prepare = (sql: string) => {
		let args: any[] = [];
		const stmt = {
			bind: (...a: any[]) => ((args = a), stmt),
			run: async () => ({ meta: { changes: db.prepare(sql).run(...args).changes } }),
			all: async () => ({ results: db.prepare(sql).all(...args) }),
		};
		return stmt;
	};
	return { prepare, batch: async (stmts: any[]) => Promise.all(stmts.map((s) => s.run())), raw: db } as any;
}

export async function sign(body: string, ts = Math.floor(Date.now() / 1000)) {
	const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}.${body}`));
	const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
	return new Headers({ "tyxter-webhook-id": "evt_1", "tyxter-webhook-timestamp": String(ts), "tyxter-webhook-signature": hex });
}
