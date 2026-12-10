/**
 * cmux-fork-tab: keep both chats visible after `/fork`.
 *
 * `/fork` and `/clone` copy the current session and switch this terminal to the
 * copy. The original session then has no terminal. This hook opens the session
 * that is not viewed in a new cmux tab, in the pane of the terminal that ran the
 * fork. The hook runs once, when the new session starts. When the pane then shows
 * the new tab while the person is still in this chat, the hook selects the tab
 * of the forked chat again.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { attachUnviewedSession, type AttachOutcome } from "./attach.ts";

function samePath(a: string, b: string): boolean {
	return resolve(a) === resolve(b);
}

function notification(outcome: AttachOutcome): { text: string; level: "info" | "warning" | "error" } | undefined {
	if (outcome.status === "skipped") return undefined;
	if (outcome.status === "attached") {
		if (outcome.warning) return { text: `${outcome.warning}. Original session is in cmux tab ${outcome.surfaceRef}.`, level: "warning" };
		return { text: `Original session is open in cmux tab ${outcome.surfaceRef}`, level: "info" };
	}
	const suffix = outcome.tabMayExist ? " A tab can exist. Inspect the pane. The hook does not retry." : "";
	return { text: `${outcome.reason}.${suffix}`, level: "error" };
}

export default function cmuxForkTabExtension(pi: ExtensionAPI) {
	const inFlight = new Set<string>();

	pi.on("session_start", async (event, ctx) => {
		if (event.reason !== "fork" || ctx.mode !== "tui") return;

		// Pi now views the copy. The previous file is the session that no terminal views.
		const unviewed = event.previousSessionFile;
		const viewed = ctx.sessionManager.getSessionFile();
		if (!unviewed || !viewed || samePath(unviewed, viewed) || !existsSync(unviewed)) return;
		if (inFlight.has(unviewed)) return;

		inFlight.add(unviewed);
		try {
			const outcome = await attachUnviewedSession(
				(command, args, options) => pi.exec(command, args, options),
				{ cwd: ctx.cwd, sessionFile: unviewed, env: process.env },
			);
			const message = notification(outcome);
			if (message) ctx.ui.notify(message.text, message.level);
		} finally {
			inFlight.delete(unviewed);
		}
	});
}
