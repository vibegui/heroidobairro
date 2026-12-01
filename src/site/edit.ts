// Edit a published site from the chat ("muda a cor pra azul", "tira as avaliações", "desfaz"). ONE model call
// (the heavy model) gets the current page + the business facts + the feedback and returns the FULL page in the
// generator's shape; `assemble` (generate.ts) re-applies the schema and the facts, so the model can change copy,
// sections, variants and theme but never a phone, address, hour, photo or review. Same slug, same link,
// same preview/official state. Every edit keeps the previous page in R2 `sites/<slug>/versions/<ts>.json`;
// undo pops the newest one. Each site includes FREE_EDITS edits (undo doesn't count); then 1 credit unlocks
// EDITS_PER_CREDIT more (D1 `site_edits`; the spend goes in the ledger as reason 'admin', ref `site_edits:<slug>`,
// since the credits CHECK constraint can't be altered on the live table).
import { spend } from "../credits.ts";
import type { Env } from "../db.ts";
import { complete } from "../llm.ts";
import { quotesOf } from "../pick.ts";
import { placeForSite } from "../places.ts";
import { assemble, type SiteInput, SYSTEM, siteKey, tidy } from "./generate.ts";
import { ogKey } from "./og.ts";
import { type Page, renderPage } from "./render.ts";

export const FREE_EDITS = 5;
export const EDITS_PER_CREDIT = 5;

export async function editsLeft(db: D1Database, slug: string): Promise<number> {
	const { results } = await db.prepare(`SELECT allowed - used AS left FROM site_edits WHERE slug = ?`).bind(slug).all<{ left: number }>();
	return results[0] ? Number(results[0].left) : FREE_EDITS;
}

export async function useEdit(db: D1Database, slug: string) {
	await db
		.prepare(`INSERT INTO site_edits (slug, used, allowed) VALUES (?1, 1, ?2) ON CONFLICT (slug) DO UPDATE SET used = used + 1`)
		.bind(slug, FREE_EDITS)
		.run();
}

/** 1 credit → EDITS_PER_CREDIT more edits on this site. Throws NoCredits at 0. */
export async function unlockEdits(db: D1Database, contact: string, slug: string) {
	await spend(db, contact, `site_edits:${slug}`, "admin");
	await db
		.prepare(`INSERT INTO site_edits (slug, used, allowed) VALUES (?1, 0, ?2 + ?3) ON CONFLICT (slug) DO UPDATE SET allowed = allowed + ?3`)
		.bind(slug, FREE_EDITS, EDITS_PER_CREDIT)
		.run();
}

export const versionPrefix = (slug: string) => `sites/${slug}/versions/`;

const EDIT = `

AGORA VOCÊ ESTÁ AJUSTANDO um site que já existe. Vem o site atual (JSON), os dados do negócio e o pedido de quem está vendendo o site.
Devolva o site INTEIRO atualizado, no mesmo formato acima ({"theme","seo","sections"}), mais "changes": uma frase curta em português dizendo o que você mudou (ex.: "Troquei a cor principal pra azul e tirei as avaliações.").
- Mude só o que foi pedido; o resto fica igual (mesmas seções, variantes, textos e tema).
- Pedido de cor ("mais escuro", "muda pra azul"): mude só primary/accent. A direção de arte (personality), as fontes e as variantes ficam: o site continua com a mesma cara.
- "Difícil de ler", "cores ruins": fundo claro com texto escuro, primary mais forte; troque a personalidade se precisar.
- "Mais moderno", "mais chique" etc.: personalidade, fontes, variantes e texto.
- Tirar uma seção = não devolver ela. Pôr uma seção = devolver ela (o sistema só mostra se houver dados pra ela).
- Fatos (telefone, endereço, horário, fotos, nota, depoimentos, preços) vêm só dos dados. Se pedirem um fato que não está nos dados, não invente.
- Pedido com várias coisas: faça TODAS as que dá com os dados (cor, fundo de uma seção, tirar ou pôr seção, texto) e devolva "mudou": true, com "changes" dizendo o que fez e, no fim, perguntando só o que faltou (ex.: "Pus o fundo amarelo e azul na seção A casa. Pros preços, me manda o valor de cada prato?"). Nunca deixe de fazer uma parte possível porque outra falta.
- Você consegue pesquisar o negócio no Google e no Instagram (a gente faz isso antes de montar o site): nunca diga que não consegue pesquisar. Se o pedido manda pesquisar algo que não está nos dados, peça o @ ou o dado em uma pergunta curta.
- Se você NÃO mudou nada (falta informação, o pedido não dá), devolva "mudou": false e em "changes" a pergunta pedindo exatamente o que falta (ex.: "Qual é o preço do pão francês?"). Se mudou, "mudou": true.`;

const PRICE = /R\$\s?\d|\d+,\d{2}\b/;

/** "Ainda não mudei nada porque faltam informações": the model's no-op, even when it forgets "mudou": false. */
const NO_CHANGE = /\b(nao|não) (mudei|alterei|consegui|fiz|troquei)\b|\bainda n[aã]o\b|\bfalta(m)? (a |o |as |os )?(informa|dado)|\bpreciso (que|de|da|do)\b/i;

/** Old sites (made before input.json existed): the facts back from the page's own blocks. */
export function inputFromPage(page: Page): SiteInput {
	const by = (n: string) => page.sections.find((s) => s.__resolveType === `site/sections/${n}.tsx`) as Record<string, any> | undefined;
	const hero = by("Hero") ?? {};
	const foot = by("Footer") ?? {};
	return {
		name: page.name,
		address: hero.address ?? foot.address,
		phone: hero.phone ?? foot.phone,
		whatsapp: hero.whatsapp ?? foot.whatsapp,
		instagram: foot.instagram,
		mapsUrl: hero.mapsUrl,
		rating: hero.rating,
		reviews: hero.reviews,
		hours: hero.hours ?? by("LocationHours")?.hours,
		photos: [hero.photo, by("About")?.photo, ...(by("Gallery")?.photos ?? []).map((p: any) => p.src)].filter(Boolean),
		quotes: by("Reviews")?.quotes,
		logoUrl: by("Header")?.logo,
		logoLooksLikeLogo: !!by("Header")?.logo,
	} as SiteInput;
}

async function readJson<T>(env: Env, key: string): Promise<T | null> {
	const obj = await env.SITES!.get(key);
	return obj ? ((await obj.json()) as T) : null;
}

async function publish(env: Env, slug: string, page: Page, source: string) {
	const meta = { customMetadata: { preview: page.seo.noIndexing ? "1" : "0", source } };
	await Promise.all([
		env.SITES!.put(siteKey(slug, "pages-home.json"), JSON.stringify(page, null, 2), { httpMetadata: { contentType: "application/json" }, ...meta }),
		env.SITES!.put(siteKey(slug, "index.html"), await renderPage(page), { httpMetadata: { contentType: "text/html; charset=utf-8" }, ...meta }),
		env.SITES!.delete(ogKey(slug)), // the link card has the old colors: re-rendered on the next request
	]);
}

/**
 * Applies the feedback and republishes. `changed: false` leaves the site as it was: the model failed/bad JSON
 * (`ask` empty), or it changed nothing and `ask` says what it needs.
 */
export async function editSite(env: Env, slug: string, feedback: string): Promise<{ changed: boolean; changes: string; ask?: string }> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const page = await readJson<Page>(env, siteKey(slug, "pages-home.json"));
	if (!page) throw new Error(`site ${slug} not found`);
	const saved = (await readJson<SiteInput>(env, siteKey(slug, "input.json"))) ?? inputFromPage(page);
	// Prices the hero gave (typed, or read off a menu photo) become facts, kept for the next edits: assemble drops
	// any price that is not in `info` (generate.ts priceInData).
	const priced = PRICE.test(feedback);
	const input = priced ? { ...saved, info: [saved.info, `Do herói: ${feedback}`].filter(Boolean).join("\n") } : saved;
	const started = Date.now();
	let next: Page;
	let changes: string;
	try {
		const text = await complete(
			env,
			[
				{ role: "system", content: SYSTEM + EDIT },
				{
					role: "user",
					content: `Site atual:\n${JSON.stringify({ theme: page.theme, seo: page.seo, sections: page.sections })}\n\nDados do negócio:\n${JSON.stringify(input)}\n\nPedido: ${feedback}`,
				},
			],
			{ maxTokens: 6000, timeoutMs: 60_000, json: true },
		);
		const draft = JSON.parse(text!.slice(text!.indexOf("{"), text!.lastIndexOf("}") + 1));
		if (!Array.isArray(draft.sections) || !draft.sections.length) throw new Error("no sections");
		// brandColors would override the color the hero just asked for; the logo stays as it was.
		next = assemble({ ...input, brandColors: undefined }, { ...draft, logo: !!page.sections[0]?.logo });
		next.seo = { ...next.seo, image: page.seo.image, noIndexing: page.seo.noIndexing };
		changes = (typeof draft.changes === "string" && tidy(draft.changes).slice(0, 300)) || "Ajustei o site como você pediu.";
		// "mudou" decides; the words only when the model left it out (a partial edit ends with a question, and it changed).
		if (draft.mudou === false || (draft.mudou !== true && NO_CHANGE.test(changes))) return { changed: false, changes: "", ask: changes };
	} catch (err) {
		console.error("site edit failed, kept as it was", { slug, err: String(err), ms: Date.now() - started });
		return { changed: false, changes: "" };
	}
	console.log("site edit", { slug, ms: Date.now() - started });
	await env.SITES.put(`${versionPrefix(slug)}${Date.now()}.json`, JSON.stringify(page), { httpMetadata: { contentType: "application/json" } });
	await publish(env, slug, next, "edit");
	if (priced) await env.SITES.put(siteKey(slug, "input.json"), JSON.stringify(input), { httpMetadata: { contentType: "application/json" } });
	return { changed: true, changes };
}

/**
 * The hero said "fechei": the site goes official (no "não oficial" ribbon, no noindex). Same page otherwise.
 * False when it was official already.
 */
export async function makeOfficial(env: Env, slug: string): Promise<boolean> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const page = await readJson<Page>(env, siteKey(slug, "pages-home.json"));
	if (!page) throw new Error(`site ${slug} not found`);
	if (!page.seo.noIndexing) return false;
	await publish(env, slug, { ...page, seo: { ...page.seo, noIndexing: false } }, "official");
	return true;
}

/** The paid year ran out: the ribbon and the noindex come back. False when it was a preview already. */
export async function makePreview(env: Env, slug: string): Promise<boolean> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const page = await readJson<Page>(env, siteKey(slug, "pages-home.json"));
	if (!page) throw new Error(`site ${slug} not found`);
	if (page.seo.noIndexing) return false;
	await publish(env, slug, { ...page, seo: { ...page.seo, noIndexing: true } }, "expired");
	return true;
}

/** Restores the version before the last edit. False when there is nothing to undo. */
export async function undoSite(env: Env, slug: string): Promise<boolean> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	// ponytail: one list page (1000 versions); nobody edits a preview 1000 times.
	const { objects } = await env.SITES.list({ prefix: versionPrefix(slug) });
	const last = objects.map((o) => o.key).sort((a, b) => Number(a.match(/(\d+)\.json$/)?.[1]) - Number(b.match(/(\d+)\.json$/)?.[1])).pop();
	if (!last) return false;
	const page = await readJson<Page>(env, last);
	if (!page) return false;
	await publish(env, slug, page, "undo");
	await env.SITES.delete(last);
	return true;
}

const GALLERY = "site/sections/Gallery.tsx";
/**
 * Refetches the place's photos (up to 10, banner first) and reviews from Google and re-assembles the page with
 * them: copy, order, variants and theme stay; a Gallery is added (before the reviews) when there was none.
 * No model call, no credit. Throws when the place isn't found again.
 */
export async function refreshPhotos(env: Env, slug: string): Promise<{ photos: number; quotes: number; sections: string[] }> {
	if (!env.SITES) throw new Error("R2 binding SITES missing");
	const page = await readJson<Page>(env, siteKey(slug, "pages-home.json"));
	if (!page) throw new Error("no pages-home.json");
	const input = (await readJson<SiteInput>(env, siteKey(slug, "input.json"))) ?? inputFromPage(page);
	const p = await placeForSite(env, input);
	if (!p) throw new Error("place not found on Google");
	const next: SiteInput = {
		...input,
		placeId: p.placeId ?? input.placeId,
		...(p.photos.length && { photos: p.photos, photoUrl: p.photos[0] }),
		...(p.reviewSamples.length && { quotes: quotesOf(p.reviewSamples) }),
	};
	const sections = [...page.sections];
	if (!sections.some((s) => s.__resolveType === GALLERY)) {
		const at = sections.findIndex((s) => /Reviews|LocationHours|Footer/.test(s.__resolveType));
		sections.splice(at < 0 ? sections.length : at, 0, { __resolveType: GALLERY, variant: "grid" });
	}
	const built = assemble({ ...next, brandColors: undefined }, { theme: page.theme, seo: page.seo, sections, logo: !!page.sections[0]?.logo });
	built.seo = { ...built.seo, image: page.seo.image, noIndexing: page.seo.noIndexing };
	await env.SITES.put(siteKey(slug, "input.json"), JSON.stringify(next), { httpMetadata: { contentType: "application/json" } });
	await publish(env, slug, built, "refresh");
	return { photos: p.photos.length, quotes: next.quotes?.length ?? 0, sections: built.sections.map((s) => s.__resolveType.replace(/^site\/sections\/|\.tsx$/g, "")) };
}
