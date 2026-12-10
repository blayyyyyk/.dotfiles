/**
 * Tests for attach.ts. Run: node ~/.pi/agent/extensions/cmux-fork-tab/attach.test.mts
 */

import assert from "node:assert/strict";
import { attachUnviewedSession, buildLaunchCommand, callerFromIdentify, focusedSurfaceId, paneSelects, shellQuote } from "./attach.ts";

type Call = { command: string; args: string[]; timeout: number };
type Reply = string | Error | undefined;

const identify = (surfaceId: string, paneId = "PANE-1") => JSON.stringify({
	caller: {
		surface_type: "terminal",
		window_id: "WIN-1",
		workspace_id: "WS-1",
		pane_id: paneId,
		surface_id: "SURF-1",
	},
	focused: { window_id: "WIN-1", workspace_id: "WS-2", pane_id: "PANE-2", surface_id: surfaceId },
});

const identifyReply = identify("OTHER");
const createReply = JSON.stringify({
	type: "terminal",
	workspace_id: "WS-1",
	pane_id: "PANE-1",
	surface_id: "SURF-2",
	surface_ref: "surface:10",
});
const panes = (selectedId: string) => JSON.stringify({
	pane_id: "PANE-1",
	surfaces: [
		{ id: "SURF-1", ref: "surface:9", selected: selectedId === "SURF-1", type: "terminal" },
		{ id: "SURF-2", ref: "surface:10", selected: selectedId === "SURF-2", type: "terminal" },
	],
});
const focusReply = JSON.stringify({ status: "focused", window_id: "WIN-1", workspace_id: "WS-1", surface_id: "SURF-1" });

/** Replies in call order. Later calls repeat the last reply. */
function fakeExec(script: Reply[], calls: Call[] = []) {
	let index = 0;
	return async (command: string, args: string[], options: { timeout: number }) => {
		calls.push({ command, args, timeout: options.timeout });
		const reply = script[Math.min(index, script.length - 1)];
		index += 1;
		if (reply instanceof Error) throw reply;
		if (reply === undefined) return { stdout: "", stderr: "unknown command", code: 1, killed: false };
		return { stdout: reply, stderr: "", code: 0, killed: false };
	};
}

const env = { CMUX_SURFACE_ID: "SURF-1", CMUX_WORKSPACE_ID: "WS-1" };
const input = { cwd: "/Users/me/dev/project", sessionFile: "/Users/me/.pi/agent/sessions/--x--/a.jsonl", env };
const launch = `cd -- '/Users/me/dev/project' && pi --session '/Users/me/.pi/agent/sessions/--x--/a.jsonl'`;
const focusCall = { command: "cmux", args: ["--json", "--id-format", "both", "rpc", "surface.focus", JSON.stringify({ workspace_id: "WS-1", surface_id: "SURF-1", window_id: "WIN-1" })], timeout: 5000 };

assert.equal(shellQuote(`it's`), `'it'\\''s'`);
assert.equal(buildLaunchCommand("/a b", "/s/f.jsonl"), `cd -- '/a b' && pi --session '/s/f.jsonl'`);
assert.deepEqual(callerFromIdentify(identifyReply), { windowId: "WIN-1", workspaceId: "WS-1", paneId: "PANE-1", surfaceId: "SURF-1" });
assert.equal(focusedSurfaceId(identifyReply), "OTHER");
assert.equal(paneSelects(panes("SURF-1"), "SURF-1"), true);
assert.equal(paneSelects(panes("SURF-2"), "SURF-1"), false);
assert.equal(paneSelects(panes("SURF-2"), "SURF-9"), undefined);
assert.equal(paneSelects("not json", "SURF-1"), undefined);
console.log("ok shellQuote, buildLaunchCommand, callerFromIdentify, focusedSurfaceId");

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply, createReply, identify("OTHER")], calls), input);
	assert.deepEqual(outcome, {
		status: "attached",
		surfaceRef: "surface:10",
		surfaceId: "SURF-2",
		command: launch,
		refocused: false,
		warning: undefined,
	});
	assert.deepEqual(calls.map(call => call.args.filter(arg => ["identify", "new-surface", "surface.focus"].includes(arg))), [
		["identify"], ["new-surface"], ["identify"],
	]);
	assert.deepEqual(calls[1].args, [
		"--json", "--id-format", "both",
		"new-surface", "--type", "terminal",
		"--workspace", "WS-1",
		"--pane", "PANE-1",
		"--focus", "false",
		"--command", launch,
	]);
	assert.ok(calls.every(call => call.timeout > 0));
	console.log("ok attached: one new-surface call in the caller pane, focus false, no refocus when the person moved on");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply, createReply, identify("SURF-1"), panes("SURF-1")], calls), input);
	assert.equal(outcome.status, "attached");
	assert.equal(outcome.refocused, false);
	assert.equal(outcome.warning, undefined);
	assert.equal(calls.length, 4, "no focus command when the pane already shows the calling tab");
	assert.deepEqual(calls[3].args, ["--json", "--id-format", "both", "list-pane-surfaces", "--pane", "PANE-1"]);
	console.log("ok calling tab already selected: read-only pane check, no focus command");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply, createReply, identify("SURF-1"), panes("SURF-2"), focusReply], calls), input);
	assert.equal(outcome.status === "attached" && outcome.refocused, true);
	assert.deepEqual(calls[4], focusCall, "the calling tab is selected again, by exact ids");
	console.log("ok focus on the calling chat: the calling tab is selected again");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply, createReply, identify("SURF-2"), panes("SURF-2"), focusReply], calls), input);
	assert.equal(outcome.status === "attached" && outcome.refocused, true);
	assert.equal(calls.length, 5);
	console.log("ok focus on the new tab: the calling tab is selected again");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply, createReply, identify("SURF-1"), panes("SURF-2"), undefined], calls), input);
	assert.equal(outcome.status, "attached");
	assert.equal(outcome.refocused, false);
	assert.match(outcome.warning ?? "", /Select the tab of this chat/);
	assert.equal(calls.length, 5, "no retry when the selection fails");
	{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply, createReply, identify("OTHER"), panes("SURF-2")], calls), input);
	assert.equal(outcome.status, "attached");
	assert.equal(outcome.refocused, false);
	assert.equal(outcome.warning, undefined);
	assert.equal(calls.length, 3, "no focus command and no pane read when the person moved on");
	console.log("ok new tab selected while the person moved on: no focus command");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply, createReply, identify("SURF-1"), "not json", focusReply], calls), input);
	assert.equal(outcome.status === "attached" && outcome.refocused, true, "an unreadable pane reply still selects the calling tab");
	assert.equal(calls.length, 5);
	console.log("ok an unreadable pane reply falls back to selecting the calling tab");
}

console.log("ok a failed selection is reported as a warning, without retry");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply, createReply, new Error("socket closed")], calls), input);
	assert.equal(outcome.status, "attached");
	assert.equal(outcome.refocused, false);
	assert.equal(outcome.warning, undefined);
	assert.equal(calls.length, 3);
	console.log("ok an unknown focus state causes no selection call");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([undefined], calls), { ...input, env: {} });
	assert.equal(outcome.status, "skipped");
	assert.equal(calls.length, 0);
	console.log("ok skipped outside cmux, no cmux call");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([new Error("spawn cmux ENOENT")], calls), input);
	assert.equal(outcome.status, "failed");
	assert.equal(outcome.tabMayExist, false);
	assert.match(outcome.reason, /identify failed/);
	assert.equal(calls.length, 1);
	console.log("ok failed identify stops before creation");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(
		fakeExec([JSON.stringify({ caller: { surface_type: "browser", workspace_id: "W", pane_id: "P", surface_id: "S" } })], calls),
		input,
	);
	assert.equal(outcome.status, "skipped");
	assert.equal(calls.length, 1);
	console.log("ok non-terminal caller is skipped");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(
		fakeExec([identifyReply, JSON.stringify({ type: "terminal", pane_id: "PANE-OTHER", surface_id: "SURF-2", surface_ref: "surface:11" })], calls),
		input,
	);
	assert.equal(outcome.status, "failed");
	assert.equal(outcome.tabMayExist, true);
	assert.equal(calls.length, 2, "no retry after an unclear creation reply");
	console.log("ok creation reply for a different pane is reported, without retry");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(
		fakeExec([identifyReply, JSON.stringify({ type: "terminal", pane_id: "PANE-1", surface_id: "SURF-1", surface_ref: "surface:9" })], calls),
		input,
	);
	assert.equal(outcome.status, "failed");
	assert.equal(outcome.tabMayExist, true);
	console.log("ok a reply that names the caller surface is rejected");
}

{
	const calls: Call[] = [];
	const timedOut = async (command: string, args: string[], options: { timeout: number }) => {
		calls.push({ command, args, timeout: options.timeout });
		return args.includes("identify")
			? { stdout: identifyReply, stderr: "", code: 0, killed: false }
			: { stdout: "", stderr: "", code: 143, killed: true };
	};
	const outcome = await attachUnviewedSession(timedOut, input);
	assert.equal(outcome.status, "failed");
	assert.equal(outcome.tabMayExist, true, "a lost reply is not proof that no tab was created");
	console.log("ok a lost creation reply is marked uncertain");
}

{
	const calls: Call[] = [];
	const outcome = await attachUnviewedSession(fakeExec([identifyReply], calls), { ...input, cwd: "/" + "x".repeat(1500) });
	assert.equal(outcome.status, "failed");
	assert.equal(outcome.tabMayExist, false);
	assert.equal(calls.length, 0, "an oversized command never reaches cmux");
	console.log("ok an oversized launch command is refused before any cmux call");
}

console.log("all attach tests passed");
