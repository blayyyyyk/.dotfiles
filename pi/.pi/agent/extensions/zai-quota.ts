/**
 * zai-quota — Z.AI (GLM Coding Plan) quota publisher for Zentui.
 *
 * Replaces Zentui's built-in `$codex_quota` slot with Z.AI subscription
 * quota (5-hour and weekly) whenever a Z.AI model is active.
 *
 * Publishes `@zai-quota:usage` through Zentui's custom-value protocol v1
 * (`zentui:variable`), so `$zai_quota` template variables render it in the
 * Opencode editor metadata and the Starship footer. When Zentui does not
 * demand the value, the same text falls back to a keyed footer status via
 * `ctx.ui.setStatus()`.
 *
 * The quota endpoint is undocumented but stable:
 *   GET https://api.z.ai/api/monitor/usage/quota/limit  (Bearer <zai api key>)
 * unit 3 = 5-hour window, unit 6 = weekly window. `percentage` is the share
 * USED, so remaining = 100 - percentage.
 *
 * Display matches Zentui's Codex quota conventions: remaining, rounded
 * percentages `5h 90% | week 98%`, `--` for unavailable values, and a
 * trailing ` stale` marker when data is older than two minutes. Tier SGR
 * coloring is preserved by Zentui's default "original" color mode.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const ZENTUI_CAPABILITY_EVENT = "zentui:variable-capability";
const ZENTUI_VARIABLE_EVENT = "zentui:variable";

/** Stable package-qualified key; zentui.json aliases it to `zai_quota`. */
const PUBLISHER_KEY = "@zai-quota:usage";

const QUOTA_ENDPOINT = "https://api.z.ai/api/monitor/usage/quota/limit";
const REFRESH_INTERVAL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 10_000;
const STALE_AFTER_MS = 2 * REFRESH_INTERVAL_MS;
const MIN_EVENT_REFRESH_MS = 15_000;

type Model = ExtensionContext["model"];

type QuotaSnapshot = {
	/** Remaining percentage for the 5-hour window; undefined when unknown. */
	fiveHour?: number;
	/** Remaining percentage for the weekly window; undefined when unknown. */
	week?: number;
	/** Epoch ms of the last successful fetch; undefined until then. */
	lastSuccess?: number;
};

function isZaiModel(model: Model): boolean {
	if (!model) return false;
	if (model.provider === "zai") return true;
	try {
		return new URL(model.baseUrl).origin === "https://api.z.ai";
	} catch {
		return false;
	}
}

async function fetchQuota(apiKey: string, signal?: AbortSignal): Promise<QuotaSnapshot> {
	const response = await fetch(QUOTA_ENDPOINT, {
		headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
		redirect: "error",
		signal,
	});
	if (!response.ok) {
		void response.body?.cancel().catch(() => {});
		if (response.status === 401 || response.status === 403) {
			// Rejected credentials clear the cache; placeholders render instead.
			return {};
		}
		throw new Error(`z.ai quota HTTP ${response.status}`);
	}
	const data = (await response.json()) as {
		code?: number;
		data?: { limits?: Array<{ unit?: number; percentage?: unknown }> };
	};
	if (data.code !== 200 || !data.data || !Array.isArray(data.data.limits)) {
		throw new Error("invalid z.ai quota response");
	}
	const snapshot: QuotaSnapshot = { lastSuccess: Date.now() };
	for (const limit of data.data.limits) {
		const used = limit.percentage;
		if (
			typeof used !== "number" ||
			!Number.isFinite(used) ||
			used < 0 ||
			used > 100
		) {
			continue;
		}
		const remaining = Math.round(100 - used);
		if (limit.unit === 3) snapshot.fiveHour = remaining;
		else if (limit.unit === 6) snapshot.week = remaining;
	}
	return snapshot;
}

function formatSnapshot(snapshot: QuotaSnapshot, stale: boolean): string {
	const percent = (value: number | undefined) => (value === undefined ? "--" : `${value}%`);
	return `5h ${percent(snapshot.fiveHour)} | week ${percent(snapshot.week)}${stale ? " stale" : ""}`;
}

/** Tier coloring mirrors Zentui's Codex quota: warning at <=50%, error at <=20% remaining. */
function styledText(snapshot: QuotaSnapshot, stale: boolean): string {
	const text = formatSnapshot(snapshot, stale);
	const lowest = Math.min(
		snapshot.fiveHour ?? Number.POSITIVE_INFINITY,
		snapshot.week ?? Number.POSITIVE_INFINITY,
	);
	if (lowest <= 20) return `\x1b[31m${text}\x1b[0m`;
	if (stale || lowest <= 50) return `\x1b[33m${text}\x1b[0m`;
	return text;
}

/** Footer-status fallback keeps plain text; native footers may not support SGR. */
function plainText(snapshot: QuotaSnapshot, stale: boolean): string {
	return `GLM ${formatSnapshot(snapshot, stale)}`;
}

export default function (pi: ExtensionAPI): void {
	let ctx: ExtensionContext | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let generation = 0;
	let lastEventRefresh = 0;
	let snapshot: QuotaSnapshot | undefined;

	function probeDemand(): boolean {
		const capability: {
			supported: boolean;
			active: boolean;
			key?: string;
			version?: number;
		} = { supported: false, active: false, key: PUBLISHER_KEY };
		try {
			pi.events.emit(ZENTUI_CAPABILITY_EVENT, capability);
		} catch {
			return false;
		}
		return capability.active === true;
	}

	function publishVariable(text: string | undefined): void {
		try {
			pi.events.emit(ZENTUI_VARIABLE_EVENT, { key: PUBLISHER_KEY, text });
		} catch {
			// Zentui absent or the bus rejected the update; the status fallback still covers it.
		}
	}

	function stopTimer(): void {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
	}

	function scheduleTimer(): void {
		stopTimer();
		timer = setTimeout(() => {
			timer = undefined;
			void refresh("timer", undefined);
		}, REFRESH_INTERVAL_MS);
		timer.unref?.();
	}

	function isStale(value: QuotaSnapshot): boolean {
		return value.lastSuccess !== undefined && Date.now() - value.lastSuccess >= STALE_AFTER_MS;
	}

	/** Render current state through the demanded channel, or clear everything. */
	function present(): void {
		const current = ctx;
		if (!current) return;
		if (!isZaiModel(current.model)) {
			publishVariable(undefined);
			current.ui.setStatus(PUBLISHER_KEY, undefined);
			return;
		}
		const stale = snapshot !== undefined && isStale(snapshot);
		if (probeDemand()) {
			publishVariable(styledText(snapshot ?? {}, stale));
			current.ui.setStatus(PUBLISHER_KEY, undefined); // avoid duplicate fallback
		} else {
			publishVariable(undefined);
			if (current.hasUI) {
				current.ui.setStatus(
					PUBLISHER_KEY,
					snapshot === undefined ? undefined : plainText(snapshot, stale),
				);
			}
		}
	}

	async function resolveApiKey(): Promise<string | undefined> {
		const current = ctx;
		const provider = current?.model?.provider;
		if (!current || !provider) return undefined;
		try {
			const registry = current.modelRegistry;
			if (typeof registry.getApiKeyForProvider !== "function") return undefined;
			return (await registry.getApiKeyForProvider(provider)) ?? undefined;
		} catch {
			return undefined;
		}
	}

	async function refresh(reason: "startup" | "model" | "timer" | "turn", model: Model): Promise<void> {
		const current = ctx;
		if (!current || !isZaiModel(model)) {
			stopTimer();
			present();
			return;
		}
		if (reason === "turn" && Date.now() - lastEventRefresh < MIN_EVENT_REFRESH_MS) {
			present();
			return;
		}
		if (reason !== "timer") lastEventRefresh = Date.now();

		const run = ++generation;
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
		try {
			const apiKey = await resolveApiKey();
			if (run !== generation || !ctx) return;
			if (!apiKey) {
				snapshot = {}; // unavailable auth renders `--` placeholders
			} else {
				snapshot = await fetchQuota(apiKey, controller.signal);
			}
		} catch {
			if (run !== generation) return;
			// Transient failure: keep the last snapshot; age rules mark it stale.
			snapshot = snapshot?.lastSuccess !== undefined ? snapshot : {};
		} finally {
			clearTimeout(timeout);
			if (run === generation && ctx) present();
			scheduleTimer();
		}
	}

	pi.on("session_start", (_event, context) => {
		ctx = context;
		snapshot = undefined;
		void refresh("startup", context.model);
	});

	pi.on("model_select", (event, context) => {
		ctx = context;
		void refresh("model", event.model ?? context.model);
	});

	pi.on("agent_end", (_event, context) => {
		ctx = context;
		void refresh("turn", context.model);
	});

	pi.on("session_shutdown", () => {
		generation++;
		stopTimer();
		publishVariable(undefined);
		ctx?.ui.setStatus(PUBLISHER_KEY, undefined);
		ctx = undefined;
		snapshot = undefined;
	});
}
