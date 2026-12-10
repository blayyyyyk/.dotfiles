/**
 * Open the Pi session that a fork leaves unviewed in a new cmux tab.
 *
 * The logic takes an injected process runner. Tests use that runner to run the
 * logic without cmux.
 */

import { accessSync, constants } from "node:fs";
import { isAbsolute } from "node:path";

const CMUX_TIMEOUT_MS = 5_000;
/**
 * cmux 0.65.2 drops a socket request when its method name falls outside the
 * first 4 KiB of the request. Keep the launch command short.
 */
const MAX_COMMAND_BYTES = 1024;

export interface ExecResult {
	stdout: string;
	stderr: string;
	code: number;
	killed: boolean;
}

export type Exec = (command: string, args: string[], options: { timeout: number }) => Promise<ExecResult>;

export interface AttachInput {
	/** Working directory for the new Pi process. */
	cwd: string;
	/** Session file of the chat that no terminal views after the fork. */
	sessionFile: string;
	/** Environment of the current Pi process. */
	env: NodeJS.ProcessEnv;
}

export type AttachOutcome =
	| {
		status: "attached";
		surfaceRef: string;
		surfaceId: string;
		command: string;
		/** True when the hook selected the calling tab again after the creation. */
		refocused: boolean;
		/** Present when the new tab exists, but the calling tab is not on display. */
		warning?: string;
	}
	/** Nothing to do, for example when Pi runs outside cmux. */
	| { status: "skipped"; reason: string }
	/** cmux did not confirm a new tab. `tabMayExist` is true when a lost reply proves nothing. */
	| { status: "failed"; reason: string; tabMayExist: boolean };

interface CmuxCaller {
	windowId?: string;
	workspaceId: string;
	paneId: string;
	surfaceId: string;
}

interface CreatedSurface {
	paneId: string;
	surfaceId: string;
	surfaceRef: string;
}

interface CmuxRun {
	ok: boolean;
	stdout: string;
	error: string;
	/** True when the command ran but its result is unknown, such as after a timeout. */
	uncertain: boolean;
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function parseJson(text: string): Record<string, unknown> | undefined {
	try {
		const parsed: unknown = JSON.parse(text);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
	} catch {
		return undefined;
	}
}

function isId(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0 && value.length <= 128 && /^[A-Za-z0-9-]+$/.test(value);
}

/** A short cmux handle such as `surface:10`. */
function isRef(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0 && value.length <= 128 && /^[A-Za-z0-9:-]+$/.test(value);
}

export function shellQuote(value: string): string {
	return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Text that cmux types into the new tab's interactive shell.
 *
 * A bare `pi` lets that tab's shell resolve the cmux launcher for that surface.
 * This is the same resolution as when a person types `pi` in that tab.
 */
export function buildLaunchCommand(cwd: string, sessionFile: string): string {
	return `cd -- ${shellQuote(cwd)} && pi --session ${shellQuote(sessionFile)}`;
}

function cmuxCommand(env: NodeJS.ProcessEnv): string {
	const bundled = env.CMUX_BUNDLED_CLI_PATH;
	if (bundled && isAbsolute(bundled) && isExecutable(bundled)) return bundled;
	return "cmux";
}

function isExecutable(path: string): boolean {
	try {
		accessSync(path, constants.X_OK);
		return true;
	} catch {
		return false;
	}
}

function verbLabel(args: string[]): string {
	if (args.includes("identify")) return "identify";
	if (args.includes("new-surface")) return "new-surface";
	if (args.includes("list-pane-surfaces")) return "list-pane-surfaces";
	const rpcIndex = args.indexOf("rpc");
	return rpcIndex >= 0 ? `rpc ${args[rpcIndex + 1] ?? "?"}` : args[0] ?? "cmux";
}

async function runCmux(exec: Exec, env: NodeJS.ProcessEnv, args: string[]): Promise<CmuxRun> {
	const verb = verbLabel(args);
	try {
		const result = await exec(cmuxCommand(env), args, { timeout: CMUX_TIMEOUT_MS });
		if (result.killed) {
			return { ok: false, stdout: result.stdout, error: `cmux ${verb} timed out`, uncertain: true };
		}
		if (result.code !== 0) {
			return {
				ok: false,
				stdout: result.stdout,
				error: result.stderr.trim() || result.stdout.trim() || `cmux ${verb} exited with code ${result.code}`,
				uncertain: false,
			};
		}
		return { ok: true, stdout: result.stdout, error: "", uncertain: false };
	} catch (error) {
		return { ok: false, stdout: "", error: `cmux ${verb} could not run: ${errorMessage(error)}`, uncertain: false };
	}
}

/** The cmux terminal that runs this Pi process, when it is a local terminal. */
export function callerFromIdentify(stdout: string): CmuxCaller | undefined {
	const parsed = parseJson(stdout);
	const caller = parsed?.caller;
	if (!caller || typeof caller !== "object") return undefined;
	const record = caller as Record<string, unknown>;
	if (record.surface_type !== undefined && record.surface_type !== "terminal") return undefined;
	const { window_id: windowId, workspace_id: workspaceId, pane_id: paneId, surface_id: surfaceId } = record;
	if (!isId(workspaceId) || !isId(paneId) || !isId(surfaceId)) return undefined;
	return { windowId: isId(windowId) ? windowId : undefined, workspaceId, paneId, surfaceId };
}

/** The surface that has keyboard focus in cmux, when cmux reports one. */
export function focusedSurfaceId(stdout: string): string | undefined {
	const focused = parseJson(stdout)?.focused;
	if (!focused || typeof focused !== "object") return undefined;
	const surfaceId = (focused as Record<string, unknown>).surface_id;
	return isId(surfaceId) ? surfaceId : undefined;
}

export function createdSurfaceFrom(stdout: string): CreatedSurface | undefined {
	const parsed = parseJson(stdout);
	if (!parsed || parsed.type !== "terminal") return undefined;
	const { pane_id: paneId, surface_id: surfaceId, surface_ref: surfaceRef } = parsed;
	if (!isId(paneId) || !isId(surfaceId) || !isRef(surfaceRef)) return undefined;
	return { paneId, surfaceId, surfaceRef };
}

/**
 * Read the tab selection of the pane from a `list-pane-surfaces` reply.
 *
 * The reply is `true` or `false` when the pane lists the surface. It is
 * `undefined` when the pane does not list the surface.
 */
export function paneSelects(stdout: string, surfaceId: string): boolean | undefined {
	const surfaces = parseJson(stdout)?.surfaces;
	if (!Array.isArray(surfaces)) return undefined;
	let found = false;
	for (const surface of surfaces) {
		if (!surface || typeof surface !== "object") continue;
		const record = surface as Record<string, unknown>;
		if (record.id !== surfaceId) continue;
		found = true;
		if (record.selected === true) return true;
	}
	return found ? false : undefined;
}

/**
 * Keep the calling chat on display after the creation.
 *
 * A focused pane keeps its selected tab. Other states show the new tab. When
 * keyboard focus is on the calling chat or on the new tab, the hook selects
 * the calling chat again. The hook does nothing when the person moved on.
 */
async function showCallerAgain(
	exec: Exec,
	env: NodeJS.ProcessEnv,
	caller: CmuxCaller,
	created: CreatedSurface,
): Promise<{ refocused: boolean; warning?: string }> {
	const focusedRun = await runCmux(exec, env, ["--json", "--id-format", "both", "identify"]);
	const focusedId = focusedRun.ok ? focusedSurfaceId(focusedRun.stdout) : undefined;
	if (focusedId !== caller.surfaceId && focusedId !== created.surfaceId) return { refocused: false };

	const paneRun = await runCmux(exec, env, ["--json", "--id-format", "both", "list-pane-surfaces", "--pane", caller.paneId]);
	if (paneRun.ok && paneSelects(paneRun.stdout, caller.surfaceId) === true) return { refocused: false };

	const params: Record<string, string> = { workspace_id: caller.workspaceId, surface_id: caller.surfaceId };
	if (caller.windowId) params.window_id = caller.windowId;
	const refocus = await runCmux(exec, env, ["--json", "--id-format", "both", "rpc", "surface.focus", JSON.stringify(params)]);
	if (refocus.ok) return { refocused: true };
	return {
		refocused: false,
		warning: `cmux shows the new tab in this pane. Select the tab of this chat to continue here (${refocus.error})`,
	};
}

/** Create one tab in the caller's pane. Start Pi on `sessionFile` in that tab. */
export async function attachUnviewedSession(exec: Exec, input: AttachInput): Promise<AttachOutcome> {
	if (!input.env.CMUX_SURFACE_ID || !input.env.CMUX_WORKSPACE_ID) {
		return { status: "skipped", reason: "Pi does not run inside a cmux surface" };
	}

	const command = buildLaunchCommand(input.cwd, input.sessionFile);
	if (Buffer.byteLength(command, "utf8") > MAX_COMMAND_BYTES) {
		return { status: "failed", reason: "The launch command is too long for cmux", tabMayExist: false };
	}

	const identified = await runCmux(exec, input.env, ["--json", "--id-format", "both", "identify"]);
	if (!identified.ok) {
		return { status: "failed", reason: `cmux identify failed: ${identified.error}`, tabMayExist: false };
	}
	const caller = callerFromIdentify(identified.stdout);
	if (!caller) {
		return { status: "skipped", reason: "The cmux caller is not a local terminal surface" };
	}

	const created = await runCmux(exec, input.env, [
		"--json", "--id-format", "both",
		"new-surface", "--type", "terminal",
		"--workspace", caller.workspaceId,
		"--pane", caller.paneId,
		"--focus", "false",
		"--command", command,
	]);
	if (!created.ok) {
		return { status: "failed", reason: `cmux new-surface failed: ${created.error}`, tabMayExist: created.uncertain };
	}
	const createdSurface = createdSurfaceFrom(created.stdout);
	if (!createdSurface || createdSurface.paneId !== caller.paneId || createdSurface.surfaceId === caller.surfaceId) {
		return {
			status: "failed",
			reason: "cmux created a tab, but its reply does not identify that tab",
			tabMayExist: true,
		};
	}

	const shown = await showCallerAgain(exec, input.env, caller, createdSurface);
	return {
		status: "attached",
		surfaceRef: createdSurface.surfaceRef,
		surfaceId: createdSurface.surfaceId,
		command,
		refocused: shown.refocused,
		warning: shown.warning,
	};
}
