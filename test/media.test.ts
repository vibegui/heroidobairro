import { afterEach, expect, test } from "bun:test";
import app from "../src/index.ts";
import { AUDIO_FAILED, AUDIO_MODEL, audioFormat, IMAGE_FAILED, MAX_AUDIO_BYTES } from "../src/media.ts";
import { ROUTER_MODEL } from "../src/router.ts";
import { fakeD1, SECRET, sign, toolReply } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

/** Tyxter (sends, media) + OpenRouter mocked. `llm(body)` answers each model call. */
function mock(llm: (body: any) => string, opts: { download?: number } = {}) {
	const calls = { sends: [] as string[], llm: [] as any[], downloads: 0 };
	globalThis.fetch = (async (url: any, init: any) => {
		const u = String(url);
		if (u.includes("openrouter.ai")) {
			const body = JSON.parse(init.body);
			calls.llm.push(body);
			const out = llm(body);
			return body.tools ? toolReply(out.startsWith("{") ? JSON.parse(out) : out) : Response.json({ choices: [{ message: { content: out } }] });
		}
		if (u.includes("/download-url")) {
			calls.downloads++;
			return opts.download ? new Response("{}", { status: opts.download }) : Response.json({ download_url: "https://blob.test/x" });
		}
		if (u.startsWith("https://blob.test")) return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/ogg" } });
		if (u.endsWith("/v1/messages") && init?.method === "POST") calls.sends.push(JSON.parse(init.body).message.text?.body ?? "");
		return Response.json({ id: "out_1", status: "sent" });
	}) as any;
	return calls;
}

async function post(media: unknown) {
	const DB = fakeD1();
	const env = { DB, TYXTER_API_KEY: "k", TYXTER_WEBHOOK_SIGNING_SECRET: SECRET, TYXTER_PHONE_NUMBER_ID: "ph", OPENROUTER_API_KEY: "k" };
	const body = JSON.stringify({ type: "message.received", data: { message_id: "wamid_m", sender: { id: "5521999990000", profile_name: "Ana" }, content: { type: "media", media } } });
	const waits: Promise<unknown>[] = [];
	const res = await app.fetch(new Request("https://x/tyxter/webhook", { method: "POST", headers: await sign(body), body }), env as any, { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} } as any);
	expect(res.status).toBe(200);
	await Promise.all(waits);
	return DB.raw.prepare("SELECT direction, text FROM messages ORDER BY id").all() as { direction: string; text: string }[];
}

const voice = { kind: "audio", voice: true, asset_id: "mda_1", mime_type: "audio/ogg; codecs=opus", status: "consumed", byte_length: 3, download: { method: "GET", path: "/v1/media/mda_1/download-url" } };
const photo = { kind: "image", asset_id: "mda_2", mime_type: "image/jpeg", status: "consumed", caption: "olha o cardápio", download: { method: "GET", path: "/v1/media/mda_2/download-url" } };

test("voice note → transcribed (pt-BR, input_audio) → saved as [áudio] and routed as if typed", async () => {
	const calls = mock((b) => (b.model === AUDIO_MODEL ? "quanto eu tenho de crédito?" : JSON.stringify({ action: "balance" })));
	const rows = await post(voice);
	const audio = calls.llm.find((b) => b.model === AUDIO_MODEL);
	expect(audio.messages[0].content[1]).toEqual({ type: "input_audio", input_audio: { data: "AQID", format: "ogg" } });
	const router = calls.llm.find((b) => b.tools);
	expect(router.model).toBe(ROUTER_MODEL);
	expect(router.messages.at(-1).content).toContain("[áudio] quanto eu tenho de crédito?");
	expect(rows[0]).toEqual({ direction: "in", text: "[áudio] quanto eu tenho de crédito?" });
	expect(calls.sends.join("\n")).toContain("10"); // the balance (promo credits), from the router's "balance"
});

test("photo with a caption → described with the caption → [imagem: …] legenda → router → reply", async () => {
	const calls = mock((b) => {
		if (b.tools) return "Vi o cardápio! Quer que eu coloque esses preços no site?";
		if (Array.isArray(b.messages[0].content)) return "Cardápio em lousa: Pão francês R$ 0,90. [teste]";
		return "Vi o cardápio! Quer que eu coloque esses preços no site?";
	});
	const rows = await post(photo);
	const vision = calls.llm[0];
	expect(vision.messages[0].content[0].text).toContain('com a legenda "olha o cardápio"');
	expect(vision.messages[0].content[1].image_url.url).toBe("data:image/jpeg;base64,AQID"); // not an image/* from the blob: jpeg
	expect(rows[0]!.text).toBe("[imagem: Cardápio em lousa: Pão francês R$ 0,90. teste] olha o cardápio"); // brackets stripped
	expect(calls.llm.find((b) => b.tools).messages.at(-1).content).toContain("[imagem: Cardápio");
	expect(calls.sends).toEqual(["Vi o cardápio! Quer que eu coloque esses preços no site?"]);
});

test("download fails → friendly ask to type, no model call, placeholder in the history", async () => {
	const calls = mock(() => "x", { download: 404 });
	const rows = await post(photo);
	expect(calls.llm).toHaveLength(0);
	expect(calls.sends).toEqual([IMAGE_FAILED]);
	expect(rows).toEqual([
		{ direction: "in", text: "[imagem] olha o cardápio" },
		{ direction: "out", text: IMAGE_FAILED },
	]);
});

test("size cap and Tyxter's failed descriptor: no download, ask to type", async () => {
	for (const media of [{ ...voice, byte_length: MAX_AUDIO_BYTES + 1 }, { ...voice, status: "failed", failure: { code: "media_too_large" } }]) {
		const calls = mock(() => "x");
		expect((await post(media))[0]).toEqual({ direction: "in", text: "[áudio]" });
		expect(calls.downloads).toBe(0);
		expect(calls.sends).toEqual([AUDIO_FAILED]);
	}
});

test("no speech in the note → ask to type", async () => {
	const calls = mock(() => "[sem fala]");
	await post(voice);
	expect(calls.sends).toEqual([AUDIO_FAILED]);
});

test("audioFormat", () => {
	expect(audioFormat("audio/ogg")).toBe("ogg");
	expect(audioFormat("audio/mpeg")).toBe("mp3");
	expect(audioFormat("audio/mp4")).toBe("m4a");
	expect(audioFormat("audio/aac")).toBe("aac");
	expect(audioFormat("")).toBe("ogg");
});
