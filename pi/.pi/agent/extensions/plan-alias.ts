/**
 * /plan alias for Plannotator
 *
 * Registers a `/plan` command that toggles Plannotator plan mode, as an
 * alias for the extension's built-in `/plannotator-plan-mode` command.
 *
 * Usage:
 *   /plan
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function planAliasExtension(pi: ExtensionAPI) {
	pi.registerCommand("plan", {
		description: "Alias for /plannotator-plan-mode (toggle Plannotator plan mode)",
		handler: async () => {
			await pi.sendUserMessage("/plannotator-plan-mode", { expandPromptTemplates: true });
		},
	});
}
