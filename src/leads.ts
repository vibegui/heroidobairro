// Prospecting list for the heroes: businesses around a point, open ones without a site first.
// One Places (New) Nearby call, max 20 results. Used by the MCP tool `nearby_leads`.
import { trackCall } from "./usage.ts";
import type { Env } from "./db.ts";

export interface Lead {
	name: string;
	category?: string;
	address?: string;
	phone?: string;
	rating?: number;
	reviews?: number;
	website?: string;
	openNow?: boolean;
	mapsUrl?: string;
	distanceM: number;
}

const TYPES = [
	"bakery", "cafe", "coffee_shop", "restaurant", "snack_bar", "sandwich_shop", "acai_shop", "juice_shop",
	"ice_cream_shop", "confectionery", "butcher_shop", "beauty_salon", "hair_salon", "barber_shop", "nail_salon",
	"car_repair", "grocery_store", "convenience_store", "pet_store", "florist", "laundry", "tailor",
	"hardware_store", "clothing_store", "shoe_store", "book_store", "gift_shop", "bicycle_store",
];

const dist = (a: number, b: number, c: number, d: number) => {
	const r = (x: number) => (x * Math.PI) / 180;
	const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
	return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
};

export async function nearbyLeads(env: Env, latitude: number, longitude: number, radius = 500): Promise<Lead[]> {
	if (!env.GOOGLE_PLACES_API_KEY) throw new Error("GOOGLE_PLACES_API_KEY not set");
	await trackCall(env, "places.leads");
	const res = await fetch("https://places.googleapis.com/v1/places:searchNearby", {
		method: "POST",
		headers: {
			"content-type": "application/json",
			"X-Goog-Api-Key": env.GOOGLE_PLACES_API_KEY,
			"X-Goog-FieldMask":
				"places.displayName,places.primaryTypeDisplayName,places.location,places.rating,places.userRatingCount,places.websiteUri,places.googleMapsUri,places.shortFormattedAddress,places.nationalPhoneNumber,places.currentOpeningHours.openNow,places.businessStatus",
		},
		body: JSON.stringify({
			includedTypes: TYPES,
			maxResultCount: 20,
			rankPreference: "DISTANCE",
			languageCode: "pt-BR",
			locationRestriction: { circle: { center: { latitude, longitude }, radius: Math.min(Math.max(radius, 100), 2000) } },
		}),
		signal: AbortSignal.timeout(10_000),
	});
	if (!res.ok) throw new Error(`places ${res.status}: ${(await res.text()).slice(0, 200)}`);
	const { places = [] } = (await res.json()) as { places?: any[] };
	return places
		.filter((p) => p.businessStatus !== "CLOSED_PERMANENTLY")
		.map((p) => ({
			name: p.displayName?.text ?? "?",
			category: p.primaryTypeDisplayName?.text,
			address: p.shortFormattedAddress,
			phone: p.nationalPhoneNumber,
			rating: p.rating,
			reviews: p.userRatingCount,
			website: p.websiteUri,
			openNow: p.currentOpeningHours?.openNow,
			mapsUrl: p.googleMapsUri,
			distanceM: dist(latitude, longitude, p.location?.latitude ?? latitude, p.location?.longitude ?? longitude),
		}))
		.sort((a, b) => Number(!!a.website) - Number(!!b.website) || Number(a.openNow === false) - Number(b.openNow === false) || a.distanceM - b.distanceM);
}
