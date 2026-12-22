import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../evaluate.ts";

test("erreur INPI distincte de zéro, autres sources conservées", async () => {
	const r = await evaluate(
		{ term: "mot0s", extensions: ["fr"] },
		{
			marks: async () => "HTTP 500",
			companies: async () => '{"extrait":[],"count":0,"incomplete":false}',
			domains: async () => '{"rows":[{"status":"unknown"}]}',
		},
	);
	assert.equal(r.marks.error, "HTTP 500");
	assert.deepEqual(
		r.companies.map((c) => c.term),
		["MOT0S", "MOTOS"],
	);
	assert.equal(r.domains?.data?.length, 1);
});
test("sans RDAP ni variantes, aucun envoi au registre", async () => {
	let calls = 0;
	const r = await evaluate(
		{ term: "mot0s", extensions: [], variants: false },
		{
			marks: async () => '{"total":0,"rows":[]}',
			companies: async () => '{"extrait":[],"count":0,"incomplete":false}',
			domains: async () => {
				calls++;
				return "";
			},
		},
	);
	assert.equal(calls, 0);
	assert.equal(r.marks.data?.total, 0);
	assert.equal(r.companies.length, 1);
});
