// AbacatePay v2 (https://api.abacatepay.com/v2). Plain fetch, Bearer key.
// List endpoints that exist (probed 2026-11-28): products/list, checkouts/list, transparents/list,
// customers/list, subscriptions/list, coupons/list, payouts/list. They answer {success, data, error, pagination}.

const BASE = "https://api.abacatepay.com";

export async function abacatepay(env: { ABACATEPAY_API_KEY?: string }, method: string, path: string, body?: unknown): Promise<any> {
	if (!env.ABACATEPAY_API_KEY) throw new Error("ABACATEPAY_API_KEY not set");
	if (!path.startsWith("/v2/")) throw new Error("path must start with /v2/");
	const res = await fetch(BASE + path, {
		method,
		headers: { authorization: `Bearer ${env.ABACATEPAY_API_KEY}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	const json: any = await res.json().catch(() => ({}));
	if (!res.ok || json.success === false) throw new Error(`AbacatePay ${method} ${path}: ${res.status} ${json.error ?? ""}`.trim());
	return json.data;
}

export interface Payment {
	id: string;
	kind: "checkout" | "pix";
	status: string;
	amount: number; // cents
	createdAt?: string;
	customer?: string;
}

const toPayment = (kind: Payment["kind"]) => (p: any): Payment => ({
	id: p.id,
	kind,
	status: String(p.status ?? "?"),
	// ponytail: field names guessed from v1 (both lists were empty when probed); fix once a real payment shows up.
	amount: Number(p.paidAmount ?? p.amount ?? p.price ?? 0),
	createdAt: p.createdAt,
	customer: p.customer?.metadata?.name ?? p.customer?.name ?? p.customer?.email ?? undefined,
});

/** Products + recent hosted checkouts and PIX charges, newest first, with paid/pending totals. */
export async function paymentsOverview(env: { ABACATEPAY_API_KEY?: string }) {
	const [products, checkouts, pix] = await Promise.all([
		abacatepay(env, "GET", "/v2/products/list"),
		abacatepay(env, "GET", "/v2/checkouts/list?limit=50"),
		abacatepay(env, "GET", "/v2/transparents/list?limit=50"),
	]);
	const payments: Payment[] = [...(checkouts ?? []).map(toPayment("checkout")), ...(pix ?? []).map(toPayment("pix"))].sort((a, b) =>
		String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")),
	);
	const paid = payments.filter((p) => p.status === "PAID");
	return {
		products: (products ?? []).map((p: any) => ({ id: p.id, name: p.name, price: p.price, currency: p.currency, status: p.status, devMode: p.devMode })),
		payments,
		totals: {
			count: payments.length,
			paid: paid.length,
			paidAmount: paid.reduce((s, p) => s + p.amount, 0),
			pending: payments.filter((p) => p.status === "PENDING").length,
		},
	};
}
