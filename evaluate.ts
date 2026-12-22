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
type Company = { denomination?: string; siren?: string };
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
						return d.extrait as Company[];
					},
				);
				results.push({ term, ...result });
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
		rneLimitPerName: 5,
		domains,
	};
}
export type Report = Awaited<ReturnType<typeof evaluate>>;
