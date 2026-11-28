import { afterEach, expect, mock, test } from "bun:test";
import { findLocation, isLocation } from "../src/location.ts";
import { inboundText } from "../src/tyxter.ts";
import { fakeD1, sign } from "./helpers.ts";
import app from "../src/index.ts";
import { PICK_ONE, SEARCHING_DONE } from "../src/reply.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

test("isLocation / findLocation", () => {
	expect(isLocation({ type: "unknown", unknown: { provider_type: "location" } })).toBe(true);
	expect(isLocation({ type: "unknown", unknown: { provider_type: "contacts" } })).toBe(false);
	expect(isLocation({ type: "text" })).toBe(false);
	expect(findLocation({ payload: { messages: [{ location: { latitude: "-22.9", longitude: -43.2, name: " Padaria ", address: "" } }] } })).toEqual({
		latitude: -22.9,
		longitude: -43.2,
		name: "Padaria",
		address: undefined,
	});
	expect(findLocation({ payload: { text: "oi" } })).toBeUndefined();
});

test("webhook: location → message read + reverse geocode → agent text", async () => {
	const DB = fakeD1();
	const env = { DB, TYXTER_API_KEY: "tx_sandbox_x", TYXTER_WEBHOOK_SIGNING_SECRET: "whsec_test", TYXTER_PHONE_NUMBER_ID: "cm_phone" };
	const urls: string[] = [];
	const bodies: any[] = [];
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		urls.push(u);
		if (init?.body && typeof init.body === "string" && init.body.startsWith("{")) bodies.push(JSON.parse(init.body));
		if (u.endsWith("/v1/messages/msg_loc")) return Response.json({ id: "msg_loc", payload: { location: { latitude: -22.9249, longitude: -43.2311 } } });
		if (u.startsWith("https://nominatim.openstreetmap.org/reverse")) {
			return Response.json({ address: { suburb: "Tijuca", city: "Rio de Janeiro", state: "Rio de Janeiro", road: "Rua Conde de Bonfim" } });
		}
		if (u.includes("overpass")) {
			return Response.json({ elements: [{ lat: -22.925, lon: -43.2311, tags: { name: "Padaria da Esquina", shop: "bakery" } }] });
		}
		return Response.json({ id: "msg_out", status: "sent" }); // send, and the dispatch poll between sends
	}) as any;

	const body = JSON.stringify({
		type: "message.received",
		data: { message_id: "msg_loc", sender: { type: "phone", id: "5521999990000" }, content: { type: "unknown", unknown: { provider_type: "location" } } },
	});
	const waits: Promise<unknown>[] = [];
	const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
	const res = await app.fetch(new Request("https://x/tyxter/webhook", { method: "POST", headers: await sign(body), body }), env, ctx as any);
	expect(res.status).toBe(200);
	await Promise.all(waits);

	const loc = "[localização enviada: Tijuca, Rio de Janeiro · Rua Conde de Bonfim · -22.92490, -43.23110]";
	expect(DB.raw.prepare("SELECT direction, text FROM messages ORDER BY id").all()).toEqual([
		{ direction: "in", text: loc },
		{ direction: "out", text: `Recebi: ${loc}` }, // echo: no OPENROUTER_API_KEY
		{ direction: "out", text: SEARCHING_DONE },
		{
			// One card: title + raio-x (OSM: no GOOGLE_PLACES_API_KEY, so no photo and it goes as text).
			direction: "out",
			text: [
				"*1. Padaria da Esquina* · 10 m\nPadaria\n🗺️ https://www.google.com/maps/search/?api=1&query=-22.925,-43.2311",
				"🎨 *Identidade visual*\n- sem fotos no Google",
				"🌐 *Site*\n- sem site",
				"📸 *Instagram*\n- não encontrado",
				"⭐ *Avaliações*\n- sem avaliações no Google",
				"👉 *Oportunidade*\n- *Site*: endereço, horário, fotos e WhatsApp num lugar só",
			].join("\n\n"),
		}, // raio-x from facts: no OPENROUTER_API_KEY
		{ direction: "out", text: `${PICK_ONE}\n1. Padaria da Esquina` }, // the list, as history text
	]);
	expect(urls.some((u) => u.endsWith("/v1/messages/msg_loc"))).toBe(true);
	expect(urls.filter((u) => u.endsWith("/v1/messages/msg_out")).length).toBe(3); // every send but the first waits for the previous one (4 messages)
	const list = bodies.find((b) => b?.message?.type === "interactive");
	expect(list.message.interactive).toEqual({
		type: "list",
		body: { text: PICK_ONE },
		action: { button: "Escolher negócio", sections: [{ rows: [{ id: "negocio:1", title: "1. Padaria da Esquina", description: "Padaria · 10 m" }] }] },
	});
});

test("a tap on the business list reaches the agent with the number", () => {
	const tap = (id: string, title: string) => inboundText({ type: "interactive", interactive: { type: "list_reply", list_reply: { id, title } } });
	expect(tap("negocio:3", "3. KiSucos")).toBe("[escolheu o negócio 3: 3. KiSucos]");
	expect(tap("outra:coisa", "Sim")).toBe("[Sim]");
	expect(inboundText({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "b1", title: "Quero" } } })).toBe("[Quero]");
});

test("webhook: list refused by Tyxter → the same question as text", async () => {
	const DB = fakeD1();
	const env = { DB, TYXTER_API_KEY: "tx_sandbox_x", TYXTER_WEBHOOK_SIGNING_SECRET: "whsec_test", TYXTER_PHONE_NUMBER_ID: "cm_phone" };
	const sent: any[] = [];
	globalThis.fetch = mock(async (url: any, init: any) => {
		const u = String(url);
		if (u.endsWith("/v1/messages/msg_loc")) return Response.json({ id: "msg_loc", payload: { location: { latitude: -22.9249, longitude: -43.2311 } } });
		if (u.startsWith("https://nominatim")) return Response.json({ address: { suburb: "Tijuca", city: "Rio de Janeiro" } });
		if (u.includes("overpass")) return Response.json({ elements: [{ lat: -22.925, lon: -43.2311, tags: { name: "Padaria da Esquina", shop: "bakery" } }] });
		if (!init?.body) return Response.json({ id: "msg_out", status: "sent" }); // dispatch poll between sends
		const body = JSON.parse(init.body);
		if (body.message?.type === "interactive") return Response.json({ error: { code: "invalid_message", message: "nope" } }, { status: 400 });
		sent.push(body.message);
		return Response.json({ id: "msg_out", status: "sent" });
	}) as any;
	const body = JSON.stringify({
		type: "message.received",
		data: { message_id: "msg_loc", sender: { type: "phone", id: "5521999990000" }, content: { type: "unknown", unknown: { provider_type: "location" } } },
	});
	const waits: Promise<unknown>[] = [];
	const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
	await app.fetch(new Request("https://x/tyxter/webhook", { method: "POST", headers: await sign(body), body }), env, ctx as any);
	await Promise.all(waits);
	expect(sent.at(-1)).toEqual({ type: "text", text: { body: `${PICK_ONE}\n1. Padaria da Esquina\n\nMe manda o número 👆` } });
});
