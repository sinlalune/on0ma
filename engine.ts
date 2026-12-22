export const collections = ["FR", "EU"] as const;
// No Pi or network dependency. Variants rank leads; they do not establish legal similarity.
export type Scan = { term: string; classes?: number[]; variants?: boolean; fresh?: boolean; excludeClosed?: boolean };
export function plan({ term, classes = [], variants = true }: Scan) {
	const value = term.normalize("NFC").trim().toUpperCase();
	if (!/^[\p{L}0-9]{1,60}$/u.test(value) || ["ET", "OU", "SAUF"].includes(value)) throw new Error("Nom simple requis");
	const names = new Set([value]);
	if (variants) {
		const plain = value.normalize("NFD").replace(/\p{M}/gu, "").replaceAll("0", "O");
		names.add(plain);
		for (let i = 0; i < plain.length && names.size < 10; i++)
			if (plain[i] === "O") names.add(`${plain.slice(0, i)}0${plain.slice(i + 1)}`);
		names.add(plain.replaceAll("O", "0"));
	}
	const nice = Array.from(new Set(classes)).sort((a, b) => a - b);
	if (nice.some((n) => !Number.isInteger(n) || n < 1 || n > 45)) throw new Error("Classe invalide");
	const terms = [...names];
	const query =
		`[Mark_Exp=${terms.length === 1 ? value : `(${terms.join(" OU ")})`}]` +
		(nice.length ? ` ET [ClassNumber=${nice.length === 1 ? nice[0] : `(${nice.join(" OU ")})`}]` : "");
	return { terms, query };
}
function extract(result: unknown) {
	const fields = (result as { fields?: { name: string; value?: unknown; values?: unknown[] }[] })?.fields;
	if (!Array.isArray(fields)) throw new Error("Champs absents");
	const values = (key: string) => {
		return fields
			.filter((f) => f.name === key)
			.flatMap((f) => (Array.isArray(f.values) && f.values.length ? f.values : [f.value]))
			.filter((v): v is string | number => typeof v === "string" || typeof v === "number")
			.map((v) => String(v).slice(0, 200).replaceAll("&apos;", "'").replaceAll("&amp;", "&"));
	};
	const id = values("ukey")[0];
	if (!id) throw new Error("Identifiant absent");
	return {
		id,
		name: values("Mark")[0] ?? "",
		status: values("MarkCurrentStatusCode")[0] ?? "",
		classes: values("ClassNumber").join(","),
	};
}
type Page = { metadata: { count: number; warnings?: object }; results: unknown[] };
export async function scan(options: Scan, post: (body: object) => Promise<Page>) {
	const { terms, query } = plan(options);
	const rows = new Map<string, ReturnType<typeof extract>>();
	let total = 0,
		position = 0,
		pages = 0,
		warnings = false;
	do {
		const page = await post({
			collections,
			query,
			position,
			size: 200,
			fields: ["ApplicationNumber", "Mark", "MarkCurrentStatusCode", "ClassNumber", "ukey"],
			withFacets: false,
		});
		pages++;
		if (!Number.isSafeInteger(page?.metadata?.count) || page.metadata.count < 0 || !Array.isArray(page.results))
			throw new Error("Page invalide");
		if (pages > 1 && total !== page.metadata.count) warnings = true;
		total = page.metadata.count;
		warnings ||= Object.keys(page.metadata.warnings ?? {}).length > 0;
		for (const row of page.results) {
			const record = extract(row);
			rows.set(record.id, record);
		}
		if (!page.results.length) break;
		position += page.results.length;
	} while (position < total && position <= 500 && pages < 6);
	const all = [...rows.values()];
	const kept = all.filter(
		(r) =>
			!options.excludeClosed ||
			!/^(Marque expirée|Demande totalement rejetée|Marque ayant fait l'objet d'un retrait total|Expired|Application refused|Application withdrawn|Registration expired)$/i.test(
				r.status,
			),
	);
	const exact = (name: string) => terms.includes(name.trim().toUpperCase());
	kept.sort((a, b) => Number(exact(b.name)) - Number(exact(a.name)));
	return {
		source: "INPI FR/EU",
		at: new Date().toISOString(),
		query,
		pages,
		total,
		unique: rows.size,
		warnings,
		incomplete: rows.size !== total || warnings,
		excluded: all.length - kept.length,
		unknownStatus: kept.filter((r) => !r.status).length,
		exact: kept.filter((r) => exact(r.name)).length,
		rows: kept,
	};
}
