// Inbound voice notes/audio and photos → text the rest of the flow reads as if typed (router → commands → reply).
// Voice: transcribed in pt-BR by an audio model on OpenRouter (input_audio part) → "[áudio] <transcrição>".
// Photo: described by a vision model with the caption and the last messages → "[imagem: <descrição>] <legenda>",
// so later turns keep what was in it. Download or model failure → a friendly "digita pra mim?", never a guess.
import type { Env, Message } from "./db.ts";
import { complete } from "./llm.ts";
import { base64 } from "./make.ts";
import { ROUTER_MODEL } from "./router.ts";
import { downloadMedia } from "./tyxter.ts";

export const MAX_AUDIO_BYTES = 10_000_000;
export const MAX_IMAGE_BYTES = 8_000_000;
/** Audio in: ~US$0.002 per minute of speech (measured), 2-4 s per note; override with OPENROUTER_AUDIO_MODEL. */
export const AUDIO_MODEL = "google/gemini-3.8-flash";

export const AUDIO_FAILED = "Não consegui ouvir esse áudio 😕 Me escreve o que você falou?";
export const IMAGE_FAILED = "Não consegui abrir essa imagem 😕 Manda de novo, ou me escreve o que tem nela?";

/** An inbound photo or audio (voice note or file): the webhook's `content.media` when it is one. */
export function inboundMedia(content: any): { kind: "image" | "audio"; [k: string]: unknown } | undefined {
	const m = content?.type === "media" ? content.media : undefined;
	return m?.kind === "image" || m?.kind === "audio" ? m : undefined;
}

/** The message as the agent reads it, or `fail` (what to tell the hero) with a placeholder for the history. */
export async function mediaText(env: Env, media: any, history: Message[]): Promise<{ text: string; fail?: string }> {
	const caption = typeof media?.caption === "string" ? media.caption.trim() : "";
	const audio = media?.kind === "audio";
	const fail = { text: [audio ? "[áudio]" : "[imagem]", caption].filter(Boolean).join(" "), fail: audio ? AUDIO_FAILED : IMAGE_FAILED };
	try {
		if (media?.status === "failed") throw new Error(`tyxter media failed: ${media.failure?.code}`);
		const max = audio ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
		if (Number(media?.byte_length) > max) throw new Error("media too large");
		const file = await downloadMedia(env, media, max);
		const mime = (file.mime || String(media?.mime_type ?? "")).split(";")[0]!.trim().toLowerCase();
		if (audio) {
			const said = await transcribe(env, file.bytes, mime);
			return said ? { text: `[áudio] ${said}` } : fail;
		}
		const seen = await describe(env, file.bytes, mime.startsWith("image/") ? mime : "image/jpeg", caption, history);
		return seen ? { text: [`[imagem: ${seen}]`, caption].filter(Boolean).join(" ") } : fail;
	} catch (err) {
		console.error("inbound media failed", { kind: media?.kind, err: String(err) });
		return fail;
	}
}

const NO_SPEECH = "[sem fala]";

async function transcribe(env: Env, bytes: Uint8Array, mime: string): Promise<string | null> {
	const out = await complete(
		env,
		[
			{
				role: "user",
				content: [
					{ type: "text", text: `Transcreva este áudio de WhatsApp em português do Brasil, exatamente o que a pessoa falou. Responda só com a transcrição, sem aspas nem comentários. Se não tiver fala, responda ${NO_SPEECH}.` },
					{ type: "input_audio", input_audio: { data: base64(bytes), format: audioFormat(mime) } },
				],
			},
		],
		{ model: env.OPENROUTER_AUDIO_MODEL || AUDIO_MODEL, maxTokens: 1500, timeoutMs: 30_000 },
	);
	const said = out?.replace(/\s+/g, " ").trim();
	return said && !said.includes(NO_SPEECH) ? said.slice(0, 2000) : null;
}

/** OpenRouter's input_audio format from the MIME type. WhatsApp voice notes are audio/ogg (Opus). */
export function audioFormat(mime: string): string {
	const sub = mime.split("/")[1] ?? "";
	return ({ mpeg: "mp3", mp3: "mp3", mp4: "m4a", "x-m4a": "m4a", aac: "aac", wav: "wav", "x-wav": "wav", flac: "flac", amr: "amr" } as Record<string, string>)[sub] ?? "ogg";
}

const clip = (s: string, n = 200) => (s.length > n ? `${s.slice(0, n)}…` : s);

async function describe(env: Env, bytes: Uint8Array, mime: string, caption: string, history: Message[]): Promise<string | null> {
	const recent = history.slice(-6).map((m) => `${m.direction === "in" ? "usuário" : "nós"}: ${clip(m.text)}`).join("\n");
	const out = await complete(
		env,
		[
			{
				role: "user",
				content: [
					{
						type: "text",
						text: `Um usuário do Herói do Bairro (ele faz sites e apresentações pra comércios do bairro pelo WhatsApp) mandou esta imagem${caption ? ` com a legenda "${caption}"` : ""}.
Conversa até aqui:
${recent || "(nenhuma)"}

Descreva a imagem pra quem vai responder sem vê-la, em português, numa frase ou duas: o que é (cardápio, fachada, logo, print de site, slide, produto, foto do lugar…) e o que importa pra conversa (num print: o que parece errado, ex. texto cortado; numa fachada ou logo: as cores principais e o nome escrito).
Se tiver texto que importa (cardápio, preços, nome da loja, horário, mensagem de erro), copie exatamente o que dá pra ler com certeza, ex. "Pão francês R$ 1,00; Café R$ 5,00". O que estiver borrado, cortado ou pequeno demais: diga que não dá pra ler. Nunca adivinhe nome, número ou preço.
Não fale de autorização, privacidade ou consentimento: a foto é dele. Num print com várias fotos (perfil do Instagram, galeria), diga que é uma grade de fotos e o que elas mostram.
Até 700 caracteres, texto corrido, sem markdown, sem colchetes, sem comentar a qualidade da foto se ela estiver boa.`,
					},
					{ type: "image_url", image_url: { url: `data:${mime};base64,${base64(bytes)}` } },
				],
			},
		],
		{ model: env.OPENROUTER_VISION_MODEL || ROUTER_MODEL, maxTokens: 600, timeoutMs: 30_000 },
	);
	const seen = out?.replace(/\s+/g, " ").replace(/[[\]]/g, "").trim();
	return seen ? seen.slice(0, 900) : null;
}
