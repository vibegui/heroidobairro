// /lab/componentes: the section library on real-looking examples. Renders with the same renderPage
// as the published sites (no copies of the components). Admin only: the MCP auth (deco.chat JWT or
// ?token=MCP_AUTH_TOKEN), or a local `bun run dev` with DEV_CHAT=1. Always noindex.
import { Hono } from "hono";
import { mcpAuthorized } from "../auth.ts";
import type { Env } from "../db.ts";
import { FIXTURES, type FixtureName } from "./fixtures.ts";
import { type Page, renderPage } from "./render.ts";
import { THEMES, type ThemeName } from "./themes.ts";

export const VARIANTS: Record<string, string[]> = {
	Header: ["simple", "centered", "bar"],
	Hero: ["photo", "split", "card", "centered", "minimal"],
	Services: ["cards", "list", "icons", "menu"],
	About: ["split", "centered", "highlights"],
	Gallery: ["mosaic", "grid", "strip"],
	Reviews: ["cards", "spotlight", "score"],
	LocationHours: ["map", "cards", "banner"],
	Cta: ["band", "card", "split"],
	Footer: ["dark", "light", "brand"],
};

export const lab = new Hono<{ Bindings: Env }>();

lab.use("*", async (c, next) => {
	const host = new URL(c.req.url).hostname;
	const local = c.env.DEV_CHAT === "1" && ["localhost", "127.0.0.1", "[::1]"].includes(host);
	if (!local && !(await mcpAuthorized(c.req.raw, c.env))) return c.text("unauthorized", 401);
	await next();
	c.res.headers.set("x-robots-tag", "noindex, nofollow");
});

const fixtureOf = (name?: string) => FIXTURES[(name && name in FIXTURES ? name : "brisa") as FixtureName];

/** A fixture page with a theme preset applied; `only` keeps one section type, `variant` overrides its layout. */
export function labPage(fixture?: string, theme?: string, only?: string, variant?: string): Page {
	const f = fixtureOf(fixture);
	const preset = THEMES[(theme && theme in THEMES ? theme : f.theme) as ThemeName];
	let sections = f.page.sections;
	if (only) {
		const type = `site/sections/${only}.tsx`;
		sections = sections.filter((s) => s.__resolveType === type).map((s) => (variant ? { ...s, variant } : s));
	}
	return { ...f.page, theme: preset.theme, sections };
}

// One rendered page (full, or one section in one variant): what the iframes load.
lab.get("/render", async (c) => {
	const q = c.req.query();
	return c.html(await renderPage(labPage(q.loja, q.tema, q.secao, q.variante)));
});

lab.get("/", (c) => {
	const token = c.req.query("token");
	return c.html(INDEX(token ? `&token=${encodeURIComponent(token)}` : ""));
});

const opts = (o: Record<string, { label: string }>) => Object.entries(o).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");

const INDEX = (tokenQs: string) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Componentes · Herói do Bairro</title>
<style>
:root{--ink:#16130f;--muted:#6e665c;--line:#e4ded4;--bg:#f6f3ee;--accent:#0e5a6f}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,sans-serif}
header{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;align-items:center;gap:12px 20px;padding:14px 24px;background:#fff;border-bottom:1px solid var(--line)}
h1{margin:0 auto 0 0;font-size:17px}
label{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:13px}
select{font:inherit;padding:6px 10px;border:1px solid var(--line);border-radius:6px;background:#fff;color:var(--ink)}
main{padding:24px}
.row{display:flex;gap:24px;align-items:flex-start;margin-bottom:32px}
.cap{margin:0 0 8px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.frame{background:#fff;border:1px solid var(--line);border-radius:8px;overflow:hidden}
iframe{display:block;border:0;width:100%}
.d{flex:1;min-width:0}.m{flex:none;width:392px}
.only-d .m,.only-m .d{display:none}
@media (max-width:900px){.row{flex-direction:column}.m{width:100%}}
</style>
</head>
<body>
<header>
<h1>Biblioteca de componentes</h1>
<label>Loja <select id="loja">${opts(FIXTURES)}</select></label>
<label>Tema <select id="tema"><option value="">da loja</option>${opts(THEMES)}</select></label>
<label>Ver <select id="secao"><option value="">página inteira</option>${Object.keys(VARIANTS).map((s) => `<option>${s}</option>`).join("")}</select></label>
<label>Tela <select id="tela"><option value="both">desktop + celular</option><option value="d">desktop</option><option value="m">celular</option></select></label>
</header>
<main id="out"></main>
<script>
const VARIANTS=${JSON.stringify(VARIANTS)};
const $=(id)=>document.getElementById(id);
const params=new URLSearchParams(location.search);
for(const k of ["loja","tema","secao","tela"]) if(params.get(k)!=null) $(k).value=params.get(k);
function src(variante){
  const q=new URLSearchParams({loja:$("loja").value,tema:$("tema").value,secao:$("secao").value});
  if(variante) q.set("variante",variante);
  return "/lab/componentes/render?"+q+${JSON.stringify(tokenQs)};
}
function frame(cls,url,h){return '<div class="'+cls+'"><div class="frame"><iframe loading="lazy" src="'+url+'" style="height:'+h+'px" onload="fit(this)"></iframe></div></div>'}
window.fit=(f)=>{try{const h=f.contentDocument.documentElement.scrollHeight;if(h)f.style.height=Math.min(h,9000)+"px"}catch(e){}};
function draw(){
  const secao=$("secao").value, tela=$("tela").value;
  const rows=secao?VARIANTS[secao].map((v)=>({cap:secao+" · "+v,url:src(v)})):[{cap:"página",url:src()}];
  $("out").className=tela==="both"?"":"only-"+tela;
  $("out").innerHTML=rows.map((r)=>'<p class="cap">'+r.cap+'</p><div class="row">'+frame("d",r.url,900)+frame("m",r.url,800)+'</div>').join("");
  const q=new URLSearchParams({loja:$("loja").value,tema:$("tema").value,secao,tela});
  history.replaceState(null,"","?"+q+${JSON.stringify(tokenQs)});
}
for(const id of ["loja","tema","secao","tela"]) $(id).onchange=draw;
draw();
</script>
</body>
</html>`;
