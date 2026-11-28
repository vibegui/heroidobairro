#!/usr/bin/env bun
// Inspect Tyxter, or register this worker's webhook.
//
//   TYXTER_API_KEY=... bun run tyxter:setup                    # list numbers + endpoints
//   TYXTER_API_KEY=... bun run tyxter:setup https://<worker>   # register <worker>/tyxter/webhook
//
// The key is read from the environment and never printed. The signing secret is
// returned ONCE on creation and printed once so you can paste it into
// `bunx wrangler secret put TYXTER_WEBHOOK_SIGNING_SECRET`.
import { TyxterError, tyxter } from "../src/tyxter.ts";

const env = { TYXTER_API_KEY: process.env.TYXTER_API_KEY, TYXTER_API_BASE_URL: process.env.TYXTER_API_BASE_URL };
if (!env.TYXTER_API_KEY) {
	console.error("Set TYXTER_API_KEY in the environment first.");
	process.exit(1);
}
const keyEnv = env.TYXTER_API_KEY.startsWith("tx_live_") ? "production" : env.TYXTER_API_KEY.startsWith("tx_sandbox_") ? "sandbox" : "unknown";
console.log(`Tyxter key environment: ${keyEnv}\n`);

const explain = (err: unknown) => (err instanceof TyxterError ? `${err.status} ${err.code}: ${err.message}` : String(err));

try {
	const { data = [] } = await tyxter<{ data?: any[] }>(env, "GET", "/v1/phone-numbers");
	for (const n of data) {
		console.log(`Phone ${n.phone} id=${n.id} env=${n.environment} ${n.status} meta=${n.meta_phone_number_id ?? "NOT registered"}`);
	}
	if (!data.length) console.log("Phone numbers: none.");
} catch (err) {
	console.log(`Phone numbers: ${explain(err)}`);
}

try {
	const { data: endpoints = [] } = await tyxter<{ data?: any[] }>(env, "GET", "/v1/webhook-endpoints");
	for (const e of endpoints) console.log(`Endpoint ${e.url} id=${e.id} ${e.status} [${e.subscribed_events?.join(", ")}]`);
	if (!endpoints.length) console.log("Endpoints: none.");

	const workerUrl = process.argv.slice(2).find((a: string) => a.startsWith("http"));
	if (!workerUrl) {
		console.log("\nPass the worker URL to register: bun run tyxter:setup https://builders-day-2026.<sub>.workers.dev");
	} else {
		const target = `${workerUrl.replace(/\/+$/, "")}/tyxter/webhook`;
		const existing = endpoints.find((e) => e.url === target);
		if (existing) {
			console.log(`\nAlready registered: ${target} (id=${existing.id}).`);
			console.log(`Lost the secret? POST /v1/webhook-endpoints/${existing.id}/rotate-signing-secret`);
		} else {
			const created = await tyxter<{ id: string; signing_secret: string }>(env, "POST", "/v1/webhook-endpoints", {
				url: target,
				subscribed_events: ["message.received", "payment.paid"],
				description: "heroidobairro inbound",
			});
			console.log(`\nRegistered ${target} id=${created.id}`);
			console.log("Signing secret (shown once). Store it now:");
			console.log("  bunx wrangler secret put TYXTER_WEBHOOK_SIGNING_SECRET");
			console.log(`  ${created.signing_secret}`);
		}
	}
} catch (err) {
	console.log(`Webhook endpoints: ${explain(err)}`);
}
