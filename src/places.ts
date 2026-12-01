// Nearby local businesses for the hero to help. Google Places (New) when
// GOOGLE_PLACES_API_KEY is set (photos, rating, website); OpenStreetMap
// (Overpass) otherwise, so dev works without a key (no photos, no ratings).

import { trackCall } from "./usage.ts";

/** A Google review as shown on Maps (public): author, their avatar and profile link. */
export type ReviewSample = { rating: number; text: string; when?: string; author?: string; authorPhoto?: string; authorUri?: string };

export interface Business {
	name: string;
	category?: string;
	distanceM?: number; // from the searched point; none when found by name
	rating?: number;
	reviews?: number;
	website?: string;
	photoUrl?: string; // public image URL, no API key in it
	mapsUrl?: string;
	address?: string; // short, e.g. "R. Visconde de Pirajá, 100 - Ipanema"
	// For the raio-x (Google only):
	photos?: string[]; // up to 4 public image URLs; photos[0] === photoUrl
	ownerPhotos?: number; // how many of the place's photos the business uploaded itself
	photoCount?: number;
	reviewSamples?: ReviewSample[]; // up to 5, Google's "most relevant"
	placeId?: string; // Google's place id: the site's photos/reviews are refetched by it
	phone?: string;
	hasHours?: boolean;
	openingHours?: string[]; // Google's weekdayDescriptions, e.g. "segunda-feira: 07:00–20:00" (for the site)
}

// Walking distance; and per group Google returns 20 by popularity, so a wider circle trades the
// neighbourhood's loved bakery (755 m) for famous places farther away.
const RADIUS_M = 900;
const POOL = 5; // candidates we fetch photos for
const PICK = 3; // shown: the ones with a photo first (Valls), in rank order

// Places Table A types for the neighbourhood trade (bakeries, salons, repair shops…), in 3 groups: one
// search per group, by popularity. A single "20 closest" search came back as 20 shops of the galeria
// the hero was standing in (Vitrine de Ipanema). Bakeries can't share a group with cafés and
// restaurants (more popular, they take the 20): with them, the bakery with 3.300 reviews was lost.
const GOOGLE_GROUPS = [
	["bakery", "confectionery", "butcher_shop", "beauty_salon", "hair_salon", "barber_shop", "nail_salon"],
	["cafe", "coffee_shop", "snack_bar", "sandwich_shop", "acai_shop", "juice_shop", "ice_cream_shop", "restaurant", "pizza_restaurant", "bar"],
	[
		"car_repair", "laundry", "tailor", "locksmith", "bicycle_store", "hardware_store", "grocery_store", "convenience_store", "market",
		"pet_store", "florist", "shoe_store", "book_store", "gift_shop", "clothing_store",
	],
];

export async function searchNearby(
	env: PlacesEnv,
	latitude: number,
	longitude: number,
): Promise<Business[]> {
	if (env.GOOGLE_PLACES_API_KEY) {
		try {
			return await searchGoogle(env, latitude, longitude);
		} catch (err) {
			console.error("google places failed, trying OpenStreetMap", { err: String(err) });
		}
	}
	return rank(await searchOsm(latitude, longitude)).slice(0, PICK);
}

/** The hero's best shot: places without a website first, then the closest. */
const rank = <T extends Business>(list: T[]) =>
	[...list].sort((a, b) => Number(!!a.website) - Number(!!b.website) || (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity));

/** PICK of the ranked candidates, the ones with a photo first (stable: rank order otherwise). */
export const preferPhotos = <T extends Business>(ranked: T[]) =>
	[...ranked].sort((a, b) => Number(!a.photoUrl) - Number(!b.photoUrl)).slice(0, PICK);

type PlacePhoto = { name?: string; authorAttributions?: { displayName?: string }[]; widthPx?: number; heightPx?: number };
const norm = (s = "") => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** The business's own photo (author = the place's name: usually the storefront or
 *  logo) over customer snapshots; else Google's first. */
export function pickPhoto(photos: PlacePhoto[] | undefined, placeName: string | undefined): string | undefined {
	const own = placeName && photos?.find((ph) => ph.authorAttributions?.some((a) => norm(a.displayName) === norm(placeName)));
	return (own || photos?.[0])?.name;
}

const FIELDS = [
	"id", "displayName", "primaryTypeDisplayName", "location", "rating", "userRatingCount", "websiteUri", "googleMapsUri",
	"photos.name", "photos.authorAttributions", "photos.widthPx", "photos.heightPx", "businessStatus", "shortFormattedAddress", "reviews",
	"nationalPhoneNumber", "regularOpeningHours.weekdayDescriptions", "types",
].map((f) => `places.${f}`).join(",");

/** Places needs its key; DB (optional) records each call's cost (src/usage.ts). */
export type PlacesEnv = { GOOGLE_PLACES_API_KEY?: string; DB?: D1Database };

type GoogleBusiness = Business & { photoNames: string[]; ghost: Ghost; types?: string[] };

/** 0 = fine; 1 = doubtful, shown only after the rest; 2 = gone, left out. */
type Ghost = 0 | 1 | 2;
const STALE_MS = 2 * 365 * 24 * 3600_000;
// A review saying the place is gone ("fechou as portas", "não existe mais"). Not a bare "fechado":
// "estava fechado no domingo" is a complaint, not a closure.
const CLOSED_RE =
	/fech(ou|ado|ada|aram)( as portas| definitivamente| de vez| permanentemente| ha \w+ (meses|anos))|nao (existe|funciona|esta funcionando|atende) mais|encerr(ou|aram|ado|ada) (as |suas )?atividades|mudou de endereco|\bfaliu\b|permanently closed|closed down|no longer (exists|open)/;
/**
 * Listings Google still calls OPERATIONAL (nobody flagged them closed) that the hero shouldn't walk to:
 * 2 when a review says it closed, or there is no sign of life at all (no reviews, photos or phone);
 * 1 when the newest review is over 2 years old, or there is no phone (often someone's home, "só para
 * convidados", and no way to reach an owner).
 */
export function ghostLevel(p: any, now = Date.now()): Ghost {
	const reviews: any[] = p.reviews ?? [];
	if (reviews.some((r) => CLOSED_RE.test(norm(r.text?.text ?? r.originalText?.text)))) return 2;
	if (!p.userRatingCount && !p.photos?.length && !p.nationalPhoneNumber) return 2;
	const times = reviews.map((r) => Date.parse(r.publishTime)).filter((t) => !Number.isNaN(t));
	if (times.length && now - Math.max(...times) > STALE_MS) return 1;
	return p.nationalPhoneNumber ? 0 : 1;
}

// "Queridinho" (locally loved, still without a site): the hero's best pitch, and what makes the demo.
const LOVED_MIN_REVIEWS = 20;
const loved = (b: GoogleBusiness) => !b.website && b.ghost === 0 && (b.reviews ?? 0) >= LOVED_MIN_REVIEWS;
/** Reviews × rating, a little less the farther (half at 1 km). */
export const lovedScore = (b: Business) => ((b.reviews ?? 0) * (b.rating ?? 0)) / (1 + (b.distanceM ?? 0) / 1000);

/** The building of an address, street + number ("Galeria X - R. Visc. de Pirajá, 580 - Lj 221" →
 *  "visc de piraja 580"); none without a street and a number. */
export function buildingOf(address?: string): string | undefined {
	const m = /\b(?:r|rua|av|avenida|al|alameda|tv|travessa|estr|estrada|pca|praca|lgo|largo|rod|rodovia)\.?\s+([^,\-]+?),?\s+(\d+)\b/.exec(norm(address));
	return m ? `${m[1].replace(/[^a-z0-9]+/g, " ").trim()} ${m[2]}` : undefined;
}

/** The first per building: a galeria's 20 shops are one stop for the hero, and filled the whole list. */
const onePerBuilding = <T extends Business>(list: T[]) => {
	const seen = new Set<string>();
	return list.filter((b) => {
		const at = buildingOf(b.address);
		if (!at) return true;
		if (seen.has(at)) return false;
		seen.add(at);
		return true;
	});
};

// Not a hero's pitch (29/nov: Vans Outlet, Instituto Chão, a party venue with 4 reviews): a chain or franchise
// decides its site at HQ; an association, church or school isn't a shop. ponytail: a short brand list + words.
const CHAINS =
	/\b(outlet|franquia|vans|nike|adidas|havaianas|cacau show|kopenhagen|brasil cacau|boticario|natura|subway|mcdonald ?s|burger king|bob ?s|habib ?s|starbucks|chilli beans|hering|renner|riachuelo|c ?& ?a|americanas|drogasil|droga raia|pacheco|pague menos|spoleto|china in box|giraffas|outback|domino ?s|pizza hut|kfc|casa do pao de queijo|chiquinho|oakberry|sodie|mundo verde|petz|cobasi|oticas carol|oticas diniz|arezzo|reserva|lupo|centauro|kalunga|madero|coco bambu|jeronimo|fran ?s cafe)\b/;
const NOT_A_SHOP_TYPES = /church|place_of_worship|mosque|synagogue|hindu_temple|school|university|association|organization|non_profit|community_center|city_hall|government/;
const NOT_A_SHOP_NAMES = /^(instituto|associacao|ong|igreja|paroquia|templo|escola|colegio|creche|faculdade|universidade|fundacao|sindicato|centro comunitario)\b/;
/** Chains, franchises, associations, churches, schools: out of nearby / by type. */
export const notAPitch = (b: { name: string; types?: string[] }) => {
	const n = norm(b.name).replace(/[^a-z0-9&]+/g, " ");
	return CHAINS.test(n) || NOT_A_SHOP_NAMES.test(n) || !!b.types?.some((t) => NOT_A_SHOP_TYPES.test(t));
};
/** Fewer reviews than this: too little life to pitch (only shown when nothing better is around). */
export const MIN_REVIEWS = 20;

/** Gone ones and non-pitches out; the loved ones without a site first (best `lovedScore` first), then the rest
 *  in rank order with the doubtful ones last, then the ones with < MIN_REVIEWS (fillers); one per building. */
function curate(ranked: GoogleBusiness[]): GoogleBusiness[] {
	const live = ranked.filter((b) => b.ghost < 2 && !notAPitch(b));
	const top = live.filter(loved).sort((a, b) => lovedScore(b) - lovedScore(a));
	const few = (b: GoogleBusiness) => (b.reviews ?? 0) < MIN_REVIEWS;
	const rest = live.filter((b) => !loved(b) && !few(b)).sort((a, b) => a.ghost - b.ghost);
	const fillers = live.filter((b) => !loved(b) && few(b)).sort((a, b) => a.ghost - b.ghost);
	return onePerBuilding([...top, ...rest, ...fillers]);
}

async function placesApi(env: PlacesEnv, method: "searchNearby" | "searchText", body: object): Promise<any[]> {
	const key = env.GOOGLE_PLACES_API_KEY!;
	await trackCall(env, `places.${method}`);
	const res = await fetch(`https://places.googleapis.com/v1/places:${method}`, {
		method: "POST",
		signal: AbortSignal.timeout(8_000),
		headers: { "content-type": "application/json", "x-goog-api-key": key, "x-goog-fieldmask": FIELDS },
		body: JSON.stringify({ languageCode: "pt-BR", regionCode: "BR", ...body }),
	});
	if (!res.ok) throw new Error(`places ${res.status}: ${(await res.text()).slice(0, 300)}`);
	const { places = [] } = (await res.json()) as { places?: any[] };
	return places.filter((p) => p.businessStatus === undefined || p.businessStatus === "OPERATIONAL");
}

/** A Places (New) result → Business; distance only when there is a point to measure from. */
function fromGoogle(p: any, from?: { latitude: number; longitude: number }): GoogleBusiness {
	return {
		name: p.displayName?.text ?? "?",
		category: p.primaryTypeDisplayName?.text,
		distanceM: from ? distance(from.latitude, from.longitude, p.location?.latitude, p.location?.longitude) : undefined,
		rating: p.rating,
		reviews: p.userRatingCount,
		website: p.websiteUri,
		mapsUrl: p.googleMapsUri,
		address: p.shortFormattedAddress,
		// The business's own photo first (Gui's #9: storefront/logo over customer snapshots), then the rest.
		photoNames: [pickPhoto(p.photos, p.displayName?.text), ...(p.photos ?? []).map((f: PlacePhoto) => f.name)]
			.filter((n, i, all): n is string => !!n && all.indexOf(n) === i)
			.slice(0, 4),
		photoCount: p.photos?.length ?? 0,
		ownerPhotos: (p.photos ?? []).filter((f: PlacePhoto) =>
			f.authorAttributions?.some((a) => !!p.displayName?.text && norm(a.displayName) === norm(p.displayName.text)),
		).length,
		reviewSamples: reviewsOf(p),
		placeId: p.id,
		phone: p.nationalPhoneNumber,
		hasHours: !!p.regularOpeningHours,
		openingHours: p.regularOpeningHours?.weekdayDescriptions,
		ghost: ghostLevel(p),
		types: p.types,
	};
}

/** Photos as public URLs: the media endpoint with skipHttpRedirect returns a googleusercontent
 *  URL that is safe to hand to WhatsApp (no key in it). */
async function withPhotos(env: PlacesEnv, list: GoogleBusiness[]): Promise<Business[]> {
	await Promise.all(
		list.map(async (b) => {
			const urls = await Promise.all(b.photoNames.map((name) => photoUri(env, name)));
			b.photos = urls.filter((u): u is string => !!u);
			b.photoUrl = b.photos[0];
		}),
	);
	return list.map(({ photoNames: _, ghost: __, types: ___, ...b }) => b);
}

async function searchGoogle(env: PlacesEnv, latitude: number, longitude: number): Promise<Business[]> {
	const found = await Promise.allSettled(
		GOOGLE_GROUPS.map((includedTypes) =>
			placesApi(env, "searchNearby", {
				includedTypes,
				excludedTypes: ["supermarket"], // Google's types are loose: chain supermarkets came in as "bakery"
				maxResultCount: 20,
				rankPreference: "POPULARITY",
				locationRestriction: { circle: { center: { latitude, longitude }, radius: RADIUS_M } },
			}),
		),
	);
	const ok = found.filter((r): r is PromiseFulfilledResult<any[]> => r.status === "fulfilled");
	if (!ok.length) throw (found[0] as PromiseRejectedResult).reason; // all down: OpenStreetMap
	// A place in two groups (a café that is also a bakery) comes once.
	const byId = new Map(ok.flatMap((r) => r.value).map((p) => [p.id ?? `${p.displayName?.text}|${p.location?.latitude},${p.location?.longitude}`, p]));
	const places = [...byId.values()];
	// Photos only for the top POOL; then the PICK shown are the ones whose photo came back,
	// so every card can be an image.
	// 0 m: pinned to the very point searched, i.e. a listing with no address of its own (Google puts it on
	// the neighbourhood's centre: "Voluntário da pátria número 1", no photo, no phone). Not a shop to visit.
	const pool = curate(rank(places.map((p) => fromGoogle(p, { latitude, longitude })).filter((b) => b.distanceM !== 0))).slice(0, POOL);
	return preferPhotos(await withPhotos(env, pool));
}

/**
 * A business the person named ("Gajos d'Ouro, Ipanema") or a kind of business in a place
 * ("padaria, Leblon") → up to PICK, near the person's location when we have it. Businesses only:
 * a street or a neighbourhood isn't a match. By name, the result must share a word with the name
 * asked (Google always finds *something*: "Padaria Zxqwerty" came back as any bakery); by type,
 * ranked like the nearby search. Needs GOOGLE_PLACES_API_KEY ([] without it).
 */
export async function searchByName(
	env: PlacesEnv,
	query: string,
	near?: { latitude: number; longitude: number },
	kind: "name" | "type" = "name",
): Promise<Business[]> {
	if (!env.GOOGLE_PLACES_API_KEY) return [];
	const places = await placesApi(env, "searchText", {
		textQuery: query,
		pageSize: kind === "type" ? 10 : PICK + 2,
		...(near ? { locationBias: { circle: { center: near, radius: kind === "type" ? 3_000 : 20_000 } } } : {}),
	});
	const name = query.split(",")[0];
	const found = places
		.filter((p) => !(p.types ?? []).every((t: string) => GEO_TYPES.has(t) || t === "political" || t === "geocode"))
		.filter((p) => kind === "type" || namesMatch(name, p.displayName?.text ?? ""));
	if (kind === "type") {
		// "padaria, Leblon, Rio de Janeiro": the ones in the neighbourhood asked (Google mixes in others;
		// the city doesn't count, every result shares it).
		const place = query.split(",")[1] ?? "";
		const there = found.filter((p) => sharesWord(place, p.shortFormattedAddress ?? ""));
		const pool = curate(rank((there.length ? there : found).map((p) => fromGoogle(p, near)))).slice(0, POOL);
		return preferPhotos(await withPhotos(env, pool));
	}
	return withPhotos(env, found.slice(0, PICK).map((p) => fromGoogle(p, near)));
}

// Words that don't tell one business from another: "Padaria do Zé" is about "ze".
const KIND_WORDS = new Set(
	("padaria confeitaria restaurante bar lanchonete loja salao barbearia mercado mercadinho oficina cafe cafeteria pizzaria " +
		"acougue farmacia academia studio estudio casa do da de dos das e o a os as seu dona sr sra the").split(" "),
);
const nameWords = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !KIND_WORDS.has(w));
/** The result's name has a distinctive word of the asked name (or the name is all generic words). */
export function namesMatch(asked: string, found: string): boolean {
	const want = nameWords(asked);
	if (!want.length) return true;
	const have = new Set(nameWords(found));
	return want.some((w) => have.has(w));
}

/**
 * The same name, not just a shared word: "mercado imperial" ≠ "Mercado Imperial do Cosme Velho" (29/nov: generated
 * with no "é esse?"). Same distinctive words both ways; kind words ("mercado", "padaria") don't count.
 */
export function sameName(asked: string, found: string): boolean {
	const want = new Set(nameWords(asked));
	const have = new Set(nameWords(found));
	return want.size > 0 && want.size === have.size && [...want].every((w) => have.has(w));
}

/**
 * Same-category places around a business (the proposal's "quem está perto"), Google's relevance
 * order, the business itself out, no photos. [] without the key, a category or an address.
 */
export async function searchCompetitors(
	env: PlacesEnv,
	b: { name: string; category?: string; address?: string },
): Promise<Business[]> {
	if (!env.GOOGLE_PLACES_API_KEY || !b.category || !b.address) return [];
	const places = await placesApi(env, "searchText", { textQuery: `${b.category} perto de ${b.address}`, pageSize: 10 });
	const key = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
	return places
		.map((p) => fromGoogle(p))
		.filter((c) => key(c.name) !== key(b.name) && c.ghost < 2)
		.map(({ photoNames: _, ghost: __, types: ___, ...c }) => c);
}

/** Places (New) reviews → ours, with the author's public name, avatar and profile (as Maps shows them). */
export const reviewsOf = (p: any): ReviewSample[] =>
	(p.reviews ?? [])
		.filter((r: any) => r.text?.text)
		.map((r: any) => ({
			rating: r.rating,
			text: r.text.text,
			when: r.relativePublishTimeDescription,
			author: r.authorAttribution?.displayName || undefined,
			authorPhoto: /^https:\/\//.test(r.authorAttribution?.photoUri ?? "") ? r.authorAttribution.photoUri : undefined,
			authorUri: /^https:\/\//.test(r.authorAttribution?.uri ?? "") ? r.authorAttribution.uri : undefined,
		}));

const own = (ph: PlacePhoto, placeName?: string) => !!placeName && !!ph.authorAttributions?.some((a) => norm(a.displayName) === norm(placeName));
/**
 * The site's banner: the business's own photo, landscape, first (Google's order otherwise).
 * ponytail: "no people in the hero" isn't detectable from Places metadata (no labels); add a vision check if it matters.
 */
export function heroFirst(photos: PlacePhoto[], placeName?: string): PlacePhoto[] {
	const score = (ph: PlacePhoto) => (own(ph, placeName) ? 2 : 0) + ((ph.widthPx ?? 0) > (ph.heightPx ?? 0) ? 1 : 0);
	const best = photos.reduce<PlacePhoto | undefined>((b, ph) => (!b || score(ph) > score(b) ? ph : b), undefined);
	return best ? [best, ...photos.filter((ph) => ph !== best)] : [];
}

const SITE_PHOTOS = 10;
/**
 * The business picked to become a site (one per site, not per card): up to 10 photos, the banner first at
 * 1600 px, the rest at 800, + its reviews with authors. By place id (Place Details), else found again by
 * name + address (Text Search; older sites have no id). undefined without the key or a match.
 */
export async function placeForSite(
	env: PlacesEnv,
	b: { placeId?: string; name: string; address?: string },
): Promise<{ placeId?: string; photos: string[]; reviewSamples: ReviewSample[] } | undefined> {
	if (!env.GOOGLE_PLACES_API_KEY) return;
	let p: any;
	if (b.placeId) {
		await trackCall(env, "places.details");
		const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(b.placeId)}?languageCode=pt-BR`, {
			signal: AbortSignal.timeout(8_000),
			headers: { "x-goog-api-key": env.GOOGLE_PLACES_API_KEY, "x-goog-fieldmask": "id,displayName,photos,reviews" },
		});
		if (res.ok) p = await res.json();
	}
	if (!p) {
		const found = await placesApi(env, "searchText", { textQuery: [b.name, b.address].filter(Boolean).join(", "), pageSize: 3 });
		p = found.find((f) => namesMatch(b.name, f.displayName?.text ?? ""));
	}
	if (!p) return;
	const ordered = heroFirst((p.photos ?? []).filter((ph: PlacePhoto) => ph.name), p.displayName?.text).slice(0, SITE_PHOTOS);
	const urls = await Promise.all(ordered.map((ph, i) => photoUri(env, ph.name!, i === 0 ? 1600 : 800)));
	return { placeId: p.id, photos: urls.filter((u): u is string => !!u), reviewSamples: reviewsOf(p) };
}

async function photoUri(env: PlacesEnv, name: string, width = 800): Promise<string | undefined> {
	const key = env.GOOGLE_PLACES_API_KEY!;
	try {
		await trackCall(env, "places.photo");
		const r = await fetch(
			`https://places.googleapis.com/v1/${name}/media?maxWidthPx=${width}&skipHttpRedirect=true&key=${encodeURIComponent(key)}`,
			{ signal: AbortSignal.timeout(5_000) },
		);
		if (r.ok) return ((await r.json()) as { photoUri?: string }).photoUri;
	} catch {}
}


// Overpass: named shops/amenities/crafts around the point, chains (brand tag) out.
// Public instances are often slow or down, so ask a few at once and take the first answer.
const OVERPASS = [
	"https://overpass-api.de/api/interpreter",
	"https://maps.mail.ru/osm/tools/overpass/api/interpreter",
	"https://overpass.private.coffee/api/interpreter",
];
const OSM_RADIUS_M = 800;

async function searchOsm(latitude: number, longitude: number): Promise<Business[]> {
	const around = `(around:${OSM_RADIUS_M},${latitude},${longitude})`;
	const query = `[out:json][timeout:12];(
		nwr["shop"]["name"][!"brand"]${around};
		nwr["amenity"~"^(cafe|restaurant|fast_food|ice_cream|bar)$"]["name"][!"brand"]${around};
		nwr["craft"]["name"]${around};
	);out center tags 80;`;
	const ask = async (url: string) => {
		const res = await fetch(url, {
			method: "POST",
			signal: AbortSignal.timeout(8_000), // it's the fallback: fail fast
			headers: {
				accept: "application/json",
				"content-type": "application/x-www-form-urlencoded",
				"user-agent": "HeroiDoBairro/1.0 (+https://heroidobairro.com.br)",
			},
			body: `data=${encodeURIComponent(query)}`,
		});
		if (!res.ok) throw new Error(`overpass ${res.status}`);
		return ((await res.json()) as { elements?: any[] }).elements ?? [];
	};
	const elements = await Promise.any(OVERPASS.map(ask));
	return elements.map((e) => {
		const t = e.tags ?? {};
		const lat = e.lat ?? e.center?.lat;
		const lon = e.lon ?? e.center?.lon;
		return {
			name: t.name,
			category: osmLabel(t.shop ?? t.amenity ?? t.craft),
			distanceM: distance(latitude, longitude, lat, lon),
			website: t.website ?? t["contact:website"],
			mapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`,
		};
	});
}

const OSM_LABELS: Record<string, string> = {
	bakery: "Padaria", cafe: "Café", restaurant: "Restaurante", fast_food: "Lanchonete", ice_cream: "Sorveteria",
	bar: "Bar", hairdresser: "Salão de beleza", beauty: "Estética", butcher: "Açougue", convenience: "Mercadinho",
	supermarket: "Mercado", greengrocer: "Hortifruti", clothes: "Loja de roupas", shoes: "Loja de calçados",
	pet: "Pet shop", florist: "Floricultura", hardware: "Loja de ferragens", laundry: "Lavanderia", tailor: "Costureira",
	confectionery: "Doceria", optician: "Ótica", car_repair: "Oficina", bicycle: "Bicicletaria", books: "Livraria",
	stationery: "Papelaria", gift: "Loja de presentes", mobile_phone: "Loja de celular", kiosk: "Banca",
	photo: "Estúdio de fotografia", photographer: "Fotógrafo", pastry: "Confeitaria", deli: "Delicatessen",
	beverages: "Bebidas", alcohol: "Adega", cosmetics: "Cosméticos", jewelry: "Joalheria", furniture: "Móveis",
	electronics: "Eletrônicos", variety_store: "Loja de variedades", dry_cleaning: "Lavanderia", copyshop: "Copiadora",
	shoemaker: "Sapateiro", locksmith: "Chaveiro", tattoo: "Estúdio de tatuagem", massage: "Massagem",
	sports: "Artigos esportivos", toys: "Brinquedos", music: "Loja de música", tobacco: "Tabacaria", nutrition_supplements: "Suplementos",
};

export const osmLabel = (tag?: string) => (tag ? (OSM_LABELS[tag] ?? tag.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())) : undefined);

/** Haversine, meters. */
export function distance(lat1: number, lon1: number, lat2: number, lon2: number): number {
	const rad = Math.PI / 180;
	const a =
		Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
		Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
	return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(a)));
}

export const formatDistance = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);

/** WhatsApp limit for an image caption. */
export const CAPTION_MAX = 1024;

/**
 * One business as one WhatsApp message: title (name · distance, category) and its raio-x
 * (identity, site, Instagram, reviews, opportunity). The raio-x's own title line is
 * replaced by ours. Under the title, the Google Maps link, so the hero can look it up (the Instagram
 * one is in its section). Cut to fit a caption: the longest sections lose bullets from the end first;
 * the title, the link and the opportunity are never cut.
 */
export function card(b: Business, i: number, raio: string, max = CAPTION_MAX): string {
	// Found by name: no distance, so the address tells which one it is.
	const title = b.distanceM === undefined ? `*${i + 1}. ${b.name}*` : `*${i + 1}. ${b.name}* · ${formatDistance(b.distanceM)}`;
	const head = [
		title,
		b.category,
		b.distanceM === undefined && b.address && `📍 ${b.address}`,
		b.mapsUrl && `🗺️ ${b.mapsUrl.replace(/&g_mp=[^&]*/, "")}`, // g_mp: Google's tracking, half the link
	].filter(Boolean).join("\n");
	const blocks = [[head], ...raio.split("\n\n").slice(1).map((s) => s.split("\n"))];
	const text = () => blocks.map((x) => x.join("\n")).join("\n\n");
	while (text().length > max) {
		const cuttable = blocks.slice(1, -1).filter((x) => x.length > 2); // keep each heading + 1 bullet
		if (!cuttable.length) return `${text().slice(0, max - 1)}…`;
		cuttable.reduce((a, x) => (x.join("").length > a.join("").length ? x : a)).pop();
	}
	return text();
}

// What counts as "a place someone typed" in a Places text search: geography, not a business.
const GEO_TYPES = new Set([
	"postal_code", "street_address", "premise", "subpremise", "route", "neighborhood", "sublocality",
	"sublocality_level_1", "sublocality_level_2", "locality", "administrative_area_level_2", "administrative_area_level_3",
]);

/** "oi, tô em Botafogo, Rio" → "Botafogo, Rio": greetings and "moro em"-style lead-ins out. */
export function placeIn(text: string): string {
	let t = text.trim().replace(/^((oi+|ol[aá]|opa|e a[ií]|eai|salve|bom dia|boa tarde|boa noite|tudo bem\??)[\s,!.]*)+/i, "");
	const lead = /\b(moro|estou|t[oô]|fico|sou|trabalho)\s+(em|no|na|de|do|da|perto d[oae])\s+/i.exec(t);
	if (lead) t = t.slice(lead.index + lead[0].length);
	return t.replace(/^(no |na )?bairro\s+(d[oae]\s+)?/i, "").replace(/[\s.!?]+$/, "");
}

const GENERIC = new Set(["avenida", "bairro", "cidade", "estado", "brasil", "perto", "aqui", "rua"]);
const words = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !GENERIC.has(w));
/** Some word (4+ letters, not generic) of `a` is a word of `b`, ignoring case and accents. */
export const sharesWord = (a: string, b: string) => {
	const bw = new Set(words(b));
	return words(a).some((w) => bw.has(w));
};

/** A CEP anywhere in the text: "18111160", "18111-160", "18.111-160". */
export const cepIn = (text: string) => /\b(\d{2})\.?(\d{3})-?(\d{3})\b/.exec(text)?.slice(1).join("");

/**
 * A typed CEP, address or neighbourhood → coordinates (Places Text Search, ~350ms).
 * Only geographic results count: "quero ajudar uma padaria" finds a bakery, not a place.
 * Needs GOOGLE_PLACES_API_KEY; undefined when there's none, nothing geographic, or on failure.
 */
export async function geocodeText(
	env: PlacesEnv,
	text: string,
): Promise<{ latitude: number; longitude: number; address: string } | undefined> {
	if (!env.GOOGLE_PLACES_API_KEY) return;
	const cep = cepIn(text);
	const query = cep ? `${cep.slice(0, 5)}-${cep.slice(5)}` : placeIn(text);
	if (query.length < 3 || query.length > 120) return;
	try {
		await trackCall(env, "places.geocode");
		const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
			method: "POST",
			signal: AbortSignal.timeout(5_000),
			headers: {
				"content-type": "application/json",
				"x-goog-api-key": env.GOOGLE_PLACES_API_KEY,
				"x-goog-fieldmask": "places.location,places.types,places.formattedAddress",
			},
			body: JSON.stringify({ textQuery: query, languageCode: "pt-BR", regionCode: "BR", pageSize: 1 }),
		});
		if (!res.ok) throw new Error(`places text ${res.status}: ${(await res.text()).slice(0, 200)}`);
		const p = ((await res.json()) as { places?: any[] }).places?.[0];
		if (!p?.location || !(p.types ?? []).some((t: string) => GEO_TYPES.has(t))) return;
		// Google always answers something: "o que é isso aqui?" comes back as "Rio de Janeiro".
		// A typed place counts only if a word of it is in the address found.
		if (!cep && !sharesWord(query, p.formattedAddress ?? "")) return;
		// "R. das Flôres, 10 - Padre Miguel, Rio de Janeiro - RJ, 21725-294": what the greeting shows back.
		return { latitude: p.location.latitude, longitude: p.location.longitude, address: (p.formattedAddress ?? "").replace(/, Brasil$/, "") };
	} catch (err) {
		console.error("geocode failed", { err: String(err) });
	}
}
