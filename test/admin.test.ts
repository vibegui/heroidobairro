import { afterEach, beforeAll, expect, mock, test } from "bun:test";
import { resetJwks } from "../src/auth.ts";
import app from "../src/index.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
	resetJwks();
});

const URL_ = "https://heroidobairro.com.br/mcp";
const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
let keys: CryptoKeyPair;
let jwk: object;
beforeAll(async () => {
	keys = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
	jwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "k1" };
});

async function jwt(claims: Record<string, unknown>) {
	const now = Math.floor(Date.now() / 1000);
	const body = `${enc({ alg: "EdDSA", kid: "k1" })}.${enc({ iss: "https://chat.decocms.com", aud: URL_, exp: now + 300, email: "Gui@deco.cx", ...claims })}`;
	const sig = await crypto.subtle.sign({ name: "Ed25519" }, keys.privateKey, new TextEncoder().encode(body));
	return `${body}.${Buffer.from(sig).toString("base64url")}`;
}

/** fetch mock: the JWKS, AbacatePay lists, Tyxter. */
function mockUpstream() {
	globalThis.fetch = mock(async (url: any) => {
		const u = String(url);
		if (u === "https://chat.decocms.com/.well-known/jwks.json") return Response.json({ keys: [jwk] });
		if (u.includes("/v2/products/list")) return Response.json({ success: true, data: [{ id: "prod_1", name: "5 créditos", price: 1000, currency: "BRL", status: "ACTIVE", devMode: false }] });
		if (u.includes("/v2/checkouts/list")) return Response.json({ success: true, data: [{ id: "bill_1", status: "PAID", amount: 1000, createdAt: "2026-11-28T18:00:00Z" }] });
		if (u.includes("/v2/transparents/list")) return Response.json({ success: true, data: [{ id: "pix_1", status: "PENDING", amount: 1000, createdAt: "2026-11-28T19:00:00Z" }] });
		if (u.endsWith("/v1/phone-numbers")) return Response.json({ data: [{ id: "cm_phone", phone: "+5521000000000", status: "active" }] });
		if (u.endsWith("/v1/webhook-endpoints")) return Response.json({ data: [{ id: "we_1", url: "https://x/tyxter/webhook", status: "active", signing_secret: "nope" }] });
		return new Response("unexpected " + u, { status: 500 });
	}) as any;
}

const env = { DB: fakeD1(), MCP_AUTH_TOKEN: "t0k", ADMIN_EMAILS: "gui@deco.cx, tavano@deco.cx", ABACATEPAY_API_KEY: "abc_test", TYXTER_API_KEY: "tx_test" };
const call = (headers: Record<string, string>, body: object = { method: "tools/list" }, url = URL_) =>
	app.fetch(
		new Request(url, {
			method: "POST",
			headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }),
		}),
		env as any,
	);
const status = async (headers: Record<string, string>, url?: string) => (await call(headers, undefined, url)).status;

test("auth: deco.chat JWT for an allowlisted email", async () => {
	mockUpstream();
	expect(await status({ "x-vibebook-identity": await jwt({}) })).toBe(200);
});

test("auth: rejects wrong email, expired, bad aud, bad iss, bad signature", async () => {
	mockUpstream();
	expect(await status({ "x-vibebook-identity": await jwt({ email: "eve@deco.cx" }) })).toBe(401);
	expect(await status({ "x-vibebook-identity": await jwt({ exp: Math.floor(Date.now() / 1000) - 1 }) })).toBe(401);
	expect(await status({ "x-vibebook-identity": await jwt({ aud: "https://evil.example/mcp" }) })).toBe(401);
	expect(await status({ "x-vibebook-identity": await jwt({}) }, "https://other.workers.dev/mcp")).toBe(401);
	expect(await status({ "x-vibebook-identity": await jwt({ iss: "https://evil.example" }) })).toBe(401);
	const t = await jwt({});
	expect(await status({ "x-vibebook-identity": t.slice(0, -4) + "AAAA" })).toBe(401);
	const res = await call({});
	expect(res.status).toBe(401);
	expect(await res.json()).toEqual({ error: "unauthorized" });
});

test("auth: MCP_AUTH_TOKEN still works (Bearer, x-mcp-auth, ?token=)", async () => {
	expect(await status({ authorization: "Bearer t0k" })).toBe(200);
	expect(await status({ "x-mcp-auth": "t0k" })).toBe(200);
	expect(await status({}, `${URL_}?token=t0k`)).toBe(200);
	expect(await status({ authorization: "Bearer nope" })).toBe(401);
});

test("payments_overview and status", async () => {
	mockUpstream();
	const tool = async (name: string) => ((await (await call({ authorization: "Bearer t0k" }, { method: "tools/call", params: { name, arguments: {} } })).json()) as any).result;
	const pay = (await tool("payments_overview")).structuredContent;
	expect(pay.products).toHaveLength(1);
	expect(pay.payments.map((p: any) => p.id)).toEqual(["pix_1", "bill_1"]);
	expect(pay.totals).toEqual({ count: 2, paid: 1, paidAmount: 1000, pending: 1 });

	const st = (await tool("status")).structuredContent;
	expect(st).toMatchObject({ number: { phone: "+5521000000000" }, openrouter: false, abacatepay: true, sites: null });
	expect(st.webhooks).toEqual([{ id: "we_1", url: "https://x/tyxter/webhook", status: "active" }]); // no secret leaks

	const bad = await (await call({ authorization: "Bearer t0k" }, { method: "tools/call", params: { name: "abacatepay", arguments: { method: "GET", path: "/v1/x" } } })).json();
	expect((bad as any).result?.isError ?? (bad as any).error).toBeTruthy();
});
