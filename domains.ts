// HTTPS endpoints pinned from https://data.iana.org/rdap/dns.json (2026-12-22).
const identity = "https://rdap.identitydigital.services/rdap/",
	google = "https://pubapi.registry.google/rdap/",
	radix = "https://rdap.radix.host/rdap/";
const endpoints = new Map(
	Object.entries({
		com: "https://rdap.verisign.com/com/v1/",
		net: "https://rdap.verisign.com/net/v1/",
		org: "https://rdap.publicinterestregistry.org/rdap/",
		fr: "https://rdap.nic.fr/",
		dev: google,
		app: google,
		ai: identity,
		studio: identity,
		academy: identity,
		tech: radix,
		space: radix,
		xyz: "https://rdap.centralnic.com/xyz/",
		cloud: "https://rdap.registry.cloud/rdap/",
	}),
);
export async function domains({ name, extensions }: { name: string; extensions: string[] }, send = fetch) {
	if (
		!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(name) ||
		extensions.length < 1 ||
		extensions.length > 15 ||
		extensions.some((t) => !/^\.?[a-z]{2,20}$/i.test(t))
	)
		return { error: "Nom ASCII simple et 1 à 15 extensions requis" };
	const groups = new Map<string, string[]>();
	const names = Array.from(new Set(extensions.map((t) => t.toLowerCase().replace(/^\./, ""))));
	const rows = names.map((t) => {
		const base = endpoints.get(t);
		const group = groups.get(base ?? "") ?? [];
		group.push(t);
		groups.set(base ?? "", group);
		return {
			domain: `${name.toLowerCase()}.${t}`,
			registry: base ?? null,
			status: "unknown",
			reason: base ? "unreachable" : "unsupported",
		};
	});
	await Promise.all(
		[...groups].map(async ([base, tlds]) => {
			if (!base) return;
			let limited = false;
			for (const t of tlds) {
				const row = rows[names.indexOf(t)];
				if (limited) {
					row.reason = "rate-limit";
					continue;
				}
				try {
					const response = await send(`${base}domain/${row.domain}`, {
						headers: { Accept: "application/rdap+json, application/json" },
						redirect: "error",
						signal: AbortSignal.timeout(4500),
					});
					row.reason = `HTTP ${response.status}`;
					limited = response.status === 429;
					if (
						![200, 404].includes(response.status) ||
						!/^application\/(rdap\+)?json\b/i.test(response.headers.get("content-type") ?? "")
					) {
						await response.body?.cancel();
						continue;
					}
					const data = await response.json();
					if (response.status === 404 && data?.errorCode === 404) row.status = "not_found";
					else if (
						response.status === 200 &&
						data?.objectClassName === "domain" &&
						data.ldhName?.toLowerCase() === row.domain
					)
						row.status = "registered";
				} catch {
					row.reason = "network-or-format";
				}
			}
		}),
	);
	return { at: new Date().toISOString(), rows };
}
