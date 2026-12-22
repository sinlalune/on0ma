import assert from "node:assert/strict";
import { test } from "node:test";
import { domains } from "../domains.ts";

test("RDAP vérifie le nom, les erreurs, les doublons et les extensions sans registre", async () => {
	const result = await domains(
		{ name: "Test", extensions: [".com", "COM", "app", "net", "fr", "io"] },
		async (url) => {
			if (String(url).endsWith("test.com")) return Response.json({ objectClassName: "domain", ldhName: "TEST.COM" });
			if (String(url).endsWith("test.app")) return Response.json({ errorCode: 404 }, { status: 404 });
			if (String(url).endsWith("test.net"))
				return Response.json({ objectClassName: "domain", ldhName: "other.net" });
			return new Response("proxy", { status: 404 });
		},
	);
	assert.deepEqual(
		result.rows?.map((r) => r.status),
		["registered", "not_found", "unknown", "unknown", "unknown"],
	);
});
test("noms invalides rejetés avant envoi", async () => {
	let calls = 0;
	await domains({ name: "../", extensions: ["com"] }, async () => {
		calls++;
		return new Response();
	});
	assert.equal(calls, 0);
});
