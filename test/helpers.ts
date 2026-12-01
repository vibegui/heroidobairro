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
			first: async () => db.prepare(sql).get(...args) ?? null,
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

/** Just enough of R2 over a Map. */
export function fakeR2() {
	const store = new Map<string, string>();
	const obj = (k: string) => ({ body: store.get(k), httpEtag: "e", json: async () => JSON.parse(store.get(k)!), text: async () => store.get(k)! });
	return {
		store,
		head: async (k: string) => (store.has(k) ? {} : null),
		get: async (k: string) => (store.has(k) ? obj(k) : null),
		put: async (k: string, body: string) => void store.set(k, String(body)),
		delete: async (k: string) => void store.delete(k),
		list: async ({ prefix }: { prefix: string }) => ({ objects: [...store.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) }),
	};
}


/** OpenRouter's answer to the agent (src/router.ts): a tool call for `intent`, or plain text for { action: "chat", reply }. */
export function toolReply(intent: any): Response {
	if (typeof intent === "string") return Response.json({ choices: [{ message: { content: intent } }] });
	const { action, reply, ...args } = intent ?? {};
	if (!action || action === "chat") return Response.json({ choices: [{ message: { content: reply ?? "ok" } }] });
	return Response.json({ choices: [{ message: { content: null, tool_calls: [{ type: "function", function: { name: action, arguments: JSON.stringify(args) } }] } }] });
}
