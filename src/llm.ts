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

export type Tool = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };
export type ToolCall = { name: string; args: Record<string, unknown> };

/** One OpenRouter chat completion. Runs inside waitUntil (~30s after the ack), so one try with a hard deadline. */
export async function complete(env: Env, messages: ChatMessage[], opts: Parameters<typeof call>[2] = {}): Promise<string | null> {
	return (await call(env, messages, opts)).content;
}

/** The same call with tools: the model answers with text, or asks for one tool (the first call wins). */
export async function completeWithTools(env: Env, messages: ChatMessage[], tools: Tool[], opts: Parameters<typeof call>[2] = {}) {
	return call(env, messages, { ...opts, tools });
}

async function call(
	env: Env,
	messages: ChatMessage[],
	{
		maxTokens = 2048,
		timeoutMs = 25_000,
		model,
		plugins,
		json,
		tools,
	}: {
		maxTokens?: number;
		timeoutMs?: number;
		model?: string; // default: OPENROUTER_MODEL or DEFAULT_MODEL
		plugins?: { id: string; [k: string]: unknown }[]; // e.g. [{ id: "web" }]: OpenRouter web search
		json?: boolean; // JSON object output, no reasoning (fast)
		tools?: Tool[];
	} = {},
): Promise<{ content: string | null; tool: ToolCall | null }> {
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
			...(tools ? { tools, tool_choice: "auto" } : {}),
			messages,
		}),
	});
	if (!res.ok) throw new Error(`openrouter ${res.status}: ${(await res.text()).slice(0, 300)}`);

	const data = (await res.json()) as {
		choices?: { message?: { content?: string | null; tool_calls?: { function?: { name?: string; arguments?: string } }[] } }[];
		usage?: { cost?: number; prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
	};
	const u = data.usage;
	await track(env, "openrouter", chosen, u?.total_tokens ?? 0, Number(u?.cost ?? 0), u && { in: u.prompt_tokens, out: u.completion_tokens });
	const msg = data.choices?.[0]?.message;
	const fn = msg?.tool_calls?.[0]?.function;
	let tool: ToolCall | null = null;
	if (fn?.name) {
		try {
			tool = { name: fn.name, args: fn.arguments ? JSON.parse(fn.arguments) : {} };
		} catch {
			tool = { name: fn.name, args: {} };
		}
	}
	return { content: msg?.content?.trim() || null, tool };
}
