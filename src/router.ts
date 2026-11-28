// Intent router: the hero writes naturally ("faz o mais1 café tb", "como eu vendo isso?", "compra 10 créditos
// pra mim") and we DO it, instead of asking for a magic word. One fast model call per inbound text, BEFORE the
// keyword commands, then the EXISTING implementations run (pick → site, sales.ts, proposal.ts, credits.ts,
// search by name). Exact shortcuts (a list tap, "saldo", "comprar 10", "kit", a CEP, "2" right after the list)
// skip it. No key, an error, a timeout or bad JSON → null, and the old flow answers as before.
import { balance, creditsCommand, isCreditsCommand, isPackage } from "./credits.ts";
import type { Env, Message } from "./db.ts";
import { complete } from "./llm.ts";
import { loadNearby, pickedNumber, tapped } from "./pick.ts";
import { cepIn } from "./places.ts";
import { isProposalCommand, proposalCommand } from "./proposal.ts";
import { coordinates, IS_IT, PICK_ONE, reply, type Send, type Who } from "./reply.ts";
import { latestDeal, parseCommand, salesCommand } from "./sales.ts";

/** Fast and cheap; override with OPENROUTER_ROUTER_MODEL. */
export const ROUTER_MODEL = "anthropic/claude-haiku-5.5";
export const ROUTER_TIMEOUT_MS = 4000;

const ACTIONS = ["make_site", "kit", "proposal", "buy", "balance", "search_name", "search_nearby_again", "objection", "closed", "lost", "chat"] as const;
export interface Intent {
	action: (typeof ACTIONS)[number];
	business_index?: number;
	query?: string;
	type?: boolean;
	package?: string;
	price?: number;
	said?: string;
}

const PROMPT = `Você classifica a mensagem de um usuário de WhatsApp do Herói do Bairro (ele escolhe um comércio do bairro, a gente gera o site dele, e ele vende o site pro dono). Responda SÓ um objeto JSON:
{"action": "...", "business_index"?: n, "query"?: "...", "type"?: true, "package"?: "5"|"10"|"50"|"100", "price"?: n, "said"?: "..."}
Ações:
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
- chat: qualquer outra coisa (oi, dúvidas, endereço, bairro, CEP, localização, conversa, pedido de ajuste no site).
Na dúvida, chat.`;

const clip = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The model's call; null when it can't decide (no key, error, timeout, bad JSON, an index not on the list). */
export async function route(
	env: Env,
	text: string,
	ctx: { history: Message[]; found: { name: string; category?: string }[]; deal?: { business: string; slug: string; status: string }; credits?: number },
): Promise<Intent | null> {
	if (!env.OPENROUTER_API_KEY) return null;
	const context = [
		`Últimas mensagens:\n${ctx.history.map((m) => `${m.direction === "in" ? "usuário" : "nós"}: ${clip(m.text)}`).join("\n") || "(nenhuma)"}`,
		`Última lista de negócios:\n${ctx.found.map((b, i) => `${i + 1}. ${b.name}${b.category ? ` (${b.category})` : ""}`).join("\n") || "(nenhuma)"}`,
		`Último site feito: ${ctx.deal ? `${ctx.deal.business} (${ctx.deal.slug}), status ${ctx.deal.status}` : "nenhum"}`,
		`Créditos: ${ctx.credits ?? "?"}`,
		`Mensagem nova: ${text}`,
	].join("\n\n");
	try {
		const started = Date.now();
		const out = await complete(env, [{ role: "system", content: PROMPT }, { role: "user", content: context }], {
			model: env.OPENROUTER_ROUTER_MODEL || ROUTER_MODEL,
			maxTokens: 200,
			timeoutMs: ROUTER_TIMEOUT_MS,
			json: true,
		});
		const j = JSON.parse(out!.slice(out!.indexOf("{"), out!.lastIndexOf("}") + 1)) as Intent;
		console.log("router", { action: j.action, ms: Date.now() - started });
		if (!ACTIONS.includes(j.action)) return null;
		if (j.action === "make_site" && !ctx.found[Number(j.business_index) - 1] && !j.query?.trim()) return null; // not on the list and no name
		if (j.action === "search_name" && !j.query?.trim()) return null;
		return j;
	} catch (err) {
		console.error("router failed, keyword flow", { err: String(err) });
		return null;
	}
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
	if (tapped(text) || isCreditsCommand(text) || parseCommand(text) || isProposalCommand(text) || cepIn(text) || coordinates(text) || pickedNumber(text, found, asked)) return false;

	const deal = await latestDeal(env.DB, who.contact);
	const intent = await route(env, text, { history: history.slice(-9, -1), found, deal, credits: who.charge ? await balance(env.DB, who.contact) : undefined });
	if (!intent) return false;
	const say = async (t: string | string[] | null) => {
		for (const m of [t ?? []].flat()) await send({ text: m });
		return true;
	};
	switch (intent.action) {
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
		case "proposal":
			return proposalCommand(env, who.contact, "proposta", send, { origin: who.origin });
		case "buy":
			if (!who.charge) return false;
			return say(await creditsCommand(env, who.contact, intent.package && isPackage(String(intent.package)) ? `comprar ${intent.package}` : "comprar"));
		case "balance":
			if (!who.charge) return false;
			return say(await creditsCommand(env, who.contact, "saldo"));
		default:
			return false; // chat: reply() as today
	}
}
