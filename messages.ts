import { onomaPlugin } from "./plugin.ts";

const labels = {
	domains: "Registres de domaines",
	title: "Onoma · INPI",
	use: "Recherches INPI",
	manage: "Gérer les connexions",
};
export const messages = onomaPlugin.messages({ en: labels, de: labels });
