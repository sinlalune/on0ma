import { defineFacet, obj, str } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { run } from "./client.ts";
import { Inpi } from "./contract.ts";
import { domains } from "./domains.ts";
import { plan } from "./engine.ts";
import { on0maPlugin } from "./plugin.ts";
import { clear, pool } from "./sessions.ts";

const Tokens = on0maPlugin.thingValue(Inpi, "tokens", {
	version: 1,
	schema: obj({ pi: str(), rne: str() }),
	empty: { pi: "", rne: "" },
});
export default defineFacet((host) => {
	const sessions = pool();
	const cache = new Map<string, { until: number; result: string }>();
	thingServer(host, Inpi, {
		values: [Tokens],
		deleted: async (thing) => {
			sessions.drop(`${thing}:pi`);
			sessions.drop(`${thing}:rne`);
			cache.clear();
		},
		implement: ({ thing, self }) => {
			const store = Tokens.at(self, thing);
			const vault = self.get(Secrets, {});
			return {
				domains: async (args) => JSON.stringify(await domains(args)),
				configured: () => self.derive([store.value], ([v]) => ({ pi: !!v.pi, rne: !!v.rne })),
				save: ({ provider, username, password }, ctx) =>
					sessions.serial(`${thing}:${provider}`, async (state) => {
						clear(state);
						cache.clear();
						const bytes = new TextEncoder().encode(JSON.stringify({ username, password }));
						try {
							const prev = store.value.value[provider];
							if (prev) await vault.replace({ thing, token: prev, value: bytes }, ctx);
							else {
								const token = await vault.put({ thing, value: bytes }, ctx);
								await store.update((v) => ({ ...v, [provider]: token }), ctx);
							}
							return "Enregistré dans le coffre.";
						} finally {
							bytes.fill(0);
						}
					}),
				forget: ({ provider }, ctx) =>
					sessions.serial(`${thing}:${provider}`, async (state) => {
						clear(state);
						cache.clear();
						const token = store.value.value[provider];
						if (token) {
							await vault.remove({ thing, token }, ctx);
							await store.update((v) => ({ ...v, [provider]: "" }), ctx);
						}
						return null;
					}),
				scan: (args, ctx) =>
					sessions.serial(`${thing}:pi`, async (state) => {
						const token = store.value.value.pi;
						if (!token) return "Connexion non configurée";
						let query: string;
						try {
							query = plan(args).query;
						} catch {
							return "Nom simple et classes de 1 à 45 requis";
						}
						const key = JSON.stringify([thing, query, !!args.excludeClosed]);
						const hit = cache.get(key);
						if (!args.fresh && hit && hit.until > Date.now())
							return JSON.stringify({ ...JSON.parse(hit.result), cached: true, searches: 0, logins: 0 });
						const result = await run(
							{ provider: "pi", operation: "search", term: args.term, scanOptions: args },
							() =>
								withSecret(
									vault,
									{ thing, token },
									(bytes) => JSON.parse(new TextDecoder().decode(bytes)),
									ctx,
								),
							fetch,
							state,
						);
						if (result.startsWith("{") && !JSON.parse(result).incomplete) {
							if (cache.size >= 30) cache.clear();
							cache.set(key, { until: Date.now() + 900000, result });
						}
						return result;
					}),
				run: (args, ctx) =>
					sessions.serial(`${thing}:${args.provider}`, async (state) => {
						const token = store.value.value[args.provider];
						if (!token) return "Connexion non configurée";
						return run(
							args,
							() =>
								withSecret(
									vault,
									{ thing, token },
									(bytes) => JSON.parse(new TextDecoder().decode(bytes)),
									ctx,
								),
							fetch,
							state,
						);
					}),
			};
		},
	});
});
