import { expect, test } from "bun:test";
import { bucketize } from "../src/db.ts";

test("bucketize: points land in their bucket, out-of-range ones are dropped", () => {
	const now = 10 * 3_600_000;
	const s = bucketize("1d", [[now - 1, 2], [now - 3_600_000 - 1, 1], [now - 86_400_000 - 1, 9]], now);
	expect(s.buckets.length).toBe(24);
	expect(s.buckets.at(-1)).toBe(2);
	expect(s.buckets.at(-2)).toBe(1);
	expect(s.total).toBe(3);
});
