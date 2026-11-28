// WhatsApp location messages. Tyxter doesn't model them yet: the webhook says
// content.type "unknown" with unknown.provider_type "location", and the
// coordinates only live in the raw provider payload of GET /v1/messages/{id}
// (https://tyxter.com/docs/ai/docs/messaging-capabilities). The payload shape is
// not a stable contract, so we look for the first object holding latitude+longitude.

import { tyxter } from "./tyxter.ts";

export interface Location {
	latitude: number;
	longitude: number;
	name?: string; // a place the contact picked, if any
	address?: string;
}

/** True for an inbound location (the webhook's `content`). */
export const isLocation = (content: any) =>
	content?.type === "location" || (content?.type === "unknown" && content.unknown?.provider_type === "location");

/** Depth-first search for `{ latitude, longitude }` (numbers or numeric strings). */
export function findLocation(value: unknown, depth = 0): Location | undefined {
	if (!value || typeof value !== "object" || depth > 8) return;
	const o = value as Record<string, unknown>;
	const lat = Number(o.latitude);
	const lng = Number(o.longitude);
	if (o.latitude != null && o.longitude != null && Number.isFinite(lat) && Number.isFinite(lng)) {
		const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
		return { latitude: lat, longitude: lng, name: str(o.name), address: str(o.address) };
	}
	for (const v of Object.values(o)) {
		const found = findLocation(v, depth + 1);
		if (found) return found;
	}
}

/** Coordinates of an inbound location: from the webhook body if present, else the message read. */
export async function fetchLocation(
	env: Parameters<typeof tyxter>[0],
	messageId: string,
	webhookData?: unknown,
): Promise<Location | undefined> {
	const inline = findLocation(webhookData);
	if (inline) return inline;
	const msg = await tyxter<Record<string, unknown>>(env, "GET", `/v1/messages/${encodeURIComponent(messageId)}`);
	const loc = findLocation(msg);
	if (!loc) console.warn("location: no coordinates in message", { messageId, keys: Object.keys(msg.payload ?? msg) });
	return loc;
}

export interface Place {
	neighbourhood?: string;
	city?: string;
	state?: string;
	road?: string;
}

/**
 * Reverse geocode with OpenStreetMap Nominatim (free, 1 req/s, needs a real
 * User-Agent: https://operations.osmfoundation.org/policies/nominatim/).
 * Best effort: undefined on any failure.
 */
export async function reverseGeocode(lat: number, lng: number): Promise<Place | undefined> {
	try {
		const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=pt-BR&lat=${lat}&lon=${lng}`;
		const res = await fetch(url, {
			headers: { "user-agent": "HeroiDoBairro/1.0 (+https://heroidobairro.com.br)" },
			signal: AbortSignal.timeout(4_000),
		});
		if (!res.ok) return;
		const a = ((await res.json()) as { address?: Record<string, string> }).address;
		if (!a) return;
		return {
			neighbourhood: a.suburb ?? a.neighbourhood ?? a.quarter ?? a.city_district,
			city: a.city ?? a.town ?? a.village ?? a.municipality,
			state: a.state,
			road: a.road,
		};
	} catch {
		return;
	}
}

/**
 * What the agent reads for a location message, e.g.
 * `[localização enviada: Tijuca, Rio de Janeiro · Rua Conde de Bonfim · -22.92340, -43.23210]`
 */
export async function locationText(loc: Location): Promise<string> {
	const place = await reverseGeocode(loc.latitude, loc.longitude);
	const area = [...new Set([place?.neighbourhood, place?.city, place?.state].filter(Boolean))].join(", ");
	const parts = [
		area,
		loc.name,
		loc.address ?? place?.road,
		`${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`,
	].filter(Boolean);
	return `[localização enviada: ${parts.join(" · ")}]`;
}
