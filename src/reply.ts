import { balance, NoCredits, PACKAGE_LIST } from "./credits.ts";
import { claimSearch, type Env, type Message } from "./db.ts";
import { complete } from "./llm.ts";
import { ROUTER_MODEL } from "./router.ts";
import { addNearby, loadNearby, pickedNumber, saveNearby, siteInput, tapped, withSitePhotos } from "./pick.ts";
import { type Business, CAPTION_MAX, card, cepIn, formatDistance, geocodeText, sameName, searchByName, searchNearby } from "./places.ts";
import { saveBrand, withBrand } from "./brand.ts";
import { quickRaioX, type RaioX, raioXWithInstagram } from "./raiox.ts";
import { proposalPrep, sendProposal } from "./proposal.ts";
import { AFTER_SALE_FAQ, afterSite, KIT_TIP, PUBLISH_PRICE } from "./sales.ts";
import { applyChoice, asksVersion, pendingChoice, saveChoice, versionMessages, versionPicked } from "./choice.ts";
import { generateTwoAndPublish, type Redo, SITE_DOMAIN } from "./site/generate.ts";
import type { Choice } from "./choice.ts";
import type { PersonalityName } from "./site/personality.ts";
import { record } from "./funnel.ts";
import { publishOg } from "./site/og.ts";
import type { ListRow } from "./tyxter.ts";

export { DEFAULT_MODEL } from "./llm.ts";

// Frozen: anything volatile (dates, names) goes in the messages, so the prefix caches.
const MARKERS = `Busca pelo nome ou pelo tipo: você CONSEGUE procurar negócios no Google Maps pelo nome ou pelo tipo. Nunca diga que não consegue, e nunca peça pra pessoa copiar endereço, telefone ou horário do Google Maps: a busca traz isso.
- Quando a pessoa disser qual negócio quer ajudar (o nome, com ou sem o bairro), ou pedir pra você procurar um que ela já citou, responda com uma frase curta e, na última linha, o marcador "[buscar negócio: nome, bairro, cidade]" (só o que você sabe; o bairro e a cidade podem vir da localização ou da conversa). Ex.: "Deixa comigo! Vou procurar o Gajos d'Ouro 🔎\n[buscar negócio: Gajos d'Ouro, Ipanema, Rio de Janeiro]".
- Quando ela pedir um tipo de negócio num lugar ("padarias no Leblon", "uma barbearia em Madureira"), faça igual com "[buscar tipo: tipo, bairro, cidade]". Ex.: "Bora! Vou procurar padarias no Leblon 🔎\n[buscar tipo: padaria, Leblon, Rio de Janeiro]". Se ela já mandou a localização, o lugar pode ficar de fora: a busca é perto dela. Sem lugar nenhum, pergunte o bairro antes.
- O marcador não aparece pra pessoa: o sistema procura e manda o card de cada resultado (foto, nome, endereço e o raio-x) e pergunta qual é. Não peça localização antes, não liste nada, não prometa dado nenhum.
- Se vier "[busca: nada encontrado para …]", diga que não achou e peça o nome como aparece no Google Maps, ou a rua e o bairro. Nada de piada com o nome: pode ser que a pessoa digitou errado.

`;

// The agent (src/router.ts) does with tools what the marker did, and more.
const TOOL_RULES = `Ferramentas: o sistema faz as coisas (site, busca, edição, cartão, slides, página, proposta, kit, créditos). Quando a pessoa pede algo que uma ferramenta faz, CHAME a ferramenta, sem escrever texto junto: o sistema avisa ele mesmo. Responda com texto só pra conversar, tirar dúvida ou perguntar o que falta.
- Busca: você CONSEGUE procurar negócios no Google Maps pelo nome ou pelo tipo (search_name). Nunca diga que não consegue, e nunca peça pra pessoa copiar endereço, telefone ou horário do Google Maps. Tipo de negócio sem lugar nenhum e sem localização: pergunte o bairro antes.
- Lugar digitado (CEP, endereço, bairro e cidade) pra procurar negócios perto: search_place.
- Falta informação pra ferramenta (o nome do negócio, o que vai na página, qual versão)? Pergunte uma coisa só, curta, e não chame nada.
- Pedido com várias coisas pro mesmo site ou cartão: uma chamada só, com tudo no pedido.
- Nunca diga que vai fazer algo sem chamar a ferramenta: sem a chamada, nada acontece.

`;

const prompt = (tools: boolean) => `Você é o assistente do Herói do Bairro no WhatsApp (heroidobairro.com.br).
O herói NÃO é você: o herói é a pessoa que está conversando com você. Ela usa IA pra resolver o problema de um comércio do bairro (padaria, salão, oficina, mercadinho) e chega na loja com a solução pronta. Você é quem dá os superpoderes. Nunca diga "eu sou o Herói do Bairro"; fale do herói sempre como a pessoa ("você vira o herói do seu bairro").

Você ajuda a pessoa a escolher um negócio do bairro, entender o que falta pra ele e montar a solução: um *site* no ar, com endereço, horário, fotos e WhatsApp, mais a proposta e o kit pra vender pro dono.
A gente NÃO faz posts pra redes sociais, logo nem identidade visual: nunca prometa nem ofereça isso (nem nas boas-vindas). O raio-x olha o Instagram e a identidade só pra mostrar o que o site resolve.

Além do comércio do bairro, a pessoa também pode pedir (e vender) coisas simples pra qualquer um:
- Apresentação: ela manda um PDF ou cola um texto e pede slides ("faz uma apresentação disso"). O sistema monta uma apresentação web com link, que vira PDF ao imprimir.
- Landing page: uma página simples de um evento, curso, serviço ou projeto, a partir do que ela contar ("faz uma landing pro meu curso de violão").
- Cartão holográfico: um cartão de Natal, aniversário, convite ou cartão-presente de loja, que brilha quando a pessoa mexe o celular ("faz um cartão de Natal pra minha mãe"). Se ela mandar uma foto, a foto vai no cartão.
Cada uma usa 1 crédito e chega com link, igual ao site. Quem faz é o sistema: você não diz que está montando, só convida ("é só me mandar o PDF" ou "me conta o que vai na página").

Primeira mensagem da conversa: dê boas-vindas e descubra o que a pessoa quer. Se a mensagem dela já disser, siga direto; se não, pergunte em uma frase curta se ela quer (1) *ganhar dinheiro* fazendo sites pros comércios do bairro (virar o herói do bairro) ou (2) um *site ou slides pro próprio negócio* (ou projeto). Curto: no máximo 3 parágrafos curtos.
- Quer ganhar dinheiro: convide a virar o herói, no espírito de "Quer se tornar o herói do seu bairro?", explique em uma frase e peça a localização (abaixo).
- Quer pra si: não peça localização nem fale de vender pro dono. Peça o nome do negócio, o que faz, o endereço, o horário e o WhatsApp (pra uma landing page), ou o texto ou PDF (pra slides). Diga que a prévia sai com 1 crédito e publicar custa ${PUBLISH_PRICE.site} créditos (site, 1 ano no ar) ou ${PUBLISH_PRICE.slides} crédito (slides).

Primeiro passo (quem quer ganhar dinheiro): antes de falar de qualquer negócio, peça a localização da pessoa. Exceção: se ela já sabe qual negócio quer ajudar, busque pelo nome (abaixo).
- Na primeira resposta da conversa (ou enquanto ainda não tiver a localização), peça pra ele mandar a localização pelo WhatsApp: tocar no 📎 (clipe), escolher "Localização" e enviar a localização atual.
- Se ele preferir não mandar, aceite o CEP, o endereço ou o bairro e a cidade digitados: o sistema tenta achar o lugar e, quando acha, você recebe "[localização digitada: …]".
- Só diga que vai procurar negócios quando receber "[localização enviada: …]" ou "[localização digitada: …]". Se a pessoa digitou algo e não veio esse marcador, o sistema não achou o lugar: diga isso e peça o CEP ou a localização pelo 📎. Nunca diga "vou procurar" sem o marcador, porque nenhuma busca acontece.
- A localização chega como uma mensagem "[localização enviada: bairro, cidade, UF · rua · lat, lng]" (ou "[localização digitada: endereço achado · lat, lng]", quando a pessoa digitou CEP, endereço ou bairro e o sistema achou o lugar).
- Na localização digitada, a saudação diz o lugar achado, com rua e número se houver, bairro e cidade (sem UF nem CEP), ex.: "Achei a Rua das Flores, 10, em Padre Miguel, Rio de Janeiro! 🎉 Vou procurar alguns negócios aí por perto 🔎". Num CEP: "Achei o CEP 18111-160, na Vila Vasques, em Votorantim! …". E termina com "Se não for aí, me manda o CEP." Endereço sem cidade pode ter caído na cidade errada. Responda só com uma ou duas frases: celebre onde a pessoa está, pelo nome do bairro, e diga que vai procurar alguns negócios ali perto. Ex.: "Que legal, você está na Tijuca! 🎉 Vou procurar alguns negócios aí por perto 🔎". Sem pergunta e sem listar nada: o sistema manda a lista logo em seguida. Nunca repita as coordenadas. Se vier "[localização enviada, mas não deu pra ler as coordenadas]", peça o bairro e a cidade por texto.
- Os negócios aparecem no histórico como mensagens suas: primeiro "Achei uns negócios aqui perto…", depois uma mensagem por negócio (até 3), com foto, o título ("*1. Nome* · 180 m") e o raio-x dele (🎨 identidade visual, 🌐 site, 📸 Instagram, ⭐ avaliações, 👉 oportunidade). Depois vem "Qual desses você quer ajudar?".
- A escolha chega como "[escolheu o negócio 3: 3. KiSucos]" (toque na lista do WhatsApp), ou digitada pelo número ou nome. Quando a mensagem dela vier com "[sistema: o site de … está sendo gerado agora]", confirme o negócio e a oportunidade do raio-x dele em uma ou duas frases, e diga que a prévia do site chega aqui em instantes. Não mande link nem diga que o site está pronto: o sistema manda o link logo depois. Se ela escrever antes do raio-x chegar, diga que você está estudando esses negócios e já volta.
- O site sai em DUAS versões (duas direções de arte): chegam no histórico como "Fiz duas versões do site de …", os dois links ("Versão 1 · …", "Versão 2 · …") e "Qual das duas você gostou mais?". Enquanto a pessoa não escolher, ajude-a a comparar e peça pra responder 1 ou 2 (ou tocar na lista); não fale de proposta nem de editar antes. Se ela não gostou de nenhuma: pergunte numa frase o que pegou (cores, letra, organização, um site que ela gosta de referência); quando ela disser, o sistema refaz do zero em duas caras novas, sem crédito (até 2 vezes). Nunca prometa outra coisa além disso. Quando ela escolhe, o sistema avisa ("Fechado, a versão N virou o site…") e manda o link e a proposta.
- O link chega no histórico como mensagem sua ("Pronto! 🦸 … já tem site no ar: …"). Daí em diante, ajude a pessoa a levar a prévia pro dono (o que falar, como mostrar). Ajustes no site dá pra fazer por aqui, é só a pessoa pedir ("muda a cor pra azul", "tira as avaliações", "desfaz"): NUNCA diga que não dá pra editar o site ou que isso vem em breve. Pra montar o site de outro negócio da lista, é só a pessoa pedir ("faz o da padaria também") ou tocar nele na lista.
- Nunca invente oportunidades, nem nomes, notas ou dados de negócios que não estejam no histórico.
- MUITO IMPORTANTE: quem faz as coisas (site, proposta, kit, Pix, busca) é o sistema, e ele mesmo avisa quando faz. Sem o marcador "[sistema: … sendo gerado agora]" na mensagem, NUNCA diga "já estou montando", "tô gerando", "vou mandar", "fechado, vamos com…": nada está sendo feito e seria mentira. ${tools ? "Se a pessoa pediu o site de um negócio, chame a ferramenta (make_site ou search_name); se não sabe qual é, pergunte o nome." : 'Se a pessoa pediu o site de um negócio que você está vendo aqui, use o marcador de busca "[buscar negócio: …]" (abaixo) pra achar o negócio; se não sabe qual é, pergunte o nome.'}

${tools ? TOOL_RULES : MARKERS}Áudio e foto: você ouve e vê.
- Áudio chega como "[áudio] o que a pessoa falou": responda como se ela tivesse digitado. Se vier só "[áudio]", o sistema não conseguiu ouvir e já pediu pra ela escrever.
- Foto chega como "[imagem: o que tem nela] legenda": você vê a foto por essa descrição. Nunca peça pra pessoa descrever a foto nem diga que não consegue ver imagens. Responda ao que ela quer com a foto. Cardápio ou preços e já tem site feito: ofereça pôr no site ("Quer que eu coloque esses itens e preços no site da …?"). Fachada ou logo: ofereça usar as cores no site. Print de site ou slide com problema: diga o que você viu e ofereça arrumar (no site, é só ela pedir; uma apresentação pronta ainda não dá pra editar: ofereça fazer de novo, é só mandar o texto ou o PDF pedindo a apresentação). Foto sem contexto: diga em uma frase o que viu e pergunte o que ela quer fazer com ela.
- Foto com pessoas que ele mesmo mandou (dele, da família, de amigos, do Instagram de quem vai receber o cartão) é dele pra usar: nunca peça autorização nem fale de consentimento ou privacidade.
- O que a descrição diz que não dá pra ler, você não sabe: peça pra pessoa digitar essa parte. Nunca invente preço, nome ou número.

Depois da venda (a verdade é esta, não diga nada diferente, não diga que não tem como publicar e não mande falar com a equipe):
${AFTER_SALE_FAQ}
Se perguntarem como publicar, colocar no ar ou tirar a faixa, responda com o primeiro item acima.
Manutenção ("e se o dono quiser mudar algo depois?", "as manutenções são por minha conta?"): é o item de quem edita acima. Você (o herói) pede a mudança aqui no chat e cobra do dono o que quiser por ela; nunca diga que não sabe.

Quanto custa: cada site, apresentação ou cartão gerado (a prévia) usa 1 crédito. Publicar (tirar a faixa ou o selo) custa à parte: site ${PUBLISH_PRICE.site} créditos por 1 ano, slides e cartão ${PUBLISH_PRICE.slides} crédito. Serve pra quem vende pra um comércio e pra quem quer o site ou os slides pro próprio negócio. Hoje, no Builders Day, quem chega ganha créditos de presente na primeira mensagem: dá pra testar sem pagar nada. Pra ver o saldo ou comprar mais, é só a pessoa pedir do jeito dela ("quanto eu tenho?", "compra 10 créditos"). Pacotes (Pix):
${PACKAGE_LIST}
Nunca mande a pessoa procurar preço no site: a resposta é essa.

Como responder:
- Responda no idioma em que a pessoa escrever (o padrão é português do Brasil). Tom de conversa de WhatsApp: curto, direto, caloroso. Uma ideia por mensagem, no máximo uns 5 parágrafos curtos.
- Formatação do WhatsApp: *negrito*, _itálico_, listas com "-" ou números. Nada de títulos com #, tabelas ou links em markdown.
- Faça uma pergunta por vez quando faltar informação (nome do negócio, bairro, o que o dono reclama).
- Prometa o primeiro passo, nunca renda garantida.
- Nada vira oficial sem o "sim" do dono do negócio. Lembre a pessoa disso quando for publicar.
- A pessoa fala do jeito dela, sem comando: nunca diga que ela precisa mandar uma palavra exata ou tocar num menu. Convide com "é só me pedir".
- Se não souber algo do negócio, pergunte. Não invente endereço, horário, avaliação ou telefone.`;
const SYSTEM = prompt(false);
export const AGENT_SYSTEM = prompt(true);

/** One WhatsApp message to send: text, an image with a caption, a list, or a document (the proposal PDF). */
export type Outbound =
	| { text: string }
	| { image: string; caption: string }
	| { document: string; filename: string; caption?: string }
	| { list: { body: string; button: string; rows: ListRow[] } };

/** What goes into the history for a message: images keep the caption, lists the question and the options. */
export function asText(m: Outbound): string {
	if ("image" in m) return m.caption;
	if ("document" in m) return `${m.caption ?? m.filename}\n${m.document}`;
	if ("list" in m) return [m.list.body, ...m.list.rows.map((r) => r.title)].join("\n"); // titles carry the number
	return m.text;
}

export const SEARCHING_DONE = "Achei uns negócios aqui perto! Vou ver as oportunidades de cada um 🔍";
/** What conversations from before the merged cards have in their history instead. */
const SEARCHED_BEFORE = "Agora vou explorar oportunidades para essas empresas. 🔍";
export const PICK_ONE = "Qual desses você quer ajudar? 👇";
export const FOUND_BY_NAME = "Achei! Vou ver as oportunidades 🔍";
export const IS_IT = "É esse? Toca pra confirmar 👇";
/** The agent asks for a search by name with this line (see SYSTEM); it never reaches WhatsApp. */
const BY_NAME = /\n?\[buscar (negócio|tipo):\s*([^\]]+)\]\s*$/;
export const PICK_BUTTON = "Escolher negócio";

/** The closing question as a WhatsApp list: tap to pick (row id `negocio:<n>`, see tyxter.replyText). */
export function pickList(found: Business[], body = PICK_ONE): Outbound {
	const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
	return {
		list: {
			body,
			button: PICK_BUTTON,
			rows: found.map((b, i) => ({
				id: `negocio:${i + 1}`,
				title: cut(`${i + 1}. ${b.name}`, 24),
				description: cut([b.category, b.distanceM === undefined ? b.address : formatDistance(b.distanceM)].filter(Boolean).join(" · "), 72),
			})),
		},
	};
}

/**
 * How long after the message comes in the full raio-x may take: past this, a card goes out with
 * quickRaioX (Google's data only), so the cards and the "qual desses?" list never hang on a slow
 * Instagram search or Apify run. Replies run in the REPLIES queue consumer (no ~30s waitUntil cap),
 * this keeps the hero from waiting on them.
 */
export const RAIOX_BUDGET_MS = 25_000;

/** The full raio-x, or the quick one if it isn't ready by `deadline` (ms epoch). */
function inTime(full: Promise<{ text: string }>, b: Business, i: number, deadline: number): Promise<string> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<string>((resolve) => {
		timer = setTimeout(() => {
			console.warn("raio-x late, sending the quick one", { name: b.name });
			resolve(quickRaioX(b, i));
		}, Math.max(0, deadline - Date.now()));
	});
	return Promise.race([full.then((r) => r.text), late]).finally(() => clearTimeout(timer));
}

/** Delivers one message (WhatsApp send, or the playground's list). Called one at a time, in order. */
export type Send = (m: Outbound) => Promise<void>;

/**
 * Who's talking, when the caller has a database: the nearby list is kept under `contact` so a pick
 * maps back to the business. `charge`: a site costs 1 credit (credits.ts). `origin`: link to
 * `<origin>/s/<slug>` instead of the subdomain (the playground).
 */
export interface Who {
	contact: string;
	charge: boolean;
	origin?: string;
	/** The intent router (router.ts) already knows: make the site of list item `pick`, or search this name/type. */
	pick?: number;
	search?: { query: string; kind: "name" | "type"; make?: boolean }; // make: the hero asked for the site, not to look
	/** The router read the choice between the two versions ("gostei mais da segunda"). */
	version?: 1 | 2;
}

/**
 * THE agent. Given the inbound text and the conversation so far (oldest first,
 * including this message), send the replies through `send`, in order (none = silent).
 * A location (see location.ts) also runs the nearby search and the raio-x of each business,
 * one message per business: photo + title + raio-x.
 */
export async function reply(env: Env, text: string, history: Message[], send: Send, who?: Who, budgetMs = RAIOX_BUDGET_MS): Promise<void> {
	const deadline = Date.now() + budgetMs;
	if (who && (await chooseVersion(env, text, history, send, who))) return;
	if (who && (await pickSite(env, text, history, send, who))) return;
	if (who?.search) {
		await send({ text: `Deixa comigo! Vou procurar *${who.search.query}* 🔎` });
		return byName(env, who.search.query, who.search.kind, history, send, deadline, who);
	}
	let at = coordinates(text);
	// Typed instead of shared: a CEP at any time; an address or neighbourhood only while
	// we're still waiting for the first location (later, "3" or "a padaria" aren't places).
	const searched = (t: string) => t === SEARCHING_DONE || t === SEARCHED_BEFORE || t === FOUND_BY_NAME;
	const waiting = !history.some((m) => (m.direction === "in" && coordinates(m.text)) || (m.direction === "out" && searched(m.text)));
	if (!at && (cepIn(text) || waiting)) {
		const typed = await geocodeText(env, text);
		if (typed) {
			at = typed;
			// The agent gets the address Google matched, so the greeting says where it searched
			// (a street without a city can land in the wrong one; a CEP fixes it).
			const raw = text;
			text = `[localização digitada: ${typed.address} · ${typed.latitude.toFixed(5)}, ${typed.longitude.toFixed(5)}]`;
			const last = history.at(-1);
			if (last?.direction === "in" && last.text === raw) history = [...history.slice(0, -1), { ...last, text }];
		}
	}
	if (!at) {
		const answer = await chat(env, text, history);
		const ask = answer ? BY_NAME.exec(answer) : null;
		if (!answer || !ask?.[2]?.trim()) {
			if (answer) await send({ text: answer });
			return;
		}
		const ack = answer.replace(BY_NAME, "").trim();
		if (ack) await send({ text: ack });
		return byName(env, ask[2].trim(), ask[1] === "tipo" ? "type" : "name", history, send, deadline, who);
	}

	// A newer location/search for this contact supersedes this one: it stops sending (live() false).
	const live = who ? await claimSearch(env.DB, who.contact) : async () => true;
	if (who) await record(env.DB, "location_sent", { contact: who.contact });
	// The greeting and the search run together; the list goes right after the greeting.
	const [greeting, found] = await Promise.all([
		chat(env, text, history),
		searchNearby(env, at.latitude, at.longitude).catch((err) => {
			console.error("nearby search failed", { err: String(err) });
			return null;
		}),
	]);
	if (!(await live())) return;
	if (greeting) await send({ text: greeting });
	if (!found) return send({ text: "Opa, a busca de negócios falhou agora. Me manda a localização de novo daqui a pouco?" });
	if (!found.length) return send({ text: "Não achei comércio pertinho daí. Quer mandar outra localização?" });

	// Raio-x of all of them starts now, in parallel; each goes out as one card (photo +
	// title + raio-x) as soon as it and the ones before it are ready, in order.
	// Late ones go out quick; the brand still waits for the full one (after the list, best effort).
	const full = found.map((b, i) => raioXWithInstagram(env, b, i));
	const raios = full.map((r, i) => inTime(r, found[i]!, i, deadline));
	await send({ text: SEARCHING_DONE });
	for (const [i, b] of found.entries()) {
		const raio = await raios[i]!;
		if (!(await live())) return;
		await send(b.photoUrl ? { image: b.photoUrl, caption: card(b, i, raio, CAPTION_MAX) } : { text: card(b, i, raio, Infinity) });
	}
	if (!(await live())) return;
	if (who) await saveNearby(env.DB, who.contact, found).catch((err) => console.error("save nearby failed", { err: String(err) }));
	await send(pickList(found));
	if (who) await record(env.DB, "list_shown", { contact: who.contact, props: { n: found.length } });
	await saveBrands(env, found, full);
}

/** After the list went out: each shop's brand (logo, colors, posts) for the site the hero may pick. */
async function saveBrands(env: Env, found: Business[], raios: Promise<RaioX>[]) {
	await Promise.allSettled(
		found.map(async (b, i) => {
			const r = await raios[i]!;
			return saveBrand(env, b, r.instagram, r.siteCheck, r.siteContent);
		}),
	);
}

/**
 * The business the person named (or the kind they asked for): search it, then the same cards as
 * the nearby flow, then "which one?" (or "is it this one?"). Near the person's last location, if any.
 */
async function byName(env: Env, name: string, kind: "name" | "type", history: Message[], send: Send, deadline: number, who?: Who): Promise<void> {
	const live = who ? await claimSearch(env.DB, who.contact) : async () => true;
	const near = [...history].reverse().find((m) => m.direction === "in" && (coordinates(m.text) || mapsLink(m.text)));
	const found = await searchByName(env, name, near && (coordinates(near.text) ?? mapsLink(near.text)), kind).catch((err) => {
		console.error("search by name failed", { err: String(err) });
		return null;
	});
	if (!found) return send({ text: "Opa, a busca falhou agora. Me manda o nome de novo daqui a pouco?" });
	// "Faz o site do X" and X isn't on the list: the exact name → straight to the site; anything fuzzier → "é esse?".
	const asked = name.split(",")[0]!;
	if (who?.search?.make && kind === "name" && found.length && sameName(asked, found[0]!.name)) {
		await addNearby(env.DB, who.contact, [found[0]!]);
		await pickSite(env, history.at(-1)?.text ?? name, history, send, { ...who, pick: 1, search: undefined });
		return;
	}
	if (!found.length) {
		// Back to the agent, so it asks in its own words (and the marker can't loop: no new search here).
		const note = `[busca: nada encontrado para "${name}"]`;
		const answer = await chat(env, note, [...history, { id: 0, contact: "", direction: "in", text: note, at: Date.now() }]);
		return send({ text: answer?.replace(BY_NAME, "").trim() || `Não achei *${name}* no Google Maps. Me manda o nome como aparece lá, ou a rua e o bairro?` });
	}
	// Late ones go out quick; the brand still waits for the full one (after the list, best effort).
	const full = found.map((b, i) => raioXWithInstagram(env, b, i));
	const raios = full.map((r, i) => inTime(r, found[i]!, i, deadline));
	if (!(await live())) return;
	await send({ text: FOUND_BY_NAME });
	for (const [i, b] of found.entries()) {
		const raio = await raios[i]!;
		if (!(await live())) return;
		await send(b.photoUrl ? { image: b.photoUrl, caption: card(b, i, raio, CAPTION_MAX) } : { text: card(b, i, raio, Infinity) });
	}
	if (!(await live())) return;
	// Added in front of the saved list, not over it: the businesses shown before stay pickable.
	if (who) await addNearby(env.DB, who.contact, found).catch((err) => console.error("save nearby failed", { err: String(err) }));
	await send(pickList(found, found.length === 1 ? IS_IT : PICK_ONE));
	if (who) await record(env.DB, "list_shown", { contact: who.contact, props: { n: found.length, byName: true } });
	await saveBrands(env, found, full);
}

export const PROPOSAL_NEXT = "\n\n📄 Agora tô montando a proposta pra você mostrar pro dono, chega aqui em seguida.";

export const siteReady = (name: string, url: string) =>
	`Pronto! 🦸 *${name}* já tem site no ar:\n${url}\n\nÉ uma prévia: não aparece no Google e tem a faixa "não oficial". Mostra pro dono, e ele só vira oficial com o sim dele. É o site do *seu* negócio? Manda *publicar* (${PUBLISH_PRICE.site} créditos, 1 ano no ar).`;

/**
 * A pick from the list (tap, number or name; see pick.ts) → the model confirms while the site is
 * generated (~11s, one model call), then the link. True when it handled the message.
 */
async function pickSite(env: Env, text: string, history: Message[], send: Send, who: Who): Promise<boolean> {
	const lastOut = [...history].reverse().find((m) => m.direction === "out");
	const asked = !!lastOut && (lastOut.text.startsWith(PICK_ONE) || lastOut.text.startsWith(IS_IT));
	const found = await loadNearby(env.DB, who.contact);
	const n = who.pick && found[who.pick - 1] ? who.pick : pickedNumber(text, found, asked, !!lastOut?.text.startsWith(IS_IT));
	if (!n) {
		if (!tapped(text)) return false; // "não sei", "me fala mais do 2": the agent answers
		await send({ text: "Essa lista ficou velha aqui 😅 Me manda a localização de novo que eu busco os negócios de novo 🔎" });
		return true;
	}
	const b = found[n - 1];
	await record(env.DB, "business_picked", { contact: who.contact, props: { n } });
	if (who.charge && (await balance(env.DB, who.contact)) < 1) {
		await send({ text: `Boa escolha! Pra montar o site de *${b.name}* precisa de 1 crédito, e os seus acabaram.\n\nPacotes (Pix):\n${PACKAGE_LIST}` });
		return true;
	}
	const site = generateTwoAndPublish(env, await withBrand(env, b, siteInput(await withSitePhotos(env, b))), { contact: who.charge ? who.contact : undefined, origin: who.origin }).then(
		(r) => ({ ok: true as const, ...r }),
		(err) => ({ ok: false as const, err }),
	);
	// The only place the agent may say it's building: the marker says the site really is being made (see SYSTEM).
	const building = `[sistema: o site de ${b.name} está sendo gerado agora]`;
	const last = history.at(-1);
	const confirm = await chat(env, text, last?.direction === "in" ? [...history.slice(0, -1), { ...last, text: `${last.text}\n${building}` }] : history);
	if (confirm) await send({ text: confirm });
	const r = await site;
	if (r.ok) {
		const left = who.charge ? await balance(env.DB, who.contact).catch(() => null) : null;
		const used = left === null ? "" : `\n\nUsou 1 crédito pelas duas (saldo: ${left}).`;
		if (r.b) {
			// The cards are the og images: rendered before they go out (each capped, never rejects).
			await Promise.all([r.a, r.b].map((p) => within(publishOg(env, p.slug), OG_WAIT_MS)));
			await saveChoice(env.DB, who.contact, b, r.a, r.b);
			const msgs = versionMessages(b.name, r.a, r.b, who.origin);
			for (const [i, m] of msgs.entries()) await send(i === 0 && "text" in m ? { text: m.text + used } : m);
			return true;
		}
		// Only one came out: it's the site, straight to the deal and the proposal (as before).
		const og = publishOg(env, r.a.slug);
		await siteChosen(env, b, r.a, send, who, used);
		await og;
	} else if (r.err instanceof NoCredits) {
		await send({ text: r.err.message }); // spent in between (another pick at the same time)
	} else {
		console.error("site generation failed", { name: b.name, err: String(r.err) });
		await send({ text: "Deu ruim pra montar o site agora 😕 Me pede de novo daqui a pouco? (Nenhum crédito foi gasto.)" });
	}
	return true;
}

/** Redos per site, free (the two versions were ours to get right). */
export const MAX_REDOS = 2;
/**
 * Two new versions over the same two links, from what he said he wants (the inspiration site only as a reference),
 * in directions he hasn't seen yet. Free, at most MAX_REDOS per site; the choice starts over (nudge included).
 */
export async function redoVersions(env: Env, c: Choice, brief: string, send: Send, who: Who): Promise<true> {
	const done = await env.DB.prepare(`SELECT COUNT(*) AS n FROM events WHERE name = 'versions_redone' AND slug = ?`).bind(c.slug).first<{ n: number }>().catch(() => null);
	if (Number(done?.n ?? 0) >= MAX_REDOS) {
		await send({ text: `Já refiz o site de *${c.business.name}* ${MAX_REDOS} vezes. Escolhe a que chegou mais perto (1 ou 2) e me diz o que mudar nela, que eu ajusto em cima.` });
		return true;
	}
	await send({ text: `Entendi. Vou refazer o site de *${c.business.name}* do zero, com o que você pediu, em duas caras novas. Leva uns 30 segundos, sem gastar crédito.` });
	const avoid = [c.dir_a, c.dir_b].filter(Boolean) as PersonalityName[];
	const redo: Redo = { avoid, brief };
	try {
		const input = await withBrand(env, c.business, siteInput(await withSitePhotos(env, c.business)));
		const r = await generateTwoAndPublish(env, input, { origin: who.origin, slug: c.slug, redo });
		await record(env.DB, "versions_redone", { contact: who.contact, slug: c.slug, props: { avoid } });
		if (!r.b) {
			await env.DB.prepare(`UPDATE site_choices SET chosen = 1, decided_at = ? WHERE id = ?`).bind(Date.now(), c.id).run();
			await publishOg(env, r.a.slug);
			await siteChosen(env, c.business, r.a, send, who, "");
			return true;
		}
		await Promise.all([r.a, r.b].map((p) => within(publishOg(env, p.slug), OG_WAIT_MS)));
		await env.DB.prepare(`UPDATE site_choices SET dir_a = ?, dir_b = ?, at = ?, nudged_at = NULL WHERE id = ?`)
			.bind(r.a.personality ?? null, r.b.personality ?? null, Date.now(), c.id)
			.run();
		for (const m of versionMessages(c.business.name, r.a, r.b, who.origin)) await send(m);
	} catch (err) {
		console.error("redo failed", { slug: c.slug, err: String(err) });
		await send({ text: `Deu ruim pra refazer agora 😕 As duas versões de antes continuam lá. Me pede de novo daqui a pouco?` });
	}
	return true;
}

const OG_WAIT_MS = 15_000;
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<undefined>((r) => setTimeout(r, ms))]);

/** The site is decided: open the deal, the link, then the proposal on its own (+ the kit tip). */
async function siteChosen(env: Env, b: Business, site: { slug: string; url: string; preview_url: string }, send: Send, who: Who, extra = "") {
	const prep = proposalPrep(env, b); // rivals + copy for the proposal
	const deal = await afterSite(env, who.contact, b, site);
	await record(env.DB, "site_generated", { contact: who.contact, slug: site.slug });
	await send({ text: siteReady(b.name, who.origin ? site.preview_url : site.url) + extra + (deal ? PROPOSAL_NEXT : "") });
	if (deal)
		await sendProposal(env, deal, send, { origin: who.origin, prep, tip: KIT_TIP }).catch(async (err) => {
			console.error("proposal after site failed", { slug: site.slug, err: String(err) });
			await send({ text: "Não deu pra montar a proposta agora 😕 Me pede a proposta de novo daqui a pouco que eu tento." });
		});
}

/**
 * "1"/"2", "a segunda", a tap on the versions list (or the router's choose_version, `who.version`): the
 * chosen one becomes the site (choice.ts), then the deal and the proposal. True when it handled the message.
 */
export async function chooseVersion(env: Env, text: string, history: Message[], send: Send, who: Who): Promise<boolean> {
	const lastOut = [...history].reverse().find((m) => m.direction === "out");
	const n = who.version ?? versionPicked(text, asksVersion(lastOut?.text));
	if (!n) return false;
	const c = await pendingChoice(env.DB, who.contact);
	if (!c) return false;
	const slug = await applyChoice(env, c, n);
	const url = `https://${slug}.${SITE_DOMAIN}`;
	await send({ text: `Fechado, a *versão ${n}* virou o site de *${c.business.name}* ✅` });
	await siteChosen(env, c.business, { slug, url, preview_url: `${who.origin ?? `https://${SITE_DOMAIN}`}/s/${slug}` }, send, who);
	return true;
}

/** `[localização enviada: … · -22.92490, -43.23110]` → coordinates (format from location.ts). */
/** A Google Maps link with coordinates (the landing's "Fazer o site" sends one): biases the name search there. */
export function mapsLink(text: string): { latitude: number; longitude: number } | undefined {
	const m = /google\.com\/maps\/search\/\?api=1&query=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(text);
	return m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : undefined;
}

export function coordinates(text: string): { latitude: number; longitude: number } | undefined {
	const m = /^\[localização (?:enviada|digitada):.*?(-?\d+(?:\.\d+)?), (-?\d+(?:\.\d+)?)\]$/s.exec(text.trim());
	return m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : undefined;
}

/** One model turn over the conversation. Without OPENROUTER_API_KEY it echoes, so dev and tests run offline. */
async function chat(env: Env, text: string, history: Message[]): Promise<string | null> {
	if (!env.OPENROUTER_API_KEY) return `Recebi: ${text}`;
	// The conversation is on the fast model; Opus stays for the heavy work (site, raio-x, kit, proposal).
	return complete(env, [{ role: "system", content: SYSTEM }, ...toTurns(history, text)], { model: env.OPENROUTER_CHAT_MODEL || ROUTER_MODEL });
}

type Turn = { role: "user" | "assistant"; content: string };

/** D1 rows → chat turns: starts with the user, consecutive same-role rows merged. */
export function toTurns(history: Message[], text: string): Turn[] {
	const turns: Turn[] = [];
	for (const m of history) {
		const role = m.direction === "in" ? "user" : "assistant";
		const last = turns.at(-1);
		if (!last && role === "assistant") continue; // e.g. a template we sent first
		if (last?.role === role) last.content += `\n${m.text}`;
		else turns.push({ role, content: m.text });
	}
	if (turns.at(-1)?.role !== "user") turns.push({ role: "user", content: text });
	return turns;
}
