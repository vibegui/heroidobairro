// The ui://heroidobairro/admin page (MCP App). One HTML string, no build, no external JS.
// Hand-rolled MCP Apps bridge (postMessage JSON-RPC to the host) instead of bundling @modelcontextprotocol/ext-apps.
export const ADMIN_HTML = /* html */ `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Herói do Bairro · admin</title>
<style>
:root{--bg:#fffdf7;--panel:#fff;--ink:#16140f;--muted:#6b665a;--line:#ece6d6;--soft:#f6f1e3;--accent:#1b3bff;--accent-ink:#fff;--yellow:#ffc116;--ok:#1a7948;--warn:#b7791f;--bad:#d40f0f;--out:#1b3bff;--out-ink:#fff;
  color-scheme:light;font:14px/1.45 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
@media (prefers-color-scheme:dark){:root{--bg:#121110;--panel:#1b1a18;--ink:#f3efe4;--muted:#a19b8c;--line:#2e2c27;--soft:#24221e;--accent:#6f86ff;--out:#2d47e0;--ok:#4cc38a;--warn:#e0a84a;--bad:#ff6b6b;color-scheme:dark}}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink)}
button,input,textarea{font:inherit;color:inherit}
header{display:flex;align-items:center;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line);flex-wrap:wrap}
h1{font-size:15px;margin:0;font-weight:700;letter-spacing:-.01em;display:flex;align-items:center;gap:8px}
h1 i{width:10px;height:10px;border-radius:3px;background:var(--yellow);box-shadow:4px 4px 0 var(--accent)}
nav{display:flex;gap:4px;background:var(--soft);padding:3px;border-radius:10px;margin-left:auto}
nav button{border:0;background:none;padding:6px 12px;border-radius:8px;cursor:pointer;color:var(--muted);font-weight:500}
nav button[aria-selected=true]{background:var(--panel);color:var(--ink);box-shadow:0 1px 2px #0002}
.icon{border:1px solid var(--line);background:var(--panel);border-radius:8px;padding:6px 10px;cursor:pointer}
main{padding:16px}
section[hidden]{display:none!important}
.muted{color:var(--muted)}
.err{color:var(--bad);margin:8px 0}
.empty{padding:24px;text-align:center;color:var(--muted)}
/* Conversas */
#conv{display:grid;grid-template-columns:minmax(220px,1fr) 2fr;height:560px;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--panel)}
#list{border-right:1px solid var(--line);overflow:auto}
#list button{display:block;width:100%;text-align:left;padding:10px 14px;border:0;border-bottom:1px solid var(--line);background:none;cursor:pointer}
#list button:hover{background:var(--soft)}
#list button.on{background:var(--soft);box-shadow:inset 3px 0 0 var(--accent)}
.row1{display:flex;justify-content:space-between;gap:8px;font-weight:600}
.row1 span{font-weight:400;font-size:12px;color:var(--muted);flex:none}
.preview{font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#thread{display:flex;flex-direction:column;min-height:0;min-width:0}
#thead{display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid var(--line);min-height:44px}
#back{display:none}
#msgs{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:6px;background:var(--bg)}
.m{max-width:78%;padding:7px 11px;border-radius:14px 14px 14px 4px;background:var(--panel);border:1px solid var(--line);white-space:pre-wrap;overflow-wrap:anywhere}
.m.out{align-self:flex-end;background:var(--out);color:var(--out-ink);border-color:transparent;border-radius:14px 14px 4px 14px}
.m time{display:block;font-size:11px;opacity:.65;margin-top:2px;text-align:right}
form{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line)}
textarea{flex:1;resize:none;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);height:40px}
.primary{border:0;background:var(--accent);color:var(--accent-ink);border-radius:10px;padding:0 16px;font-weight:600;cursor:pointer}
.primary:disabled{opacity:.5}
@media (max-width:640px){
  #conv{grid-template-columns:1fr;height:calc(100vh - 120px);min-height:460px}
  #conv.open #list{display:none}#conv:not(.open) #thread{display:none}
  #back{display:inline-block}
}
/* Pagamentos / Status */
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:16px}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.kpi b{display:block;font-size:22px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.kpi span{font-size:12px;color:var(--muted)}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:18px 0 8px;font-weight:600}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.item{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--line)}
.item:last-child{border-bottom:0}
.item .grow{flex:1;min-width:0}
.item .grow div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.num{font-variant-numeric:tabular-nums;font-weight:600;white-space:nowrap}
.pill{font-size:11px;font-weight:600;padding:2px 8px;border-radius:99px;background:var(--soft);color:var(--muted);white-space:nowrap}
.pill.PAID,.pill.ACTIVE,.pill.ok{background:color-mix(in srgb,var(--ok) 15%,transparent);color:var(--ok)}
.pill.PENDING,.pill.warn{background:color-mix(in srgb,var(--warn) 18%,transparent);color:var(--warn)}
.pill.bad,.pill.EXPIRED,.pill.CANCELLED,.pill.REFUNDED{background:color-mix(in srgb,var(--bad) 14%,transparent);color:var(--bad)}
/* time-series charts with a range toggle */
.range{display:flex;gap:4px;margin-bottom:10px}
.range button{font:inherit;font-size:12px;font-weight:600;padding:4px 10px;border-radius:99px;border:1px solid var(--line);background:var(--panel);color:var(--muted);cursor:pointer}
.range button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#fff}
.charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-bottom:14px}
#status .charts{grid-template-columns:repeat(auto-fill,minmax(min(100%,520px),1fr))} /* two side by side when there is room, one per row when tight */
.chart{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px 14px}
.chart .top{display:flex;justify-content:space-between;align-items:baseline;font-size:12px;color:var(--muted)}
.chart .top b{font-size:18px;color:var(--ink);font-variant-numeric:tabular-nums}
.legend{display:flex;gap:10px;font-size:11px;color:var(--muted)}.legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px}
.cols{display:flex;align-items:flex-end;gap:2px;height:90px;margin-top:8px;border-bottom:1px solid var(--line)}
.cols>div{flex:1;display:flex;flex-direction:column-reverse;height:100%;min-width:0}
.cols>div:hover{background:var(--soft)}
.cols i{display:block;width:100%;border-radius:2px 2px 0 0}
.axis{display:flex;justify-content:space-between;font-size:10px;color:var(--muted);margin-top:3px}
.phone{font-size:12px;color:var(--muted);font-weight:400}
a.item{color:inherit;text-decoration:none}
button.item{width:100%;border:0;border-bottom:1px solid var(--line);background:none;text-align:left;cursor:pointer}
a.item:hover,button.item:hover{background:var(--soft)}
.chips{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
.stat{text-align:right;min-width:58px}.stat span{display:block;font-size:11px;color:var(--muted);font-weight:400}
@media (max-width:640px){a.item,button.item{flex-wrap:wrap}a.item .grow,button.item .grow{flex-basis:100%}.chips{justify-content:flex-start}nav{overflow-x:auto;max-width:100%}nav button{flex:none}}
/* Funil */
.drop{display:flex;gap:10px;align-items:center;padding:12px 14px;border-radius:14px;margin-bottom:14px;font-weight:600;background:color-mix(in srgb,var(--bad) 10%,var(--panel));border:1px solid color-mix(in srgb,var(--bad) 35%,transparent)}
.drop b{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--bad);color:#fff;font-size:15px}
.drop.ok{background:color-mix(in srgb,var(--ok) 10%,var(--panel));border-color:color-mix(in srgb,var(--ok) 35%,transparent)}.drop.ok b{background:var(--ok)}
.fn{padding:10px 14px}
.fn-charts{grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}
.fn-row{display:grid;grid-template-columns:minmax(140px,1fr) 2.6fr 110px;align-items:center;gap:12px;padding:3px 0;border-radius:10px}
.fn-row.hot .fn-label{color:var(--bad);font-weight:600}
.fn-label{font-size:13px;line-height:1.25}
.fn-track{display:flex;justify-content:center}
.fn-bar{height:30px;border-radius:8px;transition:width .4s ease}
.fn-n{text-align:right;font-size:20px;letter-spacing:-.02em}.fn-n span{display:block;white-space:normal;font-size:11px;color:var(--muted);font-weight:400;letter-spacing:0}
.fn-gap{display:grid;grid-template-columns:minmax(140px,1fr) 2.6fr 110px;gap:12px;font-size:11px;color:var(--muted);line-height:1}
.fn-gap span{grid-column:2;text-align:center;padding:2px 0}
.fn-gap.bad span{color:var(--bad);font-weight:700}
.fn-gap.bad span::before{content:"";display:block;margin:0 auto 2px;width:2px;height:8px;background:var(--bad)}
@media (max-width:640px){.fn-row,.fn-gap{grid-template-columns:1fr 64px}.fn-label{grid-column:1/-1}.fn-track{grid-column:1}.fn-gap span{grid-column:1}}
.dot{width:8px;height:8px;border-radius:50%;background:var(--muted);flex:none}
.dot.ok{background:var(--ok)}.dot.warn{background:var(--warn)}.dot.bad{background:var(--bad)}
</style></head><body>
<header>
  <h1><i></i>Herói do Bairro</h1>
  <nav role="tablist">
    <button role="tab" data-tab="conversas" aria-selected="true">Conversas</button>
    <button role="tab" data-tab="funil" aria-selected="false">Funil</button>
    <button role="tab" data-tab="sites" aria-selected="false">Sites</button>
    <button role="tab" data-tab="herois" aria-selected="false">Heróis</button>
    <button role="tab" data-tab="pagamentos" aria-selected="false">Pagamentos</button>
    <button role="tab" data-tab="status" aria-selected="false">Status</button>
  </nav>
  <button class="icon" id="refresh" title="Atualizar" aria-label="Atualizar">↻</button>
</header>
<main>
  <div class="err" id="err" role="alert"></div>
  <section id="conversas">
    <div id="convCharts"></div>
    <div id="conv">
      <div id="list"><div class="empty">Carregando…</div></div>
      <div id="thread">
        <div id="thead"><button class="icon" id="back" aria-label="Voltar">←</button><b id="who" class="muted">Selecione uma conversa</b></div>
        <div id="msgs"></div>
        <form id="f" hidden><textarea id="t" placeholder="Responder (janela de 24h)" aria-label="Mensagem"></textarea><button class="primary" id="send">Enviar</button></form>
      </div>
    </div>
  </section>
  <section id="funil" hidden><div class="empty">Carregando…</div></section>
  <section id="sites" hidden><div class="empty">Carregando…</div></section>
  <section id="herois" hidden><div class="empty">Carregando…</div></section>
  <section id="pagamentos" hidden><div class="empty">Carregando…</div></section>
  <section id="status" hidden><div class="empty">Carregando…</div></section>
</main>
<script>
let seq = 0, current = null, tab = "conversas", host = {};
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
  if (r.isError) throw new Error(r.structuredContent?.error ?? r.content?.[0]?.text ?? "tool error");
  return r.structuredContent;
}
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const h = (tag, cls, ...kids) => { const n = el(tag, cls); n.append(...kids.filter((k) => k != null)); return n; };
const brl = (cents) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((cents || 0) / 100);
const when = (t) => { if (!t) return ""; const d = new Date(t), s = (Date.now() - d) / 1000;
  return s < 60 ? "agora" : s < 3600 ? Math.floor(s / 60) + " min" : s < 86400 ? Math.floor(s / 3600) + " h" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }); };
const fail = (err) => ($("err").textContent = err.message || String(err));
const empty = (text) => el("div", "empty", text);
const RANGES = ["30m", "1h", "1d", "7d", "30d"], COLORS = ["var(--accent)", "var(--warn)", "var(--ok)", "var(--bad)", "#8b5cf6", "#0ea5e9", "var(--muted)"];
let range = "1d";
const tick = (t, step) => { const d = new Date(t); return (step ? step >= 86400000 : range === "7d" || range === "30d") ? d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
/** Bar chart over time: one or more {name, series} stacked per bucket, total on top. */
function chart(label, lines, fmt = String) {
  lines = (Array.isArray(lines) ? lines : [{ series: lines }]).filter((l) => l.series);
  const s0 = lines[0]?.series; if (!s0) return h("div", "chart", h("div", "top", el("span", "", label), el("b", "", "—")));
  const sums = s0.buckets.map((_, i) => lines.reduce((n, l) => n + (l.series.buckets[i] || 0), 0));
  const max = Math.max(...sums) || 1; // costs are fractions of a dollar
  const cols = s0.buckets.map((_, i) => {
    const c = h("div", "", ...lines.map((l, j) => { const b = el("i"); b.style.height = ((l.series.buckets[i] || 0) / max) * 100 + "%"; b.style.background = COLORS[j]; return b; }));
    c.title = tick(s0.start + i * s0.step, s0.step) + " · " + lines.map((l) => (l.name ? l.name + " " : "") + fmt(l.series.buckets[i] || 0)).join(" · ");
    return c;
  });
  const legend = lines.length > 1 ? h("div", "legend", ...lines.map((l, j) => { const i = el("i"); i.style.background = COLORS[j]; return h("span", "", i, l.name + " " + fmt(l.series.total)); })) : null;
  return h("div", "chart", h("div", "top", el("span", "", label), el("b", "", fmt(sums.reduce((a, b) => a + b, 0)))), legend, h("div", "cols", ...cols),
    h("div", "axis", el("span", "", tick(s0.start, s0.step)), el("span", "", tick(s0.start + Math.floor(s0.buckets.length / 2) * s0.step, s0.step)), el("span", "", s0.step >= 86400000 ? "hoje" : "agora")));
}
function rangeToggle() {
  return h("div", "range", ...RANGES.map((r) => { const b = el("button", "", r); b.setAttribute("aria-pressed", String(r === range)); b.onclick = () => { range = r; loaded.clear(); show(tab, true); }; return b; }));
}
const charts = (...cs) => h("div", "", rangeToggle(), h("div", "charts", ...cs));

// Conversas
async function loadList() {
  const { conversations, activity } = await tool("list_conversations", { range });
  $("convCharts").replaceChildren(charts(chart("Mensagens", [{ name: "recebidas", series: activity?.inbound }, { name: "enviadas", series: activity?.outbound }])));
  $("list").replaceChildren(...(conversations.length ? conversations.map((c) => {
    const b = h("button", c.contact === current ? "on" : "", h("div", "row1", c.name || c.contact, el("span", "", when(c.last_at))), c.name ? el("div", "phone", c.contact) : null, el("div", "preview", c.last_text ?? ""));
    b.onclick = () => open(c.contact, c.name).catch(fail);
    return b;
  }) : [empty("Nenhuma conversa ainda")]));
}
async function open(contact, name) {
  current = contact; $("err").textContent = ""; $("f").hidden = false; $("conv").classList.add("open");
  $("who").textContent = name ? name + " · " + contact : contact; $("who").className = "";
  const { messages } = await tool("get_conversation", { contact });
  $("msgs").replaceChildren(...messages.map((m) => h("div", "m " + m.direction, m.text, el("time", "", new Date(m.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })))));
  $("msgs").scrollTop = 1e9;
  loadList().catch(fail);
}
$("back").onclick = () => $("conv").classList.remove("open");
$("t").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("f").requestSubmit(); } };
$("f").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("t").value.trim(); if (!text || !current) return;
  $("send").disabled = true;
  try { await tool("send_message", { contact: current, text }); $("t").value = ""; await open(current, null); }
  catch (err) { fail(err); } finally { $("send").disabled = false; }
};

/** +5521987656556 → +55 21 9****-6556 */
const mask = (p) => { const d = String(p || "").replace(/\\D/g, "");
  if (d.startsWith("55") && d.length >= 12) return "+55 " + d.slice(2, 4) + " " + d[4] + "****-" + d.slice(-4);
  return d.length > 8 ? "+" + d.slice(0, -8) + "****" + d.slice(-4) : p || ""; };
const kpi = (v, label) => h("div", "kpi", el("b", "", String(v)), el("span", "", label));
const STATUS = { site_pronto: "site pronto", abordado: "abordado", objecao: "objeção", fechado: "fechado", perdido: "perdido" };
const PILL = { fechado: "ok", objecao: "warn", perdido: "bad" };

// Funil
let period = "7d";
const pct = (x) => { const v = x * 100; return (v === 0 || v >= 10 ? Math.round(v) : v.toFixed(1).replace(".", ",")) + "%"; };
/** Bars centred and scaled to the top stage (the funnel shape), % of the previous one in the gap, the biggest drop in red. */
function funnelRows(st, drop) {
  const top = st[0]?.n || 0, rows = [];
  st.forEach((s, i) => {
    if (i > 0) {
      const prev = st[i - 1].n, bad = drop && drop.to === i;
      rows.push(h("div", "fn-gap" + (bad ? " bad" : ""), el("span", "", prev ? "↓ " + pct(s.n / prev) + " seguiram" + (bad ? " · perdeu " + (prev - s.n) : "") : "↓ —")));
    }
    const bar = el("div", "fn-bar");
    bar.style.width = (top && s.n ? Math.max((s.n / top) * 100, 3) : 1) + "%";
    bar.style.background = i === st.length - 1 && st.length > 2 ? "var(--ok)" : "color-mix(in oklch, var(--accent) " + Math.round(100 - (i / Math.max(st.length - 1, 1)) * 75) + "%, var(--yellow))";
    bar.title = s.label + ": " + s.n;
    rows.push(h("div", "fn-row" + (drop && drop.to === i ? " hot" : ""), el("div", "fn-label", s.label), h("div", "fn-track", bar), h("div", "fn-n num", String(s.n), el("span", "", (top ? pct(s.n / top) + " do topo" : "") + (s.did > s.n ? " · " + s.did + " no período" : "")))));
  });
  return h("div", "card fn", ...rows);
}
async function loadFunnel() {
  const f = await tool("funnel", { period });
  const st = f.stages, top = st[0].n, closed = st[st.length - 1].n, site = st.find((s) => s.key === "site").n;
  const toggle = h("div", "range", ...["24h", "7d", "30d", "tudo"].map((p) => { const b = el("button", "", p); b.setAttribute("aria-pressed", String(p === period)); b.onclick = () => { period = p; show("funil", true); }; return b; }));
  const series = (s) => ({ start: f.chart.start, step: f.chart.step, buckets: s, total: s.reduce((a, b) => a + b, 0) });
  const L = f.landing, sv = f.side.siteViews, pv = f.side.proposalViews, cb = f.side.creditsBought;
  $("funil").replaceChildren(...[
    toggle,
    h("div", "kpis", kpi(top, "pessoas começaram"), kpi(site, "receberam o site"), kpi(closed, "fecharam"), kpi(top ? pct(closed / top) : "—", "da 1ª mensagem à venda")),
    f.drop ? h("div", "drop", el("b", "", "!"), el("span", "", f.drop.text)) : top ? h("div", "drop ok", el("b", "", "✓"), el("span", "", "Ninguém ficou pelo caminho nesse período.")) : null,
    el("h2", "", "Landing (sessões)"),
    L.views || L.clicks ? funnelRows([{ label: "visitaram a landing", n: L.views }, { label: "clicaram no WhatsApp", n: L.clicks }], null)
      : h("div", "card", empty("A landing ainda não mediu nada nesse período (o beacon /e entra no próximo deploy).")),
    el("h2", "", "WhatsApp (pessoas que começaram no período)"),
    top ? funnelRows(st, f.drop) : h("div", "card", empty("Ninguém começou no período.")),
    el("h2", "", "Por " + (f.chart.step >= 86400000 ? "dia" : "hora")),
    h("div", "charts fn-charts", chart("Começaram", series(f.chart.series.started)), chart("Receberam o site", series(f.chart.series.site)), chart("Pediram o kit", series(f.chart.series.kit)), chart("Fecharam", series(f.chart.series.closed))),
    el("h2", "", "Também no período"),
    h("div", "kpis", kpi(f.side.lost, "negócios perdidos"), kpi(cb.payments ? brl(cb.cents) : "—", cb.payments + " compra" + (cb.payments === 1 ? "" : "s") + " de créditos"),
      kpi(sv.views, "visitas aos sites (" + sv.slugs + " sites)"), kpi(pv.views, "aberturas de proposta (" + pv.slugs + ")")),
    el("p", "muted", "Cada pessoa conta em todas as etapas até a mais longe que chegou. “no período”: quem fez a etapa no período, mesmo tendo começado antes. Etapas do WhatsApp vêm dos eventos e, pro histórico, das mensagens, créditos e negócios. Robôs e tráfego de teste (utm_source=test) ficam de fora."),
  ].filter(Boolean));
}

// Sites
/** Link out: the host's ui/open-link when it offers it (the iframe may not open tabs), else a plain target=_blank. */
function link(url, ...kids) {
  const a = h("a", "item", ...kids); a.href = url; a.target = "_blank"; a.rel = "noopener";
  if (host?.hostCapabilities?.openLinks) a.onclick = (e) => { e.preventDefault(); rpc("ui/open-link", { url }).then((r) => r?.isError && open_(url)).catch(() => open_(url)); };
  return a;
}
const open_ = (url) => window.open(url, "_blank", "noopener");
async function loadSites() {
  const { sites, activity } = await tool("list_sites", { range });
  const official = sites.filter((s) => !s.preview).length;
  $("sites").replaceChildren(
    charts(chart("Sites gerados", activity?.sites)),
    h("div", "kpis", kpi(sites.length, "sites"), kpi(sites.length - official, "prévias"), kpi(official, "oficiais"), kpi(sites.reduce((n, s) => n + s.credits, 0), "créditos gastos")),
    h("div", "card", ...(sites.length ? sites.map((s) => link(s.url,
      h("div", "grow", el("div", "", s.name), el("div", "muted", [s.category, s.contact ? (s.hero ? s.hero + " · " : "") + mask(s.contact) : "via MCP", s.slug + "." + "heroidobairro.com.br"].filter(Boolean).join(" · "))),
      s.deal ? el("span", "pill " + (PILL[s.deal] || ""), STATUS[s.deal] || s.deal) : null,
      el("span", "pill " + (s.preview ? "warn" : "ok"), s.preview ? "prévia" : "oficial"),
      h("div", "stat num", String(s.credits), el("span", "", "crédito" + (s.credits === 1 ? "" : "s"))),
      h("div", "stat num", when(s.at), el("span", "", new Date(s.at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }))),
    )) : [empty("Nenhum site gerado ainda")])),
  );
}

// Heróis
async function loadHeroes() {
  const { heroes, kpis, activity } = await tool("list_heroes", { range });
  $("herois").replaceChildren(
    charts(chart("Vendas fechadas", activity?.sales), chart("R$ fechado", activity?.revenue, (v) => brl(v * 100))),
    h("div", "kpis", kpi(kpis.heroes, "heróis ativos no período"), kpi(kpis.sites, "sites no período"), kpi(kpis.closed, "vendas fechadas"), kpi(brl(kpis.revenue * 100), "R$ fechado")),
    h("div", "card", ...(heroes.length ? heroes.map((x) => {
      const b = h("button", "item",
        h("div", "grow", h("div", "", x.name || mask(x.contact), x.name ? el("span", "phone", "  " + mask(x.contact)) : null),
          el("div", "muted", "desde " + when(x.first_at) + " · última msg " + when(x.last_at) + (x.last_text ? " · " + x.last_text : ""))),
        h("div", "chips", ...Object.entries(x.deals).filter(([, n]) => n).map(([k, n]) => el("span", "pill " + (PILL[k] || ""), n + " " + STATUS[k]))),
        h("div", "stat num", String(x.balance), el("span", "", "saldo")),
        h("div", "stat num", String(x.sites), el("span", "", "sites")),
        h("div", "stat num", brl(x.closed * 100), el("span", "", "fechado")),
        h("div", "stat num", when(x.activity_at), el("span", "", "atividade")));
      b.onclick = () => { show("conversas"); open(x.contact, x.name).catch(fail); };
      return b;
    }) : [empty("Nenhum herói ainda")])),
  );
}

// Pagamentos
async function loadPayments() {
  const { products, payments, totals, activity } = await tool("payments_overview", { range });
  $("pagamentos").replaceChildren(
    charts(chart("Pagamentos de créditos (pagos)", activity?.count), chart("Receita", activity?.revenue, brl)),
    h("div", "kpis", kpi(brl(totals.paidAmount), "recebido"), kpi(totals.paid, "pagos"), kpi(totals.pending, "pendentes"), kpi(products.length, "produtos")),
    el("h2", "", "Produtos"),
    h("div", "card", ...(products.length ? products.map((p) => h("div", "item", h("div", "grow", el("div", "", p.name)), p.devMode ? el("span", "pill warn", "dev") : null, el("span", "pill " + p.status, p.status), el("span", "num", brl(p.price)))) : [empty("Nenhum produto")])),
    el("h2", "", "Pagamentos recentes"),
    h("div", "card", ...(payments.length ? payments.map((p) => h("div", "item",
      h("div", "grow", el("div", "", p.customer || p.id), el("div", "muted", (p.kind === "pix" ? "PIX" : "Checkout") + " · " + (p.createdAt ? new Date(p.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : ""))),
      el("span", "pill " + p.status, p.status), el("span", "num", brl(p.amount)))) : [empty("Nenhum pagamento ainda")])),
  );
}

// Status
async function loadStatus() {
  const s = await tool("status", { range });
  const row = (state, label, detail) => h("div", "item", el("span", "dot " + state), h("div", "grow", el("div", "", label), detail ? el("div", "muted", detail) : null));
  const hooks = s.webhooks.error ? [row("bad", "Webhook", s.webhooks.error)] : s.webhooks.length ? s.webhooks.map((w) => row(w.status === "active" ? "ok" : "warn", "Webhook · " + w.status, w.url)) : [row("bad", "Webhook", "nenhum endpoint cadastrado")];
  const usd = (n) => n == null ? "sem limite" : "US$ " + Number(n).toFixed(2);
  const or = s.openrouterUsage;
  const c = s.costs || {}, rate = c.usdBrl || 5.4, money = (v) => "US$ " + (v < 0.01 && v > 0 ? v.toFixed(4) : v.toFixed(2));
  const num = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const cf = c.cloudflare, ty = c.tyxter;
  const costRows = (c.byService || []).flatMap((sv) => sv.ops.map((o) => h("div", "item", h("div", "grow", el("div", "", sv.service + " · " + o.op)), el("span", "muted", num(o.units)), el("span", "num", money(o.costUsd)))));
  $("status").replaceChildren(
    c.error ? h("div", "card", row("bad", "Custos", c.error)) : h("div", "kpis",
      kpi(money(c.totalUsd || 0), "custo no período"),
      kpi(brl(Math.round((c.totalUsd || 0) * rate * 100)), "em R$ (US$ 1 = R$ " + rate + ")"),
      kpi(ty && !ty.error ? brl(Math.round(ty.balanceBrl * 100)) : "—", "saldo Tyxter"),
      kpi(c.openrouter && !c.openrouter.error ? money(c.openrouter.balanceUsd) : "—", "saldo OpenRouter"),
      kpi(c.firecrawl && !c.firecrawl.error ? num(c.firecrawl.remaining) + " créditos" : "—", "saldo Firecrawl"),
      kpi(c.apify && !c.apify.error ? money(c.apify.limitUsd - c.apify.usedUsd) : "—", c.apify && !c.apify.error ? "saldo Apify · usou " + money(c.apify.usedUsd) + " no mês" : "saldo Apify"),
      kpi(cf && !cf.error ? num(cf.workers.requests) : "—", "requests Worker")),
    charts(
      ...(c.byService || []).map((sv) => chart(sv.service + " · custo (US$)" + (sv.service === "cloudflare" ? "" : " · " + num(sv.units) + " unidades"), sv.ops.map((o) => ({ name: o.op + " (" + num(o.units) + ")", series: o.series })), money)),
      ...(cf && !cf.error ? cf.charts || [] : []).map((ch) => chart("Cloudflare · " + ch.name + (ch.unit ? " (" + ch.unit + ")" : ""), ch.lines, num)),
      chart("Sites gerados", s.activity?.sites), chart("Créditos gastos", s.activity?.creditsSpent)),
    el("h2", "", "Custo por serviço"),
    h("div", "card", h("div", "item muted", h("div", "grow", "serviço · operação"), el("span", "", "unidades"), el("span", "num", "custo")), ...(costRows.length ? costRows : [empty("Nenhum custo registrado no período")]),
      cf?.error ? row("warn", "cloudflare", cf.error) : null,
      cf && !cf.error ? row(cf.bandwidth?.error ? "warn" : "ok", "cloudflare · banda (zona)", cf.bandwidth?.error ? cf.bandwidth.error : num(cf.bandwidth.requests) + " requests · " + num(cf.bandwidth.bytes / 1e6) + " MB (egress grátis)") : null,
      ty?.error ? row("warn", "tyxter · saldo", ty.error) : null,
      c.openrouter?.error ? row("warn", "openrouter · saldo", c.openrouter.error) : null,
      cf?.queue?.error ? row("warn", "cloudflare · queue", cf.queue.error) : null),
    el("p", "muted", "OpenRouter é o custo real (usage.cost); Google Places, Apify, Tyxter e AbacatePay são estimados pelo preço de lista por chamada; Cloudflare vem do GraphQL Analytics a preço marginal do Workers Paid (sem franquia nem os US$ 5/mês)."),
    h("div", "kpis",
      h("div", "kpi", el("b", "", or && !or.error ? usd(or.usage) : "—"), el("span", "", "OpenRouter usado")),
      h("div", "kpi", el("b", "", or && !or.error ? usd(or.limit) : "—"), el("span", "", "limite")),
      h("div", "kpi", el("b", "", or && !or.error ? usd(or.limit_remaining) : "—"), el("span", "", "restante")),
      h("div", "kpi", el("b", "", String(s.credits?.outstanding ?? 0)), el("span", "", "créditos em aberto"))),
    el("h2", "", "WhatsApp (Tyxter)"),
    h("div", "card",
      s.number.error ? row("bad", "Número", s.number.error) : s.number.phone ? row("ok", "Número ativo · " + s.number.phone, s.number.id) : row("bad", "Número", "nenhum número ativo"),
      ...hooks),
    el("h2", "", "Chaves e serviços"),
    h("div", "card",
      row(s.openrouter ? (or?.error ? "bad" : "ok") : "warn", "OpenRouter", s.openrouter ? (or?.error ? or.error : "chave configurada") : "sem chave: o agente só ecoa"),
      row(s.abacatepay ? "ok" : "warn", "AbacatePay", s.abacatepay ? "chave configurada" : "sem chave"),
      s.sites == null ? row("", "Sites", "sem binding SITES (R2)") : row("ok", "Sites gerados · " + s.sites, null)),
  );
}

const loaders = { conversas: loadList, funil: loadFunnel, sites: loadSites, herois: loadHeroes, pagamentos: loadPayments, status: loadStatus };
const loaded = new Set();
function show(name, force) {
  tab = name; $("err").textContent = "";
  for (const b of document.querySelectorAll("nav button")) b.setAttribute("aria-selected", String(b.dataset.tab === name));
  for (const k in loaders) $(k).hidden = k !== name;
  if (force || !loaded.has(name)) { loaded.add(name); (name === "conversas" && current && force ? open(current, null) : loaders[name]()).catch(fail); }
}
for (const b of document.querySelectorAll("nav button")) b.onclick = () => show(b.dataset.tab);
$("refresh").onclick = () => show(tab, true);

(async () => {
  host = await rpc("ui/initialize", { appInfo: { name: "heroidobairro-admin", version: "1.0.0" }, appCapabilities: {}, protocolVersion: "2026-01-26" });
  post({ method: "ui/notifications/initialized", params: {} });
  new ResizeObserver(() => post({ method: "ui/notifications/size-changed", params: { height: Math.max(640, document.documentElement.scrollHeight) } })).observe(document.body);
  show("conversas");
})().catch(fail);
</script></body></html>`;
