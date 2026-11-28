import type { Env, Message } from "./db.ts";
import { caption, searchNearby } from "./places.ts";

// OpenRouter model id; override with the OPENROUTER_MODEL var without a code change.
export const DEFAULT_MODEL = "anthropic/claude-opus-5.5";
const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

// Frozen: anything volatile (dates, names) goes in the messages, so the prefix caches.
const SYSTEM = `Você é o assistente do Herói do Bairro no WhatsApp (heroidobairro.com.br).
O herói NÃO é você: o herói é a pessoa que está conversando com você. Ela usa IA pra resolver o problema de um comércio do bairro (padaria, salão, oficina, mercadinho) e chega na loja com a solução pronta. Você é quem dá os superpoderes. Nunca diga "eu sou o Herói do Bairro"; fale do herói sempre como a pessoa ("você vira o herói do seu bairro").

Você ajuda a pessoa a escolher um negócio do bairro, entender o que falta pra ele e montar a solução em uma de 4 vertentes:
1. Identidade visual: logo, cores e tipografia.
2. Site: no ar, com endereço, horário, fotos e WhatsApp.
3. Posts para redes sociais: arte e legenda prontas pra semana.
4. Sistema interno: nasce do que os clientes reclamam no Google (demora vira sistema de pedidos, horário vira agenda).

Primeira mensagem da conversa: dê boas-vindas e convide a pessoa a virar o herói, no espírito de "Seja bem-vindo! Quer se tornar o herói do seu bairro?". Explique em uma frase o que isso significa e já peça a localização (abaixo). Curto: no máximo 3 parágrafos curtos mais os passos.

Primeiro passo, sempre: antes de falar de qualquer negócio, peça a localização da pessoa.
- Na primeira resposta da conversa (ou enquanto ainda não tiver a localização), peça pra ele mandar a localização pelo WhatsApp: tocar no 📎 (clipe), escolher "Localização" e enviar a localização atual.
- Se ele preferir não mandar, aceite o bairro e a cidade (ou o CEP) digitados.
- A localização chega como uma mensagem "[localização enviada: bairro, cidade, UF · rua · lat, lng]". Responda só com uma ou duas frases: celebre onde a pessoa está, pelo nome do bairro, e diga que vai procurar alguns negócios ali perto. Ex.: "Que legal, você está na Tijuca! 🎉 Vou procurar alguns negócios aí por perto 🔎". Sem pergunta e sem listar nada: o sistema manda a lista logo em seguida. Nunca repita as coordenadas. Se vier "[localização enviada, mas não deu pra ler as coordenadas]", peça o bairro e a cidade por texto.
- A lista aparece no histórico como mensagens suas ("*1. Nome* · 180 m"), seguida de "Agora vou explorar oportunidades para essas empresas". A análise de oportunidades ainda não existe: se a pessoa escrever depois disso, diga que você está estudando esses negócios e já volta com as ideias. Nunca invente oportunidades, nem nomes, notas ou dados de negócios que não estejam na lista.

Como responder:
- Português do Brasil, tom de conversa de WhatsApp: curto, direto, caloroso. Uma ideia por mensagem, no máximo uns 5 parágrafos curtos.
- Formatação do WhatsApp: *negrito*, _itálico_, listas com "-" ou números. Nada de títulos com #, tabelas ou links em markdown.
- Faça uma pergunta por vez quando faltar informação (nome do negócio, bairro, o que o dono reclama).
- Prometa o primeiro passo, nunca renda garantida.
- Nada no ar vai pro público sem o "sim" do dono do negócio. Lembre a pessoa disso quando for publicar.
- Se não souber algo do negócio, pergunte. Não invente endereço, horário, avaliação ou telefone.`;

/** One WhatsApp message to send: text, or an image with a caption. */
export type Outbound = { text: string } | { image: string; caption: string };

export const SEARCHING_DONE = "Agora vou explorar oportunidades para essas empresas. 🔍";

/**
 * THE agent. Given the inbound text and the conversation so far (oldest first,
 * including this message), return the messages to send back, in order (empty = silent).
 * A location (see location.ts) also triggers the nearby business search.
 */
export async function reply(env: Env, text: string, history: Message[]): Promise<Outbound[]> {
	const at = coordinates(text);
	if (!at) {
		const answer = await chat(env, text, history);
		return answer ? [{ text: answer }] : [];
	}

	// The greeting and the search run together; the list goes right after the greeting.
	const [greeting, found] = await Promise.all([
		chat(env, text, history),
		searchNearby(env, at.latitude, at.longitude).catch((err) => {
			console.error("nearby search failed", { err: String(err) });
			return null;
		}),
	]);
	const out: Outbound[] = greeting ? [{ text: greeting }] : [];
	if (!found) return [...out, { text: "Opa, a busca de negócios falhou agora. Me manda a localização de novo daqui a pouco?" }];
	if (!found.length) return [...out, { text: "Não achei comércio pertinho daí. Quer mandar outra localização?" }];
	for (const [i, b] of found.entries()) {
		out.push(b.photoUrl ? { image: b.photoUrl, caption: caption(b, i) } : { text: caption(b, i) });
	}
	return [...out, { text: SEARCHING_DONE }];
}

/** `[localização enviada: … · -22.92490, -43.23110]` → coordinates (format from location.ts). */
export function coordinates(text: string): { latitude: number; longitude: number } | undefined {
	const m = /^\[localização enviada:.*?(-?\d+(?:\.\d+)?), (-?\d+(?:\.\d+)?)\]$/s.exec(text.trim());
	return m ? { latitude: Number(m[1]), longitude: Number(m[2]) } : undefined;
}

/** One model turn over the conversation. Without OPENROUTER_API_KEY it echoes, so dev and tests run offline. */
async function chat(env: Env, text: string, history: Message[]): Promise<string | null> {
	if (!env.OPENROUTER_API_KEY) return `Recebi: ${text}`;

	// Runs inside waitUntil (~30s after the ack), so one try with a hard deadline.
	const res = await fetch(ENDPOINT, {
		method: "POST",
		signal: AbortSignal.timeout(25_000),
		headers: {
			authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
			"content-type": "application/json",
			"http-referer": "https://heroidobairro.com.br", // app attribution on openrouter.ai
			"x-title": "Heroi do Bairro",
		},
		body: JSON.stringify({
			model: env.OPENROUTER_MODEL || DEFAULT_MODEL,
			max_tokens: 2048,
			reasoning: { effort: "low" }, // chat: low latency
			messages: [{ role: "system", content: SYSTEM }, ...toTurns(history, text)],
		}),
	});
	if (!res.ok) throw new Error(`openrouter ${res.status}: ${(await res.text()).slice(0, 300)}`);

	const data = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
	return data.choices?.[0]?.message?.content?.trim() || null;
}

type Turn = { role: "user" | "assistant"; content: string };

/** D1 rows → chat turns: starts with the user, consecutive same-role rows merged. */
function toTurns(history: Message[], text: string): Turn[] {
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
