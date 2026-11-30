import { afterEach, expect, mock, test } from "bun:test";
import { ensureSchema } from "../src/db.ts";
import { complete } from "../src/llm.ts";
import { costs, PRICE, track, trackCall } from "../src/usage.ts";
import { fakeD1 } from "./helpers.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const rows = (db: any) => db.raw.prepare(`SELECT service, op, units, cost_usd FROM usage ORDER BY id`).all();

test("track: inserts a row; never throws without a DB or on a broken one", async () => {
	const db = fakeD1();
	await ensureSchema(db);
	await track({ DB: db }, "openrouter", "m", 10, 0.5);
	await trackCall({ DB: db }, "places.photo", 3);
	expect(rows(db)).toEqual([
		{ service: "openrouter", op: "m", units: 10, cost_usd: 0.5 },
		{ service: "places", op: "photo", units: 3, cost_usd: PRICE["places.photo"] * 3 },
	]);
	await track({}, "x", "y", 1, 1);
	await track({ DB: {} as any }, "x", "y", 1, 1);
});

test("complete: asks OpenRouter for usage and records its cost", async () => {
	const db = fakeD1();
	await ensureSchema(db);
	let sent: any;
	globalThis.fetch = mock(async (_url: any, init: any) => {
		sent = JSON.parse(init.body);
		return Response.json({ choices: [{ message: { content: "oi" } }], usage: { cost: 0.0123, prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 } });
	}) as any;
	expect(await complete({ DB: db, OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "x/y" } as any, [{ role: "user", content: "oi" }])).toBe("oi");
	expect(sent.usage).toEqual({ include: true });
	expect(rows(db)).toEqual([{ service: "openrouter", op: "x/y", units: 120, cost_usd: 0.0123 }]);
});

test("costs: per service and op, series in the range, Cloudflare from GraphQL", async () => {
	const db = fakeD1();
	await ensureSchema(db);
	const now = Date.now();
	const ins = (at: number, service: string, op: string, units: number, cost: number) =>
		db.raw.prepare(`INSERT INTO usage (at, service, op, units, cost_usd) VALUES (?, ?, ?, ?, ?)`).run(at, service, op, units, cost);
	ins(now - 60_000, "openrouter", "a", 100, 0.2);
	ins(now - 2 * 3_600_000, "openrouter", "a", 50, 0.1);
	ins(now - 60_000, "places", "photo", 2, 0.014);
	ins(now - 2 * 86_400_000, "openrouter", "a", 999, 9); // outside 1d

	const hour = new Date(now - 3_600_000).toISOString().slice(0, 13) + ":00:00Z";
	globalThis.fetch = mock(async (url: any, init: any) => {
		if (String(url).includes("/zones?")) return Response.json({ result: [{ id: "z1" }] });
		if (String(url).includes("/queues?")) return Response.json({ result: [{ queue_id: "q1", queue_name: "heroidobairro-replies" }] });
		if (String(url).endsWith("/credits")) return Response.json({ data: { total_credits: 500, total_usage: 353.5 } });
		const q = JSON.parse(init.body).query as string;
		if (q.includes("zones(")) return Response.json({ data: { viewer: { zones: [{ h: [{ count: 10, sum: { edgeResponseBytes: 2e6 }, dimensions: { t: hour } }] }] } } });
		return Response.json({
			data: {
				viewer: {
					accounts: [
						{
							w: [{ sum: { requests: 1e6, errors: 0, cpuTimeUs: 1e9 }, dimensions: { t: hour } }],
							r2: [{ sum: { requests: 1e6 }, dimensions: { actionType: "PutObject", t: hour } }, { sum: { requests: 1e6 }, dimensions: { actionType: "GetObject", t: hour } }],
							st: [{ max: { payloadSize: 0, objectCount: 0 } }],
							d1: [{ sum: { readQueries: 1, writeQueries: 1, rowsRead: 1e6, rowsWritten: 1e6 }, dimensions: { t: hour } }],
							q: [{ count: 7, dimensions: { queueId: "q1", actionType: "WriteMessage", t: hour } }, { count: 99, dimensions: { queueId: "other", actionType: "WriteMessage", t: hour } }],
						},
					],
				},
			},
		});
	}) as any;

	const c = await costs({ DB: db, CF_ANALYTICS_TOKEN: "t", OPENROUTER_API_KEY: "k" } as any, "1d");
	const or = c.byService.find((s) => s.service === "openrouter")!;
	expect(or.costUsd).toBeCloseTo(0.3);
	expect(or.series.total).toBeCloseTo(0.3);
	expect(or.series.buckets.at(-1)).toBeCloseTo(0.2);
	expect(or.ops[0].series!.total).toBeCloseTo(0.3); // per-op series, for one chart per provider
	expect(c.openrouter).toEqual({ balanceUsd: 146.5, creditsUsd: 500, usageUsd: 353.5 });
	const cf = c.byService.find((s) => s.service === "cloudflare")!;
	// 1M requests 0.30 + 1M CPU ms 0.02 + R2 A 4.50 + B 0.36 + D1 read 0.001 + written 1.00
	expect(cf.costUsd).toBeCloseTo(6.181);
	expect(cf.series.total).toBeCloseTo(6.181); // every op in its real bucket now
	const charts = (c.cloudflare as any).charts as { name: string; lines: { name: string; series: { total: number } }[] }[];
	expect(charts.find((x) => x.name === "R2 · operações")!.lines.map((l) => l.series.total)).toEqual([1e6, 1e6]);
	expect(charts.find((x) => x.name === "Queue · mensagens")!.lines[0].series.total).toBe(7); // only our queue
	expect(c.totalUsd).toBeCloseTo(0.314 + 6.181);
	expect(c.tyxter).toBeNull();
	expect((c.cloudflare as any).bandwidth).toEqual({ requests: 10, bytes: 2e6 });
});

test("costs: a GraphQL error is 'sem acesso', the rest still counts", async () => {
	const db = fakeD1();
	await ensureSchema(db);
	globalThis.fetch = mock(async () => Response.json({ errors: [{ message: "not authorized" }] })) as any;
	const c = await costs({ DB: db, CF_ANALYTICS_TOKEN: "t2" } as any, "7d");
	expect((c.cloudflare as any).error).toContain("sem acesso");
	expect(c.totalUsd).toBe(0);
});

test("costs: Apify is the plan's limit and this cycle's usage (no wallet), read with the token", async () => {
	const db = fakeD1();
	await ensureSchema(db);
	const seen: string[] = [];
	globalThis.fetch = mock(async (url: string, init?: RequestInit) => {
		seen.push(`${url} ${new Headers(init?.headers).get("authorization")}`);
		if (String(url).includes("api.apify.com")) return Response.json({ data: { limits: { maxMonthlyUsageUsd: 39 }, current: { monthlyUsageUsd: 1.25 }, monthlyUsageCycle: { endAt: "2026-12-29T23:59:59.999Z" } } });
		return Response.json({ errors: [{ message: "no" }] });
	}) as any;
	const c = await costs({ DB: db, APIFY_API_TOKEN: "apify_k" } as any, "1d");
	expect(c.apify).toEqual({ usedUsd: 1.25, limitUsd: 39, cycleEnd: "2026-12-29T23:59:59.999Z" });
	expect(seen).toContain("https://api.apify.com/v2/users/me/limits Bearer apify_k");
	expect((await costs({ DB: db } as any, "1d")).apify).toBeNull();
});
