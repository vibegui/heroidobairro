// Intent router: the hero writes naturally ("faz o mais1 café tb", "como eu vendo isso?", "compra 10 créditos
// pra mim") and we DO it, instead of asking for a magic word. One fast model call per inbound text, BEFORE the
// keyword commands, then the EXISTING implementations run (pick → site, sales.ts, proposal.ts, credits.ts,
// search by name). Exact shortcuts (a list tap, "saldo", "comprar 10", "kit", a CEP, "2" right after the list)
// skip it. No key, an error, a timeout or bad JSON → null, and the old flow answers as before.
import { balance, creditsCommand, isCreditsCommand, isPackage, NoCredits, PACKAGE_LIST } from "./credits.ts";
import type { Env, Message } from "./db.ts";
import { complete } from "./llm.ts";
import { deckMaterial, DID_YOU_MEAN, didYouMean, findExisting, handleIn, lastWork, makeCard, makeDeck, makeLanding, pendingPhoto, usedPhoto, withLink, CARD_ASK, cardAsk, isGrid, photoFromGrid, FROM_GRID } from "./make.ts";
import { editCard } from "./site/holo.ts";
import { publishOg } from "./site/og.ts";
import { loadNearby, pickedNumber, tapped } from "./pick.ts";
import { cepIn } from "./places.ts";
import { isProposalCommand, proposalCommand } from "./proposal.ts";
import { asksVersion, CHOOSE, CHOOSE_FIRST, pendingChoice, versionPicked } from "./choice.ts";
import { chooseVersion, coordinates, DISLIKE, IS_IT, PICK_ONE, redoVersions, reply, type Send, type Who } from "./reply.ts";
import { type Deal, PUBLISH_ANSWER, latestDeal, listDeals, parseCommand, salesCommand } from "./sales.ts";
import { isPanelCommand, panelLink, panelText } from "./hero.ts";
import { editSite, editsLeft, unlockEdits, undoSite, useEdit } from "./site/edit.ts";
import { siteBase, slugify } from "./site/generate.ts";

/** Fast and cheap; override with OPENROUTER_ROUTER_MODEL. */
export const ROUTER_MODEL = "anthropic/claude-haiku-5.5";
export const ROUTER_TIMEOUT_MS = 4000;

const ACTIONS = ["choose_version", "make_site", "kit", "proposal", "buy", "balance", "search_name", "search_nearby_again", "objection", "closed", "lost", "edit_site", "undo_site", "unlock_edits", "make_deck", "make_landing", "convert", "publish", "hero_panel", "make_card", "chat"] as const;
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
}

const PROMPT = `Você classifica a mensagem de um usuário de WhatsApp do Herói do Bairro (ele escolhe um comércio do bairro, a gente gera o site dele, e ele vende o site pro dono). Responda SÓ um objeto JSON:
{"action": "...", "business_index"?: n, "query"?: "...", "type"?: true, "package"?: "5"|"10"|"50"|"100", "price"?: n, "said"?: "...", "feedback"?: "..."}
Ações:
- choose_version: SÓ quando "Escolha pendente" diz sim: ele está dizendo qual das duas versões do site gostou mais ("gostei mais da segunda", "a 1 ficou melhor", "fico com a primeira", "a de cor escura"). business_index = 1 ou 2. Se não der pra saber qual, chat.
- make_site: quer que a gente FAÇA o site de um negócio ("faz o 2", "faz o mais1 café tb", "quero a padaria", "pode fazer esse"). Se ele está na ÚLTIMA LISTA: business_index = número dele na lista. Se não está: sem business_index, query = o nome (+ bairro/cidade se disse).
- search_name: quer só procurar/ver um negócio pelo nome (query = nome + bairro/cidade se disse), ou um tipo de negócio ("padarias no Leblon": query = "padaria, Leblon", type = true).
- search_nearby_again: quer buscar de novo / outros negócios perto da localização que já mandou.
- kit: quer saber como vender, o que falar com o dono, o kit de venda.
- proposal: quer a proposta / o PDF pra mostrar pro dono.
- buy: quer comprar créditos. package = valor em reais se disse (5, 10, 50 ou 100).
- balance: quer saber o saldo / quantos créditos tem.
- objection: conta o que o DONO respondeu ("ele disse que já tem instagram"). said = o que o dono disse.
- closed: fechou a venda. price = valor em reais se disse.
- lost: o dono não quis / perdeu a venda.
- edit_site: quer MUDAR o site que a gente já fez (cor, texto, título, tirar/pôr seção, cardápio, "tá difícil de ler", "deixa mais moderno"). feedback = o pedido, com as palavras dele. query = o nome do negócio só se ele disse qual.
- unlock_edits: aceita usar 1 crédito pra liberar mais edições do site (responde que sim à nossa oferta).
- undo_site: quer desfazer a última mudança no site ("desfaz", "volta como tava").
- make_deck: quer uma APRESENTAÇÃO / slides / slideshow / pitch de um assunto ou de um texto que mandou ("faz uns slides disso", "transforma isso numa apresentação"). query = o título se disse; feedback = o pedido, com as palavras dele.
- make_landing: quer uma PÁGINA / landing / site simples que NÃO é de um comércio do Google (um evento, um serviço próprio, um projeto, um curso, uma campanha: "faz uma landing pro meu curso de violão"). query = o nome do que vai na página; feedback = a descrição, com as palavras dele (tudo que ele contou: o que é, preço, contato, data).
  Um Instagram (@perfil ou link instagram.com) com pedido de página/landing/site pra essa pessoa ou negócio também é make_landing ("faz uma landing com o insta dele", "@fulano.personal faz um site pra ele"): query = o nome da pessoa/negócio se disse; feedback = o pedido inteiro, com o @ ou o link.
- convert: quer o ÚLTIMO trabalho que a gente fez (ver "Último site feito") em OUTRO formato, sem contar assunto novo ("ficou legal mas eu queria um one-pager, não slide", "transforma isso num site", "faz em slides"). format = "landing" (página, one-pager, site) ou "deck" (slides, apresentação). NUNCA use make_landing/make_deck pra isso: a mensagem é um pedido sobre o último trabalho, não o conteúdo da página.
- Reclamação, elogio ou comentário sobre o que a gente fez ("ficou cortado", "gostei", "tá estranho") NÃO é make_landing nem make_deck: é edit_site se pede mudança, senão chat.
- make_card: quer um CARTÃO (de Natal, de aniversário, de Dia das Mães, um convite, um cartão-presente de uma loja pros clientes, "cartão holográfico"), pra ele mesmo mandar pra alguém ("faz um cartão de natal pra minha mãe", "cartão de natal pros clientes da padaria"). feedback = o pedido inteiro, com as palavras dele (ocasião, pra quem, de quem, o que escrever, data, valor).
- publish: pergunta como publicar / colocar no ar / deixar oficial / tirar a faixa "não oficial" / o que fazer depois que o dono aceitou.
- hero_panel: quer ver o painel/área dele: os sites que já fez, as propostas, as vendas, o histórico ("quais sites eu já fiz?", "cadê minhas propostas", "quanto já vendi").
- chat: qualquer outra coisa (oi, dúvidas, endereço, bairro, CEP, localização, conversa).
Áudio chega como "[áudio] transcrição": classifique a transcrição como se ele tivesse digitado.
Foto chega como "[imagem: o que tem nela] legenda". Com legenda ou mensagem anterior pedindo mudança no site já feito (pôr os preços/itens do cardápio, usar as cores da fachada/logo, consertar o que o print mostra), edit_site, com feedback = só o pedido em poucas palavras (a gente junta a descrição da foto). Foto sem pedido claro: chat (a gente pergunta o que ele quer).
Na dúvida, chat.`;

/** "com o insta dele", "do instagram": the ask names an Instagram (with or without the handle). */
const INSTA = /\binsta(gram)?\b/i;

const clip = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The model's call; null when it can't decide (no key, error, timeout, bad JSON, an index not on the list). */
export async function route(
	env: Env,
	text: string,
	ctx: { history: Message[]; found: { name: string; category?: string }[]; deal?: { business: string; slug: string; status: string; kind?: string }; credits?: number; choosing?: string },
): Promise<Intent | null> {
	if (!env.OPENROUTER_API_KEY) return null;
	const context = [
		`Últimas mensagens:\n${ctx.history.map((m) => `${m.direction === "in" ? "usuário" : "nós"}: ${clip(m.text)}`).join("\n") || "(nenhuma)"}`,
		`Última lista de negócios:\n${ctx.found.map((b, i) => `${i + 1}. ${b.name}${b.category ? ` (${b.category})` : ""}`).join("\n") || "(nenhuma)"}`,
		`Último site feito: ${ctx.deal ? `${ctx.deal.business} (${ctx.deal.slug}${ctx.deal.kind ? `, ${ctx.deal.kind}` : ""}), status ${ctx.deal.status}` : "nenhum"}`,
		`Créditos: ${ctx.credits ?? "?"}`,
		`Escolha pendente: ${ctx.choosing ? `sim, entre duas versões do site de ${ctx.choosing}` : "não"}`,
		`Mensagem nova: ${text}`,
	].join("\n\n");
	try {
		const started = Date.now();
		const out = await complete(env, [{ role: "system", content: PROMPT }, { role: "user", content: context }], {
			model: env.OPENROUTER_ROUTER_MODEL || ROUTER_MODEL,
			maxTokens: 500, // room for a feedback that copies a menu off a photo (200 got cut: null, keyword flow)
			timeoutMs: ROUTER_TIMEOUT_MS,
			json: true,
		});
		const j = JSON.parse(out!.slice(out!.indexOf("{"), out!.lastIndexOf("}") + 1)) as Intent;
		console.log("router", { action: j.action, ms: Date.now() - started });
		if (!ACTIONS.includes(j.action)) return null;
		if (j.action === "make_site" && !ctx.found[Number(j.business_index) - 1] && !j.query?.trim()) return null; // not on the list and no name
		if (j.action === "search_name" && !j.query?.trim()) return null;
		if (j.action === "choose_version" && (!ctx.choosing || ![1, 2].includes(Number(j.business_index)))) return null;
		return j;
	} catch (err) {
		console.error("router failed, keyword flow", { err: String(err) });
		return null;
	}
}

/**
 * While choosing between the two versions: what he said since the list when it asks for a redo. "refaz", "do zero"
 * now; or he disliked them before ("ficou muito ruim") and this message says what he wants (a few words at least).
 * Undefined: no redo (picking, comparing, asking).
 */
export function redoBrief(text: string, history: Message[]): string | undefined {
	const rev = [...history].reverse().findIndex((m) => m.direction === "out" && (m.text.startsWith(CHOOSE) || asksVersion(m.text)));
	const at = rev < 0 ? -1 : history.length - 1 - rev;
	const said = history.slice(at + 1).filter((m) => m.direction === "in").map((m) => m.text);
	if (!said.includes(text)) said.push(text);
	const now = /\b(refa[zç]\w*|do zero)\b/i.test(text);
	const before = said.slice(0, -1).some((t) => DISLIKE.test(t)) && text.trim().split(/\s+/).length >= 4;
	return now || before ? said.join("\n") : undefined;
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
	// Disliked both: "refaz do zero", or the brief after "ficou ruim" → two new versions with what he said.
	const brief = choosing ? redoBrief(text, history) : undefined;
	if (choosing && brief) return redoVersions(env, choosing, brief, send, who);
	if (tapped(text) || isCreditsCommand(text) || parseCommand(text) || isProposalCommand(text) || cepIn(text) || coordinates(text) || pickedNumber(text, found, asked)) return false;

	if (isPanelCommand(text)) return send({ text: panelText(await panelLink(env, who.contact, who.origin)) }).then(() => true);

	const deal = await latestDeal(env.DB, who.contact);
	if (lastOut?.text.startsWith(EDITS_OFFER) && YES.test(text)) {
		const offered = (await listDeals(env.DB, who.contact)).find((d) => lastOut.text.includes(`*${d.business}*`)) ?? deal;
		if (offered) return unlock(env, offered, history, send, who);
	}
	if (lastOut?.text.startsWith(DID_YOU_MEAN) && YES.test(text)) {
		// "sim" to "você quis dizer Filhos do Vento?": that page, from what he asked + the profile we found.
		const name = /\*([^*]+)\*/.exec(lastOut.text)?.[1];
		const ask = history.slice(0, history.lastIndexOf(lastOut)).reverse().find((m) => m.direction === "in")?.text ?? "";
		const instagram = handleIn(lastOut.text) ?? (name && (await findExisting(env, name, ask))?.instagram);
		if (name) return makeLanding(env, { name, description: `${ask}\n(O nome certo é ${name}.)`, instagram: instagram || undefined, found: true }, send, who);
	}
	const kind = deal?.data ? (JSON.parse(deal.data) as { category?: string }).category : undefined;
	// The answer to "me manda uma foto…" (a photo, a line, "pode fazer"): the card, from the ask before it + this.
	if (lastOut?.text.startsWith(CARD_ASK)) {
		const ask = history.slice(0, history.lastIndexOf(lastOut)).reverse().find((m) => m.direction === "in")?.text ?? "";
		return makeCard(env, `${ask}\n${text}`, send, who);
	}
	// A photo right after a card: it goes on that card (same link), not on a new one.
	if (deal && kind === "Cartão" && text.startsWith("[imagem:") && /^Pronto(! ✨|, atualizei o cartão)/.test(lastOut?.text ?? ""))
		return siteEdit(env, deal, `${text}\nPõe essa foto no cartão.`, send, who, lastOut!.text);
	const intent = await route(env, text, { history: history.slice(-9, -1), found, deal: deal && { ...deal, kind }, credits: who.charge ? await balance(env.DB, who.contact) : undefined, choosing: choosing?.business.name });
	if (!intent) return false;
	const say = async (t: string | string[] | null) => {
		for (const m of [t ?? []].flat()) await send({ text: m });
		return true;
	};
	switch (intent.action) {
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
			const site = named ?? deal;
			if (!site) return say("Ainda não fiz nenhum site pra você. Me manda sua localização que eu te mostro uns negócios aqui perto.");
			if (intent.action === "unlock_edits") return unlock(env, site, history, send, who);
			return siteEdit(env, site, intent.action === "undo_site" ? null : withPhoto(intent.feedback?.trim() || text, history), send, who, lastOut?.text);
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
			if (!instagram && INSTA.test(text)) return say("Bora! Me manda o @ ou o link do Instagram dele que eu leio o perfil e monto a página com o que tem lá.");
			if (!intent.query?.trim()) {
				if (instagram) return makeLanding(env, { name: instagram, description: intent.feedback?.trim() || text, instagram }, send, who);
				return say("Bora! Me conta o nome que vai no topo da página e o que ela precisa ter (o que é, preço, contato, data).");
			}
			const name = intent.query.trim();
			const description = intent.feedback?.trim() || text;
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
			// No photo yet: ask for one (and a line of his own) first; his answer makes the card (above).
			const broke = who.charge && (await balance(env.DB, who.contact)) < 1; // makeCard says it: no question first
			if (!broke && !(await pendingPhoto(env, who.contact).catch(() => undefined))) return say(cardAsk());
			return makeCard(env, [intent.feedback?.trim(), text].filter((v, i, a) => v && a.indexOf(v) === i).join("\n"), send, who);
		}
		case "hero_panel":
			return say(panelText(await panelLink(env, who.contact, who.origin)));
		default:
			return false; // chat: reply() as today
	}
}

// ---- editing the site from the chat (src/site/edit.ts). 5 edits included per site; undo is free.
export const EDITS_OFFER = "As edições inclusas desse site";
const YES = /^\s*(sim|s|quero|pode|bora|ok|claro|libera|manda)\b/i;
const SEARCH = /\b(procur|pesquis|busc)\w*\b[^.]*\b(google|instagram|insta|internet)\b/i;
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
async function siteEdit(env: Env, site: Deal, feedback: string | null, send: Send, who: Who, before?: string): Promise<boolean> {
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
		if (SEARCH.test(feedback)) {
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
