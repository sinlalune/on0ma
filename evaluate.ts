import { plan, type Scan, type scan } from "./engine.ts";
export type Options = Scan & { extensions: string[] };
type Sources = {
	marks: (args: Scan) => Promise<string>;
	companies: (term: string) => Promise<string>;
	domains: (name: string, extensions: string[]) => Promise<string>;
};
type Marks = Awaited<ReturnType<typeof scan>> & {
	cached?: boolean;
	quotaAtFetch?: string;
	searches?: number;
	logins?: number;
};

import type { Company } from "./rne.ts";

type Domain = { domain: string; status: string; reason: string };
async function read<T>(job: () => Promise<string>, parse: (data: Record<string, unknown>) => T) {
	try {
		const raw = await job();
		if (!raw.startsWith("{")) return { error: raw };
		const data = JSON.parse(raw);
		if (typeof data.error === "string") return { error: data.error };
		return { data: parse(data) };
	} catch {
		return { error: "Source indisponible ou réponse illisible" };
	}
}
export function readMarks(options: Scan, job: Sources["marks"]) {
	return read(
		() => job(options),
		(d) => {
			if (!Array.isArray(d.rows) || typeof d.total !== "number") throw Error();
			return d as Marks;
		},
	);
}
export async function evaluate({ extensions, ...options }: Options, src: Sources) {
	const { terms } = plan(options);
	const name = options.term.trim();
	const rneNames = Array.from(
		new Set([name.toUpperCase(), ...(options.variants === false ? [] : [name.toUpperCase().replaceAll("0", "O")])]),
	);
	const [marks, companies, domains] = await Promise.all([
		readMarks(options, src.marks),
		(async () => {
			const results = [];
			for (const term of rneNames) {
				const result = await read(
					() => src.companies(term),
					(d) => {
						if (!Array.isArray(d.extrait)) throw Error();
						if (
							d.count !== d.extrait.length ||
							typeof d.incomplete !== "boolean" ||
							d.extrait.some((x) => !/^\d{9}$/.test(x?.siren))
						)
							throw Error();
						return { rows: d.extrait as Company[], incomplete: d.incomplete };
					},
				);
				results.push({ term, error: result.error, data: result.data?.rows, incomplete: result.data?.incomplete });
				if (result.error) break;
			}
			return results;
		})(),
		extensions.length
			? read(
					() => src.domains(name, extensions),
					(d) => {
						if (!Array.isArray(d.rows)) throw Error();
						return d.rows as Domain[];
					},
				)
			: undefined,
	]);
	return {
		name,
		options,
		terms,
		classes: options.classes ?? [],
		at: new Date().toISOString(),
		marks,
		companies,
		companyCount: companies.some((c) => c.data)
			? new Set(companies.flatMap((c) => c.data?.map((x) => x.siren) ?? [])).size
			: null,
		companiesIncomplete: companies.some((c) => !c.data || c.incomplete),
		domains,
	};
}
export type Report = Awaited<ReturnType<typeof evaluate>>;
