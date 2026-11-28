// Admin as an MCP App: tools + one ui:// HTML resource, stateless Streamable HTTP.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { type Env, ensureSchema, getConversation, listConversations, saveMessage } from "./db.ts";
import { sendText, toE164, tyxter } from "./tyxter.ts";

const UI = "ui://heroidobairro/admin";
const MCP_APP_MIME = "text/html;profile=mcp-app";
const ui = { ui: { resourceUri: UI } };

const ok = (data: Record<string, unknown>) => ({
	content: [{ type: "text" as const, text: JSON.stringify(data) }],
	structuredContent: data,
});

function server(env: Env) {
	const s = new McpServer({ name: "heroidobairro", version: "0.1.0" });

	s.registerTool(
		"list_conversations",
		{ description: "WhatsApp conversations, most recent first, with the last message.", _meta: ui },
		async () => ok({ conversations: await listConversations(env.DB) }),
	);

	s.registerTool(
		"get_conversation",
		{
			description: "Messages of one conversation (oldest first). contact is E.164, e.g. +5521999999999.",
			inputSchema: { contact: z.string() },
			_meta: ui,
		},
		async ({ contact }) => {
			const c = toE164(contact);
			return ok({ contact: c, messages: await getConversation(env.DB, c) });
		},
	);

	s.registerTool(
		"send_message",
		{
			description:
				"Send a WhatsApp text to a contact. Only works within 24h of their last inbound message (Tyxter answers service_window_required otherwise).",
			inputSchema: { contact: z.string(), text: z.string().min(1) },
		},
		async ({ contact, text }) => {
			const c = toE164(contact);
			try {
				const sent = await sendText(env, c, text);
				await saveMessage(env.DB, c, "out", text);
				return ok({ ok: true, id: sent.id });
			} catch (err) {
				return { ...ok({ ok: false, error: String(err) }), isError: true };
			}
		},
	);

	s.registerTool(
		"tyxter",
		{
			description:
				"Call the Tyxter API (https://tyxter.com/docs/openapi.json) with this project's key, e.g. GET /v1/phone-numbers, GET /v1/phone-numbers/orders/{id}, GET /v1/webhook-endpoints. Writes (POST/PATCH/DELETE) act on the real WhatsApp number: use them only when asked.",
			inputSchema: {
				method: z.enum(["GET", "POST", "PATCH", "DELETE"]),
				path: z.string().regex(/^\/v1\//),
				body: z.record(z.string(), z.unknown()).optional(),
			},
		},
		async ({ method, path, body }) => {
			try {
				return ok({ ok: true, result: await tyxter(env, method, path, body) });
			} catch (err: any) {
				return { ...ok({ ok: false, status: err?.status, code: err?.code, error: String(err?.message ?? err) }), isError: true };
			}
		},
	);

	s.registerResource("admin", UI, { mimeType: MCP_APP_MIME, description: "Conversations admin" }, async () => ({
		contents: [{ uri: UI, mimeType: MCP_APP_MIME, text: ADMIN_HTML }],
	}));

	return s;
}

/** One server + transport per request: the SDK transport is single-use. */
export async function handleMcp(req: Request, env: Env): Promise<Response> {
	await ensureSchema(env.DB);
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	await server(env).connect(transport);
	return transport.handleRequest(req);
}

// Hand-rolled MCP Apps bridge (postMessage JSON-RPC to the host) instead of
// bundling @modelcontextprotocol/ext-apps: no build step for one page.
const ADMIN_HTML = /* html */ `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light dark;font:14px/1.4 system-ui,sans-serif}
body{margin:0;display:grid;grid-template-columns:minmax(180px,1fr) 2fr;height:100vh}
#list{border-right:1px solid #8884;overflow:auto}
#list button{display:block;width:100%;text-align:left;padding:8px 10px;border:0;border-bottom:1px solid #8882;background:none;color:inherit;cursor:pointer}
#list button.on{background:#8882}
small{opacity:.6;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#thread{display:flex;flex-direction:column;min-height:0}
#msgs{flex:1;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:6px}
.m{max-width:75%;padding:6px 10px;border-radius:10px;background:#8882;white-space:pre-wrap}
.out{align-self:flex-end;background:#2a7d4f;color:#fff}
form{display:flex;gap:6px;padding:8px;border-top:1px solid #8884}
input{flex:1;padding:6px;font:inherit}
#err{color:#d33;padding:0 10px}
</style></head><body>
<div id="list"></div>
<div id="thread"><div id="msgs"><small>Selecione uma conversa</small></div><div id="err"></div>
<form id="f" hidden><input id="t" placeholder="Mensagem" autocomplete="off"><button>Enviar</button></form></div>
<script>
let seq = 0, current = null;
const pending = new Map(), $ = (id) => document.getElementById(id);
const post = (m) => parent.postMessage({ jsonrpc: "2.0", ...m }, "*");
const rpc = (method, params) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); post({ id, method, params }); });
addEventListener("message", (e) => {
  const m = e.data;
  if (e.source !== parent || !m || m.jsonrpc !== "2.0") return;
  if (m.id != null && !m.method && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    return m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
  }
  if (m.id != null && m.method) post({ id: m.id, result: {} }); // ping, teardown
});
async function tool(name, args = {}) {
  const r = await rpc("tools/call", { name, arguments: args });
  if (r.isError) throw new Error(r.structuredContent?.error ?? "tool error");
  return r.structuredContent;
}
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
async function loadList() {
  const { conversations } = await tool("list_conversations");
  $("list").replaceChildren(...conversations.map((c) => {
    const b = el("button", c.contact === current ? "on" : "", c.name || c.contact);
    b.append(el("small", "", c.last_text ?? ""));
    b.onclick = () => open(c.contact);
    return b;
  }));
}
async function open(contact) {
  current = contact; $("err").textContent = ""; $("f").hidden = false;
  const { messages } = await tool("get_conversation", { contact });
  $("msgs").replaceChildren(...messages.map((m) => el("div", "m " + m.direction, m.text)));
  $("msgs").scrollTop = 1e9;
  loadList();
}
$("f").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("t").value.trim(); if (!text || !current) return;
  try { await tool("send_message", { contact: current, text }); $("t").value = ""; open(current); }
  catch (err) { $("err").textContent = err.message; }
};
(async () => {
  await rpc("ui/initialize", { appInfo: { name: "heroidobairro-admin", version: "0.1.0" }, appCapabilities: {}, protocolVersion: "2026-01-26" });
  post({ method: "ui/notifications/initialized", params: {} });
  new ResizeObserver(() => post({ method: "ui/notifications/size-changed", params: { height: Math.max(420, document.documentElement.scrollHeight) } })).observe(document.body);
  loadList().catch((err) => ($("err").textContent = err.message));
})();
</script></body></html>`;
