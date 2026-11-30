import type { Env } from "./db.ts";
import { track } from "./usage.ts";

// OpenRouter model id; override with the OPENROUTER_MODEL var without a code change.
export const DEFAULT_MODEL = "anthropic/claude-opus-5.5";
const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

/** OpenAI-style content: text, or text + images by URL (vision) + files (a PDF as a data: URL; OpenRouter passes it natively) + audio. */
export type ChatMessage = {
	role: "system" | "user" | "assistant";
	content:
		| string
		| (
				| { type: "text"; text: string }
				| { type: "image_url"; image_url: { url: string } }
				| { type: "file"; file: { filename: string; file_data: string } }
				| { type: "input_audio"; input_audio: { data: string; format: string } } // base64 audio (src/media.ts)
		  )[];
};

/** One OpenRouter chat completion. Runs inside waitUntil (~30s after the ack), so one try with a hard deadline. */
export async function complete(
	env: Env,
	messages: ChatMessage[],
	{
		maxTokens = 2048,
		timeoutMs = 25_000,
		model,
		plugins,
		json,
	}: {
		maxTokens?: number;
		timeoutMs?: number;
		model?: string; // default: OPENROUTER_MODEL or DEFAULT_MODEL
		plugins?: { id: string; [k: string]: unknown }[]; // e.g. [{ id: "web" }]: OpenRouter web search
		json?: boolean; // JSON object output, no reasoning (the intent router: fast)
	} = {},
): Promise<string | null> {
	const chosen = model || env.OPENROUTER_MODEL || DEFAULT_MODEL;
	const res = await fetch(ENDPOINT, {
		method: "POST",
		signal: AbortSignal.timeout(timeoutMs),
		headers: {
			authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
			"content-type": "application/json",
			"http-referer": "https://heroidobairro.com.br", // app attribution on openrouter.ai
			"x-title": "Heroi do Bairro",
		},
		body: JSON.stringify({
			model: chosen,
			usage: { include: true }, // response carries usage.cost (USD, what OpenRouter charged)
			max_tokens: maxTokens,
			...(json ? { response_format: { type: "json_object" } } : { reasoning: { effort: "low" } }), // chat: low latency
			...(plugins ? { plugins } : {}),
			messages,
		}),
	});
	if (!res.ok) throw new Error(`openrouter ${res.status}: ${(await res.text()).slice(0, 300)}`);

	const data = (await res.json()) as {
		choices?: { message?: { content?: string | null } }[];
		usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
	};
	const u = data.usage;
	await track(env, "openrouter", chosen, u?.total_tokens ?? 0, Number(u?.cost ?? 0), u && { in: u.prompt_tokens, out: u.completion_tokens });
	return data.choices?.[0]?.message?.content?.trim() || null;
}
