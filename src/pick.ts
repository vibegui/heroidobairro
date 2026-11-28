// The hero picks one of the nearby businesses → its site. The list shown is kept per contact (D1
// `nearby`), so a tap ("[escolheu o negócio 2: …]"), a typed number or the name maps back to the
// full Business (photos, phone, hours, reviews), which becomes the site's input.
import { type Business, type PlacesEnv, placeForSite, type ReviewSample } from "./places.ts";
import type { SiteInput } from "./site/generate.ts";

export async function saveNearby(db: D1Database, contact: string, found: Business[]) {
	await db
		.prepare(`INSERT INTO nearby (contact, businesses, at) VALUES (?, ?, ?) ON CONFLICT(contact) DO UPDATE SET businesses = excluded.businesses, at = excluded.at`)
		.bind(contact, JSON.stringify(found), Date.now())
		.run();
}

/**
 * A by-name search adds its results IN FRONT of the saved list instead of replacing it (Gui picked Florir by
 * name, the list became just Florir, and "faz o mais1 café" later found nothing). New ones first, so the shown
 * list's numbers (1..k) still map to the same rows; same name once; capped.
 */
export async function addNearby(db: D1Database, contact: string, found: Business[], max = 12) {
	const names = new Set(found.map((b) => norm(b.name)));
	const kept = (await loadNearby(db, contact)).filter((b) => !names.has(norm(b.name)));
	await saveNearby(db, contact, [...found, ...kept].slice(0, max));
}

export async function loadNearby(db: D1Database, contact: string): Promise<Business[]> {
	const { results } = await db.prepare(`SELECT businesses FROM nearby WHERE contact = ?`).bind(contact).all<{ businesses: string }>();
	try {
		return results[0] ? JSON.parse(results[0].businesses) : [];
	} catch {
		return [];
	}
}

/** "[escolheu o negócio 2: 2. Padaria]" (tyxter.replyText) → 2. */
export const tapped = (text: string) => Number(/^\[escolheu o negócio (\d+)/.exec(text.trim())?.[1]) || undefined;

const norm = (s: string) =>
	s
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();

/**
 * Which of `found` the text picks (1-based), or undefined. A tap always counts; a typed number
 * ("2", "o 2", "quero o 2", "número 2") or the name only when `asked` (the list was our last message),
 * so a "2" answering something else later isn't a pick.
 */
const ACTION = /\b(faz|faca|fazer|monta|montar|gera|gerar|cria|criar|quero|bora|manda|agora|tambem|tb)\b/;

export function pickedNumber(text: string, found: Business[], asked: boolean, isIt = found.length === 1): number | undefined {
	const inRange = (n?: number) => (n && n >= 1 && n <= found.length ? n : undefined);
	const tap = tapped(text);
	if (tap) {
		// The row title ("2. Cantinho da Ang…", cut at 24) must still match: a tap on an older list isn't this one.
		const title = norm(/^\[escolheu o negócio \d+: (?:\d+\. )?(.*?)…?\]$/s.exec(text.trim())?.[1] ?? "");
		const b = found[tap - 1];
		return b && norm(b.name).startsWith(title) ? tap : undefined;
	}
	const t = norm(text);
	const names = found.map((b) => norm(b.name));
	const whole = names.findIndex((n) => n.length >= 3 && ` ${t} `.includes(` ${n} `));
	// Not right after the list: only "faz o <nome inteiro>" (an action + a listed name) picks.
	if (!asked) return whole >= 0 && ACTION.test(t) ? whole + 1 : undefined;
	const typed = /^(?:(?:quero|escolho|vou de|pode ser)\s+)?(?:(?:o|a)\s+)?(?:(?:numero|n|opcao)\s+)?(\d)$/.exec(t)?.[1];
	if (typed) return inRange(Number(typed));
	// One result ("É esse?", the search by name: it's row 1 of the saved list): a yes picks it.
	if (isIt && /^(sim|s|isso|esse|e esse|esse mesmo|isso mesmo|e sim|pode ser|bora|exato|quero|confirmo)( mesmo| sim| ai| esse)*$/.test(t)) return 1;
	// The name: typed whole ("o cantinho da angelica"), or a unique part of it ("angelica", 4+ letters).
	if (whole >= 0) return whole + 1;
	if (t.length < 4) return;
	const parts = names.flatMap((n, i) => (n.includes(t) ? [i + 1] : []));
	return parts.length === 1 ? parts[0] : undefined;
}

/**
 * A WhatsApp "responder" on one of our cards (caption starts "*2. Padaria X* · 300 m") with just "esse",
 * "quero esse", "faz essa aí" or an emoji → the card's business, as if it was tapped on the list. Looked up
 * by name in `found` (an older card still works while its business is on the saved list), else its number.
 * Anything with more to say ("esse não", "me fala mais") stays as typed.
 */
const POINTING = new Set(
	"esse essa este esta isso ai ae aqui la mesmo quero faz faca fazer pode ser sim bora vai vamos de o a um uma me manda gera gerar cria criar monta montar site desse dessa deste desta pra por favor pf pfv ok blz beleza show top".split(" "),
);

/** "esse", "quero essa aí", "👍": nothing but pointing at the quoted message. */
export const pointing = (text: string) => text.length <= 40 && !text.startsWith("[") && norm(text).split(" ").filter(Boolean).every((w) => POINTING.has(w));

export function quotedPick(text: string, quoted: string, found: Business[]): string | undefined {
	const card = /^\*(\d+)\. (.+?)\*/.exec(quoted.trim());
	if (!card || !pointing(text)) return;
	const i = found.findIndex((b) => norm(b.name) === norm(card[2]!));
	return `[escolheu o negócio ${i >= 0 ? i + 1 : card[1]}: ${card[2]}]`;
}

/** A nearby Business → the site generator's input: facts only (Google's hours, good review quotes). */
export function siteInput(b: Business): SiteInput {
	return {
		name: b.name,
		category: b.category,
		address: b.address,
		phone: b.phone,
		rating: b.rating,
		reviews: b.reviews,
		website: b.website,
		mapsUrl: b.mapsUrl,
		photoUrl: b.photoUrl,
		photos: b.photos,
		hours: b.openingHours,
		placeId: b.placeId,
		quotes: quotesOf(b.reviewSamples),
	};
}

/** Good reviews only (4★+), with what Google shows publicly: author, avatar, profile link, when. */
export const quotesOf = (reviews: ReviewSample[] = []) =>
	reviews
		.filter((r) => r.rating >= 4 && r.text.trim())
		.map((r) => ({ text: r.text.trim(), author: r.author, date: r.when, rating: r.rating, photo: r.authorPhoto, uri: r.authorUri }));

/** The picked business with the site's photos (up to 10, banner first) and reviews; as it was if Google fails. */
export async function withSitePhotos(env: PlacesEnv, b: Business): Promise<Business> {
	const p = await placeForSite(env, b).catch((err) => console.error("site photos failed", String(err)));
	if (!p) return b;
	return { ...b, placeId: p.placeId ?? b.placeId, ...(p.photos.length && { photos: p.photos, photoUrl: p.photos[0] }), ...(p.reviewSamples.length && { reviewSamples: p.reviewSamples }) };
}
