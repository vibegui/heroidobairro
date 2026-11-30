// Credits: 1 credit = 1 generated site. Ledger in D1 (`credits`, balance = SUM(delta)),
// bought as Pix through Tyxter's Payments API (AbacatePay connected there), confirmed by Tyxter's payment.paid webhook.
import { record } from "./funnel.ts";
import { trackCall } from "./usage.ts";
import { abacatepay } from "./abacatepay.ts";
import { type Env, saveMessage } from "./db.ts";
import { sendPixOrder, sendText, TyxterError, tyxter, waitDispatched } from "./tyxter.ts";

export type Reason = "promo_builders_day" | "purchase" | "site_generated" | "refund" | "admin";

/** Package (R$) → credits and price in cents. */
export const PACKAGES = {
	"5": { credits: 2, amount: 500 },
	"10": { credits: 5, amount: 1000 },
	"50": { credits: 30, amount: 5000 },
	"100": { credits: 70, amount: 10000 },
} as const;
export type Package = keyof typeof PACKAGES;
export const isPackage = (p: string): p is Package => Object.hasOwn(PACKAGES, p);

export const PACKAGE_LIST = Object.entries(PACKAGES)
	.map(([reais, p]) => `- R$ ${reais} → ${p.credits} créditos (é só pedir, ou mandar *comprar ${reais}*)`)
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

/** Spends `n` credits (default 1), atomically (one statement checks the balance and inserts). Throws NoCredits when short. */
export async function spend(db: D1Database, contact: string, ref: string, reason: "site_generated" | "admin" = "site_generated", n = 1) {
	const r = await db
		.prepare(
			`INSERT INTO credits (contact, delta, reason, ref, at)
			 SELECT ?1, -?5, ?4, ?2, ?3 WHERE (SELECT COALESCE(SUM(delta), 0) FROM credits WHERE contact = ?1) >= ?5`,
		)
		.bind(contact, ref, Date.now(), reason, n)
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
	url: string | null;
	pix_code: string | null;
}

/** The fields we use of a Tyxter payment_request (GET/POST /v1/payments). */
interface TyxterPayment {
	id: string;
	status: string;
	payment_link_url: string | null;
	pix_copy_paste: string | null;
}

const TERMINAL = new Set(["paid", "failed", "expired", "cancelled"]);

/**
 * Tyxter mints the Pix code (or link) asynchronously: poll GET /v1/payments/{id} until one shows up.
 * Bounded: `tries` reads, then it gives up (the row stays pending, the next "comprar" reads it again).
 */
async function waitReady(env: Env, pay: TyxterPayment, tries = 10, stepMs = 1000): Promise<TyxterPayment> {
	for (let i = 0; i < tries && !pay.pix_copy_paste && !pay.payment_link_url && !TERMINAL.has(pay.status); i++) {
		await new Promise((r) => setTimeout(r, stepMs));
		pay = await tyxter<TyxterPayment>(env, "GET", `/v1/payments/${encodeURIComponent(pay.id)}`);
	}
	return pay;
}

/**
 * A payment request through Tyxter's Payments API (AbacatePay is the provider connected there):
 * transparent Pix (copia e cola in the chat) when the project's provider accepts it, else the hosted link.
 */
async function createPayment(env: Env, contact: string, pkg: Package): Promise<TyxterPayment> {
	const p = PACKAGES[pkg];
	const body = {
		amount_brl_centavos: p.amount,
		description: `Herói do Bairro: ${p.credits} créditos (${pkg} reais)`, // AbacatePay rejects "$"
		external_reference: `${contact}:${pkg}:${Date.now()}`,
		metadata: { contact, package: pkg },
	};
	try {
		return await tyxter<TyxterPayment>(env, "POST", "/v1/payments", { ...body, provider_options: { abacate_pay: { charge_type: "pix" } } });
	} catch (err) {
		if (!(err instanceof TyxterError && err.code === "payment_provider_options_unsupported")) throw err;
		return tyxter<TyxterPayment>(env, "POST", "/v1/payments", body);
	}
}

/**
 * Pix for a credits package, created through Tyxter (no customer data). A pending one for the same
 * contact + package from the last 30 min is reused (caps spam). Paid comes back as `payment.paid` on /tyxter/webhook.
 */
export async function buyCredits(env: Env, contact: string, pkg: Package, stepMs = 1000): Promise<Checkout> {
	const p = PACKAGES[pkg];
	const { results } = await env.DB.prepare(
		`SELECT id, url, pix_code FROM payments WHERE contact = ? AND package = ? AND status = 'pending' AND at > ? ORDER BY at DESC LIMIT 1`,
	)
		.bind(contact, pkg, Date.now() - 30 * 60_000)
		.all<{ id: string; url: string | null; pix_code: string | null }>();
	const cached = results[0];
	if (cached?.url || cached?.pix_code) return { ...cached, package: pkg, credits: p.credits, amount: p.amount };

	let pay: TyxterPayment;
	if (cached) pay = await waitReady(env, { id: cached.id, status: "link_pending", payment_link_url: null, pix_copy_paste: null }, 3, stepMs);
	else {
		pay = await createPayment(env, contact, pkg);
		if (!pay?.id) throw new Error("Tyxter payment sem id");
		// Saved before the wait: payment.paid must find it even if the wait gives up.
		await env.DB.prepare(`INSERT INTO payments (id, contact, package, credits, amount, status, url, pix_code, at) VALUES (?, ?, ?, ?, ?, 'pending', NULL, NULL, ?)`)
			.bind(pay.id, contact, pkg, p.credits, p.amount, Date.now())
			.run();
		pay = await waitReady(env, pay, 10, stepMs);
	}
	if (TERMINAL.has(pay.status) && pay.status !== "paid") {
		await env.DB.prepare(`UPDATE payments SET status = ? WHERE id = ?`).bind(pay.status, pay.id).run();
		throw new Error(`Tyxter payment ${pay.status}`);
	}
	if (!pay.pix_copy_paste && !pay.payment_link_url) throw new Error("Tyxter payment ainda sem Pix/link");
	await env.DB.prepare(`UPDATE payments SET url = ?, pix_code = ? WHERE id = ?`).bind(pay.payment_link_url, pay.pix_copy_paste, pay.id).run();
	return { id: pay.id, package: pkg, credits: p.credits, amount: p.amount, url: pay.payment_link_url, pix_code: pay.pix_copy_paste };
}

/**
 * A paid payment: mark it paid and grant its credits once (ref = payment id, so webhook retries and
 * resends grant nothing). Returns the new balance, or null if nothing changed.
 */
export async function checkoutPaid(env: Env, paymentId: string, paidAmount: number): Promise<{ contact: string; credits: number; balance: number } | null> {
	const { results } = await env.DB.prepare(`SELECT contact, credits, amount FROM payments WHERE id = ?`)
		.bind(paymentId)
		.all<{ contact: string; credits: number; amount: number }>();
	const pay = results[0];
	if (!pay) return null; // not ours (e.g. a payment made in the dashboard)
	if (paidAmount < pay.amount) {
		console.error("payment: paid less than the package", { paymentId, paidAmount, amount: pay.amount });
		return null;
	}
	if (!(await grant(env.DB, pay.contact, pay.credits, "purchase", paymentId))) return null;
	await env.DB.prepare(`UPDATE payments SET status = 'paid', paid_at = ? WHERE id = ?`).bind(Date.now(), paymentId).run();
	await Promise.all([trackCall(env, "tyxter.payment_paid"), trackCall(env, "abacatepay.pix"), record(env.DB, "credits_bought", { contact: pay.contact, props: { credits: pay.credits, cents: pay.amount } })]);
	return { contact: pay.contact, credits: pay.credits, balance: await balance(env.DB, pay.contact) };
}

/** Tyxter `payment.paid` (data = payment_request snapshot, amount_brl a decimal string); returns the WhatsApp confirmation. */
export async function onPaymentPaid(env: Env, data: any): Promise<{ contact: string; text: string } | null> {
	if (data?.status !== "paid" || typeof data.id !== "string") return null;
	const done = await checkoutPaid(env, data.id, Math.round(Number(data.amount_brl ?? 0) * 100));
	return done && { contact: done.contact, text: `Pix confirmado! +${done.credits} créditos. Saldo: ${done.balance}` };
}

/**
 * Safety net for a missing payment.paid (Tyxter only learns of settlement if AbacatePay tells it):
 * pending payments from the last 3h are checked at Tyxter, then straight at AbacatePay. Max 10 per run.
 */
export async function reconcilePending(env: Env): Promise<{ contact: string; text: string }[]> {
	const { results } = await env.DB.prepare(`SELECT id, amount FROM payments WHERE status = 'pending' AND at > ? ORDER BY at DESC LIMIT 10`)
		.bind(Date.now() - 3 * 3_600_000)
		.all<{ id: string; amount: number }>();
	const done: { contact: string; text: string }[] = [];
	for (const p of results) {
		try {
			const t = await tyxter<{ status: string; provider_payment_id: string | null }>(env, "GET", `/v1/payments/${encodeURIComponent(p.id)}`);
			let paid = t.status === "paid";
			if (!paid && t.provider_payment_id && env.ABACATEPAY_API_KEY)
				paid = (await abacatepay(env, "GET", `/v2/transparents/check?id=${encodeURIComponent(t.provider_payment_id)}`))?.status === "PAID"; // abacatepay() returns json.data
			if (!paid) continue;
			const ok = await checkoutPaid(env, p.id, p.amount);
			if (ok) done.push({ contact: ok.contact, text: `Pix confirmado! +${ok.credits} créditos. Saldo: ${ok.balance}` });
		} catch (err) {
			console.error("reconcile payment failed", { id: p.id, err: String(err) });
		}
	}
	return done;
}

/** Sends one or more texts in order (each waits for the previous to leave Tyxter's queue). */
export async function notify(env: Env, contact: string, texts: string | string[]) {
	try {
		let prev = "";
		for (const text of [texts].flat()) {
			if (prev) await waitDispatched(env, prev);
			prev = (await sendText(env, contact, text))?.id ?? "";
			await saveMessage(env.DB, contact, "out", text);
		}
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
 * Returns the reply (several messages: the Pix code goes alone, so a long-press copies just it), or null to let reply() answer.
 */
const BUY = /^comprar(?: r?\$? ?(\d+)(?:,00)?)?$/;
/** Typed exactly as a credits command ("saldo", "comprar 10"): the intent router skips it. */
export const isCreditsCommand = (text: string) => ["saldo", "creditos"].includes(norm(text)) || BUY.test(norm(text));

export async function creditsCommand(env: Env, contact: string, text: string): Promise<string | string[] | null> {
	const t = norm(text);
	if (t === "saldo" || t === "creditos") {
		for (const d of await reconcilePending(env).catch(() => [])) if (d.contact !== contact) await notify(env, d.contact, d.text);
		const b = await balance(env.DB, contact);
		return `Seu saldo: *${b} crédito${b === 1 ? "" : "s"}* (1 crédito = 1 site).${b ? "" : `\n\nPra comprar:\n${PACKAGE_LIST}`}`;
	}
	const m = BUY.exec(t);
	if (!m) return null;
	if (!m[1] || !isPackage(m[1])) return `Pacotes de créditos (1 crédito = 1 site), pagos no Pix:\n${PACKAGE_LIST}`;
	try {
		const c = await buyCredits(env, contact, m[1]);
		const after = "Assim que o Pix cair, eu te aviso e os créditos entram na hora.";
		if (c.pix_code) {
			const body = `*${c.credits} créditos por R$ ${m[1]}*. Toca em *Copiar código Pix* e paga no app do seu banco. ${after}`;
			try {
				await sendPixOrder(env, contact, { ref: c.id, item: `${c.credits} créditos Herói do Bairro`, amount: c.amount, code: c.pix_code, body });
				await saveMessage(env.DB, contact, "out", `${body}\n[Pix copia e cola]`);
				return [];
			} catch (err) {
				console.error("pix order message failed, sending the code as text", { contact, err: String(err) });
				return [`*${c.credits} créditos por R$ ${m[1]}*. Copia o código Pix aqui embaixo e paga no app do seu banco (Pix copia e cola). ${after}`, c.pix_code];
			}
		}
		return `*${c.credits} créditos por R$ ${m[1]}*. Paga no Pix por aqui:\n${c.url}\n\n${after}`;
	} catch (err) {
		console.error("buy credits failed", { contact, err: String(err) });
		return "Não consegui gerar o Pix agora. Tenta de novo daqui a pouco?";
	}
}
