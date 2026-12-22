import { on0maPlugin } from "./plugin.ts";

const labels = {
	domains: "Registres de domaines",
	title: "On0ma · INPI",
	use: "Recherches INPI",
	manage: "Gérer les connexions",
};
export const messages = on0maPlugin.messages({ en: labels, de: labels });
