import assert from "node:assert/strict";
import { test } from "node:test";
import { plan, scan } from "../engine.ts";

test("O/0, classes et sécurité de la requête", () => {
	assert.deepEqual(plan({ term: "mot0s" }).terms, ["MOT0S", "MOTOS", "M0TOS", "M0T0S"]);
	assert.equal(
		plan({ term: "Mot0s", variants: false, classes: [42, 9, 9] }).query,
		"[Mark_Exp=MOT0S] ET [ClassNumber=(9 OU 42)]",
	);
	assert.throws(() => plan({ term: "x] OU [y" }));
	assert.throws(() => plan({ term: "test", classes: [0] }));
});
function doc(id: string, status: string) {
	return {
		fields: [
			{ name: "Mark", value: "MOTOS" },
			{ name: "ukey", value: id },
			{ name: "MarkCurrentStatusCode", value: status },
		],
	};
}
test("pagination, retrait total, statut inconnu conservé", async () => {
	let n = 0;
	const r = await scan({ term: "MOTOS", excludeClosed: true }, async (b) => {
		assert.deepEqual((b as { collections: string[] }).collections, ["FR", "EU"]);
		assert.equal((b as { position: number }).position, n);
		return {
			metadata: { count: 2 },
			results: [n++ ? doc("2", "") : doc("1", "Marque ayant fait l&apos;objet d&apos;un retrait total")],
		};
	});
	assert.equal(r.pages, 2);
	assert.equal(r.unknownStatus, 1);
	assert.equal(r.excluded, 1);
	assert.equal(r.incomplete, false);
});
test("doublons et avertissements", async () => {
	const r = await scan({ term: "MOTOS" }, async () => ({
		metadata: { count: 2, warnings: ["test"] },
		results: [doc("1", ""), doc("1", "")],
	}));
	assert.equal(r.unique, 1);
	assert.equal(r.incomplete, true);
});
