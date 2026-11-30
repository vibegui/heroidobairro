// json-render spec → HTML, server side. Same shape as Vercel Labs' json-render (and deco.chat room cards):
// { root, elements: { id: { type, props, children } } }. The page is built as data (hero.ts), so the same spec
// can later be rendered by deco.chat or the admin app. We don't use the npm package: it renders with React on
// the client, and these pages are plain server-rendered HTML with no client JS. The catalog is the switch below.

export interface Element {
	type: keyof typeof CATALOG;
	props?: Record<string, any>;
	children?: string[];
}
export interface Spec {
	root: string;
	elements: Record<string, Element>;
}

export const esc = (s: unknown) =>
	String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** Only http(s) and same-origin paths reach an href/src. */
const url = (u: unknown) => (typeof u === "string" && /^(https?:\/\/|\/)/.test(u) ? esc(u) : "#");

type Render = (p: Record<string, any>, kids: string) => string;

const CATALOG = {
	Stack: (_p, kids) => `<div class="stack">${kids}</div>`,
	Header: (p) => `<header class="hd"><div><small>${esc(p.kicker)}</small><h1>${esc(p.title)}</h1></div>${p.badge ? `<span class="badge">${esc(p.badge)}</span>` : ""}</header>`,
	Section: (p, kids) => `<section><h2>${esc(p.title)}</h2>${p.subtitle ? `<p class="muted">${esc(p.subtitle)}</p>` : ""}${kids}</section>`,
	Grid: (_p, kids) => `<div class="grid">${kids}</div>`,
	Stat: (p) => `<div class="stat"><b>${esc(p.value)}</b><span>${esc(p.label)}</span></div>`,
	Text: (p) => `<p class="${p.muted ? "muted" : ""}">${esc(p.text)}${p.href ? ` <a href="${url(p.href)}">${esc(p.link ?? p.href)}</a>` : ""}</p>`,
	SiteCard: (p) =>
		`<article class="site"><a href="${url(p.href)}" target="_blank" rel="noopener"><img src="${url(p.image)}" alt="" loading="lazy" width="1200" height="630"></a><div class="body"><div class="row"><h3>${esc(p.title)}</h3><span class="pill ${esc(p.status)}">${esc(p.statusLabel)}</span></div><p class="muted">${esc([p.kind, p.date].filter(Boolean).join(" · "))}</p><div class="row"><a href="${url(p.href)}" target="_blank" rel="noopener">${esc(p.cta || "Abrir site")} →</a><b>${esc(p.price)}</b></div></div></article>`,
	LinkList: (p) =>
		`<ul class="links">${(p.items as { label: string; href: string; meta?: string }[]).map((i) => `<li><a href="${url(i.href)}" target="_blank" rel="noopener">${esc(i.label)}</a><span class="muted">${esc(i.meta)}</span></li>`).join("")}</ul>`,
	Table: (p) =>
		`<table><thead><tr>${(p.columns as string[]).map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${(p.rows as unknown[][]).map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
	BarChart: (p) => barChart(p.bars, p.title),
	Funnel: (p) => funnel(p.bars),
} satisfies Record<string, Render>;

export function render(spec: Spec): string {
	const seen = new Set<string>();
	const node = (id: string): string => {
		const el = spec.elements[id];
		if (!el || seen.has(id)) return ""; // missing or a cycle
		seen.add(id);
		const fn = CATALOG[el.type] as Render | undefined;
		return fn ? fn(el.props ?? {}, (el.children ?? []).map(node).join("")) : "";
	};
	return node(spec.root);
}

/** Vertical bars, inline SVG. */
function barChart(bars: { label: string; value: number }[], title = ""): string {
	const W = 340, H = 120, max = Math.max(1, ...bars.map((b) => b.value)), bw = W / Math.max(1, bars.length);
	const cols = bars
		.map((b, i) => {
			const h = Math.round((b.value / max) * (H - 18));
			const x = i * bw + 2;
			return `<rect x="${x}" y="${H - h}" width="${bw - 4}" height="${h}" rx="3"><title>${esc(b.label)}: ${b.value}</title></rect>${b.value ? `<text x="${x + (bw - 4) / 2}" y="${H - h - 4}" text-anchor="middle">${b.value}</text>` : ""}`;
		})
		.join("");
	const first = bars[0]?.label ?? "", last = bars.at(-1)?.label ?? "";
	return `<figure class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${cols}</svg><figcaption><span>${esc(first)}</span><span>${esc(last)}</span></figcaption></figure>`;
}

/** Horizontal bars, widest = first. */
function funnel(bars: { label: string; value: number }[]): string {
	const max = Math.max(1, ...bars.map((b) => b.value));
	return `<div class="funnel">${bars.map((b) => `<div><span>${esc(b.label)}</span><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width="${Math.max(1, (b.value / max) * 100)}" height="10" rx="2"/></svg><b>${b.value}</b></div>`).join("")}</div>`;
}
