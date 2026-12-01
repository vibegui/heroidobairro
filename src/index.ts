import { type Context, Hono } from "hono";
import { mcpAuthorized } from "./auth.ts";
import { creditsCommand, grantPromo, notify, onPaymentPaid, reconcilePending } from "./credits.ts";
import { type Env, ensureSchema, firstDelivery, getConversation, rememberWaId, saveMessage, setName } from "./db.ts";
import { dev } from "./dev.ts";
import { chosenFor, sweepChoices, versionSlug } from "./choice.ts";
import { checkPendingDomains, hostSite } from "./domains.ts";
import { sendFollowups } from "./followup.ts";
import { fetchLocation, isLocation, locationText } from "./location.ts";
import { makeDeckFromDocument, savePhoto } from "./make.ts";
import { inboundMedia, mediaText } from "./media.ts";
import { hero } from "./hero.ts";
import { beacon, pageView } from "./funnel.ts";
import { handleMcp } from "./mcp.ts";
import { proposalCommand, proposalKey } from "./proposal.ts";
import { salesCommand } from "./sales.ts";
import { routed } from "./router.ts";
import { asText, type Outbound, reply, type Send } from "./reply.ts";
import { RESERVED, SITE_DOMAIN, siteKey } from "./site/generate.ts";
import { lab } from "./site/lab.ts";
import { ogKey, publishOg } from "./site/og.ts";
import { contactKey, fetchCaption, inboundDocument, inboundText, markRead, sendDocument, sendImage, sendList, sendText, toE164, tyxter, verifySignature, waitDispatched } from "./tyxter.ts";

const app = new Hono<{ Bindings: Env }>();

// Generated sites: <slug>.heroidobairro.com.br (needs the wildcard route), or /s/<slug> on any host.
const SITE_HOST = new RegExp(`^([a-z0-9-]+)\\.${SITE_DOMAIN.replaceAll(".", "\\.")}$`);
// Owners' own domains (src/domains.ts) arrive through Cloudflare for SaaS with their own Host: the mapped site
// while its publication is live, else a 302 to <slug>.heroidobairro.com.br (302: renewing brings the domain back).
app.use("*", async (c, next) => {
	const url = new URL(c.req.url);
	let slug = SITE_HOST.exec(url.hostname)?.[1];
	if (!slug && isCustomHost(url.hostname)) {
		const own = await hostSite(c.env, url.hostname);
		if (own && !own.live) return c.redirect(`https://${own.slug}.${SITE_DOMAIN}${url.pathname}${url.search}`, 302);
		slug = own?.slug;
	}
	if (!slug || RESERVED.has(slug)) return next();
	if (c.req.path.startsWith("/m/")) return next(); // brand images, on every host
	if (c.req.path === "/") {
		const res = await serveSite(c.env, slug);
		// A -v2 link shared before the choice: B is gone, its site lives on <slug>.
		const main = res.status === 404 && slug.endsWith("-v2") ? await chosenFor(c.env.DB, slug) : null;
		return main ? c.redirect(`https://${main}.${SITE_DOMAIN}/`, 302) : viewed(c, "site_view", slug, res);
	}
	const home = /^\/home-([12])$/.exec(c.req.path)?.[1];
	if (home) {
		const v = await versionSlug(c.env.DB, slug, Number(home) as 1 | 2);
		return v ? viewed(c, "site_view", v, await serveSite(c.env, v)) : c.redirect("/", 302);
	}
	if (c.req.path === "/og.jpg") return serveOg(c.env, slug);
	if (c.req.path === "/photo.jpg") return servePhoto(c.env, slug);
	const proposal = /^\/p\/([^/]+)$/.exec(c.req.path)?.[1];
	return proposal ? viewed(c, "proposal_view", slug, await serveProposal(c.env, slug, proposal), { pdf: proposal.endsWith(".pdf") }) : notFound();
});

/** Not ours, not workers.dev, not local: an owner's domain reaching us on the zone-wide route (wrangler.jsonc). */
const isCustomHost = (host: string) => host.includes(".") && host !== SITE_DOMAIN && !host.endsWith(`.${SITE_DOMAIN}`) && !host.endsWith(".workers.dev") && !/^[\d.]+$/.test(host) && !host.includes(":");

app.get("/s/:slug", async (c) => viewed(c, "site_view", c.req.param("slug"), await serveSite(c.env, c.req.param("slug"))));
app.get("/s/:slug/og.jpg", (c) => serveOg(c.env, c.req.param("slug")));
app.get("/s/:slug/photo.jpg", (c) => servePhoto(c.env, c.req.param("slug")));

/** A holographic card's photo (src/site/holo.ts). */
async function servePhoto(env: Env, slug: string) {
	const obj = /^[a-z0-9-]{1,60}$/.test(slug) ? await env.SITES?.get(`sites/${slug}/photo.jpg`) : null;
	if (!obj) return notFound();
	return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "public, max-age=86400", etag: obj.httpEtag } });
}
app.get("/s/:slug/p/:file", async (c) => viewed(c, "proposal_view", c.req.param("slug"), await serveProposal(c.env, c.req.param("slug"), c.req.param("file")), { pdf: c.req.param("file").endsWith(".pdf") }));

/** Funnel: a 200 GET of a site or proposal is recorded after the response (bots filtered, see src/funnel.ts). */
function viewed(c: Context<{ Bindings: Env }>, name: "site_view" | "proposal_view", slug: string, res: Response, props?: Record<string, unknown>) {
	if (!res.ok || c.req.method !== "GET") return res;
	try {
		c.executionCtx.waitUntil(pageView(c.env, c.req.raw, name, slug, props));
	} catch {} // no execution context (tests): not recorded
	return res;
}

// The landing's beacon (public/index.html): landing_view, whatsapp_click.
app.all("/e", (c) => beacon(c.req.raw, c.env));

/** The proposal (src/proposal.ts): <slug>/p/<token> (page) or <token>.pdf. Never indexed. */
async function serveProposal(env: Env, slug: string, file: string) {
	const m = /^([a-f0-9]{12})(\.pdf)?$/.exec(file);
	const obj = m && /^[a-z0-9-]{1,60}$/.test(slug) ? await env.SITES?.get(proposalKey(slug, m[1], m[2] ? "pdf" : "html")) : null;
	if (!obj) return notFound();
	return new Response(obj.body, {
		headers: {
			"content-type": m![2] ? "application/pdf" : "text/html; charset=utf-8",
			"cache-control": "private, max-age=300",
			"x-robots-tag": "noindex, nofollow",
			etag: obj.httpEtag,
		},
	});
}

// The shop's brand images (src/brand.ts): R2 brands/<key>/<file>.
app.get("/m/:key/:file", async (c) => {
	const { key, file } = c.req.param();
	if (!/^[a-f0-9]{20}$/.test(key) || !/^(logo|post-\d)\.(jpg|png|webp)$/.test(file)) return c.notFound();
	const obj = await c.env.SITES?.get(`brands/${key}/${file}`);
	if (!obj) return c.notFound();
	return new Response(obj.body, {
		headers: { "content-type": obj.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "public, max-age=604800", etag: obj.httpEtag },
	});
});

async function serveSite(env: Env, slug: string) {
	const obj = /^[a-z0-9-]{1,60}$/.test(slug) ? await env.SITES?.get(siteKey(slug, "index.html")) : null;
	if (!obj) return notFound();
	const headers = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60", etag: obj.httpEtag });
	if (obj.customMetadata?.preview !== "0") headers.set("x-robots-tag", "noindex, nofollow");
	return new Response(obj.body, { headers });
}

/** The site's link preview card (site/og.ts). Made at publish; if it is missing, rendered now and kept. */
async function serveOg(env: Env, slug: string) {
	if (!/^[a-z0-9-]{1,60}$/.test(slug)) return notFound();
	const obj = await env.SITES?.get(ogKey(slug));
	const body = obj ? obj.body : await publishOg(env, slug);
	if (!body) return notFound();
	return new Response(body, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=3600", ...(obj && { etag: obj.httpEtag }) } });
}

const notFound = () =>
	new Response(
		`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Site não encontrado</title><body style="margin:0;min-height:100svh;display:grid;place-items:center;background:#fff8e7;color:#111;font:500 18px/1.5 system-ui,sans-serif;text-align:center;padding:24px"><div><h1 style="font-size:40px;margin:0 0 8px">Esse site ainda não existe</h1><p>Quer fazer um pro comércio do seu bairro? <a href="https://${SITE_DOMAIN}">Vire um Herói do Bairro</a>.</p></div></body></html>`,
		{ status: 404, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } },
	);

/** The /demo recording, served from static assets with Range (assets alone don't do 206, so players can't seek). */
app.get("/demo.mp4", async (c) => {
	if (!c.env.ASSETS) return notFound();
	const res = await c.env.ASSETS.fetch(new URL("/assets/demo/demo.mp4", c.req.url));
	if (!res.ok) return notFound();
	const buf = await res.arrayBuffer();
	const size = buf.byteLength;
	const headers = new Headers({ "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "public, max-age=300" });
	const m = /^bytes=(\d*)-(\d*)$/.exec(c.req.header("range") ?? "");
	if (m && (m[1] || m[2])) {
		const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
		const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
		if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
		headers.set("content-range", `bytes ${start}-${end}/${size}`);
		headers.set("content-length", String(end - start + 1));
		return new Response(buf.slice(start, end + 1), { status: 206, headers });
	}
	headers.set("content-length", String(size));
	return new Response(buf, { headers });
});

/** Demo clip and its poster from R2 (media/<file>), with Range so video players can seek. */
app.get("/media/:file", async (c) => {
	const file = c.req.param("file");
	if (!/^[a-z0-9-]+\.(mp4|jpg)$/.test(file) || !c.env.SITES) return notFound();
	const obj = await c.env.SITES.get(`media/${file}`, { range: c.req.raw.headers, onlyIf: c.req.raw.headers });
	if (!obj) return notFound();
	const headers = new Headers({ "content-type": file.endsWith(".mp4") ? "video/mp4" : "image/jpeg", "cache-control": "public, max-age=300", "accept-ranges": "bytes", etag: obj.httpEtag });
	if (!("body" in obj)) return new Response(null, { status: 304, headers });
	const r = obj.range as { offset?: number; length?: number } | undefined;
	if (c.req.header("range") && r) {
		const start = r.offset ?? 0, len = r.length ?? obj.size - start;
		headers.set("content-range", `bytes ${start}-${start + len - 1}/${obj.size}`);
		headers.set("content-length", String(len));
		return new Response(obj.body, { status: 206, headers });
	}
	headers.set("content-length", String(obj.size));
	return new Response(obj.body, { headers });
});

app.get("/video", (c) =>
	c.html(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Herói do Bairro: o clipe</title><meta name="theme-color" content="#ffc116">
<meta property="og:title" content="Herói do Bairro: o clipe"><meta property="og:image" content="https://${SITE_DOMAIN}/media/heroi-poster.jpg">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Inter:wght@500;600;700&family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&display=swap" rel="stylesheet">
<style>
@font-face{font-family:"MEDIO VINTAGE";src:url("/assets/fonts/medio-vintage.woff2") format("woff2");font-display:swap}
:root{--y:#ffc116;--ink:#433700;--forest:#07401a;--band:#1a7948;--display:"MEDIO VINTAGE","Archivo Black",Impact,sans-serif;--ui:"Inter",system-ui,sans-serif}
html,body{margin:0;background:var(--y);color:var(--ink);color-scheme:light;font:500 17px/1.45 var(--ui)}
.top{position:relative;overflow:clip;isolation:isolate;min-height:100svh}
.raio{position:absolute;left:50%;top:-60vw;width:280vw;max-width:none;transform:translateX(-40%);z-index:-1;pointer-events:none;opacity:.9}
nav{max-width:1200px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;padding:18px clamp(16px,5vw,48px)}
.logo{display:flex;align-items:flex-start;gap:8px;text-decoration:none;color:var(--ink)}
.logo img{width:44px;height:auto}
.logo span{display:flex;flex-direction:column;line-height:1;font-family:"Bricolage Grotesque",var(--ui)}
.logo b{font-weight:800;font-size:28px;letter-spacing:-.03em}.logo small{font-weight:700;font-size:13px}
nav a.home{font-weight:600;color:var(--ink);text-decoration:none}nav a.home:hover{text-decoration:underline;text-underline-offset:4px}
main{max-width:1100px;margin:0 auto;padding:clamp(8px,3vh,32px) 16px 56px;text-align:center}
h1{margin:0 0 14px;font:400 clamp(52px,10vw,132px)/.82 var(--display);letter-spacing:-.05em}
h1 span{display:block}
.lead{margin:0 auto 28px;max-width:620px;font-size:clamp(17px,2vw,22px)}
.player{position:relative;border-radius:22px;overflow:hidden;background:var(--forest);box-shadow:0 10px 0 rgba(67,55,0,.18),0 30px 60px rgba(67,55,0,.25);border:3px solid var(--ink)}
video{display:block;width:100%;aspect-ratio:16/9;background:var(--forest)}
.cta{display:inline-flex;align-items:center;gap:12px;margin-top:32px;background:#fff;color:var(--ink);border-radius:9999px;padding:16px 28px;font:600 18px/1 var(--ui);text-decoration:none;transition:transform .15s,box-shadow .15s}
.cta:hover{transform:translateY(-2px);box-shadow:0 8px 0 rgba(67,55,0,.18)}
.cta img{width:22px}
.band{background:var(--forest);color:var(--y);font:400 clamp(22px,3vw,30px)/1 var(--display);letter-spacing:.02em;padding:14px 0;transform:rotate(-2deg);margin:48px -20px 0;white-space:nowrap;overflow:hidden}
.band span{display:inline-block;padding-left:100%;animation:mq 22s linear infinite}
@keyframes mq{to{transform:translateX(-100%)}}
@media (prefers-reduced-motion:reduce){.band span{animation:none;padding-left:16px}}
footer{padding:28px 16px 40px;text-align:center;font-size:14px}
</style></head><body><div class="top">
<img class="raio" src="/assets/raio-hero.svg" alt="" aria-hidden="true">
<nav><a class="logo" href="/" aria-label="Herói do Bairro"><img src="/assets/logo-capivara.svg" width="53" height="51" alt=""><span><b>herói</b><small>do bairro</small></span></a><a class="home" href="/">Conhecer o projeto →</a></nav>
<main>
<h1><span>Seu bairro</span><span>precisa de você.</span></h1>
<p class="lead">O clipe do Herói do Bairro: um jovem, um celular e a padaria do Seu Zé. Feito em um dia, com IA do roteiro à música.</p>
<div class="player"><video controls playsinline preload="metadata" poster="/media/heroi-poster.jpg" src="/media/heroi-clipe.mp4"></video></div>
<a class="cta" href="https://wa.me/5521923696556?text=Quero%20ser%20her%C3%B3i%20do%20meu%20bairro!"><img src="/assets/icon-whatsapp.svg" alt="">Começar no WhatsApp</a>
</main>
<div class="band" aria-hidden="true"><span>SEU BAIRRO PRECISA DE VOCÊ • TEM LOJA NA SUA RUA QUE NINGUÉM ACHA • SEU BAIRRO PRECISA DE VOCÊ • TEM LOJA NA SUA RUA QUE NINGUÉM ACHA •</span></div>
<footer>Feito em um dia no Builders Day Rio 2026 · <a href="/timeline" style="color:inherit">como foi o dia</a></footer>
</div></body></html>`),
);

// GET / and /og.jpg on the main hosts: the landing in public/ (the Worker runs first on both, see
// wrangler.jsonc, so a <slug>. host gets its own og.jpg above). The rest of public/ is served before the Worker.
const asset = (c: { env: Env; req: { raw: Request }; notFound: () => Response | Promise<Response> }) =>
	c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.notFound();
app.get("/", asset);
app.get("/og.jpg", asset);

app.get("/health", (c) =>
	c.json({
		ok: true,
		tyxter: !!c.env.TYXTER_API_KEY && !!c.env.TYXTER_WEBHOOK_SIGNING_SECRET,
		mcpAuth: !!c.env.MCP_AUTH_TOKEN,
	}),
);

// The hero's page: /h/<one-time token> → session cookie → /h (src/hero.ts).
app.route("/h", hero);

// Agent playground for local dev (404 unless DEV_CHAT=1 on localhost).
app.route("/dev", dev);

// Section library on example businesses (admin auth, or local dev). See src/site/lab.ts.
app.route("/lab/componentes", lab);

// Tyxter: answer 2xx fast (10s deadline, never redirects), at-least-once delivery,
// 20 consecutive failures disable the endpoint. So: verify, dedupe, ack, work in waitUntil.
app.post("/tyxter/webhook", async (c) => {
	const raw = await c.req.text(); // HMAC covers the exact bytes
	if (!(await verifySignature(raw, c.req.raw.headers, c.env.TYXTER_WEBHOOK_SIGNING_SECRET))) {
		return c.text("bad signature", 401);
	}
	let event: any;
	try {
		event = JSON.parse(raw);
	} catch {
		return c.text("bad json", 400);
	}
	if (event?.type === "payment.paid") {
		// Our "comprar N" Pix (src/credits.ts). Credits granted before the 2xx (a failure gets retried), once per payment id.
		await ensureSchema(c.env.DB);
		const done = await onPaymentPaid(c.env, event.data);
		if (done) c.executionCtx.waitUntil(notify(c.env, done.contact, done.text));
		return c.text("ok");
	}
	const data = event?.type === "message.received" ? event.data : undefined;
	if (!data?.sender?.id) return c.text("ok"); // test probes, status events, withheld sender

	await ensureSchema(c.env.DB);
	if (!(await firstDelivery(c.env.DB, c.req.header("tyxter-webhook-id") ?? data.message_id))) {
		return c.text("ok");
	}

	const contact = contactKey(data.sender.id);
	await rememberWaId(c.env.DB, contact, toE164(data.sender.id));
	const name = [data.sender.profile_name, data.metadata?.name].find((n) => typeof n === "string" && n.trim()) as string | undefined;
	if (!name) c.executionCtx.waitUntil(learnName(c.env, contact, data.message_id));
	if (isLocation(data.content)) {
		// Coordinates need a message read + reverse geocode: done by the job, after the ack.
		await enqueue(c.env, c.executionCtx, { kind: "location", contact, messageId: data.message_id, name, data });
		return c.text("ok");
	}
	const media = inboundMedia(data.content);
	if (media) {
		// A voice note or photo: downloaded and read by a model in the job, saved there as the text it became.
		await grantPromo(c.env, contact);
		await enqueue(c.env, c.executionCtx, { kind: "text", contact, messageId: data.message_id, text: "", media, ...(name && { name }) });
		return c.text("ok");
	}
	const text = inboundText(data.content);
	await saveMessage(c.env.DB, contact, "in", text, name);
	await grantPromo(c.env, contact); // once per contact (insert-or-ignore)

	const doc = inboundDocument(data.content); // a PDF → slides (src/make.ts)
	await enqueue(c.env, c.executionCtx, { kind: "text", contact, messageId: data.message_id, text, ...(doc && { doc }) });
	return c.text("ok");
});

/**
 * The work after the ack. waitUntil is cut ~30s after the response (a by-name search with its
 * raio-x went past it and the hero got "Achei!" and then nothing), so it goes to the REPLIES queue:
 * a consumer has 15 min. Without the binding (tests, a queue that failed to take it), waitUntil.
 */
export type Job =
	| { kind: "text"; contact: string; messageId: string; text: string; doc?: unknown; media?: unknown; name?: string }
	| { kind: "location"; contact: string; messageId: string; name?: string; data: unknown };

async function enqueue(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }, job: Job) {
	if (env.REPLIES) {
		try {
			return await env.REPLIES.send(job);
		} catch (err) {
			console.error("queue send failed, working in waitUntil", { err: String(err) });
		}
	}
	ctx.waitUntil(work(env, job));
}

/** Messages a few seconds apart ("a foto não ficou legal" + "ficou pequeno", two prints) get one answer. */
const BURST_MS = 3_000;

/**
 * True when a newer message from the contact arrived within `ms` of this one: its job answers, with this one in
 * its history. Off (0) outside the queue consumer (tests, the waitUntil fallback).
 */
export async function superseded(env: Env, contact: string, text: string, ms: number): Promise<boolean> {
	if (!ms) return false;
	const q = `SELECT MAX(id) AS id FROM messages WHERE contact = ? AND direction = 'in'`;
	const mine = await env.DB.prepare(`${q} AND text = ?`).bind(contact, text).first<{ id: number }>();
	await new Promise((r) => setTimeout(r, ms));
	const last = await env.DB.prepare(q).bind(contact).first<{ id: number }>();
	return !!mine?.id && !!last?.id && last.id > mine.id;
}

/** One inbound message, start to finish. Never throws: a retry would send the replies twice. */
async function work(env: Env, job: Job, burstMs = 0) {
	try {
		await ensureSchema(env.DB);
		if (job.kind === "location") {
			const text = await describeLocation(env, job.data);
			await saveMessage(env.DB, job.contact, "in", text, job.name);
			return await respond(env, job.contact, text, job.messageId);
		}
		const { contact } = job;
		let { text } = job;
		// The webhook drops media captions: read it off the message (src/tyxter.ts fetchCaption) before anything uses it.
		for (const m of [job.media, job.doc] as ({ caption?: string } | undefined)[])
			if (m && !m.caption?.trim()) m.caption = await fetchCaption(env, job.messageId).catch(() => undefined);
		if (job.media) {
			// "[áudio] …" / "[imagem: …] legenda", then the normal flow as if typed (src/media.ts). A photo is also
			// kept for the next holographic card (src/make.ts): "cartão de Natal pra minha mãe" as caption or after.
			const photo = (job.media as { kind?: string }).kind === "image" ? savePhoto(env, contact, job.media) : undefined;
			const m = await mediaText(env, job.media, await getConversation(env.DB, contact, 8));
			await photo;
			await saveMessage(env.DB, contact, "in", m.text, job.name);
			if (m.fail) {
				await outbox(env, contact).send({ text: m.fail });
				return await markRead(env, job.messageId).catch(() => {});
			}
			text = m.text;
		}
		if (!job.doc && (await superseded(env, contact, text, burstMs))) return await markRead(env, job.messageId).catch(() => {});
		if (job.doc) {
			const caption = (job.doc as { caption?: string }).caption?.trim() || undefined;
			await makeDeckFromDocument(env, job.doc, caption, outbox(env, contact).send, { contact, charge: true });
			return await markRead(env, job.messageId).catch(() => {});
		}
		// Natural language first ("compra 10 créditos pra mim", "faz o 2 também"): src/router.ts. False = the keyword flow below.
		const routedOut = outbox(env, contact);
		if (await routed(env, text, await getConversation(env.DB, contact, 30), routedOut.send, { contact, charge: true })) {
			await markRead(env, job.messageId).catch(() => {});
			return;
		}
		// "saldo", "comprar 10", "kit", "ele disse: …", "fechei 300", "proposta"…: answered here (src/credits.ts,
		// src/sales.ts, src/proposal.ts), the agent never sees them.
		const answer = (await creditsCommand(env, contact, text)) ?? (await salesCommand(env, contact, text));
		if (answer) return await notify(env, contact, answer);
		if (await proposalCommand(env, contact, text, outbox(env, contact).send)) return;
		await respond(env, contact, text, job.messageId);
	} catch (err) {
		console.error("job failed", { kind: job.kind, contact: job.contact, err: String(err) });
	}
}

/**
 * The webhook doesn't carry the WhatsApp profile name; GET /v1/messages/{id} does (sender.profile_name).
 * One read per inbound message, only while the contact has no name.
 */
async function learnName(env: Env, contact: string, messageId: string) {
	try {
		const { results } = await env.DB.prepare(`SELECT name FROM contacts WHERE phone = ?`).bind(contact).all<{ name: string | null }>();
		if (results[0]?.name) return;
		const msg = await tyxter<{ sender?: { profile_name?: string | null } }>(env, "GET", `/v1/messages/${encodeURIComponent(messageId)}`);
		const name = msg.sender?.profile_name?.trim();
		if (name) await setName(env.DB, contact, name);
	} catch (err) {
		console.error("profile name read failed", { err: String(err) });
	}
}

async function describeLocation(env: Env, data: any): Promise<string> {
	try {
		const loc = await fetchLocation(env, data.message_id, data);
		if (loc) return await locationText(loc);
	} catch (err) {
		console.error("location read failed", { err: String(err) });
	}
	return "[localização enviada, mas não deu pra ler as coordenadas]";
}

async function respond(env: Env, contact: string, text: string, messageId: string) {
	try {
		await markRead(env, messageId).catch(() => {}); // cosmetic
		// One at a time, as they're ready. Tyxter only enqueues and doesn't keep the order
		// (a raio-x text overtook the text before it on WhatsApp, not just images), so every
		// send waits for the previous one to leave the queue. The timing log shows how long
		// the whole reply took (it runs in the REPLIES consumer, see work()).
		// History keeps the caption for images, the question + options for lists.
		const started = Date.now();
		const out = outbox(env, contact);
		await reply(env, text, await getConversation(env.DB, contact, 30), out.send, { contact, charge: true });
		console.log("reply done", { sends: out.sends, ms: Date.now() - started, waitedMs: out.waited });
	} catch (err) {
		console.error("reply failed", { contact, err: String(err) });
	}
}

/** WhatsApp sends to one contact, in order: each waits for the previous to leave Tyxter's queue. Saved to history. */
function outbox(env: Env, contact: string) {
	let prev = "";
	const out = {
		sends: 0,
		waited: 0,
		send: (async (m) => {
			if (prev) {
				const w = Date.now();
				await waitDispatched(env, prev);
				out.waited += Date.now() - w;
			}
			const sent =
				"image" in m ? await sendImage(env, contact, m.image, m.caption)
				: "document" in m ? await sendDocument(env, contact, m.document, m.filename, m.caption)
				: "list" in m ? await sendPick(env, contact, m)
				: await sendText(env, contact, m.text);
			prev = sent?.id ?? "";
			out.sends++;
			await saveMessage(env.DB, contact, "out", asText(m));
		}) as Send,
	};
	return out;
}

/** A list, or the same question as plain text if Tyxter/Meta refuse it (the reply then comes typed). */
async function sendPick(env: Env, contact: string, m: Extract<Outbound, { list: unknown }>) {
	try {
		return await sendList(env, contact, m.list.body, m.list.button, m.list.rows);
	} catch (err) {
		console.error("list send failed, sending text", { err: String(err) });
		return sendText(env, contact, `${asText(m)}\n\nMe manda o número 👆`);
	}
}

// MCP gate: deco.chat identity JWT (email in ADMIN_EMAILS) or MCP_AUTH_TOKEN. Fails closed.
// deco.chat's web app calls /mcp from the browser (origin chat.decocms.com, the identity JWT in a header): the
// preflight carries no credentials, so it is answered before auth, and every answer says the origin may read it.
const MCP_ORIGINS = ["https://chat.decocms.com", "https://vibebook.dev"];
const cors = (origin: string | undefined): Record<string, string> =>
	origin && MCP_ORIGINS.includes(origin)
		? {
				"access-control-allow-origin": origin,
				"access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
				"access-control-allow-headers": "content-type, accept, authorization, mcp-session-id, mcp-protocol-version, x-vibebook-identity, x-mcp-auth",
				"access-control-expose-headers": "mcp-session-id",
				"access-control-max-age": "600",
				vary: "origin",
			}
		: {};
app.all("/mcp", async (c) => {
	const h = cors(c.req.header("origin"));
	if (c.req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
	const res = (await mcpAuthorized(c.req.raw, c.env)) ? await handleMcp(c.req.raw, c.env) : c.json({ error: "unauthorized" }, 401);
	const out = new Response(res.body, res);
	for (const [k, v] of Object.entries(h)) out.headers.set(k, v);
	return out;
});

export default {
	fetch: app.fetch,
	/** Every minute: credit Pix payments whose payment.paid never arrived, the "1 ou 2?" nudge / auto-choice, the ~20h nudge, owner domains going live. */
	async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) {
		const run = (name: string, job: () => Promise<unknown>) => job().catch((err) => console.error("cron job failed", { name, err: String(err) }));
		ctx.waitUntil(
			ensureSchema(env.DB).then(() =>
				Promise.all([
					run("publications", async () => (await import("./publish.ts")).expirePublications(env)),
					run("domains", async () => Promise.all((await checkPendingDomains(env)).map((d) => notify(env, d.contact, d.text)))),
					run("payments", async () => Promise.all((await reconcilePending(env)).map((d) => notify(env, d.contact, d.text)))),
					// The versions sweep first: an auto-chosen site opens its deal, then the followup sees it.
					run("followups", async () => (await sweepChoices(env).catch((err) => console.error("choices sweep failed", { err: String(err) })), sendFollowups(env))),
				]),
			),
		);
	},
	/** REPLIES: one inbound message per batch (max_batch_size 1), acked whatever happens (max_retries 0). */
	async queue(batch: MessageBatch<Job>, env: Env) {
		await Promise.all(batch.messages.map((m) => work(env, m.body, BURST_MS).finally(() => m.ack())));
	},
};
