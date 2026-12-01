// Sales coach: after the site, help the hero SELL it to the owner and get paid (Pix to the hero; we never
// touch the money). One deal per hero+business in D1 (`deals`), moved by WhatsApp commands handled in the
// webhook before reply(): "kit", "ele disse: …", "fechei 300", "perdi". Facts come from the Business only.
import { record } from "./funnel.ts";
import type { Env } from "./db.ts";
import { type DomainCommand, FALLBACK_ORIGIN, parseDomainCommand } from "./domains.ts";
import { complete } from "./llm.ts";
import { loadNearby } from "./pick.ts";
import type { Business } from "./places.ts";
import { EDITS_PER_CREDIT, FREE_EDITS } from "./site/edit.ts";

/** Credits to take the ribbon/selo off (publish.ts does it). Draft = 1 credit, when it is made. */
export const PUBLISH_PRICE = { site: 20, slides: 1, card: 1 } as const;

export type Status = "site_pronto" | "abordado" | "objecao" | "fechado" | "perdido";
export type SalesBusiness = Partial<Business> & { name: string };

export interface Deal {
	id: number;
	contact: string;
	business: string;
	slug: string;
	status: Status;
	price: number | null;
	notes: string | null;
	data: string | null; // the Business as JSON (facts for the kit)
	updated_at: number;
}

/** A closed deal stays closed: only a new "fechei" (new price) touches it. */
export const transition = (from: Status, to: Status): Status => (from === "fechado" && to !== "fechado" ? from : to);

// ---- facts + price (code, never the model)

const SOCIAL = /instagram|facebook|linktr|wa\.me|whatsapp|ifood|tiktok/i;

/** What the business has online today: its own site, only a social/app link, or nothing. */
export const siteKind = (website?: string): "own" | "social" | "none" => (!website ? "none" : SOCIAL.test(website) ? "social" : "own");

/** What we actually know, one line each. The model gets only this. */
export function facts(b: SalesBusiness, siteUrl?: string): string[] {
	const out = [`Nome: ${b.name}`];
	if (b.category) out.push(`Categoria: ${b.category}`);
	if (b.address) out.push(`Endereço: ${b.address}`);
	out.push(b.rating != null ? `Google: nota ${b.rating}${b.reviews != null ? ` com ${b.reviews} avaliações` : ""}` : "Google: sem nota/avaliações conhecidas");
	out.push(!b.website ? "Site próprio: NÃO TEM" : SOCIAL.test(b.website) ? `Site próprio: não tem, só rede social/app (${b.website})` : `Site: tem (${b.website})`);
	if (b.phone) out.push(`Telefone no Google: ${b.phone}`);
	if (b.openingHours?.length || b.hasHours) out.push("Horário no Google: tem");
	else if (b.openingHours || b.hasHours === false) out.push("Horário no Google: não tem");
	const bad = b.reviewSamples?.filter((r) => r.rating <= 3) ?? [];
	if (b.reviewSamples?.length) out.push(`Avaliações recentes lidas: ${b.reviewSamples.length}, ${bad.length} negativa(s)${bad[0] ? ` — ex.: "${bad[0].text.slice(0, 140)}"` : ""}`);
	if (b.photoCount != null && b.ownerPhotos != null) out.push(`Fotos no Google: ${b.photoCount}, ${b.ownerPhotos} postadas pelo dono`);
	if (siteUrl) out.push(`Prévia do site que o herói já fez: ${siteUrl}`);
	return out;
}

/** R$ 100–1000: more reviews = more people looking for them = more lost without a site. */
export function suggestedPrice(b: SalesBusiness): number {
	const n = b.reviews ?? 0;
	let p = n >= 500 ? 800 : n >= 150 ? 500 : n >= 40 ? 300 : 150;
	if (b.website && !SOCIAL.test(b.website)) p = Math.round(p / 2); // already has a site: sell the upgrade, cheaper
	return Math.min(1000, Math.max(100, p));
}

// ---- prompts

export const RULES = `Você é o coach de vendas do Herói do Bairro. O herói é um jovem que fez um site pra um comércio do bairro e agora vai vender pro dono, pessoalmente, mostrando no celular.
Regras:
- Português do Brasil, formatação de WhatsApp (*negrito*, listas com "-"), sem # nem markdown de link. Curto.
- Use SÓ os fatos dados. Nunca invente número, nota, avaliação, concorrente, faturamento ou dado que não esteja nos fatos. Se um fato não está lá, não fale dele.
- O pagamento é Pix direto pra chave do próprio herói. O Herói do Bairro nunca recebe nem intermedia o dinheiro.
- Nada de promessa de renda ou de clientes garantidos.`;

export function kitPrompt(b: SalesBusiness, siteUrl?: string): string {
	return `Fatos do negócio:\n${facts(b, siteUrl).map((f) => `- ${f}`).join("\n")}
Preço sugerido: R$ ${suggestedPrice(b)} (pode ajustar entre R$ 100 e R$ 1000 se os fatos justificarem).

Escreva o *kit de venda* com exatamente estas 5 partes, cada uma com o título em negrito:
1. *Abordagem* (3 linhas): o que dizer primeiro, já mostrando a prévia no celular.
2. *Preço*: quanto pedir e por quê, ancorado no que o negócio perde sem presença (use os fatos).
3. *Objeções*: uma linha de resposta pra cada: "já tenho Instagram", "não tenho dinheiro agora", "meu sobrinho faz", "pra que site?".
4. *Fechamento*: a frase pra fechar + como receber (Pix na chave do herói; depois do Pix o herói manda "fechei <valor>" pra gente e o site vira oficial na hora).
5. *Follow-up*: a mensagem pronta pra mandar pro dono em 2 dias se ele não responder.`;
}

/** Offline kit (no key, or the model failed): same 5 parts, facts only. */
export function templateKit(b: SalesBusiness, siteUrl?: string): string {
	const price = suggestedPrice(b);
	const proof = b.rating != null && b.reviews ? ` (${b.reviews} avaliações, nota ${b.rating})` : "";
	return `*Kit de venda: ${b.name}* 💰

*Abordagem*
- "Oi, tudo bem? Sou aqui do bairro e fiz uma coisa pra vocês, posso mostrar?"
- Mostra a prévia no celular${siteUrl ? ` (${siteUrl})` : ""}.
- "Quem procura vocês no Google${proof} hoje ${b.website ? "cai num link que não mostra endereço, horário e WhatsApp juntos" : "não acha site nenhum"}. Esse aqui resolve."

*Preço*: R$ ${price}. ${b.reviews ? `Com ${b.reviews} avaliações, tem gente procurando vocês todo dia` : "Cada cliente que procura e não acha vai pro concorrente"}; um cliente a mais por semana já paga.

*Objeções*
- "Já tenho Instagram" → O Instagram mostra foto; o site aparece no Google com endereço, horário e botão de WhatsApp.
- "Não tenho dinheiro agora" → Se você topar, dá pra dividir: metade agora no Pix, metade quando o site estiver oficial. (Só ofereça se topar receber em duas vezes.)
- "Meu sobrinho faz" → Esse já está pronto hoje, é só aprovar.
- "Pra que site?" → Pra quem pesquisa no Google achar vocês e chamar no WhatsApp na hora.

*Fechamento*: "Fechamos em R$ ${price}? Você me manda o Pix e hoje mesmo eu tiro a faixa de prévia." Recebe no Pix na *sua* chave.

*Follow-up (em 2 dias)*: "Oi! Passei aí com o site da ${b.name}. Ainda está guardado pra vocês, quer que eu deixe oficial essa semana?"`;
}

export async function salesKit(env: Env, b: SalesBusiness, siteUrl?: string): Promise<string> {
	if (!env.OPENROUTER_API_KEY) return templateKit(b, siteUrl);
	try {
		const kit = await complete(env, [{ role: "system", content: RULES }, { role: "user", content: kitPrompt(b, siteUrl) }], { maxTokens: 3000 });
		return kit ?? templateKit(b, siteUrl);
	} catch (err) {
		console.error("sales kit fell back to template", { name: b.name, err: String(err) });
		return templateKit(b, siteUrl);
	}
}

// ---- owner's reply → next message

export interface Coaching {
	kind: "interessado" | "objecao" | "nao";
	objection?: string;
	message: string;
}
const KIND_STATUS: Record<Coaching["kind"], Status> = { interessado: "abordado", objecao: "objecao", nao: "perdido" };

export async function coach(env: Env, deal: Deal, said: string): Promise<Coaching> {
	const b: SalesBusiness = deal.data ? JSON.parse(deal.data) : { name: deal.business };
	const fallback: Coaching = { kind: "objecao", message: `Responde assim: "Entendo! Posso deixar a prévia com você e passo aqui de novo em 2 dias pra gente conversar?"` };
	if (!env.OPENROUTER_API_KEY) return fallback;
	const prompt = `Fatos do negócio:\n${facts(b).map((f) => `- ${f}`).join("\n")}
Preço combinado/sugerido: R$ ${deal.price ?? suggestedPrice(b)}. Status: ${deal.status}.${deal.notes ? `\nHistórico:\n${deal.notes}` : ""}

O dono disse: "${said}"

Classifique e escreva a melhor PRÓXIMA mensagem pro herói falar/mandar pro dono (curta, natural, no máximo 3 linhas).
Responda só JSON: {"kind":"interessado"|"objecao"|"nao","objection":"<qual, se objecao>","message":"<a mensagem>"}`;
	try {
		const text = (await complete(env, [{ role: "system", content: RULES }, { role: "user", content: prompt }])) ?? "";
		const j = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
		if (!(j.kind in KIND_STATUS) || typeof j.message !== "string" || !j.message.trim()) return fallback;
		return { kind: j.kind, objection: typeof j.objection === "string" ? j.objection : undefined, message: j.message.trim() };
	} catch (err) {
		console.error("sales coach fell back", { err: String(err) });
		return fallback;
	}
}

// ---- D1

export async function latestDeal(db: D1Database, contact: string): Promise<Deal | undefined> {
	const { results } = await db.prepare(`SELECT * FROM deals WHERE contact = ? ORDER BY updated_at DESC, id DESC LIMIT 1`).bind(contact).all<Deal>();
	return results[0];
}

export async function listDeals(db: D1Database, contact?: string): Promise<Deal[]> {
	const q = contact
		? db.prepare(`SELECT * FROM deals WHERE contact = ? ORDER BY updated_at DESC LIMIT 100`).bind(contact)
		: db.prepare(`SELECT * FROM deals ORDER BY updated_at DESC LIMIT 100`);
	return (await q.all<Deal>()).results;
}

/** One deal per contact+slug: a regenerated site resets it to site_pronto (unless closed). */
export async function upsertDeal(db: D1Database, contact: string, b: SalesBusiness, slug: string) {
	await db
		.prepare(
			`INSERT INTO deals (contact, business, slug, status, price, notes, data, updated_at) VALUES (?, ?, ?, 'site_pronto', ?, NULL, ?, ?)
			 ON CONFLICT(contact, slug) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at,
			   status = CASE WHEN deals.status = 'fechado' THEN deals.status ELSE 'site_pronto' END`,
		)
		.bind(contact, b.name, slug, suggestedPrice(b), JSON.stringify(b), Date.now())
		.run();
}

async function move(db: D1Database, deal: Deal, to: Status, opts: { price?: number; note?: string } = {}) {
	const status = transition(deal.status, to);
	const notes = opts.note ? `${deal.notes ? `${deal.notes}\n` : ""}${opts.note}`.slice(-2000) : deal.notes;
	await db
		.prepare(`UPDATE deals SET status = ?, price = ?, notes = ?, updated_at = ? WHERE id = ?`)
		.bind(status, opts.price ?? deal.price, notes, Date.now(), deal.id)
		.run();
	if (status === to && to !== "site_pronto") await record(db, `deal_${to}`, { contact: deal.contact, slug: deal.slug });
	return status;
}

// ---- WhatsApp

export type Command = { kind: "kit" } | { kind: "said"; text: string } | { kind: "closed"; price?: number } | { kind: "lost" } | { kind: "publish" } | { kind: "publish_now" } | { kind: "domain"; domain: DomainCommand };

/** "como publico?", "como coloco no ar", "tirar a faixa", "como deixo oficial": the AFTER_SALE answer. */
const PUBLISH = /\b(como|quero|posso|da pra|pra) .*\b(publico|publicar|publica|coloco no ar|colocar no ar|por no ar|boto no ar|deixo oficial|deixar oficial|oficializar|tiro a faixa|tirar a faixa)\b|^(tira|tirar) (a|essa) faixa/;

const norm = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");

export function parseCommand(text: string): Command | undefined {
	const t = norm(text);
	if (/^(kit|kit de vendas?|como vendo\??|como (eu )?vendo( isso| o site)?\??|como vender\??)$/.test(t)) return { kind: "kit" };
	const said = /^(?:ele|ela|o dono|a dona|dono)\s+(?:disse|falou|respondeu)\s*:?\s*(.+)$/is.exec(text.trim());
	if (said?.[1].trim()) return { kind: "said", text: said[1].trim().slice(0, 500) };
	const closed = /^fechei(?: (?:por|em|a))?(?: ?r\$)? ?(\d{1,5}(?:[.,]\d{1,2})?)?(?: reais)?!*$/.exec(t);
	if (closed) return { kind: "closed", price: closed[1] ? Math.round(Number(closed[1].replace(",", "."))) : undefined };
	if (/^perdi( (o negocio|a venda|ele|essa))?!*$/.test(t)) return { kind: "lost" };
	if (/^(publicar|publica|publique)( (o |a )?(site|slides?|apresentacao|cartao|agora|ja))?!*$/.test(t)) return { kind: "publish_now" };
	if (t.length < 100 && PUBLISH.test(t)) return { kind: "publish" };
	const domain = parseDomainCommand(text);
	if (domain) return { kind: "domain", domain };
}

export const NO_DEAL = "Você ainda não tem nenhum site pronto pra vender 🙂 Me manda sua localização (📎 → Localização) que eu acho os negócios aqui perto.";
const siteUrl = (d: Deal) => `https://${d.slug}.heroidobairro.com.br`;

/**
 * What happens after the sale: ONE source for the checklist after "fechei" (DELIVERY), the chat agent's FAQ
 * (reply.ts SYSTEM) and the answer to "como publico?". On 29/nov the agent said "não tenho comando pra
 * publicar" and "quando o pagamento for confirmado sai a faixa"; both false. Change it here only.
 */
export const AFTER_SALE = {
	official: `Como publicar: você me manda *publicar* e eu tiro a faixa "não oficial" (ou o selo do Herói). O site custa ${PUBLISH_PRICE.site} créditos e fica 1 ano no ar, oficial e aparecendo no Google; depois de 1 ano, se não renovar (é só mandar *publicar* de novo no último mês), a faixa volta. Slides e cartões custam ${PUBLISH_PRICE.slides} crédito, sem prazo. Vendeu o site pra um comércio? O dono paga o Pix na *sua* chave (o Herói do Bairro não recebe nem vê esse dinheiro) e você me manda *fechei <valor>* (ex.: fechei 300): eu registro a venda e publico na hora, pelos mesmos ${PUBLISH_PRICE.site} créditos.`,
	domain: (slug = "nomedaloja") =>
		`Domínio: o site fica em ${slug}.heroidobairro.com.br. Publicado, ele também pode ficar no domínio do dono (ex.: padariadojoao.com.br, registrado no nome dele), sem custo a mais: me manda *meu domínio é padariadojoao.com.br* e o dono cria um CNAME *www* → *${FALLBACK_ORIGIN}* (e redireciona o domínio sem www pro www). Se a publicação vencer, o domínio passa a levar pro ${slug}.heroidobairro.com.br até renovar.`,
	edits: `Quem edita: você, por aqui no chat ("muda o horário", "troca a foto", "desfaz"). O dono pede pra você. ${FREE_EDITS} ajustes inclusos por site; depois, 1 crédito libera mais ${EDITS_PER_CREDIT}.`,
	hosting: `Manutenção: o site fica hospedado com a gente e hoje não tem mensalidade. Se quiser, combine com o dono um valor mensal pelos ajustes que você faz.`,
	google: `Google: no Perfil da Empresa do dono (business.google.com), cola o link do site e confere horário e telefone.`,
	bigger: `Loja virtual, e-commerce, sistema, integrações ou site com muito volume: aí não é com a gente, indique o *Dex*, o agente da deco (https://decocms.com).`,
};

/** The FAQ the agent answers from (reply.ts SYSTEM) and "como publico?" gets verbatim. */
/** The answer to "como publico?" / "quanto custa publicar?": the price and the domain, nothing else. */
export const PUBLISH_ANSWER = `${AFTER_SALE.official}\n\n${AFTER_SALE.domain()}`;

export const AFTER_SALE_FAQ = [AFTER_SALE.official, AFTER_SALE.domain(), AFTER_SALE.edits, AFTER_SALE.hosting, AFTER_SALE.bigger].map((l) => `- ${l}`).join("\n");

export const DELIVERY = (price?: number | null, official?: boolean, slug?: string) => `*Checklist de entrega* ✅
1. Confirma o Pix${price ? ` de R$ ${price}` : ""} na *sua* chave antes de entregar (a gente não vê esse pagamento).
2. ${official ? `Faixa: tirei a faixa "não oficial", o site agora é oficial e pode aparecer no Google por 1 ano.` : `Faixa: ainda não tirei a faixa. Quando tiver ${PUBLISH_PRICE.site} créditos, me manda *publicar*.`}
3. ${AFTER_SALE.google}
4. ${AFTER_SALE.domain(slug)}
5. ${AFTER_SALE.edits}
6. Pede uma indicação: "conhece outro comércio aqui que precisa disso?"`;

/** WhatsApp sales commands, answered before reply(). Null = not a sales command. */
export async function salesCommand(env: Env, contact: string, text: string): Promise<string | null> {
	const cmd = parseCommand(text);
	if (!cmd) return null;
	if (cmd.kind === "publish") return PUBLISH_ANSWER;
	if (cmd.kind === "domain") return (await import("./domains.ts")).domainCommand(env, contact, cmd.domain);
	// Lazy: publish.ts → site/deck, site/holo → … → sales.ts is an import cycle.
	const { publishedText, publishWork } = await import("./publish.ts");
	const deal = await latestDeal(env.DB, contact);
	if (!deal) return cmd.kind === "publish_now" ? "Você ainda não tem nada pra publicar 🙂 Me pede um site, uma apresentação ou um cartão primeiro." : NO_DEAL;
	if (cmd.kind === "publish_now") return publishedText(await publishWork(env, contact, deal.slug), siteUrl(deal));
	const b: SalesBusiness = deal.data ? JSON.parse(deal.data) : { name: deal.business };

	if (cmd.kind === "kit") {
		await record(env.DB, "kit_asked", { contact, slug: deal.slug });
		return salesKit(env, b, siteUrl(deal));
	}

	if (cmd.kind === "said") {
		const c = await coach(env, deal, cmd.text);
		await move(env.DB, deal, KIND_STATUS[c.kind], { note: `dono: ${cmd.text} → ${c.kind}${c.objection ? ` (${c.objection})` : ""}` });
		const head = c.kind === "interessado" ? "Ele tá interessado! 🔥 Agora é fechar." : c.kind === "nao" ? "Ele disse não, por enquanto. Sai deixando a porta aberta:" : `Objeção${c.objection ? `: _${c.objection}_` : ""}. Responde assim:`;
		const tail = c.kind === "nao" ? `\n\nSe acabou mesmo, me conta que eu te passo o próximo negócio.` : `\n\nFechou? Me conta por quanto. Ele respondeu outra coisa? Me conta o que ele disse.`;
		return `${head}\n\n${c.message}${tail}`;
	}

	if (cmd.kind === "closed") {
		const price = cmd.price && cmd.price > 0 ? cmd.price : (deal.price ?? undefined);
		await move(env.DB, deal, "fechado", { price, note: `fechado${price ? ` por R$ ${price}` : ""}` });
		// "fechei" publishes too, paid like "publicar" (see AFTER_SALE.official). Short of credits: closed, still a preview.
		const pub = env.SITES
			? await publishWork(env, contact, deal.slug).catch((err) => (console.error("publish on fechei failed", { slug: deal.slug, err: String(err) }), undefined))
			: undefined;
		const official = !!pub && (pub.ok || pub.reason === "already");
		const short = pub && !pub.ok && pub.reason === "credits" ? `\n\n⚠️ Pra tirar a faixa e publicar por 1 ano são ${PUBLISH_PRICE.site} créditos, e o seu saldo não dá. Compra um pacote (ex.: *comprar 50*) e me manda *publicar*.` : "";
		return `🎉🦸 *Fechou ${deal.business}${price ? ` por R$ ${price}` : ""}!* Você é o herói do bairro.${official ? `\n\nO site já é oficial: ${siteUrl(deal)}` : short}\n\n${DELIVERY(price, official, deal.slug)}`;
	}

	// lost: the next business from the last list that has no deal yet
	await move(env.DB, deal, "perdido", { note: "perdido" });
	const taken = new Set((await listDeals(env.DB, contact)).map((d) => d.business));
	const next = (await loadNearby(env.DB, contact)).find((n) => !taken.has(n.name));
	if (!next) return `Faz parte, nem todo dono fecha 💪 Bora pro próximo: me manda a localização (📎 → Localização) que eu acho outros negócios aí perto.`;
	return `Faz parte, nem todo dono fecha 💪 Próximo da sua lista: *${next.name}*${next.category ? ` (${next.category})` : ""}${next.rating != null ? `, nota ${next.rating}` : ""}${next.website ? "" : ", sem site"}. É só me pedir ("faz o site dele") ou mandar uma nova localização.`;
}

/** After the proposal PDF (reply.ts): what else the hero can ask for. */
export const KIT_TIP = `\n\n💬 Quer o que falar com o dono e as respostas pras objeções? É só me pedir ("como eu vendo?").`;

/** Called once a site is published in the chat (reply.ts): opens the deal (for the proposal sent next). */
export async function afterSite(env: Env, contact: string, b: SalesBusiness, site: { slug: string }): Promise<Deal | undefined> {
	try {
		await upsertDeal(env.DB, contact, b, site.slug);
		return await latestDeal(env.DB, contact);
	} catch (err) {
		console.error("open deal failed", { contact, err: String(err) });
	}
}
