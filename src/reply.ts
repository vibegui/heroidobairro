import type { Env, Message } from "./db.ts";

// OpenRouter model id; override with the OPENROUTER_MODEL var without a code change.
export const DEFAULT_MODEL = "anthropic/claude-opus-5.5";
const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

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
 * Without OPENROUTER_API_KEY it echoes, so local dev and tests run offline.
 */
export async function reply(env: Env, text: string, history: Message[]): Promise<string | null> {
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
