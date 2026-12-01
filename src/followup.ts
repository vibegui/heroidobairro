// The ~20h nudge: on 29/nov nobody came back after getting the site. ~20-23h after a site, if the deal is still
// site_pronto and the hero hasn't written since, ONE message per deal (D1 `followups`, claimed before sending so a
// retry or an overlapping cron never repeats it), only while WhatsApp's 24h window is still open. Cron, capped.
import { notify } from "./credits.ts";
import { type Env, WINDOW_MS } from "./db.ts";
import { brandName } from "./pick.ts";

export const FOLLOWUP_AFTER_MS = 20 * 3_600_000;
export const FOLLOWUP_BATCH = 10;

// "E aí, mostrou pro dono?" got 0 answers in 5 (30/nov): an open question. Now one concrete thing to do next.
export const followupText = (business: string) =>
	`Bora levar o site da *${brandName(business)}* pro dono hoje? 💪 Responde *como eu vendo?* que eu te mando o que falar, o preço e as respostas pras objeções. Já falou com ele? Me conta o que ele disse que eu te ajudo a responder.`;

type Due = { id: number; contact: string; business: string; updated_at: number; last_in: number | null };

/** One run: up to FOLLOWUP_BATCH heroes, one message each (their newest due deal; the rest are marked too). */
export async function sendFollowups(env: Env, now = Date.now()): Promise<number> {
	const { results } = await env.DB.prepare(
		`SELECT d.id, d.contact, d.business, d.updated_at,
		   (SELECT MAX(at) FROM messages m WHERE m.contact = d.contact AND m.direction = 'in') AS last_in
		 FROM deals d
		 WHERE d.status = 'site_pronto' AND d.updated_at BETWEEN ?1 AND ?2
		   AND NOT EXISTS (SELECT 1 FROM followups f WHERE f.deal_id = d.id)
		 ORDER BY d.updated_at DESC LIMIT 50`,
	)
		.bind(now - WINDOW_MS, now - FOLLOWUP_AFTER_MS)
		.all<Due>();
	const byContact = new Map<string, Due[]>();
	for (const d of results) byContact.set(d.contact, [...(byContact.get(d.contact) ?? []), d]);
	let sent = 0;
	for (const [contact, deals] of byContact) {
		if (sent >= FOLLOWUP_BATCH) break;
		const lastIn = Number(deals[0]!.last_in ?? 0);
		// Wrote after the site (they're talking to us already) or the window closed: no nudge, ever.
		const quiet = lastIn > 0 && lastIn <= Math.max(...deals.map((d) => d.updated_at)) && now - lastIn < WINDOW_MS;
		let claimed = false;
		for (const d of deals) {
			const r = await env.DB.prepare(`INSERT OR IGNORE INTO followups (deal_id, at) VALUES (?, ?)`).bind(d.id, now).run();
			if (d === deals[0] && r.meta.changes > 0) claimed = true;
		}
		if (!quiet || !claimed) continue;
		await notify(env, contact, followupText(deals[0]!.business));
		sent++;
	}
	return sent;
}
