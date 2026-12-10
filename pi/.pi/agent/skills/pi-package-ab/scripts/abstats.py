"""Paired significance tests for the pi package A/B test (stdlib only).

Each run is one (task, arm, rep). Tasks differ far more than arms do, so every
test compares the arms *within* a task and then pools across tasks:

  statistic   mean over tasks of [mean(candidate runs) - mean(baseline runs)],
              on the metric's scale: 0/1 for success, log for the rest (so
              effects are ratios: "-18% tokens");
  p-value     stratified permutation test: arm labels are shuffled only among
              a task's own runs (exchangeable under "the package changes
              nothing"), two-sided;
  95% CI      stratified bootstrap: runs resampled with replacement within
              each task and arm;
  family      Holm correction across all metrics tested.

Conclusions are about this task suite on this model; tasks are not treated as
a sample from all possible work.
"""

from __future__ import annotations

import math
import random
import statistics

# key, label, unit, higher_is_better, kind
METRICS = [
    ("passed", "Task success", "rate", True, "rate"),
    ("wall_s", "Wall time", "s", False, "log"),
    ("tokens", "Total tokens", "tok", False, "log"),
    ("output_tokens", "Output tokens", "tok", False, "log"),
    ("cost", "Cost", "$", False, "log"),
    ("turns", "Turns", "", False, "log1p"),
    ("tool_calls", "Tool calls", "", False, "log1p"),
]
N_PERM = 10_000
N_BOOT = 4_000


def _transform(kind: str, v: float) -> float:
    if kind == "rate":
        return 1.0 if v else 0.0
    if kind == "log1p":
        return math.log1p(max(v, 0))
    return math.log(max(v, 1e-9))


def _stat(groups: list[tuple[list[float], list[float]]]) -> float:
    return statistics.fmean(statistics.fmean(c) - statistics.fmean(b) for b, c in groups)


def _perm_p(groups, observed: float, rng: random.Random) -> float:
    pools = [(b + c, len(b)) for b, c in groups]
    hits = 0
    for _ in range(N_PERM):
        total = 0.0
        for pool, nb in pools:
            s = rng.sample(pool, len(pool))
            total += statistics.fmean(s[nb:]) - statistics.fmean(s[:nb])
        if abs(total / len(pools)) >= abs(observed) - 1e-12:
            hits += 1
    return (hits + 1) / (N_PERM + 1)


def _boot_ci(groups, rng: random.Random) -> tuple[float, float]:
    vals = []
    for _ in range(N_BOOT):
        vals.append(_stat([(rng.choices(b, k=len(b)), rng.choices(c, k=len(c))) for b, c in groups]))
    vals.sort()
    return vals[int(0.025 * N_BOOT)], vals[int(0.975 * N_BOOT) - 1]


def _holm(ps: list[float]) -> list[float]:
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    adj = [0.0] * len(ps)
    running = 0.0
    for rank, i in enumerate(order):
        running = max(running, min(1.0, (len(ps) - rank) * ps[i]))
        adj[i] = running
    return adj


def _display(kind: str, x: float) -> float:
    """Effect on the reader's scale: percentage points for success, % change otherwise."""
    return 100 * x if kind == "rate" else 100 * (math.exp(x) - 1)


def analyze(records: list[dict], alpha: float = 0.05, seed: int = 0) -> dict:
    valid = [r for r in records if not r.get("infra_error")]
    tasks = sorted({r["task"] for r in valid})
    by = {(t, a): [r for r in valid if r["task"] == t and r["arm"] == a] for t in tasks for a in ("baseline", "candidate")}
    paired = [t for t in tasks if by[(t, "baseline")] and by[(t, "candidate")]]

    out: dict = {
        "n_runs": len(records), "n_valid": len(valid), "n_infra": len(records) - len(valid),
        "tasks_paired": paired, "alpha": alpha, "metrics": [], "per_task": [],
    }

    tested = []
    for key, label, unit, hib, kind in METRICS:
        vals = [r.get(key) for r in valid]
        if any(v is None for v in vals) or not vals:
            continue
        if kind != "rate" and all(v == 0 for v in vals):
            continue  # e.g. cost on a subscription plan that reports $0
        groups = [([_transform(kind, r[key]) for r in by[(t, "baseline")]],
                   [_transform(kind, r[key]) for r in by[(t, "candidate")]]) for t in paired]
        m = {"key": key, "label": label, "unit": unit, "higher_is_better": hib, "kind": kind}
        for arm in ("baseline", "candidate"):
            raw = [r[key] for r in valid if r["arm"] == arm]
            m[arm] = {"mean": statistics.fmean(raw) if raw else None,
                      "median": statistics.median(raw) if raw else None, "n": len(raw)}
        if len(groups) == 0:
            m.update(effect=None, ci=None, p=None)
            out["metrics"].append(m)
            continue
        rng = random.Random(f"{seed}-{key}")
        obs = _stat(groups)
        degenerate = all(len(set(b + c)) <= 1 for b, c in groups)
        p = 1.0 if degenerate else _perm_p(groups, obs, rng)
        lo, hi = (obs, obs) if degenerate else _boot_ci(groups, rng)
        m.update(effect=_display(kind, obs), ci=[_display(kind, lo), _display(kind, hi)], p=p,
                 tasks_better=sum(1 for b, c in groups if (statistics.fmean(c) - statistics.fmean(b)) * (1 if hib else -1) > 1e-9),
                 tasks_worse=sum(1 for b, c in groups if (statistics.fmean(c) - statistics.fmean(b)) * (1 if hib else -1) < -1e-9))
        m["tasks_tied"] = len(groups) - m["tasks_better"] - m["tasks_worse"]
        out["metrics"].append(m)
        tested.append(m)

    for m, padj in zip(tested, _holm([m["p"] for m in tested])):
        m["p_holm"] = padj
        good = m["effect"] > 0 if m["higher_is_better"] else m["effect"] < 0
        m["significant"] = padj < alpha
        m["direction"] = ("better" if good else "worse") if m["significant"] else "no difference"

    for t in tasks:
        row = {"task": t}
        for arm in ("baseline", "candidate"):
            rs = by[(t, arm)]
            row[arm] = {
                "n": len(rs), "passed": sum(r["passed"] for r in rs),
                "wall_s": statistics.median([r["wall_s"] for r in rs]) if rs else None,
                "tokens": statistics.median([r["tokens"] for r in rs]) if rs else None,
                "cost": sum(r["cost"] or 0 for r in rs) / len(rs) if rs else None,
            }
        out["per_task"].append(row)

    out["verdict"] = _verdict(out, alpha)
    return out


def _fmt_effect(m: dict) -> str:
    if m["kind"] == "rate":
        return f"{m['effect']:+.0f} pts"
    return f"{m['effect']:+.0f}%"


def _verdict(out: dict, alpha: float) -> dict:
    ms = [m for m in out["metrics"] if "p_holm" in m]
    better = [m for m in ms if m["direction"] == "better"]
    worse = [m for m in ms if m["direction"] == "worse"]
    succ = next((m for m in ms if m["key"] == "passed"), None)
    notes = []
    if not ms:
        return {"code": "insufficient", "label": "Not enough data",
                "sentence": "No task finished in both arms, so nothing could be compared.", "notes": notes}
    if succ and succ["baseline"]["mean"] is not None and min(succ["baseline"]["mean"], succ["candidate"]["mean"]) >= 0.95:
        notes.append("Both arms solved nearly every task, so this suite cannot show a success-rate gain: "
                     "add harder tasks to test that.")
    if len(out["tasks_paired"]) < 5:
        notes.append(f"Only {len(out['tasks_paired'])} task(s) ran in both arms; the result may not hold for other work.")
    if out["n_infra"]:
        notes.append(f"{out['n_infra']} run(s) failed to start or got no response from the model and were left out.")
    lst = lambda xs: ", ".join(f"{m['label'].lower()} {_fmt_effect(m)}" for m in xs)
    if better and not worse:
        return {"code": "better", "label": "Significantly better",
                "sentence": f"With the package: {lst(better)}; nothing measured got significantly worse.", "notes": notes}
    if worse and not better:
        return {"code": "worse", "label": "Significantly worse",
                "sentence": f"With the package: {lst(worse)}; nothing measured got significantly better.", "notes": notes}
    if better and worse:
        return {"code": "tradeoff", "label": "Trade-off",
                "sentence": f"Better: {lst(better)}. Worse: {lst(worse)}.", "notes": notes}
    s = (f"No measured difference is significant at {alpha:g} after correcting for {len(ms)} tests.")
    if succ and succ.get("ci"):
        s += f" Task success changed {succ['effect']:+.0f} pts (95% CI {succ['ci'][0]:+.0f} to {succ['ci'][1]:+.0f})."
    return {"code": "none", "label": "No significant difference", "sentence": s, "notes": notes}
