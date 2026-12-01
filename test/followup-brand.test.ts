import { expect, test } from "bun:test";
import { followupText } from "../src/followup.ts";

test("follow-up uses the short brand, not the long Google name", () => {
	const t = followupText("BIG BOX 211 Asa Norte: Adega, Açougue, Hortifruti, Brasília DF");
	expect(t).toContain("*BIG BOX 211 Asa Norte*");
	expect(followupText("Surdinorte")).toContain("*Surdinorte*");
});
