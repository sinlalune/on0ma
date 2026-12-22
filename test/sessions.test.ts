import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../client.ts";
import { emptySession, pool } from "../sessions.ts";

const user = { username: "test", password: "fake" };
test("PI: two searches, one login, bounded 401 recovery and TTL", async () => {
	const state = emptySession();
	let reads = 0,
		searches = 0,
		status = 200;
	const search = () =>
		run(
			{ provider: "pi", operation: "search", term: "DEMO", scanOptions: { term: "DEMO" } },
			async () => {
				reads++;
				return user;
			},
			async (url, options) => {
				if (String(url).endsWith("authenticate"))
					return new Response(null, { status: 401, headers: { "Set-Cookie": "XSRF-TOKEN=sample; Secure" } });
				if (String(url).endsWith("/login"))
					return new Response(null, { headers: { "Set-Cookie": "refresh_token=demo; HttpOnly" } });
				if (String(url).endsWith("/account")) return Response.json({ authorities: ["ROLE_API_MARQUES"] });
				searches++;
				assert.match(new Headers(options?.headers).get("Cookie") ?? "", /session_token=demo/);
				return Response.json({ metadata: { count: 0 }, results: [] }, { status });
			},
			state,
		);
	const first = JSON.parse(await search()),
		second = JSON.parse(await search());
	assert.deepEqual([first.searches, first.logins, second.searches, second.logins], [1, 1, 1, 0]);
	assert.equal(reads, 1);
	assert.equal(searches, 2);
	status = 401;
	assert.match(await search(), /HTTP 401/);
	assert.equal(reads, 2);
	assert.equal(searches, 4);
	status = 200;
	await search();
	state.until = 1;
	await search();
	assert.equal(reads, 4);
});
test("RNE: renew once on stale bearer, then pause on quota", async () => {
	const state = emptySession();
	let calls = 0,
		logins = 0;
	const search = () =>
		run(
			{ provider: "rne", operation: "search", term: "motos" },
			user,
			async (url, o) => {
				if (String(url).endsWith("/login")) return Response.json({ token: String(++logins) });
				calls++;
				if (calls === 2) return new Response(null, { status: 401 });
				assert.equal(new Headers(o?.headers).get("authorization"), `Bearer ${logins}`);
				if (calls === 4) return new Response(null, { status: 429, headers: { "retry-after": "90" } });
				return Response.json([]);
			},
			state,
		);
	await search();
	await search();
	assert.equal(logins, 2);
	assert.equal(calls, 3);
	assert.match(await search(), /429/);
	assert.match(await search(), /pause/);
	assert.equal(calls, 4);
});
test("serialize jobs and isolate accounts", async () => {
	const p = pool();
	const order: number[] = [];
	await Promise.all([
		p.serial("a", async (s) => {
			order.push(1);
			await Promise.resolve();
			s.bearer = "a";
			order.push(2);
		}),
		p.serial("a", async (s) => {
			assert.equal(s.bearer, "a");
			order.push(3);
		}),
		p.serial("b", async (s) => assert.equal(s.bearer, undefined)),
	]);
	assert.deepEqual(order, [1, 2, 3]);
});
