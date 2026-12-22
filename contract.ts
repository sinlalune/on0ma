import { arr, bool, editor, type IdOf, int, method, obj, oneOf, opt, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { onomaPlugin } from "./plugin.ts";
export const View = onomaPlugin.view("inpi");
export const provider = oneOf("pi", "rne");
export const input = {
	provider,
	operation: oneOf("test", "search", "notice", "xml", "number"),
	term: str({ max: 100 }),
};
const V1 = onomaPlugin.thing("inpi", {
	version: 1,
	make: { atLeast: editor },
	state: { configured: obj({ pi: bool(), rne: bool() }) },
	methods: {
		save: method(obj({ provider, username: str({ min: 1, max: 254 }), password: str({ min: 1, max: 512 }) }), str()),
		forget: method(obj({ provider })),
		run: method(obj(input), str()),
	},
	ticks: {
		use: { atLeast: editor, label: messages.message("use"), gives: ["configured", "run"] },
		manage: { for: "people", label: messages.message("manage"), gives: ["use", "save", "forget"] },
	},
});
export const scanInput = {
	term: str({ min: 1, max: 60 }),
	classes: opt(arr(int({ min: 1, max: 45 }))),
	variants: opt(bool()),
	fresh: opt(bool()),
	excludeClosed: opt(bool()),
};
const V2 = V1.evolve(
	(e) =>
		e
			.addMethod("scan", obj(scanInput), str())
			.addTick("research", { label: messages.message("use"), gives: ["scan"] }),
	{ atLeast: { research: editor } },
);
export const domainInput = { name: str({ min: 1, max: 63 }), extensions: arr(str({ min: 2, max: 21 })) };
export const Inpi = V2.evolve(
	(e) =>
		e
			.addMethod("domains", obj(domainInput), str())
			.addTick("lookup", { label: messages.message("domains"), gives: ["domains"] }),
	{ atLeast: { lookup: editor } },
);
export const Id = str<IdOf<typeof Inpi>>();
