// Two versions per site: a pick makes A (<slug>) and B (<slug>-v2) in two art directions, the hero gets
// both cards and a "1 ou 2?" list with ONE domain: <slug>.heroidobairro.com.br/home-1 and /home-2 (index.ts
// serves B's files there). After the choice both paths, and the old <slug>-v2 host, redirect to /, and the one they choose becomes <slug> (B's files over A's; the other
// deleted). D1 `site_choices` keeps every choice (direction chosen vs rejected, per category), so we learn
// which directions win. Until they choose, A is the site and there's no deal yet (the proposal waits).
import { notify } from "./credits.ts";
import { type Env, WINDOW_MS } from "./db.ts";
import type { Business } from "./places.ts";
import type { Outbound } from "./reply.ts";
import { afterSite } from "./sales.ts";
import { ogKey, publishOg } from "./site/og.ts";
import { PERSONALITIES, type PersonalityName } from "./site/personality.ts";
import { type Published, siteBase, siteKey } from "./site/generate.ts";

export interface Choice {
	id: number;
	contact: string;
	slug: string;
	slug_b: string;
	dir_a: string | null;
	dir_b: string | null;
	category: string | null;
	business: Business;
	chosen: 1 | 2 | null;
}

export const CHOOSE = "Qual das duas você gostou mais?";
export const CHOOSE_BUTTON = "Escolher versão";
/** The one reminder ~2h after the two versions; starts like CHOOSE so a "1"/"2" right after it counts. */
export const nudgeText = (name: string) => `Qual das duas ficou melhor? 1 ou 2? (as versões do site de *${name}*)`;
/** The last thing we sent asks which version: the list or the nudge. */
export const asksVersion = (t?: string) => !!t && t.startsWith("Qual das duas");

export const CHOOSE_FIRST = "Antes de mexer no site, me diz qual das duas versões ficou melhor: 1 ou 2? Aí eu ajusto a escolhida.";

export const label = (dir?: string | null) => (dir && dir in PERSONALITIES ? PERSONALITIES[dir as PersonalityName].label : "Versão");

/** The two cards (our og image + direction + link) and the list to choose. */
export function versionMessages(name: string, a: Published, b: Published, origin?: string): Outbound[] {
	const link = (p: Published, n: 1 | 2) => (origin ? p.preview_url : `${siteBase(a.slug)}/home-${n}`);
	const card = (n: 1 | 2, p: Published): Outbound => ({ image: `${siteBase(p.slug, origin)}/og.jpg`, caption: `*Versão ${n}* · ${label(p.personality)}\n${link(p, n)}` });
	return [
		{ text: `Fiz *duas versões* do site de *${name}*, cada uma com uma cara. Abre as duas no celular 👇` },
		card(1, a),
		card(2, b),
		{
			list: {
				body: `${CHOOSE} A que você escolher vira o site, e aí eu monto a proposta pro dono.`,
				button: CHOOSE_BUTTON,
				rows: [
					{ id: "versao:1", title: "1. Versão 1", description: label(a.personality) },
					{ id: "versao:2", title: "2. Versão 2", description: label(b.personality) },
				],
			},
		},
	];
}

export async function saveChoice(db: D1Database, contact: string, b: Business, a: Published, v2: Published) {
	await db
		.prepare(`INSERT INTO site_choices (contact, slug, slug_b, dir_a, dir_b, category, business, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
		.bind(contact, a.slug, v2.slug, a.personality ?? null, v2.personality ?? null, b.category ?? null, JSON.stringify(b), Date.now())
		.run();
}

/** The contact's newest choice still open (null when they already chose, or never had two). */
export async function pendingChoice(db: D1Database, contact: string): Promise<Choice | null> {
	const { results } = await db.prepare(`SELECT * FROM site_choices WHERE contact = ? ORDER BY at DESC, id DESC LIMIT 1`).bind(contact).all<any>();
	const r = results?.[0];
	if (!r || r.chosen != null) return null;
	return { ...r, business: JSON.parse(r.business) };
}

/**
 * Which version the text picks: the list tap ("[escolheu a versão 2]") always; typed ("2", "a segunda",
 * "gostei da 1", "versão 2", "a primeira") only when `asked` (the list was the last thing we sent) or
 * when it says "versão". Fuzzier ways go through the router (choose_version).
 */
export function versionPicked(text: string, asked: boolean): 1 | 2 | undefined {
	const t = text.trim().toLowerCase();
	const tap = /^\[escolheu a versão ([12])\]$/.exec(t);
	if (tap) return Number(tap[1]) as 1 | 2;
	if (!asked && !/vers[aã]o/.test(t)) return;
	if (t.length > 60) return;
	const one = /(^|\W)(1|um|uma|primeira|primeiro)(\W|$)/.test(t);
	const two = /(^|\W)(2|dois|duas|segunda|segundo)(\W|$)/.test(t);
	if (one === two) return; // neither, or "entre a 1 e a 2…"
	return one ? 1 : 2;
}

/**
 * The hero chose `n`: that version becomes <slug> (B → its page re-pointed at A's og card, the card
 * re-rendered for A's domain or copied), the other version's files are deleted, and the preference is
 * recorded. Returns the canonical slug.
 */
export async function applyChoice(env: Env, c: Choice, n: 1 | 2, auto = false): Promise<string> {
	const R2 = env.SITES!;
	const files = ["pages-home.json", "index.html", "input.json"] as const;
	if (n === 2) {
		const objs = await Promise.all(files.map((f) => R2.get(siteKey(c.slug_b, f))));
		if (objs.every(Boolean)) {
			const [page, html, input] = await Promise.all(objs.map((o) => o!.text()));
			const fix = (s: string) => s.replaceAll(`${c.slug_b}.`, `${c.slug}.`).replaceAll(`/s/${c.slug_b}/`, `/s/${c.slug}/`); // og:image URL
			const meta = (o: R2ObjectBody) => ({ httpMetadata: o.httpMetadata, customMetadata: o.customMetadata });
			await Promise.all([
				R2.put(siteKey(c.slug, "pages-home.json"), fix(page!), meta(objs[0]!)),
				R2.put(siteKey(c.slug, "index.html"), fix(html!), meta(objs[1]!)),
				R2.put(siteKey(c.slug, "input.json"), input!, meta(objs[2]!)),
			]);
			// The card names the domain: render it for <slug>; without the browser, B's card is close enough.
			if (!(await publishOg(env, c.slug))) {
				const og = await R2.get(ogKey(c.slug_b));
				if (og) await R2.put(ogKey(c.slug), await og.arrayBuffer(), { httpMetadata: { contentType: "image/jpeg" } });
				else await R2.delete(ogKey(c.slug));
			}
		} else n = 1; // B is gone: A stays
	}
	await R2.delete([...files.map((f) => siteKey(c.slug_b, f)), ogKey(c.slug_b)]);
	await env.DB.prepare(`UPDATE site_choices SET chosen = ?, auto = ?, decided_at = ? WHERE id = ?`).bind(n, auto ? 1 : 0, Date.now(), c.id).run();
	return c.slug;
}

/** Wins per direction (chosen vs shown), for the Status tab or a quick look in D1. */
export async function directionStats(db: D1Database): Promise<{ dir: string; category: string | null; won: number; shown: number }[]> {
	const { results } = await db
		.prepare(
			`SELECT dir, category, SUM(won) AS won, COUNT(*) AS shown FROM (
				SELECT dir_a AS dir, category, chosen = 1 AS won FROM site_choices WHERE chosen IS NOT NULL AND auto = 0
				UNION ALL SELECT dir_b, category, chosen = 2 FROM site_choices WHERE chosen IS NOT NULL AND auto = 0
			) GROUP BY dir, category ORDER BY won DESC`,
		)
		.all<any>();
	return results ?? [];
}

export const NUDGE_AFTER_MS = 2 * 3_600_000;
/** Same moment as followup.ts's nudge: after it, A is the site and that flow takes over. */
export const AUTO_CHOOSE_AFTER_MS = 20 * 3_600_000;

/**
 * Cron, before sendFollowups. Two versions sent and no choice:
 * - after ~2h, ONE "1 ou 2?" (claimed in D1 before sending, so it never repeats), only if the hero hasn't
 *   written since and the 24h window is open;
 * - after ~20h, A is taken as chosen (auto, not counted as a preference), -v2 deleted, the deal opened
 *   with the time of the versions, so followup.ts's ~20h "mostrou pro dono?" is due on this same run.
 */
export async function sweepChoices(env: Env, now = Date.now()): Promise<{ nudged: number; auto: number }> {
	const out = { nudged: 0, auto: 0 };
	const { results: late } = await env.DB.prepare(`SELECT * FROM site_choices WHERE chosen IS NULL AND at <= ? ORDER BY at LIMIT 10`)
		.bind(now - AUTO_CHOOSE_AFTER_MS)
		.all<any>();
	for (const r of late ?? []) {
		const c: Choice = { ...r, business: JSON.parse(r.business) };
		await applyChoice(env, c, 1, true);
		await afterSite(env, c.contact, c.business, { slug: c.slug });
		await env.DB.prepare(`UPDATE deals SET updated_at = ? WHERE contact = ? AND slug = ? AND status = 'site_pronto'`).bind(r.at, c.contact, c.slug).run();
		out.auto++;
	}
	const { results: due } = await env.DB.prepare(
		`SELECT c.id, c.contact, c.business, c.at,
		   (SELECT MAX(at) FROM messages m WHERE m.contact = c.contact AND m.direction = 'in') AS last_in
		 FROM site_choices c WHERE c.chosen IS NULL AND c.nudged_at IS NULL AND c.at BETWEEN ? AND ? ORDER BY c.at LIMIT 10`,
	)
		.bind(now - AUTO_CHOOSE_AFTER_MS, now - NUDGE_AFTER_MS)
		.all<any>();
	for (const r of due ?? []) {
		const claimed = await env.DB.prepare(`UPDATE site_choices SET nudged_at = ? WHERE id = ? AND nudged_at IS NULL`).bind(now, r.id).run();
		if (!claimed.meta.changes) continue;
		const lastIn = Number(r.last_in ?? 0);
		// Talking to us since the versions (the agent asks them) or the window closed: no nudge.
		if (!(lastIn > 0 && lastIn <= r.at && now - lastIn < WINDOW_MS)) continue;
		await notify(env, r.contact, nudgeText(JSON.parse(r.business).name));
		out.nudged++;
	}
	return out;
}

/**
 * /home-1 and /home-2 on <slug>'s host: A or B while the choice is open; once chosen (or never two), null →
 * a redirect to /. The old <slug>-v2 host (links already shared): its A once B is gone.
 */
export async function versionSlug(db: D1Database, slug: string, n: 1 | 2): Promise<string | null> {
	const r = await db.prepare(`SELECT slug_b, chosen FROM site_choices WHERE slug = ? ORDER BY at DESC, id DESC LIMIT 1`).bind(slug).first<{ slug_b: string; chosen: number | null }>();
	return r && r.chosen == null ? (n === 1 ? slug : r.slug_b) : null;
}
export async function chosenFor(db: D1Database, slugB: string): Promise<string | null> {
	return (await db.prepare(`SELECT slug FROM site_choices WHERE slug_b = ? ORDER BY at DESC LIMIT 1`).bind(slugB).first<{ slug: string }>())?.slug ?? null;
}
