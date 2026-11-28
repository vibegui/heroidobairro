// Credits: 1 credit = 1 generated site. Ledger in D1 (`credits`, balance = SUM(delta)),
// bought as AbacatePay hosted checkouts (Pix), confirmed by their webhook.
import { abacatepay } from "./abacatepay.ts";
import { type Env, saveMessage } from "./db.ts";
import { sendText } from "./tyxter.ts";

export type Reason = "promo_builders_day" | "purchase" | "site_generated" | "refund" | "admin";

/** Package (R$) → credits, price in cents and the AbacatePay product (created 2026-11-28, production). */
export const PACKAGES = {
	"5": { credits: 2, amount: 500, product: "prod_3eQakdBNPenJYKQLrLPQAQxf" },
	"10": { credits: 5, amount: 1000, product: "prod_zEY3Wc2xX3N0WjBLaM6EpWkq" },
	"50": { credits: 30, amount: 5000, product: "prod_Z6nhnEWKYq3q5JbgPJBzbweT" },
	"100": { credits: 70, amount: 10000, product: "prod_6CwzeHhaG4mgK06ysEHxjj2s" },
} as const;
export type Package = keyof typeof PACKAGES;
export const isPackage = (p: string): p is Package => Object.hasOwn(PACKAGES, p);

export const PACKAGE_LIST = Object.entries(PACKAGES)
	.map(([reais, p]) => `- R$ ${reais} → ${p.credits} créditos: mande *comprar ${reais}*`)
	.join("\n");

export async function balance(db: D1Database, contact: string): Promise<number> {
	const { results } = await db.prepare(`SELECT COALESCE(SUM(delta), 0) AS b FROM credits WHERE contact = ?`).bind(contact).all<{ b: number }>();
	return Number(results[0]?.b ?? 0);
}

/** Adds a ledger row. Promo and purchase are once per (reason, ref): false when it already happened. */
export async function grant(db: D1Database, contact: string, delta: number, reason: Reason, ref: string | null = null): Promise<boolean> {
	const r = await db
		.prepare(`INSERT OR IGNORE INTO credits (contact, delta, reason, ref, at) VALUES (?, ?, ?, ?, ?)`)
		.bind(contact, delta, reason, ref, Date.now())
		.run();
	return r.meta.changes > 0;
}

export class NoCredits extends Error {
	constructor() {
		super(`Sem créditos pra gerar o site (1 crédito = 1 site). Pacotes:\n${PACKAGE_LIST}`);
	}
}

/** Spends 1 credit, atomically (one statement checks the balance and inserts). Throws NoCredits at 0. */
export async function spend(db: D1Database, contact: string, ref: string) {
	const r = await db
		.prepare(
			`INSERT INTO credits (contact, delta, reason, ref, at)
			 SELECT ?1, -1, 'site_generated', ?2, ?3 WHERE (SELECT COALESCE(SUM(delta), 0) FROM credits WHERE contact = ?1) >= 1`,
		)
		.bind(contact, ref, Date.now())
		.run();
	if (!r.meta.changes) throw new NoCredits();
}

/** Builders Day promo: PROMO_CREDITS (default 10) once per contact, on their first message. */
export async function grantPromo(env: Env, contact: string) {
	const n = Number(env.PROMO_CREDITS ?? "10");
	if (n > 0) await grant(env.DB, contact, n, "promo_builders_day", contact);
}

export interface Checkout {
	id: string;
	package: Package;
	credits: number;
	amount: number;
	url: string;
	pix_code: string | null;
}

/**
 * Hosted AbacatePay checkout (Pix only) for a package. No customer data needed: the buyer fills it on the page.
 * A pending checkout for the same contact + package from the last 30 min is reused (caps spam).
 */
export async function buyCredits(env: Env, contact: string, pkg: Package): Promise<Checkout> {
	const p = PACKAGES[pkg];
	const { results } = await env.DB.prepare(
		`SELECT id, url, pix_code FROM payments WHERE contact = ? AND package = ? AND status = 'pending' AND at > ? ORDER BY at DESC LIMIT 1`,
	)
		.bind(contact, pkg, Date.now() - 30 * 60_000)
		.all<{ id: string; url: string; pix_code: string | null }>();
	if (results[0]) return { ...results[0], package: pkg, credits: p.credits, amount: p.amount };

	const c = await abacatepay(env, "POST", "/v2/checkouts/create", {
		items: [{ id: p.product, quantity: 1 }],
		methods: ["PIX"],
		metadata: { contact, package: pkg },
	});
	if (!c?.id || !c?.url) throw new Error("AbacatePay checkout sem id/url");
	await env.DB.prepare(`INSERT INTO payments (id, contact, package, credits, amount, status, url, pix_code, at) VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL, ?)`)
		.bind(c.id, contact, pkg, p.credits, p.amount, c.url, Date.now())
		.run();
	return { id: c.id, package: pkg, credits: p.credits, amount: p.amount, url: c.url, pix_code: null };
}

/**
 * A paid checkout: mark it paid and grant its credits once (ref = checkout id, so replays and
 * manual resends with a new event id grant nothing). Returns the new balance, or null if nothing changed.
 */
export async function checkoutPaid(env: Env, checkoutId: string, paidAmount: number): Promise<{ contact: string; credits: number; balance: number } | null> {
	const { results } = await env.DB.prepare(`SELECT contact, credits, amount FROM payments WHERE id = ?`)
		.bind(checkoutId)
		.all<{ contact: string; credits: number; amount: number }>();
	const pay = results[0];
	if (!pay) return null; // not ours (e.g. a checkout made in the dashboard)
	if (paidAmount < pay.amount) {
		console.error("abacatepay: paid less than the package", { checkoutId, paidAmount, amount: pay.amount });
		return null;
	}
	if (!(await grant(env.DB, pay.contact, pay.credits, "purchase", checkoutId))) return null;
	await env.DB.prepare(`UPDATE payments SET status = 'paid', paid_at = ? WHERE id = ?`).bind(Date.now(), checkoutId).run();
	return { contact: pay.contact, credits: pay.credits, balance: await balance(env.DB, pay.contact) };
}

const ABACATEPAY_SIGNING_KEY =
	"t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9";

const enc = new TextEncoder();
async function safeEqual(a: string, b: string) {
	// Compare digests: constant time regardless of where the strings differ, and of their lengths.
	const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest("SHA-256", enc.encode(s))));
	const A = new Uint8Array(x);
	const B = new Uint8Array(y);
	let diff = 0;
	for (let i = 0; i < A.length; i++) diff |= A[i] ^ B[i];
	return diff === 0;
}

/**
 * AbacatePay webhook auth (docs.abacatepay.com/pages/notificacoes/seguranca): our secret in
 * X-Webhook-Secret or ?webhookSecret= proves the origin; X-Webhook-Signature (HMAC-SHA256 of the raw
 * body with AbacatePay's public key, base64) proves the body is intact. Fails closed without the secret.
 */
export async function verifyAbacatepay(raw: string, req: Request, secret: string | undefined): Promise<boolean> {
	if (!secret) return false;
	const got = req.headers.get("x-webhook-secret") ?? new URL(req.url).searchParams.get("webhookSecret") ?? "";
	if (!(await safeEqual(got, secret))) return false;
	const key = await crypto.subtle.importKey("raw", enc.encode(ABACATEPAY_SIGNING_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
	const mac = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(raw)))));
	return safeEqual(req.headers.get("x-webhook-signature") ?? "", mac);
}

/** Handles a verified event; returns the WhatsApp confirmation to send, if any. */
export async function onAbacatepayEvent(env: Env, event: any): Promise<{ contact: string; text: string } | null> {
	const c = event?.data?.checkout;
	if (event?.event !== "checkout.completed" || c?.status !== "PAID" || typeof c.id !== "string") return null;
	const done = await checkoutPaid(env, c.id, Number(c.paidAmount ?? c.amount ?? 0));
	return done && { contact: done.contact, text: `Pix confirmado! +${done.credits} créditos. Saldo: ${done.balance}` };
}

export async function notify(env: Env, contact: string, text: string) {
	try {
		await sendText(env, contact, text);
		await saveMessage(env.DB, contact, "out", text);
	} catch (err) {
		console.error("credits notify failed", { contact, err: String(err) }); // e.g. outside the 24h window
	}
}

const norm = (s: string) =>
	s
		.trim()
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/\s+/g, " ");

/**
 * WhatsApp commands handled before the agent: "saldo"/"créditos", "comprar", "comprar 10".
 * Returns the reply, or null to let reply() answer.
 */
export async function creditsCommand(env: Env, contact: string, text: string): Promise<string | null> {
	const t = norm(text);
	if (t === "saldo" || t === "creditos") {
		const b = await balance(env.DB, contact);
		return `Seu saldo: *${b} crédito${b === 1 ? "" : "s"}* (1 crédito = 1 site).${b ? "" : `\n\nPra comprar:\n${PACKAGE_LIST}`}`;
	}
	const m = /^comprar(?: r?\$? ?(\d+)(?:,00)?)?$/.exec(t);
	if (!m) return null;
	if (!m[1] || !isPackage(m[1])) return `Pacotes de créditos (1 crédito = 1 site), pagos no Pix:\n${PACKAGE_LIST}`;
	try {
		const c = await buyCredits(env, contact, m[1]);
		return `*${c.credits} créditos por R$ ${m[1]}*. Paga no Pix por aqui:\n${c.url}${c.pix_code ? `\n\nPix copia e cola:\n${c.pix_code}` : ""}\n\nAssim que o Pix cair, eu te aviso e os créditos entram na hora.`;
	} catch (err) {
		console.error("buy credits failed", { contact, err: String(err) });
		return "Não consegui gerar o Pix agora. Tenta de novo daqui a pouco?";
	}
}
