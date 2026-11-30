// Publishing is paid: the draft costs 1 credit (when it's made), taking the Herói ribbon/selo off costs
// PUBLISH_PRICE more. A site is published for a year (official, indexed); then the cron puts the ribbon and
// the noindex back until someone sends "publicar" again. Slides and cards are published for good.
import { grant, NoCredits, spend } from "./credits.ts";
import type { Env } from "./db.ts";
import { PUBLISH_PRICE } from "./sales.ts";
import { type Deck, renderDeck } from "./site/deck.ts";
import { makeOfficial, makePreview } from "./site/edit.ts";
import { type Card, renderCard } from "./site/holo.ts";

export { PUBLISH_PRICE };
export type Kind = keyof typeof PUBLISH_PRICE;
export const YEAR_MS = 365 * 86400_000;
/** Renewing is open in the last 30 days of the year; before that "publicar" just says until when. */
export const RENEW_WINDOW_MS = 30 * 86400_000;

export type Published =
	| { ok: true; kind: Kind; price: number; until?: number }
	| { ok: false; reason: "already"; kind: Kind; until?: number }
	| { ok: false; reason: "credits"; kind: Kind; price: number }
	| { ok: false; reason: "missing" };

export async function kindOf(env: Env, slug: string): Promise<Kind | undefined> {
	if (await env.SITES?.head(`sites/${slug}/deck.json`)) return "slides";
	if (await env.SITES?.head(`sites/${slug}/holo.json`)) return "card";
	if (await env.SITES?.head(`sites/${slug}/pages-home.json`)) return "site";
}

export const dateBR = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Charges and takes the preview off `slug`. Nothing is charged when it was published already or anything fails. */
export async function publishWork(env: Env, contact: string, slug: string, now = Date.now()): Promise<Published> {
	const kind = await kindOf(env, slug);
	if (!kind) return { ok: false, reason: "missing" };
	const price = PUBLISH_PRICE[kind];

	if (kind !== "site") {
		const key = `sites/${slug}/${kind === "slides" ? "deck.json" : "holo.json"}`;
		const doc = (await (await env.SITES!.get(key))!.json()) as Deck & Card;
		if (!doc.preview) return { ok: false, reason: "already", kind };
		if (!(await charge(env, contact, `publish:${slug}`, price))) return { ok: false, reason: "credits", kind, price };
		try {
			const next = { ...doc, preview: false };
			const meta = { customMetadata: { preview: "0", source: "publish" } };
			await Promise.all([
				env.SITES!.put(key, JSON.stringify(next, null, 2), { httpMetadata: { contentType: "application/json" }, ...meta }),
				env.SITES!.put(`sites/${slug}/index.html`, kind === "slides" ? renderDeck(next) : renderCard(next), { httpMetadata: { contentType: "text/html; charset=utf-8" }, ...meta }),
			]);
		} catch (err) {
			await grant(env.DB, contact, price, "refund", `publish:${slug}`);
			throw err;
		}
		return { ok: true, kind, price };
	}

	const row = await env.DB.prepare(`SELECT until, expired_at FROM publications WHERE slug = ?`).bind(slug).first<{ until: number; expired_at: number | null }>();
	const live = row && !row.expired_at && row.until > now;
	if (live && row.until - now > RENEW_WINDOW_MS) return { ok: false, reason: "already", kind, until: row.until };
	const until = (live ? row.until : now) + YEAR_MS;
	const ref = `publish:${slug}:${until}`;
	if (!(await charge(env, contact, ref, price))) return { ok: false, reason: "credits", kind, price };
	try {
		await makeOfficial(env, slug);
		await env.DB.prepare(`INSERT INTO publications (slug, contact, until, expired_at) VALUES (?, ?, ?, NULL) ON CONFLICT (slug) DO UPDATE SET contact = excluded.contact, until = excluded.until, expired_at = NULL`)
			.bind(slug, contact, until)
			.run();
	} catch (err) {
		await grant(env.DB, contact, price, "refund", ref);
		throw err;
	}
	return { ok: true, kind, price, until };
}

async function charge(env: Env, contact: string, ref: string, n: number): Promise<boolean> {
	try {
		await spend(env.DB, contact, ref, "site_generated", n);
		return true;
	} catch (err) {
		if (err instanceof NoCredits) return false;
		throw err;
	}
}

/** Cron: sites whose paid year ran out go back to preview. Capped per run. */
export async function expirePublications(env: Env, now = Date.now()): Promise<number> {
	const { results } = await env.DB.prepare(`SELECT slug FROM publications WHERE expired_at IS NULL AND until <= ? LIMIT 20`).bind(now).all<{ slug: string }>();
	for (const { slug } of results) {
		await makePreview(env, slug).catch((err) => console.error("expire publication failed", { slug, err: String(err) }));
		await env.DB.prepare(`UPDATE publications SET expired_at = ? WHERE slug = ?`).bind(now, slug).run();
	}
	return results.length;
}

/** The WhatsApp answer for a publish attempt. */
export function publishedText(r: Published, url: string): string {
	if (!r.ok && r.reason === "missing") return "Não achei esse trabalho pra publicar 😕 Me pede de novo o site ou a apresentação.";
	const what = r.kind === "site" ? "O site" : r.kind === "slides" ? "A apresentação" : "O cartão";
	if (!r.ok && r.reason === "already")
		return r.until ? `${what} já está publicado até *${dateBR(r.until)}*: ${url}\nA renovação abre 30 dias antes de vencer.` : `${what} já está publicado, sem o selo: ${url}`;
	if (!r.ok) return `Publicar ${r.kind === "site" ? "o site (1 ano no ar, sem a faixa e aparecendo no Google)" : r.kind === "slides" ? "a apresentação (sem o selo do Herói)" : "o cartão (sem o selo do Herói)"} custa *${r.price} crédito${r.price > 1 ? "s" : ""}*, e o seu saldo não dá.\n\nCompra um pacote (é só pedir, ex.: *comprar 50*) e me manda *publicar* de novo.`;
	if (r.kind === "site") return `🚀 Publicado! ${url}\n\nSem a faixa "não oficial" e liberado pro Google até *${dateBR(r.until!)}*. Usou ${r.price} créditos. Pra renovar, manda *publicar* nos 30 dias antes de vencer; se não renovar, a faixa volta.\n\nO dono tem domínio próprio? Me manda *meu domínio é padariadojoao.com.br* (já está incluso).`;
	return `🚀 Publicado! ${url}\n\n${what} agora está sem o selo do Herói. Usou ${r.price} crédito.`;
}
