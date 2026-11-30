#!/usr/bin/env bun
// One-time Cloudflare for SaaS setup for owners' own domains (src/domains.ts). Idempotent: run it again any time.
//
//   bun scripts/saas-setup.ts            # apply
//   bun scripts/saas-setup.ts --dry-run  # only say what it would change
//
// 1. Proxied DNS record sites.heroidobairro.com.br AAAA 100:: (the name owners CNAME www to; the Worker's */* route
//    answers it, so the address is a placeholder).
// 2. Fallback origin of the zone's custom hostnames = sites.heroidobairro.com.br.
// Reads CF_SAAS_TOKEN (Zone → SSL and Certificates: Edit + DNS: Edit) from the environment or .dev.vars and never
// prints it. CF_ZONE_ID optional (else looked up by name); printed for wrangler.jsonc.
import { readFileSync } from "node:fs";

const ZONE = "heroidobairro.com.br";
const ORIGIN = `sites.${ZONE}`;
const dry = process.argv.includes("--dry-run");

function devVar(name: string): string | undefined {
	if (process.env[name]) return process.env[name];
	try {
		const line = readFileSync(`${import.meta.dir}/../.dev.vars`, "utf8")
			.split("\n")
			.find((l) => l.startsWith(`${name}=`));
		return line?.slice(name.length + 1).trim().replace(/^"(.*)"$/, "$1") || undefined;
	} catch {}
}

const token = devVar("CF_SAAS_TOKEN");
if (!token) {
	console.error("CF_SAAS_TOKEN missing (environment or .dev.vars).");
	process.exit(1);
}

async function cf<T>(method: string, path: string, body?: unknown): Promise<T> {
	const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
		method,
		headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
		body: body ? JSON.stringify(body) : undefined,
	});
	const j = (await res.json().catch(() => ({}))) as { success?: boolean; result?: T; errors?: { code: number; message: string }[] };
	if (!j.success) throw new Error(`${method} ${path.replace(/\/zones\/[0-9a-f]+/, "/zones/<zone>")}: ${res.status} ${j.errors?.map((e) => `${e.code} ${e.message}`).join("; ") ?? ""}`);
	return j.result as T;
}

try {
	let zone = devVar("CF_ZONE_ID");
	if (!zone) zone = (await cf<{ id: string }[]>("GET", `/zones?name=${ZONE}`))[0]?.id;
	if (!zone) throw new Error(`zone ${ZONE} not visible to this token`);
	console.log(`zone ${ZONE}: ${zone}  (wrangler.jsonc vars.CF_ZONE_ID)`);

	type Rec = { id: string; type: string; content: string; proxied: boolean };
	const recs = await cf<Rec[]>("GET", `/zones/${zone}/dns_records?name=${ORIGIN}`);
	const want = { type: "AAAA", name: ORIGIN, content: "100::", proxied: true, ttl: 1, comment: "Cloudflare for SaaS fallback origin (heroidobairro scripts/saas-setup.ts)" };
	const rec = recs[0];
	if (rec && rec.type === "AAAA" && rec.content === "100::" && rec.proxied) console.log(`dns ${ORIGIN}: ok`);
	else if (dry) console.log(`dns ${ORIGIN}: would ${rec ? `replace ${rec.type} ${rec.proxied ? "proxied" : "dns-only"}` : "create"} AAAA 100:: proxied`);
	else if (rec) {
		await cf("PUT", `/zones/${zone}/dns_records/${rec.id}`, want);
		console.log(`dns ${ORIGIN}: replaced with AAAA 100:: proxied`);
	} else {
		await cf("POST", `/zones/${zone}/dns_records`, want);
		console.log(`dns ${ORIGIN}: created AAAA 100:: proxied`);
	}

	const fb = await cf<{ origin?: string; status?: string }>("GET", `/zones/${zone}/custom_hostnames/fallback_origin`).catch(() => ({}) as { origin?: string; status?: string });
	if (fb.origin === ORIGIN) console.log(`fallback origin: ${ORIGIN} (${fb.status ?? "?"})`);
	else if (dry) console.log(`fallback origin: would set ${ORIGIN} (now ${fb.origin ?? "none"})`);
	else {
		const r = await cf<{ status?: string }>("PUT", `/zones/${zone}/custom_hostnames/fallback_origin`, { origin: ORIGIN });
		console.log(`fallback origin: set ${ORIGIN} (${r.status ?? "?"}; becomes active in a few minutes)`);
	}
} catch (err) {
	console.error(String((err as Error).message ?? err));
	process.exit(1);
}
