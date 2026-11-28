import Anthropic from "@anthropic-ai/sdk";
import type { Env, Message } from "./db.ts";

const MODEL = "claude-opus-5-5";

// Frozen: anything volatile (dates, names) goes in the messages, so the prefix caches.
const SYSTEM = `Você é o Herói do Bairro, um agente no WhatsApp (heroidobairro.com.br).
Quem fala com você é o herói: uma pessoa do bairro que usa IA pra resolver o problema de um comércio local (padaria, salão, oficina, mercadinho) e chega na loja com a solução pronta.

Você ajuda o herói a escolher um negócio do bairro, entender o que falta pra ele e montar a solução em uma de 4 vertentes:
1. Identidade visual: logo, cores e tipografia.
2. Site: no ar, com endereço, horário, fotos e WhatsApp.
3. Posts para redes sociais: arte e legenda prontas pra semana.
4. Sistema interno: nasce do que os clientes reclamam no Google (demora vira sistema de pedidos, horário vira agenda).

Como responder:
- Português do Brasil, tom de conversa de WhatsApp: curto, direto, caloroso. Uma ideia por mensagem, no máximo uns 5 parágrafos curtos.
- Formatação do WhatsApp: *negrito*, _itálico_, listas com "-" ou números. Nada de títulos com #, tabelas ou links em markdown.
- Faça uma pergunta por vez quando faltar informação (nome do negócio, bairro, o que o dono reclama).
- Prometa o primeiro passo, nunca renda garantida.
- Nada no ar vai pro público sem o "sim" do dono do negócio. Lembre o herói disso quando for publicar.
- Se não souber algo do negócio, pergunte. Não invente endereço, horário, avaliação ou telefone.`;

/**
 * THE agent. Given the inbound text and the conversation so far (oldest first,
 * including this message), return what to send back — or null to stay silent.
 * Without ANTHROPIC_API_KEY it echoes, so local dev and tests run offline.
 */
export async function reply(env: Env, text: string, history: Message[]): Promise<string | null> {
	if (!env.ANTHROPIC_API_KEY) return `Recebi: ${text}`;

	// Runs inside waitUntil (~30s after the ack), so one quick try.
	const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 25_000, maxRetries: 1 });
	const response = await client.beta.messages.create({
		model: MODEL,
		max_tokens: 2048,
		output_config: { effort: "low" }, // chat: low latency
		betas: ["server-side-fallback-2026-07-01"],
		fallbacks: "default", // a safety decline gets retried on another model
		cache_control: { type: "ephemeral" },
		system: SYSTEM,
		messages: toMessages(history, text),
	});

	if (response.stop_reason === "refusal") {
		console.warn("reply refused", { category: response.stop_details?.category });
		return "Essa eu não consigo te ajudar. Bora voltar pro negócio do bairro?";
	}
	const answer = response.content
		.flatMap((b) => (b.type === "text" ? [b.text] : []))
		.join("")
		.trim();
	return answer || null;
}

/** D1 rows → Messages API turns. Must start with the user; the API merges same-role runs. */
function toMessages(history: Message[], text: string): Anthropic.Beta.BetaMessageParam[] {
	const turns = history.map((m) => ({ role: m.direction === "in" ? "user" : "assistant", content: m.text }) as const);
	const first = turns.findIndex((t) => t.role === "user");
	const messages = first === -1 ? [] : turns.slice(first);
	if (messages.at(-1)?.role !== "user") messages.push({ role: "user", content: text });
	return messages;
}
