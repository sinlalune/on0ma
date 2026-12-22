import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { BuildIcon, ErrorLine, type ThingViewProps, thingPage, useAction } from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { Inpi, View } from "./contract.ts";
import { evaluate, type Report, readMarks } from "./evaluate.ts";
import { messages } from "./messages.ts";
export default defineFacet((_host, self) => {
	thingPage(self, Inpi, {
		title: messages.message("title"),
		icon: BuildIcon,
		views: [{ id: View, title: messages.message("title"), area: "main", component: Screen, read: ["configured"] }],
	});
	self.contribute(Translations, messages.translations);
});
type Props = ThingViewProps<typeof Inpi, ["configured"]>;
function Screen({ held }: Props) {
	return (
		<div style={{ overflow: "auto", height: "100%" }}>
			<main style={{ maxWidth: 840, margin: "auto", padding: 24 }}>
				<small>ON0MA　/　INPI</small>
				<Compare held={held} />
				<details style={{ marginTop: 24 }}>
					<summary style={{ cursor: "pointer" }}>
						Connexions · Marques {held.data.configured.pi ? "✓" : "—"}　Entreprises{" "}
						{held.data.configured.rne ? "✓" : "—"}
					</summary>
					<p>
						Les identifiants sont chiffrés par Pi. Les éditeurs et leurs agents autorisés peuvent interroger
						l’INPI avec ces accès. Chaque test consomme du quota.
					</p>
					<Panel held={held} provider="pi" />
					<Panel held={held} provider="rne" />
				</details>
			</main>
		</div>
	);
}
function Panel({ held, provider }: Pick<Props, "held"> & { provider: "pi" | "rne" }) {
	const action = useAction(held);
	const [message, set] = useState("");
	const u = useRef<HTMLInputElement>(null),
		p = useRef<HTMLInputElement>(null);
	const manage = held.can.manage;
	const use = held.can.use;
	const saved = held.data.configured[provider];
	const field = {
		padding: 10,
		borderRadius: 6,
		border: "1px solid #8888",
		color: "inherit",
		background: "transparent",
		width: "100%",
		boxSizing: "border-box" as const,
	};
	return (
		<section
			style={{ padding: 18, marginTop: 16, border: "1px solid #8886", borderRadius: 14, display: "grid", gap: 12 }}
		>
			<strong>{provider === "pi" ? "Marques · Compte technique PI" : "Entreprises · Compte e-procédures"}</strong>
			<small>{saved ? "● Enregistré" : "○ Non configuré"}</small>
			{manage && (
				<>
					<label>
						Adresse e-mail
						<input style={field} data-sensitive="true" ref={u} type="email" autoComplete="off" />
					</label>
					<label>
						Mot de passe
						<input style={field} ref={p} type="password" autoComplete="off" />
					</label>
				</>
			)}
			<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
				{manage && (
					<button
						type="button"
						style={{ background: "#116659", color: "white", padding: "8px 14px", borderRadius: 6 }}
						disabled={action.pending}
						onClick={() => {
							const username = u.current?.value.trim(),
								password = p.current?.value;
							if (!username || !password) {
								set("Remplis les deux champs.");
								return;
							}
							if (p.current) p.current.value = "";
							if (u.current) u.current.value = "";
							set("");
							action.run(async (ctx) => {
								set(await manage.save({ provider, username, password }, ctx));
							});
						}}
					>
						{saved ? "Remplacer" : "Enregistrer"}
					</button>
				)}
				{saved && use && (
					<button
						type="button"
						disabled={action.pending}
						onClick={() => {
							set("");
							action.run(async (ctx) => {
								set(await use.run({ provider, operation: "test", term: "" }, ctx));
							});
						}}
					>
						Tester la connexion
					</button>
				)}
				{saved && manage && (
					<button
						type="button"
						disabled={action.pending}
						onClick={() =>
							action.run(async (ctx) => {
								await manage.forget({ provider }, ctx);
								set("Accès supprimé.");
							})
						}
					>
						Supprimer
					</button>
				)}
			</div>
			<div aria-live="polite">{action.pending ? "En cours…" : message}</div>
			<ErrorLine text={action.error} />
		</section>
	);
}
const box = { border: "1px solid #8886", borderRadius: 10, padding: 12 };
const field = { ...box, background: "transparent", color: "inherit", width: "100%", boxSizing: "border-box" as const };
const button = { ...box, cursor: "pointer", padding: "8px 12px" };
const status: Record<string, string> = { registered: "Enregistré", not_found: "Non trouvé", unknown: "Indéterminé" };
function Compare({ held }: Pick<Props, "held">) {
	const [reports, update] = useState<Report[]>([]),
		[error, setError] = useState("");
	const action = useAction(held);
	const permissions = held.can;
	const research = permissions.research,
		access = permissions.use,
		lookup = permissions.lookup;
	if (!research || !access || !lookup) return null;
	return (
		<section style={{ display: "grid", gap: 14 }}>
			<h2 style={{ margin: "10px 0 0" }}>Comparer des noms</h2>
			<small>
				Marques françaises et de l’Union européenne uniquement. Hors enregistrements internationaux (WO), même s’ils
				désignent la France ou l’UE.
			</small>
			<form
				style={{ display: "grid", gap: 12 }}
				onSubmit={(e) => {
					e.preventDefault();
					if (action.pending) return;
					const data = new FormData(e.currentTarget);
					const term = String(data.get("term")).trim();
					const split = (key: string) =>
						String(data.get(key))
							.trim()
							.split(/[,;\s]+/)
							.filter(Boolean);
					const classes = split("classes").map(Number),
						extensions = split("extensions");
					if (!/^[a-zA-Z0-9]{1,60}$/.test(term) || ["ET", "OU", "SAUF"].includes(term.toUpperCase()))
						return setError("Saisis un seul nom, avec lettres latines non accentuées et chiffres.");
					if (classes.some((n) => !Number.isInteger(n) || n < 1 || n > 45))
						return setError("Classes de Nice : de 1 à 45.");
					if (extensions.length > 15 || extensions.some((t) => !/^\.?[a-z]{2,20}$/i.test(t)))
						return setError("Jusqu’à 15 extensions, séparées par une virgule.");
					setError("");
					action.run(async (ctx) => {
						const r = await evaluate(
							{ term, extensions, classes, excludeClosed: true, variants: data.has("variants") },
							{
								marks: (opts) => research.scan(opts, ctx),
								companies: (q) => access.run({ provider: "rne", term: q, operation: "search" }, ctx),
								domains: (name, extensions) => lookup.domains({ name, extensions }, ctx),
							},
						);
						update((old) => [r, ...old].slice(0, 12));
					});
				}}
			>
				<label>
					Nom candidat
					<input style={field} name="term" placeholder="mot0s" required maxLength={60} />
				</label>
				<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
					<label>
						Classes de Nice
						<input name="classes" style={field} defaultValue="9, 41, 42" placeholder="Toutes" />
					</label>
					<label>
						Extensions RDAP
						<input name="extensions" style={field} defaultValue="com, fr, app, dev, ai" />
					</label>
				</div>
				<label>
					<input type="checkbox" name="variants" defaultChecked /> Inclure les variantes O / 0
				</label>
				<small>
					Chaque recherche consomme du quota INPI. Le nom est aussi envoyé aux registres publics des extensions
					saisies. Vide ce champ pour ne consulter que l’INPI.
				</small>
				<button
					type="submit"
					disabled={action.pending}
					style={{ ...button, background: "#116659", color: "white" }}
				>
					{action.pending ? "Consultation des sources…" : "Ajouter au comparateur"}
				</button>
				<div aria-live="polite">
					{error}
					<ErrorLine text={action.error} />
				</div>
			</form>
			{reports.length > 0 && (
				<>
					<small>
						12 dernières recherches, le temps de cette vue. « Non trouvé » ne garantit pas la disponibilité. Les
						chiffres ne mesurent pas le risque juridique.
					</small>
					<div style={{ overflowX: "auto" }}>
						<table style={{ width: "100%", textAlign: "left", borderSpacing: 10 }}>
							<thead>
								<tr>
									<th>Nom</th>
									<th>Classes</th>
									<th>Marques retenues</th>
									<th>Graphies exactes</th>
									<th>Entreprises</th>
									<th>Domaines non trouvés</th>
								</tr>
							</thead>
							<tbody>
								{reports.map((r) => {
									const d = r.domains?.data;
									return (
										<tr key={r.at}>
											<td>
												<strong>{r.name}</strong>
											</td>
											<td>{r.classes.join(", ") || "Toutes"}</td>
											<td>
												{r.marks.data
													? `${r.marks.data.rows.length}${r.marks.data.incomplete ? " (partiel)" : ""}`
													: "Erreur"}
											</td>
											<td>{r.marks.data?.exact ?? "—"}</td>
											<td>{countLabel(r)}</td>
											<td>
												{d
													? d
															.filter((x) => x.status === "not_found")
															.map((x) => `.${x.domain.split(".")[1]}`)
															.join(" ") || "Aucun confirmé"
													: r.domains
														? "Erreur"
														: "—"}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
					{reports.map((r) => (
						<Details
							key={r.at}
							r={r}
							busy={action.pending}
							retry={() =>
								action.run(async (ctx) => {
									const marks = await readMarks({ ...r.options, fresh: false }, (opts) =>
										research.scan(opts, ctx),
									);
									update((old) => old.map((item) => (item === r ? { ...item, marks } : item)));
								})
							}
						/>
					))}
					<button style={button} type="button" onClick={() => update([])}>
						Effacer le tableau
					</button>
				</>
			)}
		</section>
	);
}
function Details({ r, retry, busy }: { r: Report; retry: () => void; busy: boolean }) {
	const m = r.marks.data;
	return (
		<details style={{ ...box, overflowWrap: "anywhere" }}>
			<summary style={{ cursor: "pointer" }}>
				<strong>{r.name}</strong> · {new Date(r.at).toLocaleTimeString()} · Voir les sources
			</summary>
			<h4>{m?.source ?? "INPI FR/EU"}</h4>
			{r.marks.error && (
				<div aria-live="polite">
					<p>{r.marks.error}</p>
					<button style={button} type="button" disabled={busy} onClick={retry}>
						Réessayer les marques uniquement
					</button>
				</div>
			)}
			{m && (
				<>
					<p>
						{m.total} résultats · {m.excluded} écartés par statut · {m.unknownStatus} statuts inconnus conservés.{" "}
						{m.incomplete ? "Attention : résultats partiels." : ""}
					</p>
					<small>
						{m.query} · {m.at}
						<br />
						{m.cached
							? "Cache · Aucun appel Marques"
							: `Requêtes de recherche : ${m.searches} · Connexions PI : ${m.logins}${m.quotaAtFetch ?? ""}`}
					</small>
					<div style={{ maxHeight: 240, overflow: "auto" }}>
						{m.rows.map((x) => (
							<p key={x.id}>
								<strong>{x.name || "Sans intitulé"}</strong> · {x.id} · {x.classes} ·{" "}
								{x.status || "Statut inconnu"}
							</p>
						))}
					</div>
				</>
			)}
			<h4>INPI · Entreprises : {countLabel(r)}</h4>
			<small>
				Dénominations contenant le nom recherché. Chaque SIREN compte une fois, toutes graphies confondues.
			</small>
			{r.companiesIncomplete && (
				<p>Décompte incomplet : limite de pages, fiches non identifiées, doublons ou erreur RNE.</p>
			)}
			{r.companies.map((c) => (
				<section key={c.term}>
					<p>
						<strong>{c.term}</strong> ·{" "}
						{c.error ?? (c.incomplete ? `au moins ${c.data?.length} (partiel)` : c.data?.length)}
					</p>
					{c.data?.slice(0, 5).map(companyLine)}
					{c.data && c.data.length > 5 && (
						<details>
							<summary style={{ cursor: "pointer" }}>Voir les {c.data.length - 5} autres fiches</summary>
							<div style={{ maxHeight: 280, overflow: "auto" }}>{c.data.slice(5).map(companyLine)}</div>
						</details>
					)}
				</section>
			))}
			<h4>Domaines · RDAP</h4>
			{!r.domains
				? "Non demandé"
				: (r.domains.error ??
					r.domains.data?.map((d) => (
						<div key={d.domain}>
							{d.domain} · {status[d.status]} {d.status === "unknown" ? `(${d.reason})` : ""}
						</div>
					)))}
		</details>
	);
}

function countLabel(r: Report) {
	if (r.companyCount === null) return "Erreur";
	if (!r.companiesIncomplete) return r.companyCount;
	return r.companyCount ? `≥ ${r.companyCount} (partiel)` : "Indéterminé";
}
function companyLine(x: { siren: string; denomination?: string }) {
	return (
		<div key={x.siren}>
			{x.denomination || "Dénomination non fournie"} · {x.siren}
		</div>
	);
}
