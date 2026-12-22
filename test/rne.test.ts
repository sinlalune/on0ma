import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../evaluate.ts";
import { collectCompanies } from "../rne.ts";

const batch = (page: number) =>
	Array.from({ length: 100 }, (_, i) => ({
		siren: String(100000000 + 100 * page + i),
		formality: { content: { personneMorale: { identite: { entreprise: { denomination: "DEMO" } } } } },
	}));
test("RNE: page suivante et dénomination principale", async () => {
	const r = await collectCompanies(async (n) => (n === 1 ? batch(n) : batch(n).slice(0, 7)));
	assert.equal(r.count, 107);
	assert.equal(r.extrait[106].denomination, "DEMO");
	assert.equal(r.incomplete, false);
});
test("RNE: quota, doublons, plafond et format invalide", async () => {
	for (const fetchPage of [
		async (n: number) => batch(n),
		async () => batch(1),
		async (n: number) => (n === 1 ? batch(n) : null),
	]) {
		const r = await collectCompanies(fetchPage);
		assert.equal(r.incomplete, true);
		assert.ok(r.pages <= 5);
		assert.ok(r.count >= 100);
	}
	await assert.rejects(collectCompanies(async () => ({})));
});
test("RNE: un SIREN sur deux graphies ne compte qu’une fois", async () => {
	const r = await evaluate(
		{ term: "DEM0", extensions: [] },
		{
			marks: async () => "",
			companies: async () => JSON.stringify(await collectCompanies(async () => batch(1).slice(0, 7))),
			domains: async () => "",
		},
	);
	assert.equal(r.companies.length, 2);
	assert.equal(r.companyCount, 7);
	assert.equal(r.companiesIncomplete, false);
});
