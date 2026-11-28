import { Hono } from "hono";
import { type Env, ensureSchema, type Message } from "./db.ts";
import { locationText } from "./location.ts";
import { asText, DEFAULT_MODEL, type Outbound, reply } from "./reply.ts";
import { proposalCommand } from "./proposal.ts";
import { routed } from "./router.ts";
import { salesCommand } from "./sales.ts";
import { replyText } from "./tyxter.ts";

/**
 * Local playground for the agent: `bun run dev`, open http://localhost:8787/dev.
 * Calls the same reply() as the webhook, without Tyxter or WhatsApp.
 * Fails closed: 404 unless DEV_CHAT=1 (only in .dev.vars) and the host is local.
 */
export const dev = new Hono<{ Bindings: Env }>();

dev.use("*", async (c, next) => {
	const host = new URL(c.req.url).hostname;
	if (c.env.DEV_CHAT !== "1" || !["localhost", "127.0.0.1", "[::1]"].includes(host)) return c.notFound();
	await next();
});

dev.get("/", (c) => c.html(PAGE));

dev.get("/config", (c) => c.json({ model: c.env.OPENROUTER_MODEL || DEFAULT_MODEL, llm: !!c.env.OPENROUTER_API_KEY }));

// The same text the webhook builds for a WhatsApp location message.
dev.post("/location", async (c) => {
	const { latitude, longitude } = await c.req.json<{ latitude: number; longitude: number }>();
	if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return c.json({ error: "latitude/longitude" }, 400);
	return c.json({ text: await locationText({ latitude, longitude }) });
});

// Stateless: the page keeps the conversation and sends it whole; the last turn is the new inbound text.
dev.post("/reply", async (c) => {
	const body = await c.req.json<{ history: { direction: "in" | "out"; text: string }[]; model?: string }>();
	const history: Message[] = body.history.map((m, i) => ({ id: i + 1, contact: "dev", direction: m.direction, text: m.text, at: i }));
	const last = history.at(-1);
	if (last?.direction !== "in") return c.json({ error: "the last message must be inbound" }, 400);

	const model = body.model?.trim() || c.env.OPENROUTER_MODEL || DEFAULT_MODEL;
	const label = c.env.OPENROUTER_API_KEY ? model : "eco (sem OPENROUTER_API_KEY)";
	const started = Date.now();
	try {
		const messages: Outbound[] = [];
		// The pick → site flow keeps the list in the local D1 under "dev"; no credits, link to /s/<slug> here.
		await ensureSchema(c.env.DB);
		const who = { contact: "dev", charge: false, origin: new URL(c.req.url).origin };
		const done = () => c.json({ messages: messages.map((m) => ({ ...m, text: asText(m) })), ms: Date.now() - started, model: label });
		if (await routed({ ...c.env, OPENROUTER_MODEL: model }, last.text, history, async (m) => void messages.push(m), who)) return done(); // natural language (src/router.ts)
		const sales = await salesCommand(c.env, "dev", last.text); // "kit", "ele disse: …", "fechei 300", "perdi"
		if (sales) return c.json({ messages: [{ text: sales }], ms: Date.now() - started, model: label });
		const proposal = await proposalCommand(c.env, "dev", last.text, async (m) => void messages.push(m), { origin: who.origin }); // "proposta"
		if (!proposal) await reply({ ...c.env, OPENROUTER_MODEL: model }, last.text, history, async (m) => void messages.push(m), who);
		// `text` is what the webhook stores in D1 (asText): the page sends it back as history.
		return c.json({ messages: messages.map((m) => ({ ...m, text: asText(m) })), ms: Date.now() - started, model: label });
	} catch (err) {
		return c.json({ error: String(err), ms: Date.now() - started, model: label }, 500);
	}
});

const PAGE = /* html */ `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Herói do Bairro · playground</title>
<style>
	* { box-sizing: border-box; }
	body { margin: 0; font: 15px/1.4 system-ui, -apple-system, sans-serif; background: #e5ddd5; height: 100dvh; display: flex; flex-direction: column; }
	header { background: #075e54; color: #fff; padding: 10px 14px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
	header b { font-size: 16px; margin-right: auto; }
	header input { width: 240px; padding: 5px 8px; border-radius: 6px; border: 0; font: inherit; font-size: 13px; }
	header button { background: #128c7e; color: #fff; border: 0; border-radius: 6px; padding: 6px 10px; font: inherit; font-size: 13px; cursor: pointer; }
	#status { font-size: 12px; opacity: .85; width: 100%; }
	#log { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 6px; }
	.msg { max-width: min(560px, 85%); padding: 7px 10px 5px; border-radius: 8px; white-space: pre-wrap; word-wrap: break-word; box-shadow: 0 1px 1px rgba(0,0,0,.12); position: relative; }
	.in { align-self: flex-end; background: #dcf8c6; }
	.out { align-self: flex-start; background: #fff; }
	.err { align-self: flex-start; background: #fde2e1; color: #8a1c13; font-family: ui-monospace, monospace; font-size: 12px; }
	.meta { display: block; text-align: right; font-size: 11px; color: #667; margin-top: 2px; }
	.typing { align-self: flex-start; color: #667; font-style: italic; font-size: 13px; padding: 4px 10px; }
	.msg .del { position: absolute; top: 2px; right: 4px; border: 0; background: none; color: #999; cursor: pointer; font-size: 12px; display: none; }
	.msg:hover .del { display: block; }
	.msg img { display: block; width: 280px; max-width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 6px; margin: -3px -6px 6px; }
	.list { margin-top: 6px; border-top: 1px solid #eee; }
	.list .btn { color: #128c7e; text-align: center; padding: 6px 0; font-weight: 600; }
	.list .row { display: block; width: 100%; text-align: left; border: 0; border-top: 1px solid #f0f0f0; background: none; padding: 7px 4px; cursor: pointer; font: inherit; }
	.list .row:hover { background: #f5f5f5; }
	.list .row small { display: block; color: #667; font-size: 12px; }
	code { background: rgba(0,0,0,.06); padding: 0 3px; border-radius: 3px; }
	form { display: flex; gap: 8px; padding: 10px; background: #f0f0f0; }
	textarea { flex: 1; resize: none; border: 0; border-radius: 20px; padding: 10px 14px; font: inherit; height: 44px; max-height: 160px; }
	form button { background: #075e54; color: #fff; border: 0; border-radius: 50%; width: 44px; height: 44px; font-size: 18px; cursor: pointer; }
	form button:disabled { opacity: .5; }
</style>
</head>
<body>
<header>
	<b>Herói do Bairro · playground</b>
	<input id="model" placeholder="modelo (vazio = padrão)" title="Model id no OpenRouter, ex.: anthropic/claude-sonnet-5.5">
	<button id="retry" title="Apaga a última resposta e pede de novo">↻ refazer</button>
	<button id="reset">nova conversa</button>
	<span id="status"></span>
</header>
<div id="log"></div>
<form id="form">
	<textarea id="text" placeholder="Mensagem (Enter envia, Shift+Enter quebra linha)" autofocus></textarea>
	<button type="button" id="loc" title="Mandar localização (como o 📎 → Localização do WhatsApp). Shift+clique: digitar coordenadas">📍</button>
	<button id="send" title="Enviar">➤</button>
</form>
<script>
const KEY = "heroi-dev-chat";
const $ = (id) => document.getElementById(id);
let history = JSON.parse(localStorage.getItem(KEY) || "[]");
let busy = false;
$("model").value = localStorage.getItem(KEY + ":model") || "";

const esc = (s) => s.replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]);
// WhatsApp formatting: *bold* _italic_ ~strike~ \`\`\`mono\`\`\`
const wa = (s) => esc(s)
	.replace(/\`\`\`([\\s\\S]+?)\`\`\`/g, "<code>$1</code>")
	.replace(/(^|[\\s(])\\*(\\S[^*\\n]*?)\\*(?=[\\s.,!?)…:;]|$)/g, "$1<b>$2</b>")
	.replace(/(^|[\\s(])_(\\S[^_\\n]*?)_(?=[\\s.,!?)…:;]|$)/g, "$1<i>$2</i>")
	.replace(/(^|[\\s(])~(\\S[^~\\n]*?)~(?=[\\s.,!?)…:;]|$)/g, "$1<s>$2</s>");

// Mirrors tyxter.replyText (served from the Worker below, so the two can't drift).
const LIST_REPLY = ${replyText.toString()};
const listHtml = (l) => '<div class="list"><div class="btn">☰ ' + esc(l.button) + "</div>" +
	l.rows.map((r) => '<button class="row" data-id="' + esc(r.id) + '" data-title="' + esc(r.title).replace(/"/g, "&quot;") + '"><b>' + esc(r.title) + "</b>" +
		(r.description ? "<small>" + esc(r.description) + "</small>" : "") + "</button>").join("") + "</div>";

function save() { localStorage.setItem(KEY, JSON.stringify(history)); }

function render(typing) {
	const log = $("log");
	log.innerHTML = "";
	history.forEach((m, i) => {
		const el = document.createElement("div");
		el.className = "msg " + (m.error ? "err" : m.direction);
		el.innerHTML = (m.image ? '<img src="' + esc(m.image).replace(/"/g, "&quot;") + '" alt="" loading="lazy">' : "") +
			(m.error ? esc(m.error) : m.list ? wa(m.list.body) + listHtml(m.list) : wa(m.text)) +
			(m.meta ? '<span class="meta">' + esc(m.meta) + "</span>" : "") +
			'<button class="del" title="apagar daqui pra baixo">✕</button>';
		el.querySelector(".del").onclick = () => { history = history.slice(0, i); save(); render(); };
		// A tap on a list option: the same inbound text the webhook builds from list_reply.
		el.querySelectorAll(".row").forEach((b) => (b.onclick = () => {
			if (busy) return;
			history.push({ direction: "in", text: LIST_REPLY({ id: b.dataset.id, title: b.dataset.title }) });
			save(); ask();
		}));
		log.appendChild(el);
	});
	if (typing) {
		const t = document.createElement("div");
		t.className = "typing"; t.textContent = "digitando…";
		log.appendChild(t);
	}
	log.scrollTop = log.scrollHeight;
}

async function ask() {
	busy = true; $("send").disabled = true; render(true);
	const turns = history.filter((m) => !m.error).map(({ direction, text }) => ({ direction, text }));
	try {
		const res = await fetch("/dev/reply", {
			method: "POST", headers: { "content-type": "application/json" },
			body: JSON.stringify({ history: turns, model: $("model").value }),
		});
		const data = await res.json();
		const meta = data.model + " · " + (data.ms / 1000).toFixed(1) + "s";
		if (data.error) history.push({ error: data.error + "\\n(" + meta + ")" });
		else if (!data.messages.length) history.push({ error: "(sem resposta: reply() devolveu []) " + meta });
		// Images keep their caption as text: the same thing the webhook stores in D1.
		else data.messages.forEach((m, i) => history.push({
			direction: "out", text: m.text, image: m.image, list: m.list,
			meta: i === data.messages.length - 1 ? meta : undefined,
		}));
	} catch (err) {
		history.push({ error: String(err) });
	}
	save(); busy = false; $("send").disabled = false; render(); $("text").focus();
}

$("form").onsubmit = (e) => {
	e.preventDefault();
	const text = $("text").value.trim();
	if (!text || busy) return;
	history.push({ direction: "in", text });
	$("text").value = "";
	save(); ask();
};
$("text").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("form").requestSubmit(); } };
$("reset").onclick = () => { history = []; save(); render(); $("text").focus(); };
$("retry").onclick = () => {
	if (busy) return;
	while (history.length && history.at(-1).direction !== "in") history.pop();
	if (history.length) { save(); ask(); }
};
async function sendLocation(latitude, longitude) {
	const res = await fetch("/dev/location", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ latitude, longitude }) });
	const data = await res.json();
	if (data.error) { history.push({ error: data.error }); save(); render(); return; }
	history.push({ direction: "in", text: data.text });
	save(); ask();
}
function askCoords() {
	const v = prompt("latitude, longitude", "-22.9249, -43.2311");
	const [lat, lng] = (v || "").split(",").map(Number);
	if (Number.isFinite(lat) && Number.isFinite(lng)) sendLocation(lat, lng);
}
$("loc").onclick = (e) => {
	if (busy) return;
	if (e.shiftKey || !navigator.geolocation) return askCoords();
	navigator.geolocation.getCurrentPosition((p) => sendLocation(p.coords.latitude, p.coords.longitude), askCoords, { timeout: 8000 });
};
$("model").onchange = () => localStorage.setItem(KEY + ":model", $("model").value.trim());

fetch("/dev/config").then((r) => r.json()).then((c) => {
	$("status").textContent = c.llm
		? "modelo padrão: " + c.model
		: "sem OPENROUTER_API_KEY no .dev.vars: o agente só faz eco";
	if (!$("model").placeholder.includes(c.model)) $("model").placeholder = c.model;
});
render();
</script>
</body>
</html>`;
