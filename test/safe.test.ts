import { expect, test } from "bun:test";
import { isSafeText } from "../src/site/safe.ts";

test("isSafeText: drops drugs, sex, weapons, swearing; keeps normal reviews", () => {
	for (const bad of ["Melhor lugar pra comprar maconha", "tem cocaína no banheiro", "atendente puta da vida", "levei um tiro aqui perto", "que porra de atendimento", "Cheio de drogados na porta"]) expect(isSafeText(bad)).toBe(false);
	for (const ok of ["Café em pó delicioso e pão quentinho", "Ótimo armazém, atendimento nota 10", "Amei o brunch!"]) expect(isSafeText(ok)).toBe(true);
	expect(isSafeText(undefined)).toBe(true);
});
