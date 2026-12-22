import { collections, type Scan, scan } from "./engine.ts";
import { clear, emptySession, type Session } from "./sessions.ts";

const PI = "https://api-gateway.inpi.fr";
const RNE = "https://registre-national-entreprises.inpi.fr/api";
type RequestSpec = {
	provider: "pi" | "rne";
	operation: "test" | "search" | "notice" | "xml" | "number";
	term: string;
	scanOptions?: Scan;
};
class Failure extends Error {}
// Only return fields useful to the diagnostic. Never forward a raw login, error or registry response.
function summary(data: unknown) {
	const rows: Record<string, string>[] = [];
	const keys =
		/^(ukey|Mark|ApplicationNumber|MarkCurrentStatusCode|ClassNumber|documentId|numFound|total|siren|denomination|companyName)$/i;
	function visit(d: unknown, depth: number) {
		if (!d || typeof d !== "object" || depth > 14 || rows.length >= 50) return;
		const item: Record<string, string> = {};
		if ("fields" in d && Array.isArray(d.fields)) {
			for (const field of d.fields) {
				if (typeof field?.name === "string" && keys.test(field.name) && typeof field.value === "string")
					item[field.name] = field.value.slice(0, 200);
			}
		}
		for (const [k, v] of Object.entries(d)) {
			if (keys.test(k) && (typeof v === "string" || typeof v === "number")) item[k] = String(v).slice(0, 200);
			else if (typeof v === "object") visit(v, depth + 1);
		}
		if (Object.keys(item).length && !(item.siren && Object.keys(item).length === 1)) rows.push(item);
	}
	visit(data, 0);
	return JSON.stringify({
		format: "JSON",
		extrait: rows,
		structure: rows.length
			? undefined
			: Object.keys(data ?? {})
					.slice(0, 12)
					.filter((k) => /^\w{1,40}$/.test(k)),
	});
}
export async function run(
	{ provider, operation, term, scanOptions }: RequestSpec,
	credentials: { username: string; password: string } | (() => Promise<{ username: string; password: string }>),
	send = fetch,
	session: Session = emptySession(),
) {
	if (operation === "search" && !/^[\p{L}\p{M}0-9 ]{1,100}$/u.test(term.trim())) return "Nom simple requis";
	if (operation === "number" && !/^\d{7}$/.test(term)) return "Sept chiffres requis";
	if ((operation === "xml" || operation === "notice") && !/^(FR|EU|WO)\d{1,10}$/.test(term))
		return "Numéro de dépôt invalide";
	if (provider === "rne" && operation !== "test" && operation !== "search") return "Opération réservée aux marques";
	if (session.blockedUntil > Date.now())
		return `Quota INPI : pause temporaire, réessayer après ${new Date(session.blockedUntil).toISOString()}`;
	if (session.until <= Date.now() || operation === "test") clear(session);
	const cookies = session.cookies;
	let reused = session.until > Date.now();
	const load = async () => (typeof credentials === "function" ? credentials() : credentials);
	let stage = "Initialisation";
	let quota = "";
	let retried = false;
	async function call(path: string, body?: object, bearer?: string, xml = false): Promise<Response> {
		if (session.blockedUntil > Date.now()) throw new Failure("Quota INPI : pause temporaire");
		stage = path.split("?")[0];
		const headers = new Headers({ Accept: xml ? "application/xml" : "application/json" });
		if (body) headers.set("Content-Type", "application/json");
		if (bearer) headers.set("Authorization", `Bearer ${bearer}`);
		if (cookies.size) {
			headers.set("Cookie", Array.from(cookies, ([k, v]) => `${k}=${v}`).join("; "));
			const xsrf = cookies.get("XSRF-TOKEN");
			if (xsrf) headers.set("X-XSRF-TOKEN", xsrf);
		}
		const res = await send((provider === "pi" ? PI : RNE) + path, {
			method: body ? "POST" : "GET",
			headers,
			body: body ? JSON.stringify(body) : undefined,
			redirect: "error",
			signal: AbortSignal.timeout(15000),
		});
		const left = res.headers.get("x-rate-limit-remaining");
		if (left && /^\d+$/.test(left)) {
			session.quota = Number(left);
			quota = ` · quota restant : ${left}`;
		}
		if (res.status === 429 || left === "0") {
			const retry = res.headers.get("retry-after");
			const wait = retry && /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry ?? "") - Date.now();
			session.blockedUntil = Date.now() + Math.min(86400000, Math.max(1000, Number.isFinite(wait) ? wait : 60000));
		}
		if (!res.ok && !(path === "/services/uaa/api/authenticate" && res.status === 401)) {
			await res.body?.cancel();
			if (res.status === 401 && (path.startsWith("/services/apidiffusion/") || path.startsWith("/companies?"))) {
				clear(session);
				if (reused) {
					reused = false;
					await login();
					return call(path, body, session.bearer, xml);
				}
			}
			// Only replay this read-only POST once; never retry login, quota or auth failures.
			if (
				!retried &&
				path === "/services/apidiffusion/api/marques/search" &&
				body &&
				res.status === 405 &&
				res.headers.get("allow")?.trim() === "GET" &&
				(session.quota === undefined || session.quota > 1)
			) {
				retried = true;
				await new Promise((resolve) => setTimeout(resolve, 750));
				return call(path, body, bearer, xml);
			}
			if (path === "/services/apidiffusion/api/marques/search" && res.status === 405)
				throw new Failure(
					"Marques indisponibles : le serveur a refusé la recherche POST (HTTP 405). Aucun résultat validé.",
				);
			const mime = res.headers.get("content-type")?.split(";")[0];
			const allow = res.headers.get("allow");
			const detail = path.startsWith("/services/apidiffusion/")
				? [mime, allow].filter((v) => v && /^[a-zA-Z/ ,+-]+$/.test(v)).join(" ")
				: "";
			throw new Failure(`${stage} HTTP ${res.status}${detail ? ` ${detail}` : ""}`);
		}
		if (provider === "pi")
			for (const line of res.headers.getSetCookie()) {
				const pair = line.split(";")[0],
					i = pair.indexOf("=");
				if (i > 0) cookies.set(pair.slice(0, i), pair.slice(i + 1));
			}
		return res;
	}
	async function login() {
		clear(session);
		if (provider === "rne") {
			const { token } = await (await call("/sso/login", await load())).json();
			if (typeof token !== "string" || !token) throw new Failure("Jeton RNE absent");
			session.bearer = token;
		} else {
			await (await call("/services/uaa/api/authenticate")).body?.cancel();
			if (!cookies.get("XSRF-TOKEN")) throw new Failure("Cookie XSRF absent");
			await (await call("/auth/login", { ...(await load()), rememberMe: true })).body?.cancel();
			const account = await (await call("/services/uaa/api/account")).json();
			if (!account.authorities?.includes("ROLE_API_MARQUES")) throw new Failure("Droit API Marques absent");

			if (cookies.get("refresh_token") && !cookies.has("session_token"))
				cookies.set("session_token", cookies.get("refresh_token") ?? "");
		}
		session.until = Date.now() + 600000;
	}
	try {
		if (!reused) await login();
		if (provider === "rne") {
			const token = session.bearer;
			if (operation === "test") return "Connexion RNE réussie";
			return summary(
				await (
					await call(
						`/companies?${new URLSearchParams({ companyName: term, pageSize: "5", page: "1" })}`,
						undefined,
						token,
					)
				).json(),
			);
		}
		if (operation === "test") return `Accès Marques confirmé${quota}`;
		const prefix = "/services/apidiffusion/api/marques/";
		if (operation === "notice" || operation === "xml") {
			const response = await call(`${prefix + operation}/${term}`, undefined, undefined, true);
			const xml = await response.text();
			if (!xml.includes("TradeMark")) return "Notice inattendue";
			return (
				JSON.stringify(
					[
						...xml.matchAll(
							/<(ApplicationNumber|MarkVerbalElementText|ClassNumber|MarkCurrentStatusCode|RecordIdentifier|RecordReference|PublicationDate|ExpiryDate)\b[^>]*>([^<]{0,250})</g,
						),
					]
						.slice(0, 60)
						.map((m) => [m[1], m[2].trim()]),
				) + quota
			);
		}
		if (scanOptions) {
			const result = await scan(scanOptions, async (body) => (await call(`${prefix}search`, body)).json());
			return JSON.stringify({ ...result, quotaAtFetch: quota });
		}
		const query = operation === "number" ? `[ApplicationNumber=${term}]` : `[Mark_Exp=${term.trim()}]`;
		const response = await call(`${prefix}search`, {
			collections: operation === "number" ? ["FR"] : collections,
			query,
			position: 0,
			size: 10,
			fields: ["ApplicationNumber", "Mark", "MarkCurrentStatusCode", "ukey"],
			withFacets: false,
		});
		const data = await response.json();
		if (!Array.isArray(data?.results) || typeof data.metadata?.count !== "number")
			return "Format recherche inattendu";
		return (
			JSON.stringify({
				count: data.metadata.count,
				groupCount: data.metadata.groupCount,
				warnings: !!data.metadata.warnings && Object.keys(data.metadata.warnings).length > 0,
				...JSON.parse(summary(data.results)),
			}) + quota
		);
	} catch (error) {
		return (error instanceof Failure ? error.message : `${stage} : connexion ou format de réponse inattendu`) + quota;
	}
}
