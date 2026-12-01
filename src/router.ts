// The agent: every inbound text goes to ONE Haiku call with tools over the whole conversation. It answers in
// text (a question, a doubt, small talk) or calls a tool, and the EXISTING implementations run (pick → site,
// sales.ts, proposal.ts, credits.ts, edit.ts, make.ts). Only structured inputs skip it: a list tap, a typed
// number right after the list, a location, a CEP, the exact commands we teach ("saldo", "comprar 10", "kit",
// "fechei 300", "proposta"). No key, an error or a timeout → false, and the old flow answers as before.
import { balance, creditsCommand, isCreditsCommand, isPackage, NoCredits, PACKAGE_LIST } from "./credits.ts";
import type { Env, Message } from "./db.ts";
import { completeWithTools, type Tool } from "./llm.ts";
import { deckMaterial, DID_YOU_MEAN, didYouMean, findExisting, handleIn, lastWork, makeCard, makeDeck, makeLanding, pendingPhoto, usedPhoto, withLink, CARD_ASK, cardAsk, isGrid, photoFromGrid, FROM_GRID } from "./make.ts";
import { editCard } from "./site/holo.ts";
import { publishOg } from "./site/og.ts";
import { loadNearby, pickedNumber, tapped } from "./pick.ts";
import { cepIn, geocodeText } from "./places.ts";
import { isProposalCommand, proposalCommand } from "./proposal.ts";
import { asksVersion, CHOOSE, CHOOSE_FIRST, pendingChoice, versionPicked } from "./choice.ts";
import { AGENT_SYSTEM, chooseVersion, coordinates, IS_IT, PICK_ONE, redoVersions, reply, toTurns, type Send, type Who } from "./reply.ts";
import { type Deal, PUBLISH_ANSWER, latestDeal, listDeals, parseCommand, salesCommand } from "./sales.ts";
import { isPanelCommand, panelLink, panelText } from "./hero.ts";
import { editSite, editsLeft, unlockEdits, undoSite, useEdit } from "./site/edit.ts";
import { siteBase, slugify } from "./site/generate.ts";

/** Fast and cheap; override with OPENROUTER_ROUTER_MODEL. */
export const ROUTER_MODEL = "anthropic/claude-haiku-5.5";
export const ROUTER_TIMEOUT_MS = 25_000; // it also writes the chat answer now

const ACTIONS = ["choose_version", "redo_versions", "make_site", "kit", "proposal", "buy", "balance", "search_name", "search_place", "search_nearby_again", "objection", "closed", "lost", "edit_site", "undo_site", "unlock_edits", "make_deck", "make_landing", "convert", "publish", "hero_panel", "make_card", "chat"] as const;
export interface Intent {
	action: (typeof ACTIONS)[number];
	business_index?: number;
	query?: string;
	type?: boolean;
	package?: string;
	price?: number;
	said?: string;
	feedback?: string;
	format?: "landing" | "deck";
	/** edit_site: he asked us to look the business up (Google, Instagram) first. */
	search?: boolean;
	/** chat: the answer itself. */
	reply?: string;
}

const fn = (name: Intent["action"], description: string, properties: Record<string, unknown> = {}, required: string[] = []): Tool => ({
	type: "function",
	function: { name, description, parameters: { type: "object", properties, required } },
});
const str = (description: string) => ({ type: "string", description });
const num = (description: string) => ({ type: "number", description });
const FEEDBACK = str("O pedido inteiro, com as palavras dele (junte o que ele disse nas mensagens anteriores sobre isso).");

/** What the agent can do. Each one runs code that already existed (the switch in routed()). */
export const TOOLS: Tool[] = [
	fn("choose_version", "SÓ com 'Escolha pendente: sim'. Ele diz qual das duas versões do site gostou mais ('a segunda', 'a de cor escura'). Sem saber qual, pergunte.", { business_index: num("1 ou 2") }, ["business_index"]),
	fn("redo_versions", "SÓ com 'Escolha pendente: sim'. Ele não gostou de nenhuma das duas versões E já disse o que quer diferente (ou pediu 'refaz do zero'). Faz duas versões novas sem crédito. Se ele só disse que não gostou, pergunte o que pegou antes.", { feedback: FEEDBACK }),
	fn("make_site", "Fazer o site de um comércio ('faz o 2', 'faz o mais1 café tb', 'quero a padaria'). Na última lista: business_index. Fora dela: query com o nome (+ bairro/cidade se disse).", { business_index: num("número na última lista"), query: str("nome do negócio, + bairro/cidade se disse") }),
	fn("search_name", "Procurar um negócio pelo nome, ou um tipo de negócio num lugar ('padarias no Leblon': query 'padaria, Leblon', type true).", { query: str("nome ou tipo, + bairro/cidade se souber"), type: { type: "boolean", description: "true se é um tipo de negócio" } }, ["query"]),
	fn("search_place", "Ele digitou um lugar (CEP, endereço, bairro e cidade) pra gente procurar negócios perto dali.", { query: str("o lugar como ele escreveu") }, ["query"]),
	fn("search_nearby_again", "Buscar de novo / outros negócios perto da localização que ele já mandou."),
	fn("kit", "Como vender pro dono: o que falar, preço, objeções (o kit de venda)."),
	fn("proposal", "Quer a proposta / o PDF pra mostrar pro dono."),
	fn("buy", "Comprar créditos.", { package: str("valor em reais se disse: 5, 10, 50 ou 100") }),
	fn("balance", "Saber o saldo de créditos."),
	fn("objection", "Ele conta o que o DONO respondeu ('ele disse que já tem instagram').", { said: str("o que o dono disse") }, ["said"]),
	fn("closed", "Fechou a venda com o dono.", { price: num("valor em reais se disse") }),
	fn("lost", "O dono não quis / perdeu a venda."),
	fn("edit_site", "Mudar o site, cartão ou página que a gente já fez (texto, cor, foto, seção, cardápio, preços, 'põe essa foto no cartão', 'tá difícil de ler'). Uma foto mandada logo depois de um cartão pronto vai nesse cartão. Reclamação com pedido de mudança também é aqui.", { feedback: FEEDBACK, query: str("o nome do negócio só se ele disse qual"), search: { type: "boolean", description: "true se ele pediu pra procurar o negócio no Google/Instagram antes de corrigir" } }, ["feedback"]),
	fn("undo_site", "Desfazer a última mudança no site ('desfaz', 'volta como tava')."),
	fn("unlock_edits", "Ele aceita usar 1 crédito pra liberar mais edições (responde sim à nossa oferta)."),
	fn("make_deck", "Uma APRESENTAÇÃO / slides de um assunto ou de um texto que ele mandou.", { query: str("título se disse"), feedback: FEEDBACK }),
	fn("make_landing", "Uma PÁGINA simples que NÃO é de um comércio da lista (evento, curso, serviço próprio, projeto, ou a página de alguém a partir do Instagram). Também quando ele confirma o nome que a gente sugeriu ('você quis dizer…?' → 'sim'): query = esse nome.", { query: str("o nome que vai no topo da página"), feedback: FEEDBACK }),
	fn("convert", "O ÚLTIMO trabalho em outro formato, sem assunto novo ('queria um one-pager, não slide', 'faz em slides').", { format: { type: "string", enum: ["landing", "deck"] } }, ["format"]),
	fn("make_card", "Um CARTÃO (Natal, aniversário, amor, convite, cartão-presente de loja, 'holográfico'). Se ele mandou um link de evento, ponha o link no pedido.", { feedback: FEEDBACK }, ["feedback"]),
	fn("publish", "Pergunta como publicar / colocar no ar / tirar a faixa / o que fazer depois que o dono aceitou."),
	fn("hero_panel", "Quer ver o painel dele: sites que já fez, propostas, vendas, histórico."),
];


const clip = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The agent's turn: a tool → its Intent; text → chat with the answer. Null when it can't (no key, error, timeout, a bad call). */
export async function route(
	env: Env,
	text: string,
	ctx: { history: Message[]; found: { name: string; category?: string }[]; deal?: { business: string; slug: string; status: string; kind?: string }; credits?: number; choosing?: string },
): Promise<Intent | null> {
	if (!env.OPENROUTER_API_KEY) return null;
	const state = [
		`Última lista de negócios:\n${ctx.found.map((b, i) => `${i + 1}. ${b.name}${b.category ? ` (${b.category})` : ""}`).join("\n") || "(nenhuma)"}`,
		`Último trabalho feito: ${ctx.deal ? `${ctx.deal.business} (${ctx.deal.slug}${ctx.deal.kind ? `, ${ctx.deal.kind}` : ""}), status ${ctx.deal.status}` : "nenhum"}`,
		`Créditos: ${ctx.credits ?? "?"}`,
		`Escolha pendente: ${ctx.choosing ? `sim, entre duas versões do site de ${ctx.choosing}` : "não"}`,
	].join("\n\n");
	try {
		const started = Date.now();
		const out = await completeWithTools(env, [{ role: "system", content: AGENT_SYSTEM }, { role: "system", content: `Estado agora:\n${state}` }, ...toTurns(ctx.history, text)], TOOLS, {
			model: env.OPENROUTER_CHAT_MODEL || env.OPENROUTER_ROUTER_MODEL || ROUTER_MODEL,
			maxTokens: 2000, // Haiku thinks first; a feedback may copy a menu off a photo
			timeoutMs: ROUTER_TIMEOUT_MS,
		});
		const j: Intent | null = out.tool ? ({ ...out.tool.args, action: out.tool.name } as Intent) : out.content ? { action: "chat", reply: out.content } : null;
		console.log("agent", { action: j?.action, ms: Date.now() - started });
		if (!j || !ACTIONS.includes(j.action)) return null;
		if (j.action === "make_site" && !ctx.found[Number(j.business_index) - 1] && !j.query?.trim()) return null; // not on the list and no name
		if ((j.action === "search_name" || j.action === "search_place") && !j.query?.trim()) return null;
		if (j.action === "choose_version" && (!ctx.choosing || ![1, 2].includes(Number(j.business_index)))) return null;
		if (j.action === "redo_versions" && !ctx.choosing) return null;
		return j;
	} catch (err) {
		console.error("agent failed, keyword flow", { err: String(err) });
		return null;
	}
}

/** While choosing between the two versions: everything he said since the "1 ou 2?" (the brief of a redo). */
export function saidSinceChoice(text: string, history: Message[]): string {
	const rev = [...history].reverse().findIndex((m) => m.direction === "out" && (m.text.startsWith(CHOOSE) || asksVersion(m.text)));
	const at = rev < 0 ? -1 : history.length - 1 - rev;
	const said = history.slice(at + 1).filter((m) => m.direction === "in").map((m) => m.text);
	if (!said.includes(text)) said.push(text);
	return said.join("\n");
}

/**
 * Routes one inbound text and does it. True when handled; false = the old flow (keyword commands, then
 * reply()) answers. `history` includes this message. `who.charge` false (the playground): no buying.
 */
export async function routed(env: Env, text: string, history: Message[], send: Send, who: Who): Promise<boolean> {
	const found = await loadNearby(env.DB, who.contact);
	const lastOut = [...history].reverse().find((m) => m.direction === "out");
	const asked = !!lastOut && (lastOut.text.startsWith(PICK_ONE) || lastOut.text.startsWith(IS_IT));
	// Shortcuts, unambiguous and free: the old flow handles them.
	const choosing = await pendingChoice(env.DB, who.contact);
	if (choosing && versionPicked(text, asksVersion(lastOut?.text))) return false; // "2", a tap: reply() → chooseVersion
	if (tapped(text) || isCreditsCommand(text) || parseCommand(text) || isProposalCommand(text) || cepIn(text) || coordinates(text) || pickedNumber(text, found, asked)) return false;

	if (isPanelCommand(text)) return send({ text: panelText(await panelLink(env, who.contact, who.origin)) }).then(() => true);

	const deal = await latestDeal(env.DB, who.contact);
	const kind = deal?.data ? (JSON.parse(deal.data) as { category?: string }).category : undefined;
	const intent = await route(env, text, { history, found, deal: deal && { ...deal, kind }, credits: who.charge ? await balance(env.DB, who.contact) : undefined, choosing: choosing?.business.name });
	if (!intent) return false;
	const say = async (t: string | string[] | null) => {
		for (const m of [t ?? []].flat()) await send({ text: m });
		return true;
	};
	switch (intent.action) {
		case "chat":
			return say(intent.reply ?? null);
		case "redo_versions":
			return redoVersions(env, choosing!, saidSinceChoice(text, history), send, who);
		case "search_place": {
			const typed = await geocodeText(env, intent.query!.trim());
			if (!typed) return say("Não achei esse lugar 😕 Me manda o CEP, ou a localização pelo 📎 (Localização).");
			const marker = `[localização digitada: ${typed.address} · ${typed.latitude.toFixed(5)}, ${typed.longitude.toFixed(5)}]`;
			await reply(env, marker, [...history.slice(0, -1), { ...history.at(-1)!, text: marker }], send, who);
			return true;
		}
		case "choose_version":
			return chooseVersion(env, text, history, send, { ...who, version: Number(intent.business_index) as 1 | 2 });
		case "make_site":
			// On the list: the pick. Not on it: search the name near the last location, one clear match → the site.
			if (found[Number(intent.business_index) - 1]) await reply(env, text, history, send, { ...who, pick: Number(intent.business_index) });
			else await reply(env, text, history, send, { ...who, search: { query: intent.query!.trim(), kind: "name", make: true } });
			return true;
		case "search_name":
			await reply(env, text, history, send, { ...who, search: { query: intent.query!.trim(), kind: intent.type ? "type" : "name" } });
			return true;
		case "search_nearby_again": {
			const at = [...history].reverse().find((m) => m.direction === "in" && coordinates(m.text));
			if (!at) return false; // no location yet: the agent asks for it
			await reply(env, at.text, history, send, who);
			return true;
		}
		case "kit":
			return say(await salesCommand(env, who.contact, "kit"));
		case "objection":
			return say(await salesCommand(env, who.contact, `ele disse: ${intent.said?.trim() || text}`));
		case "closed":
			return say(await salesCommand(env, who.contact, `fechei ${intent.price && intent.price > 0 ? Math.round(intent.price) : ""}`.trim()));
		case "lost":
			return say(await salesCommand(env, who.contact, "perdi"));
		case "publish":
			return say(PUBLISH_ANSWER);
		case "proposal":
			return proposalCommand(env, who.contact, "proposta", send, { origin: who.origin });
		case "buy":
			if (!who.charge) return false;
			return say(await creditsCommand(env, who.contact, intent.package && isPackage(String(intent.package)) ? `comprar ${intent.package}` : "comprar"));
		case "balance":
			if (!who.charge) return false;
			return say(await creditsCommand(env, who.contact, "saldo"));
		case "edit_site":
		case "undo_site":
		case "unlock_edits": {
			if (choosing) return say(CHOOSE_FIRST); // two versions still open (a redo was caught above): the edit goes on the chosen one
			const want = intent.query?.trim() && slugify(intent.query);
			const named = want ? (await listDeals(env.DB, who.contact)).find((d) => want.includes(slugify(d.business)) || slugify(d.business).includes(want)) : undefined;
			const deals = named || !lastOut?.text.startsWith(EDITS_OFFER) ? [] : await listDeals(env.DB, who.contact);
			const offered = deals.find((d) => lastOut!.text.includes(`*${d.business}*`)); // "sim" to the offer: that site
			const site = named ?? offered ?? deal;
			if (!site) return say("Ainda não fiz nenhum site pra você. Me manda sua localização que eu te mostro uns negócios aqui perto.");
			if (intent.action === "unlock_edits") return unlock(env, site, history, send, who);
			return siteEdit(env, site, intent.action === "undo_site" ? null : withPhoto(intent.feedback?.trim() || text, history), send, who, lastOut?.text, intent.search);
		}
		case "make_deck": {
			// Slides need material: what was pasted, else the last thing we made; never a deck about the request itself.
			let material = deckMaterial(text, history);
			if (material.length < 200 && deal) material = (await lastWork(env, deal.slug)) ?? material;
			if (material.length < 200) return say("Bora! Me manda o PDF ou cola aqui o texto que vira apresentação 🎞️");
			return makeDeck(env, { text: material, ask: intent.feedback?.trim() || text }, send, who);
		}
		case "make_landing": {
			// No name: ask instead of turning the hero's sentence into the page title.
			// An Instagram in the ask (or in the hero's last few messages) is the page's source: read it first.
			const recent = history.slice(-5).filter((m) => m.direction === "in").map((m) => m.text).reverse();
			const instagram = [text, intent.feedback ?? "", ...recent].map(handleIn).find(Boolean);
			if (!intent.query?.trim()) {
				if (instagram) return makeLanding(env, { name: instagram, description: intent.feedback?.trim() || text, instagram }, send, who);
				return say("Bora! Me conta o nome que vai no topo da página e o que ela precisa ter (o que é, preço, contato, data).");
			}
			const name = intent.query.trim();
			const description = intent.feedback?.trim() || text;
			// "sim" to "você quis dizer Filhos do Vento?": that page, with the profile we found then.
			if (lastOut?.text.startsWith(DID_YOU_MEAN) && lastOut.text.includes(`*${name}*`)) {
				const ig = instagram ?? handleIn(lastOut.text) ?? (await findExisting(env, name, description))?.instagram;
				return makeLanding(env, { name, description: `${description}\n(O nome certo é ${name}.)`, instagram: ig || undefined, found: true }, send, who);
			}
			// A named thing with no Instagram: does it already exist (and did he mistype it)? Not again right after we asked.
			if (!instagram && !lastOut?.text.startsWith(DID_YOU_MEAN)) {
				const found = await findExisting(env, name, text);
				if (found?.exists && !found.same) return say(didYouMean(found));
				if (found?.exists && found.instagram) return makeLanding(env, { name, description, instagram: found.instagram, found: true }, send, who);
			}
			return makeLanding(env, { name, description, instagram }, send, who);
		}
		case "convert": {
			if (!deal) return say("Ainda não fiz nada pra você converter. Me manda o PDF ou me conta o que vai na página.");
			const material = await lastWork(env, deal.slug);
			if (!material) return say(`Não consegui abrir o conteúdo de *${deal.business}* pra converter 😕 Me manda o PDF de novo?`);
			return intent.format === "deck"
				? makeDeck(env, { text: material, ask: text }, send, who)
				: makeLanding(env, { name: deal.business, description: material }, send, who);
		}
		case "make_card": {
			// A photo right after a card is for THAT card (same link, no new charge), whatever the model said.
			if (deal && kind === "Cartão" && text.startsWith("[imagem:") && /^Pronto(! ✨|, atualizei o cartão)/.test(lastOut?.text ?? ""))
				return siteEdit(env, deal, `${text}\nPõe essa foto no cartão.`, send, who, lastOut!.text);
			// No photo yet: ask for one (and a line of his own) first; his answer makes the card, with the ask before it.
			const broke = who.charge && (await balance(env.DB, who.contact)) < 1; // makeCard says it: no question first
			const rev = [...history].reverse().findIndex((m) => m.direction === "out" && m.text.startsWith(CARD_ASK));
			const at = rev < 0 ? -1 : history.length - 1 - rev;
			// We asked already: our question, or the agent's own ("…também pode mandar uma foto dos dois").
			const askedPhoto = (at >= 0 && at >= history.length - 6) || history.slice(-4).some((m) => m.direction === "out" && /\bfoto/i.test(m.text) && !m.text.startsWith("Pronto"));
			if (!broke && !askedPhoto && !(await pendingPhoto(env, who.contact).catch(() => undefined))) return say(cardAsk());
			const before = askedPhoto ? history.slice(0, at).reverse().find((m) => m.direction === "in")?.text : undefined;
			return makeCard(env, [before, intent.feedback?.trim(), text].filter((v, i, a) => v && a.indexOf(v) === i).join("\n"), send, who);
		}
		case "hero_panel":
			return say(panelText(await panelLink(env, who.contact, who.origin)));
		default:
			return false; // chat: reply() as today
	}
}

// ---- editing the site from the chat (src/site/edit.ts). 5 edits included per site; undo is free.
export const EDITS_OFFER = "As edições inclusas desse site";
const FAILED = "Não consegui mudar dessa vez, o site continua como tava. Me fala de outro jeito?";

/**
 * A photo the hero just sent ("[imagem: cardápio… Pão R$ 1,00…]", src/media.ts) goes with the edit, whether the
 * ask was its caption or came right after ("coloca esses preços no site", "sim"). Only the last few messages.
 */
export function withPhoto(feedback: string, history: Message[]): string {
	const photo = history.slice(-4).reverse().find((m) => m.direction === "in" && m.text.startsWith("[imagem:"))?.text;
	return photo && !feedback.includes(photo) ? `${feedback}\nFoto que ele mandou: ${photo}` : feedback;
}

/** feedback null = undo. `who.charge` false (playground): no quota. `before`: our last message (cards use it). */
async function siteEdit(env: Env, site: Deal, feedback: string | null, send: Send, who: Who, before?: string, search = false): Promise<boolean> {
	const say = (text: string) => send({ text });
	const link = siteBase(site.slug, who.origin);
	try {
		if (feedback === null) {
			await say((await undoSite(env, site.slug)) ? `Voltei como tava: ${link}` : `Não tem mudança pra desfazer no site da *${site.business}*.`);
			return true;
		}
		const left = who.charge ? await editsLeft(env.DB, site.slug) : Infinity;
		if (left <= 0) {
			await say(`${EDITS_OFFER} (*${site.business}*) acabaram. Quer usar 1 crédito pra liberar mais 5?`);
			return true;
		}
		// "corrige pra X, procura no Google e no Instagram": we can, so we do (the page remade from the profile found).
		if (search) {
			const found = await findExisting(env, site.business, feedback);
			if (found?.exists && found.instagram) {
				await say(`Achei *${found.name ?? site.business}* (@${found.instagram}). Vou refazer a página com o que tá lá.`);
				return await makeLanding(env, { name: found.name ?? site.business, description: feedback, instagram: found.instagram, found: true }, send, who);
			}
		}
		// A card: redone on its link. "sim, e aqui a foto" only makes sense with what we asked right before.
		if (await env.SITES?.head(`sites/${site.slug}/holo.json`))
			return await cardEdit(env, site, before ? `${feedback}\nO que a gente tinha falado antes: ${before.slice(0, 1500)}` : feedback, say, who);
		await say(`Ajustando o site da *${site.business}*…`);
		const r = await editSite(env, site.slug, feedback);
		if (!r.changed) {
			// Nothing changed because something is missing: ask for it (no "atualizei", no edit used).
			await say(r.ask ? `Ainda não mudei o site da *${site.business}*: ${r.ask}` : FAILED);
			return true;
		}
		if (who.charge) await useEdit(env.DB, site.slug);
		const hint = left - 1 === 2 ? "\n\nAh, ainda dá pra ajustar mais 2 vezes nesse site." : "";
		await say(`Pronto, atualizei: ${link}\n${r.changes}\n\nNão gostou? É só dizer "desfaz".${hint}`);
	} catch (err) {
		console.error("site edit failed", { slug: site.slug, err: String(err) });
		await say(FAILED);
	}
	return true;
}

/** A card (holo.ts) has no page to edit: the card is redone on the same link, with the photo he just sent. */
async function cardEdit(env: Env, site: Deal, feedback: string, say: (t: string) => Promise<unknown>, who: Who): Promise<boolean> {
	await say(`Ajustando o cartão *${site.business}*…`);
	const pending = feedback.includes("[imagem:") ? await pendingPhoto(env, who.contact).catch(() => undefined) : undefined;
	const photo = pending && isGrid(feedback) ? await photoFromGrid(env, pending, feedback) : pending;
	const card = await editCard(env, site.slug, await withLink(feedback), photo).catch((err) => console.error("card edit failed", { slug: site.slug, err: String(err) }));
	if (!card) {
		await say("Não consegui mudar o cartão dessa vez, ele continua como tava. Me fala de outro jeito?");
		return true;
	}
	if (photo) await usedPhoto(env, who.contact);
	if (who.charge) await useEdit(env.DB, site.slug);
	await publishOg(env, site.slug); // the link preview shows the new card
	await say(`Pronto, atualizei o cartão${photo ? " com a sua foto" : ""}: ${siteBase(site.slug, who.origin)}\n\nAbre de novo que já tá diferente.${photo !== pending ? `\n\n${FROM_GRID}` : ""}`);
	return true;
}

/** "sim" to the offer: 1 credit → 5 more edits, then the edit that was asked right before the offer. */
async function unlock(env: Env, site: Deal, history: Message[], send: Send, who: Who): Promise<boolean> {
	if (!who.charge) return false;
	try {
		await unlockEdits(env.DB, who.contact, site.slug);
	} catch (err) {
		if (!(err instanceof NoCredits)) throw err;
		await send({ text: `Você tá sem créditos. Pacotes:\n${PACKAGE_LIST}` });
		return true;
	}
	await send({ text: `Liberei mais 5 edições no site da *${site.business}* (1 crédito).` });
	const rev = [...history].reverse();
	const at = rev.findIndex((m) => m.direction === "out" && m.text.startsWith(EDITS_OFFER));
	const asked = at >= 0 ? rev.slice(at + 1).find((m) => m.direction === "in") : undefined;
	return asked ? siteEdit(env, site, asked.text, send, who) : true;
}
