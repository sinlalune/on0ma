import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../client.ts";

const credentials = { username: "test", password: "fake" };
test("PI: bootstrap 401, login, droits, notice 404", async () => {
	let i = 0;
	const result = await run(
		{ provider: "pi", operation: "notice", term: "FR1234567" },
		credentials,
		async (_, options) => {
			const headers = new Headers(options?.headers);
			i++;
			if (i === 1)
				return new Response(null, { status: 401, headers: { "Set-Cookie": "XSRF-TOKEN=sample; Secure" } });
			if (i === 2) {
				assert.equal(headers.get("X-XSRF-TOKEN"), "sample");
				return new Response(null, { headers: { "Set-Cookie": "access_token=mock; HttpOnly" } });
			}
			assert.match(headers.get("Cookie") ?? "", /access_token=mock/);
			if (i === 3) return Response.json({ authorities: ["ROLE_API_MARQUES"] });
			return new Response("private", { status: 404 });
		},
	);
	assert.match(result, /notice\/FR1234567 HTTP 404/);
	assert.equal(i, 4);
});
test("RNE: bearer, pas de données de compte", async () => {
	const result = await run({ provider: "rne", operation: "search", term: "MOTOS" }, credentials, async (url, opts) => {
		if (String(url).endsWith("/login")) return Response.json({ token: "demo" });
		assert.equal(new Headers(opts?.headers).get("authorization"), "Bearer demo");
		return Response.json([{ siren: "123456789", denomination: "MOTOS", email: "private" }]);
	});
	assert.match(result, /MOTOS/);
	assert.doesNotMatch(result, /demo|private/);
});
test("refuse la syntaxe arbitraire", async () => {
	assert.match(
		await run({ provider: "pi", operation: "search", term: "A]" }, credentials, async () => {
			throw Error();
		}),
		/Nom simple/,
	);
});
test("PI: session_token requis en diffusion et champs nom/valeur", async () => {
	const result = await run(
		{ provider: "pi", operation: "search", term: "MOTOS" },
		credentials,
		async (url, options) => {
			if (String(url).endsWith("authenticate"))
				return new Response(null, { status: 401, headers: { "Set-Cookie": "XSRF-TOKEN=sample; Secure" } });
			if (String(url).endsWith("/login"))
				return new Response(null, { headers: { "Set-Cookie": "refresh_token=demo; HttpOnly" } });
			if (String(url).endsWith("/account")) return Response.json({ authorities: ["ROLE_API_MARQUES"] });
			assert.match(new Headers(options?.headers).get("Cookie") ?? "", /session_token=demo/);
			return Response.json({
				metadata: { count: 151 },
				results: [
					{
						fields: [
							{ name: "Mark", value: "MOTOS" },
							{ name: "email", value: "private" },
						],
					},
				],
			});
		},
	);
	assert.equal(JSON.parse(result).count, 151);
	assert.match(result, /MOTOS/);
	assert.doesNotMatch(result, /demo|private/);
});
test("405 Allow GET : aucune relance automatique", async () => {
	let logins = 0,
		searches = 0;
	const r = await run({ provider: "pi", operation: "search", term: "DEMO" }, credentials, async (url, o) => {
		if (String(url).endsWith("authenticate"))
			return new Response(null, { status: 401, headers: { "Set-Cookie": "XSRF-TOKEN=sample; Secure" } });
		if (String(url).endsWith("/login")) {
			logins++;
			return new Response(null);
		}
		if (String(url).endsWith("/account")) return Response.json({ authorities: ["ROLE_API_MARQUES"] });
		assert.equal(o?.method, "POST");
		searches++;
		return new Response(null, { status: 405, headers: { Allow: "GET" } });
	});
	assert.equal(logins, 1);
	assert.equal(searches, 1);
	assert.match(r, /Requêtes de recherche : 1 · Connexions PI : 1/);
	assert.match(r, /HTTP 405/);
});
