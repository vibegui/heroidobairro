// Tyxter: brokered WhatsApp Business API. Plain fetch, no SDK.
// Docs: https://tyxter.com/docs/ai/docs/api-reference/messages, .../webhooks

import { trackCall } from "./usage.ts";

export class TyxterError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		message: string,
	) {
		super(message);
	}
}

export async function tyxter<T = unknown>(
	env: { TYXTER_API_KEY?: string; TYXTER_API_BASE_URL?: string; DB?: D1Database },
	method: string,
	path: string,
	body?: unknown,
): Promise<T> {
	if (!env.TYXTER_API_KEY) throw new TyxterError(0, "no_api_key", "TYXTER_API_KEY not set");
	const base = (env.TYXTER_API_BASE_URL || "https://api.tyxter.com").replace(/\/+$/, "");
	const headers: Record<string, string> = { authorization: `Bearer ${env.TYXTER_API_KEY}` };
	if (body !== undefined) {
		headers["content-type"] = "application/json";
		if (method === "POST") headers["idempotency-key"] = crypto.randomUUID();
	}
	const res = await fetch(`${base}${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const text = await res.text();
	let json: any = {};
	try {
		json = text ? JSON.parse(text) : {};
	} catch {}
	if (!res.ok) {
		throw new TyxterError(
			res.status,
			json?.error?.code ?? `http_${res.status}`,
			json?.error?.message ?? `${method} ${path} failed`,
		);
	}
	// Billable: each accepted send (transport fee) and each payment created (initiation fee).
	if (method === "POST" && path === "/v1/messages") await trackCall(env, "tyxter.message");
	if (method === "POST" && path === "/v1/payments") await trackCall(env, "tyxter.payment_create");
	return json as T;
}

let senderCache = "";
/** The sending number: TYXTER_PHONE_NUMBER_ID, or else the project's first active number (cached per isolate). */
export async function senderId(env: Parameters<typeof tyxter>[0] & { TYXTER_PHONE_NUMBER_ID?: string }): Promise<string> {
	if (env.TYXTER_PHONE_NUMBER_ID) return env.TYXTER_PHONE_NUMBER_ID;
	if (senderCache) return senderCache;
	const { data } = await tyxter<{ data: { id: string; status: string }[] }>(env, "GET", "/v1/phone-numbers");
	senderCache = data.find((n) => n.status === "active")?.id ?? "";
	if (!senderCache) throw new TyxterError(0, "no_active_number", "no active phone number in this Tyxter project");
	return senderCache;
}

/** Free-form text: only valid inside the 24h window opened by an inbound message. */
export const sendText = async (
	env: Parameters<typeof tyxter>[0] & { TYXTER_PHONE_NUMBER_ID?: string },
	to: string,
	text: string,
) =>
	tyxter<{ id: string }>(env, "POST", "/v1/messages", {
		channel: "whatsapp",
		sender: { type: "whatsapp_phone_number", id: await senderId(env) },
		recipient: { type: "phone_e164", id: await sendTo(env, to) },
		message: { type: "text", text: { body: text } },
	});

/**
 * Native WhatsApp Pix (interactive order_details): shows the order and a "Copiar código Pix" button.
 * Meta requires a receiver key; it is not shown in the chat and payment goes by the dynamic code.
 */
export const sendPixOrder = async (
	env: Parameters<typeof tyxter>[0] & { TYXTER_PHONE_NUMBER_ID?: string; PIX_KEY?: string; PIX_KEY_TYPE?: string },
	to: string,
	o: { ref: string; item: string; amount: number; code: string; body: string },
) => {
	const brl = (value: number) => ({ value, offset: 100 });
	return tyxter<{ id: string }>(env, "POST", "/v1/messages", {
		channel: "whatsapp",
		sender: { type: "whatsapp_phone_number", id: await senderId(env) },
		recipient: { type: "phone_e164", id: await sendTo(env, to) },
		message: {
			type: "interactive",
			interactive: {
				type: "order_details",
				body: { text: o.body.slice(0, 1024) },
				action: {
					name: "review_and_pay",
					parameters: {
						reference_id: o.ref,
						type: "digital-goods",
						payment_type: "br",
						payment_settings: [
							{
								type: "pix_dynamic_code",
								// ponytail: placeholder key until PIX_KEY is set; the code carries the real receiver.
								pix_dynamic_code: { code: o.code, merchant_name: "Heroi do Bairro", key: env.PIX_KEY || "pix@heroidobairro.com.br", key_type: env.PIX_KEY_TYPE || "EMAIL" },
							},
						],
						currency: "BRL",
						total_amount: brl(o.amount),
						order: { status: "pending", items: [{ retailer_id: o.ref, name: o.item.slice(0, 60), amount: brl(o.amount), quantity: 1 }], subtotal: brl(o.amount), tax: brl(0) },
					},
				},
			},
		},
	});
};

/** Image by public URL (message.media.link), with an optional caption. Same 24h window rule. */
export const sendImage = async (
	env: Parameters<typeof tyxter>[0] & { TYXTER_PHONE_NUMBER_ID?: string },
	to: string,
	link: string,
	caption?: string,
) =>
	tyxter<{ id: string }>(env, "POST", "/v1/messages", {
		channel: "whatsapp",
		sender: { type: "whatsapp_phone_number", id: await senderId(env) },
		recipient: { type: "phone_e164", id: await sendTo(env, to) },
		message: { type: "media", media: { kind: "image", link, ...(caption ? { caption } : {}) } },
	});

/** Document (a PDF) by public URL; WhatsApp shows `filename`. Same 24h window rule. */
export const sendDocument = async (
	env: Parameters<typeof tyxter>[0] & { TYXTER_PHONE_NUMBER_ID?: string },
	to: string,
	link: string,
	filename: string,
	caption?: string,
) =>
	tyxter<{ id: string }>(env, "POST", "/v1/messages", {
		channel: "whatsapp",
		sender: { type: "whatsapp_phone_number", id: await senderId(env) },
		recipient: { type: "phone_e164", id: await sendTo(env, to) },
		message: { type: "media", media: { kind: "document", link, filename, ...(caption ? { caption } : {}) } },
	});

/** One option of a WhatsApp list message (Meta limits: title ≤ 24, description ≤ 72, id ≤ 200). */
export interface ListRow {
	id: string;
	title: string;
	description?: string;
}

/**
 * Interactive list: a button that opens up to 10 options; the tap comes back as
 * message.received with content.interactive.list_reply { id, title }. WhatsApp
 * Cloud API has no polls; this is the closest thing. Same 24h window rule.
 */
export const sendList = async (
	env: Parameters<typeof tyxter>[0] & { TYXTER_PHONE_NUMBER_ID?: string },
	to: string,
	body: string,
	button: string,
	rows: ListRow[],
) =>
	tyxter<{ id: string }>(env, "POST", "/v1/messages", {
		channel: "whatsapp",
		sender: { type: "whatsapp_phone_number", id: await senderId(env) },
		recipient: { type: "phone_e164", id: await sendTo(env, to) },
		message: {
			type: "interactive",
			interactive: {
				type: "list",
				body: { text: body.slice(0, 1024) },
				action: {
					button: button.slice(0, 20),
					sections: [{ rows: rows.slice(0, 10).map((r) => ({ id: r.id.slice(0, 200), title: r.title.slice(0, 24), ...(r.description ? { description: r.description.slice(0, 72) } : {}) })) }],
				},
			},
		},
	});

const PENDING = new Set(["accepted", "queued", "pending", "sending", "processing"]);

/**
 * POST /v1/messages only enqueues; Tyxter dispatches on its own, and an image
 * (Meta downloads the link first) can overtake an earlier one. To keep a burst
 * in order, wait until the previous message left the queue before sending the
 * next. Bounded: past `timeoutMs` it gives up waiting and the caller moves on.
 */
export async function waitDispatched(
	env: Parameters<typeof tyxter>[0],
	messageId: string,
	timeoutMs = 6000,
	stepMs = 400,
): Promise<string> {
	const deadline = Date.now() + timeoutMs;
	let status = "";
	while (Date.now() < deadline) {
		status = await tyxter<{ status?: string }>(env, "GET", `/v1/messages/${encodeURIComponent(messageId)}`)
			.then((m) => m.status ?? "")
			.catch(() => "");
		if (status && !PENDING.has(status)) return status;
		await new Promise((r) => setTimeout(r, stepMs));
	}
	return status || "timeout";
}

/** Marks read + shows typing indicator (~25s). */
export const markRead = (env: Parameters<typeof tyxter>[0], messageId: string) =>
	tyxter(env, "POST", `/v1/messages/${encodeURIComponent(messageId)}/typing`);

/**
 * The webhook's sender.id arrives without `+`, and Tyxter treats `5521…` and
 * `+5521…` as different identities (the reply then fails with
 * service_window_required). Always store and send E.164 with `+`.
 */
export function toE164(id: string): string {
	const t = id.trim();
	return /^\d{8,15}$/.test(t) ? `+${t}` : t;
}

/**
 * THE contact key (D1 `contact` everywhere): E.164, and a Brazilian mobile always with the 9th digit.
 * WhatsApp sent the same person as +558381811612 (the wa.me first message) and +5583981811612 (the rest),
 * so they became two contacts with two promos. Mobiles are 8 digits starting 6–9 after the DDD; landlines
 * (2–5) are left alone. Sends go to the id the contact last wrote from (`wa_ids`, see `sendTo`).
 */
export function contactKey(id: string): string {
	const e = toE164(id);
	const m = /^\+55(\d{2})([6-9]\d{7})$/.exec(e);
	return m ? `+55${m[1]}9${m[2]}` : e;
}

/** Where to send: the raw id the contact last wrote from (Tyxter's 24h window is per id), else the key. */
export async function sendTo(env: { DB?: D1Database }, contact: string): Promise<string> {
	if (!env.DB) return contact;
	try {
		const { results } = await env.DB.prepare(`SELECT wa_id FROM wa_ids WHERE contact = ?`).bind(contact).all<{ wa_id: string }>();
		return results[0]?.wa_id ?? contact;
	} catch {
		return contact; // no table yet (tests, first request)
	}
}

/**
 * A list/button tap as the agent reads it. Our business list uses ids
 * `negocio:<n>` (reply.ts), so the agent gets the number even though WhatsApp
 * cuts the title at 24 characters.
 */
export function replyText(r?: { id?: string; title?: string }): string | undefined {
	if (!r) return;
	const v = /^versao:([12])$/.exec(r.id ?? "")?.[1];
	if (v) return `[escolheu a versão ${v}]`;
	const n = /^negocio:(\d+)$/.exec(r.id ?? "")?.[1];
	return n ? `[escolheu o negócio ${n}: ${r.title ?? ""}]` : `[${r.title ?? r.id ?? "interactive"}]`;
}

/** Text of an inbound `message.received`; placeholders for non-text content. */
/**
 * The caption of an inbound photo, audio or document. Tyxter's webhook `content.media` comes without it
 * (seen 30/nov: "faz um cartão de amor pra minha esposa…" on a photo arrived as a photo alone); the raw
 * provider payload on GET /v1/messages/{id} keeps it (`payload.image.caption`). Undefined when there is none.
 */
export async function fetchCaption(env: Parameters<typeof tyxter>[0], messageId: string): Promise<string | undefined> {
	const m = await tyxter<{ payload?: any }>(env, "GET", `/v1/messages/${encodeURIComponent(messageId)}`);
	const c = m.payload?.[m.payload?.type]?.caption;
	return typeof c === "string" && c.trim() ? c.trim() : undefined;
}

export function inboundText(content: any): string {
	switch (content?.type) {
		case "text":
			return content.text?.body ?? "";
		case "media":
			if (content.media?.kind === "document") return `[documento: ${content.media.filename ?? "arquivo"}]${content.media.caption?.trim() ? ` ${content.media.caption.trim()}` : ""}`;
			return content.media?.caption?.trim() || `[${content.media?.voice ? "voice" : (content.media?.kind ?? "media")}]`;
		case "interactive": {
			const i = content.interactive;
			return replyText(i?.list_reply ?? i?.button_reply) ?? "[interactive]";
		}
		default:
			return `[${content?.type ?? "unknown"}]`;
	}
}

const TOLERANCE_S = 5 * 60;

/**
 * Headers tyxter-webhook-{id,timestamp,signature}; signature is hex
 * HMAC-SHA256 over `${timestamp}.${rawBody}` with the endpoint's signing secret.
 * A missing secret fails closed.
 */
export async function verifySignature(
	rawBody: string,
	headers: Headers,
	secret: string | undefined,
	nowMs = Date.now(),
): Promise<boolean> {
	const ts = headers.get("tyxter-webhook-timestamp");
	const sig = headers.get("tyxter-webhook-signature");
	if (!secret || !ts || !sig) return false;
	if (!(Math.abs(nowMs / 1000 - Number(ts)) <= TOLERANCE_S)) return false;
	const key = await crypto.subtle.importKey(
		"raw",
		new TextEncoder().encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["verify"],
	);
	const hex = sig.slice(sig.indexOf("=") + 1).trim(); // tolerate a `sha256=` prefix
	if (!/^[0-9a-fA-F]{64}$/.test(hex)) return false;
	const bytes = new Uint8Array(hex.match(/../g)!.map((b) => parseInt(b, 16)));
	// crypto.subtle.verify compares in constant time.
	return crypto.subtle.verify("HMAC", key, bytes, new TextEncoder().encode(`${ts}.${rawBody}`));
}

/**
 * Bytes of an inbound attachment (webhook `content.media`): Tyxter mints a 5-minute signed URL
 * (`GET /v1/media/{asset_id}/download-url`, or the path it gives in `media.download.path`), then the
 * bytes come from that URL with no API key. Throws past `maxBytes`.
 */
export async function downloadMedia(
	env: { TYXTER_API_KEY?: string; TYXTER_API_BASE_URL?: string },
	media: any,
	maxBytes: number,
): Promise<{ bytes: Uint8Array; mime: string }> {
	const asset = media?.asset_id ?? media?.id;
	const path = typeof media?.download?.path === "string" ? media.download.path : asset ? `/v1/media/${encodeURIComponent(asset)}/download-url` : undefined;
	if (!path) throw new Error(`media: no asset id (keys: ${Object.keys(media ?? {}).join(",")})`);
	const minted = await tyxter<{ download_url?: string; url?: string; method?: string }>(env, "GET", path);
	const url = minted.download_url ?? minted.url;
	if (!url) throw new Error("media: no download_url");
	const res = await fetch(url, { method: minted.method ?? "GET", signal: AbortSignal.timeout(20_000) });
	if (!res.ok) throw new Error(`media download ${res.status}`);
	if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new Error("media too large");
	const bytes = new Uint8Array(await res.arrayBuffer());
	if (bytes.length > maxBytes) throw new Error("media too large");
	return { bytes, mime: res.headers.get("content-type") ?? media?.mime_type ?? "" };
}

/** An inbound document (PDF, doc…): the webhook's `content.media` when it is one. */
export function inboundDocument(content: any): any | undefined {
	return content?.type === "media" && content.media?.kind === "document" ? content.media : undefined;
}

/** An inbound photo: the webhook's `content.media` when it is an image. */
export function inboundImage(content: any): any | undefined {
	return content?.type === "media" && content.media?.kind === "image" ? content.media : undefined;
}
