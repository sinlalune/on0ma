export type Company = { siren: string; denomination?: string };
export const pageSize = 100;
export const maxPages = 5;
export async function collectCompanies(page: (n: number) => Promise<unknown>) {
	const seen = new Map<string, Company>();
	let incomplete = false,
		pages = 0;
	for (let n = 1; n <= maxPages; n++) {
		let rows: unknown;
		try {
			rows = await page(n);
			if (!Array.isArray(rows)) throw Error();
		} catch (error) {
			if (!pages) throw error;
			incomplete = true;
			break;
		}
		pages++;
		const before = seen.size;
		for (const row of rows) {
			const f = row?.formality;
			const siren = String(row?.siren ?? f?.siren ?? "");
			if (!/^\d{9}$/.test(siren) || seen.has(siren)) {
				incomplete = true;
				continue;
			}
			const label =
				f?.content?.personneMorale?.identite?.entreprise?.denomination ?? row.denomination ?? row.companyName;
			seen.set(siren, { siren, denomination: typeof label === "string" ? label.slice(0, 200) : undefined });
		}
		if (rows.length < pageSize) break;
		if (n === maxPages || seen.size === before) {
			incomplete = true;
			break;
		}
	}
	const extrait = [...seen.values()];
	return { extrait, count: extrait.length, incomplete, pages };
}
