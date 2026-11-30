// The shop's brand, saved once the raio-x has read its Instagram, so the site picked minutes later
// uses the same logo, colors and posts. Images (data URLs from the raio-x) go to R2 under
// brands/<key>/ and are served at https://heroidobairro.com.br/m/<key>/<file>; the palette and the
// rest go to D1 `brands`. Everything here is best effort: a failure never blocks a card or a site.
import type { Env } from "./db.ts";
import type { Business } from "./places.ts";
import { classify, type Instagram } from "./raiox.ts";
import { type SiteCheck, type SiteContent, scrapeSite, siteContent } from "./sitecheck.ts";
import { dataUrlBytes, readBrand } from "./site/brand.ts";
import { SITE_DOMAIN, type SiteInput } from "./site/generate.ts";

export interface Brand {
	handle?: string;
	followers?: number;
	bio?: string;
	logo?: string;
	logoLooksLikeLogo?: boolean;
	posts?: string[];
	colors: string[];
	mono: boolean;
	ink?: string;
	/** The current site's critique from the raio-x (score + problems): the proposal shows it. */
	site?: SiteCheck;
	/** What the current site says (text, photos, WhatsApp): the new site reuses it. */
	content?: SiteContent;
}

const norm = (s?: string) =>
	(s ?? "")
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim();

/** Stable key for a business: name + address (or the Maps link). 20 hex chars. */
export async function brandKey(b: Pick<Business, "name" | "address" | "mapsUrl">): Promise<string> {
	const raw = `${norm(b.name)}|${norm(b.address) || b.mapsUrl || ""}`;
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(raw)));
	return [...hash.slice(0, 10)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export const mediaUrl = (key: string, file: string) => `https://${SITE_DOMAIN}/m/${key}/${file}`;

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** A data URL → R2 brands/<key>/<name>.<ext>; returns the public URL. */
async function putImage(env: Env, key: string, name: string, dataUrl?: string): Promise<string | undefined> {
	if (!env.SITES || !dataUrl) return;
	const type = /^data:(image\/[a-z]+);/i.exec(dataUrl)?.[1]?.toLowerCase();
	const bytes = dataUrlBytes(dataUrl);
	if (!type || !EXT[type] || !bytes || bytes.length > 1_500_000) return;
	const file = `${name}.${EXT[type]}`;
	await env.SITES.put(`brands/${key}/${file}`, bytes, { httpMetadata: { contentType: type, cacheControl: "public, max-age=604800" } });
	return mediaUrl(key, file);
}

/**
 * After a raio-x: the profile picture and posts to R2, the palette (logo first, then the facade
 * and the posts) and the rest to D1. Without an Instagram it still saves the facade's palette.
 * `site`: the raio-x's critique of the current site, kept for the proposal; `content`: what that site
 * says, kept for the new one.
 */
export async function saveBrand(env: Env, b: Business, ig?: Instagram, site?: SiteCheck, content?: SiteContent): Promise<Brand | undefined> {
	try {
		const key = await brandKey(b);
		const facade = b.photoUrl ?? b.photos?.[0];
		const [{ palette, logoLooksLikeLogo }, logo, ...posts] = await Promise.all([
			readBrand({ logo: ig?.photo, facade, posts: ig?.postImages }),
			putImage(env, key, "logo", ig?.photo),
			...(ig?.postImages ?? []).slice(0, 8).map((p, i) => putImage(env, key, `post-${i}`, p)), // the raio-x reads 2, a landing from the profile 8
		]);
		const brand: Brand = {
			handle: ig?.handle,
			followers: ig?.followers,
			bio: ig?.bio,
			logo,
			logoLooksLikeLogo: logo ? logoLooksLikeLogo : undefined,
			posts: posts.filter((u): u is string => !!u),
			colors: palette.mono && palette.ink ? [palette.ink] : palette.colors,
			mono: palette.mono,
			ink: palette.ink,
			site,
			content,
		};
		await env.DB.prepare(`INSERT INTO brands (key, data, at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, at = excluded.at`)
			.bind(key, JSON.stringify(brand), Date.now())
			.run();
		return brand;
	} catch (err) {
		console.error("save brand failed", { name: b.name, err: String(err) });
	}
}

export async function loadBrand(env: Env, b: Pick<Business, "name" | "address" | "mapsUrl">): Promise<Brand | undefined> {
	try {
		const { results } = await env.DB.prepare(`SELECT data FROM brands WHERE key = ?`)
			.bind(await brandKey(b))
			.all<{ data: string }>();
		return results[0] ? (JSON.parse(results[0].data) as Brand) : undefined;
	} catch {
		return;
	}
}

/** The brand fields of a SiteInput. */
export function brandInput(brand: Brand): Partial<SiteInput> {
	return {
		instagram: brand.handle,
		brandColors: brand.colors.length ? brand.colors : undefined,
		brandMono: brand.mono || undefined,
		logoUrl: brand.logo,
		logoLooksLikeLogo: brand.logoLooksLikeLogo,
		instagramPosts: brand.posts?.length ? brand.posts : undefined,
		instagramFollowers: brand.followers,
		instagramBio: brand.bio,
		...contentInput(brand.content),
	};
}

/** The current site's content as SiteInput fields: its text and photos, and its WhatsApp. */
const contentInput = (c?: SiteContent): Partial<SiteInput> => (c ? { currentSite: c, whatsapp: c.whatsapp } : {});

/**
 * The site input with the shop's brand: what the raio-x saved for this business, or (never shown
 * in a raio-x, e.g. the MCP tool) the facade's palette alone, read now within 6s. An own site the
 * raio-x never read is scraped now (≤14s, alongside), so the new site still reuses its content.
 * Never throws.
 */
export async function withBrand(env: Env, b: Business, input: SiteInput): Promise<SiteInput> {
	const saved = await loadBrand(env, b);
	// Already tried by the raio-x (saved.site set, even if it didn't open): not again.
	const scraping = !saved?.site && classify(b.website).kind === "own" ? currentContent(env, b.website!) : Promise.resolve(undefined);
	if (saved) {
		const content = saved.content ?? (await scraping);
		return { ...input, ...dropUndefined(brandInput({ ...saved, content })), instagram: saved.handle ?? input.instagram };
	}
	const facade = b.photoUrl ?? b.photos?.[0];
	const [read, content] = await Promise.all([
		facade ? Promise.race([readBrand({ facade }).catch(() => undefined), new Promise<undefined>((r) => setTimeout(r, 6_000))]) : undefined,
		scraping,
	]);
	const colors = read?.palette.colors ?? [];
	return { ...input, ...(colors.length && { brandColors: colors }), ...dropUndefined(contentInput(content)) };
}

export async function currentContent(env: Env, url: string): Promise<SiteContent | undefined> {
	const scrape = await scrapeSite(env, url).catch(() => undefined);
	return scrape && siteContent(scrape);
}

const dropUndefined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
