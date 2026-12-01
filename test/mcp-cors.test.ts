import { expect, test } from "bun:test";
import app from "../src/index.ts";
import { fakeD1 } from "./helpers.ts";

const env = { DB: fakeD1(), MCP_AUTH_TOKEN: "t", ADMIN_EMAILS: "gui@deco.cx" } as any;
const ctx = { waitUntil() {}, passThroughOnException() {} } as any;

test("deco.chat's browser preflight to /mcp gets CORS, not 401; other origins get no CORS", async () => {
	const pre = await app.fetch(new Request("https://x/mcp", { method: "OPTIONS", headers: { origin: "https://chat.decocms.com", "access-control-request-method": "POST", "access-control-request-headers": "content-type,x-vibebook-identity" } }), env, ctx);
	expect(pre.status).toBe(204);
	expect(pre.headers.get("access-control-allow-origin")).toBe("https://chat.decocms.com");
	expect(pre.headers.get("access-control-allow-headers")).toContain("x-vibebook-identity");

	const denied = await app.fetch(new Request("https://x/mcp", { method: "POST", headers: { origin: "https://chat.decocms.com", "content-type": "application/json" }, body: "{}" }), env, ctx);
	expect(denied.status).toBe(401); // still needs the identity
	expect(denied.headers.get("access-control-allow-origin")).toBe("https://chat.decocms.com"); // so the app can read the 401

	const other = await app.fetch(new Request("https://x/mcp", { method: "OPTIONS", headers: { origin: "https://evil.test" } }), env, ctx);
	expect(other.headers.get("access-control-allow-origin")).toBeNull();
});
