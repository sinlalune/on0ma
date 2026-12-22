import { defineFacet, obj, opt, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	makeAsAgents,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { domainInput, Id, Inpi, input, scanInput } from "./contract.ts";
import { evaluate } from "./evaluate.ts";
export default defineFacet((_host, self) => {
	thingTools(self, Inpi, {
		description: "On0ma · INPI. No credentials in tools.",
		tools: ({ here }) => [
			defineTool({
				name: "evaluate",
				description:
					"Screen one simple name via INPI FR/EU marks, RNE (up to 500 records per spelling, unique SIREN count) and public RDAP (extensions [] skips external domain checks). Consumes quota. Variants O/0 enabled, excludeClosed defaults true. Not legal or purchase clearance.",
				parameters: obj({ id: Id, ...scanInput, extensions: domainInput.extensions }),
				structuredOutputSchema: obj({ result: str() }),
				execute: async ({ id, ...args }, _, context) =>
					answered({
						result: JSON.stringify(
							await chord(
								async (ctx) =>
									evaluate(
										{ excludeClosed: true, ...args },
										{
											marks: async (opts) => (await getThingWith(Inpi, id, "research", ctx)).scan(opts, ctx),
											companies: async (term) =>
												(await getThingWith(Inpi, id, "use", ctx)).run(
													{ provider: "rne", operation: "search", term },
													ctx,
												),
											domains: async (name, extensions) =>
												(await getThingWith(Inpi, id, "lookup", ctx)).domains({ name, extensions }, ctx),
										},
									),
								context,
							),
						),
					}),
			}),
			defineTool({
				name: "domains",
				description:
					"Send one ASCII name to public RDAP registries. 1–15 extensions. com net org fr dev app ai studio academy tech space xyz cloud. not_found does not imply purchasable; unsupported returns unknown. No purchases.",
				parameters: obj({ id: Id, ...domainInput }),
				structuredOutputSchema: obj({ result: str() }),
				execute: async ({ id, ...args }, _, context) =>
					answered({
						result: await chord(
							async (ctx) => (await getThingWith(Inpi, id, "lookup", ctx)).domains(args, ctx),
							context,
						),
					}),
			}),
			defineTool({
				name: "scan",
				description:
					"Search INPI FR/EU marks by single word term. Optional classes (Nice numbers OR), variants (default true: O/0 and accents), excludeClosed (default false; unknown retained), fresh bypasses 15 min memory cache. Limited pagination, check incomplete. Not legal clearance.",
				parameters: obj({ id: Id, ...scanInput }),
				structuredOutputSchema: obj({ result: str() }),
				execute: async ({ id, ...args }, _, context) =>
					answered({
						result: await chord(
							async (ctx) => (await getThingWith(Inpi, id, "research", ctx)).scan(args, ctx),
							context,
						),
					}),
			}),
			defineTool({
				name: "make",
				description: "Create an empty On0ma INPI connection panel in the session or specified workspace.",
				parameters: obj({ workspace: opt(WorkspaceId) }),
				structuredOutputSchema: obj({ id: Id }),
				execute: async ({ workspace }, _, context) =>
					answered({
						id: await chord(
							(ctx) => makeAsAgents(here, workspace, Inpi, { name: "On0ma · INPI", input: {} }, ctx),
							context,
						),
					}),
			}),
			defineTool({
				name: "run",
				description:
					"Read INPI, consuming account quota. pi or rne: test with empty term, search by simple name. pi only: notice or xml with FR1234567; number with 1234567. PI first page only; RNE up to 5 pages, not a clearance. No secrets.",
				parameters: obj({ id: Id, ...input }),
				structuredOutputSchema: obj({ result: str() }),
				execute: async ({ id, ...args }, _, context) =>
					answered({
						result: await chord(
							async (ctx) => (await getThingWith(Inpi, id, "use", ctx)).run(args, ctx),
							context,
						),
					}),
			}),
		],
	});
});
