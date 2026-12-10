#!/usr/bin/env -S uv run --quiet --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["harness-evals>=0.31,<0.32"]
# ///
"""A/B test one pi package against the user's current pi setup.

Two arms share everything (model, settings, other packages, auth) except the
package under test:

  * the package is already in settings.json -> baseline = settings without it,
    candidate = settings as they are;
  * it is not installed -> baseline = settings as they are, candidate = the same
    plus ``pi -e <spec>`` (loaded for the run only, never added to settings).

Each arm gets its own agent dir: symlinks to everything in the real agent dir
except settings.json (an edited copy), sessions and run history. The real
settings are never written.

Every task runs in a fresh copy of its fixture; a hidden check decides
pass/fail. harness-evals turns each run into an EvalCase and scores it, and
abstats.py tests the paired difference. Every run ends with report.html, which
is opened in the default browser, even when the run is interrupted.

    pi_ab.py run <package> [--reps 3] [--tasks DIR] [--model M] ...
    pi_ab.py report <run-dir>        # rebuild stats + infographic from results
    pi_ab.py tasks [--tasks DIR]     # list the task suite
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import random
import shutil
import signal
import subprocess
import sys
import time
import webbrowser
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import abstats  # noqa: E402
import report  # noqa: E402

SKILL_DIR = Path(__file__).resolve().parent.parent
DEFAULT_TASKS = SKILL_DIR / "tasks"
DEFAULT_OUT = Path.home() / ".pi" / "ab-runs"
# Never linked into an arm's agent dir: settings are edited per arm, and runs
# must not land in the user's sessions or run history.
NOT_LINKED = {"settings.json", "sessions", "run-history.jsonl", ".DS_Store"}
PROMPT_SUFFIX = (
    "\n\nYou are running non-interactively: nobody can answer questions. "
    "Work in the current directory and finish the task completely."
)


# ---------------------------------------------------------------- package spec


def package_identity(spec: str) -> str:
    """pi's identity for a package source: npm name, git repo, or absolute path."""
    s = spec.strip()
    if s.startswith("npm:"):
        name = s[4:]
        at = name.rfind("@")
        return "npm:" + (name[:at] if at > 0 else name)
    if s.startswith(("git:", "https://", "http://", "ssh://", "git@")):
        repo = s.split(":", 1)[1] if s.startswith("git:") else s
        for prefix in ("https://", "http://", "ssh://", "git@"):
            repo = repo.removeprefix(prefix)
        repo = repo.replace(":", "/", 1) if s.startswith("git@") else repo
        if "@" in repo.rsplit("/", 1)[-1]:
            repo = repo.rsplit("@", 1)[0]
        return "git:" + repo.removesuffix(".git").rstrip("/")
    return "path:" + str(Path(s).expanduser().resolve())


def normalize_spec(spec: str) -> str:
    """A bare name is an npm package unless it is an existing path."""
    s = spec.strip()
    if s.startswith(("npm:", "git:", "https://", "http://", "ssh://", "git@")):
        return s
    if s.startswith((".", "/", "~")) or Path(s).expanduser().exists():
        return str(Path(s).expanduser().resolve())
    return "npm:" + s


def entry_source(entry: object) -> str | None:
    if isinstance(entry, str):
        return entry
    if isinstance(entry, dict):
        return entry.get("source")
    return None


# ------------------------------------------------------------------ arm setup


def real_agent_dir() -> Path:
    return Path(os.environ.get("PI_CODING_AGENT_DIR", Path.home() / ".pi" / "agent")).expanduser()


def find_pi(explicit: str | None) -> str:
    """The real pi binary: terminal wrappers such as cmux's shim add their own
    behaviour, so they are skipped unless asked for."""
    if explicit:
        return explicit
    for d in os.environ.get("PATH", "").split(os.pathsep):
        cand = Path(d) / "pi"
        if "cmux-cli-shims" in d or not cand.is_file() or not os.access(cand, os.X_OK):
            continue
        return str(cand)
    found = shutil.which("pi")
    if not found:
        sys.exit("pi is not on PATH; pass --pi /path/to/pi")
    return found


def build_arm_dir(dest: Path, src: Path, settings: dict) -> None:
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "sessions").mkdir(exist_ok=True)
    for item in src.iterdir():
        if item.name in NOT_LINKED:
            continue
        link = dest / item.name
        if not link.exists() and not link.is_symlink():
            link.symlink_to(item)
    (dest / "settings.json").write_text(json.dumps(settings, indent=2) + "\n")


def plan_arms(spec: str, run_dir: Path) -> dict:
    src = real_agent_dir()
    settings = json.loads((src / "settings.json").read_text())
    packages = settings.get("packages", [])
    ident = package_identity(spec)
    installed = [p for p in packages if entry_source(p) and package_identity(entry_source(p)) == ident]
    base_settings = dict(settings)
    cand_settings = dict(settings)
    if installed:
        base_settings["packages"] = [p for p in packages if p not in installed]
        cand_extra: list[str] = []
        how = f"{spec} is installed: the baseline runs with it removed from settings.json"
    else:
        cand_extra = ["-e", spec]
        how = f"{spec} is not installed: the candidate loads it with `pi -e` for each run"
    arms = {
        "baseline": {"dir": run_dir / "agents" / "baseline", "extra": [], "settings": base_settings},
        "candidate": {"dir": run_dir / "agents" / "candidate", "extra": cand_extra, "settings": cand_settings},
    }
    for arm in arms.values():
        build_arm_dir(arm["dir"], src, arm["settings"])
    return {
        "arms": arms,
        "installed": bool(installed),
        "how": how,
        "identity": ident,
        "default_model": f"{settings.get('defaultProvider', '?')}/{settings.get('defaultModel', '?')}",
        "other_packages": [entry_source(p) for p in packages if p not in installed],
    }


# ---------------------------------------------------------------------- tasks


def load_tasks(tasks_dir: Path, only: list[str] | None) -> list[dict]:
    tasks = []
    for tj in sorted(tasks_dir.glob("*/task.json")):
        t = json.loads(tj.read_text())
        t.setdefault("id", tj.parent.name)
        t["dir"] = tj.parent
        if only and t["id"] not in only:
            continue
        tasks.append(t)
    if not tasks:
        sys.exit(f"no tasks found in {tasks_dir}")
    return tasks


def prepare_workspace(task: dict, ws: Path) -> None:
    if ws.exists():
        shutil.rmtree(ws)
    fixture = task["dir"] / "fixture"
    if fixture.is_dir():
        shutil.copytree(fixture, ws)
    else:
        ws.mkdir(parents=True)
    env = {**os.environ, "GIT_AUTHOR_NAME": "pi-ab", "GIT_AUTHOR_EMAIL": "pi-ab@localhost",
           "GIT_COMMITTER_NAME": "pi-ab", "GIT_COMMITTER_EMAIL": "pi-ab@localhost"}
    for cmd in (["git", "init", "-q"], ["git", "add", "-A"], ["git", "commit", "-qm", "fixture", "--allow-empty"]):
        subprocess.run(cmd, cwd=ws, env=env, capture_output=True)


def run_check(task: dict, ws: Path) -> tuple[bool, str]:
    cmd = task.get("check", 'python3 "$TASK_DIR/check.py" "$WORKSPACE"')
    env = {**os.environ, "TASK_DIR": str(task["dir"]), "WORKSPACE": str(ws)}
    try:
        p = subprocess.run(cmd, shell=True, cwd=ws, env=env, capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        return False, "check timed out"
    out = (p.stdout + p.stderr).strip()
    return p.returncode == 0, out[-800:]


# -------------------------------------------------------------- pi invocation


def parse_events(path: Path) -> dict:
    """Totals from pi's --mode json event stream (strict LF-framed JSONL)."""
    agg = {"input_tokens": 0, "output_tokens": 0, "tokens": 0, "cost": 0.0, "turns": 0,
           "tool_calls": [], "tool_errors": 0, "final_text": "", "assistant_messages": 0,
           "error": None, "aborted": False, "model": None, "compactions": 0, "retries": 0}
    if not path.exists():
        return agg
    for raw in path.read_bytes().split(b"\n"):
        raw = raw.strip()
        if not raw:
            continue
        try:
            e = json.loads(raw)
        except json.JSONDecodeError:
            continue
        t = e.get("type")
        if t == "message_end" and (e.get("message") or {}).get("role") == "assistant":
            m = e["message"]
            agg["assistant_messages"] += 1
            u = m.get("usage") or {}
            agg["input_tokens"] += u.get("input", 0) + u.get("cacheRead", 0) + u.get("cacheWrite", 0)
            agg["output_tokens"] += u.get("output", 0)
            agg["tokens"] += u.get("totalTokens", 0)
            agg["cost"] += (u.get("cost") or {}).get("total", 0) or 0
            agg["model"] = f"{m.get('provider')}/{m.get('model')}"
            texts = [c.get("text", "") for c in m.get("content", []) if isinstance(c, dict) and c.get("type") == "text"]
            if texts:
                agg["final_text"] = "\n".join(texts)
            if m.get("stopReason") == "error":
                agg["error"] = m.get("errorMessage") or "assistant message ended with an error"
        elif t == "turn_end":
            agg["turns"] += 1
        elif t == "tool_execution_end":
            agg["tool_calls"].append(e.get("toolName") or "?")
            agg["tool_errors"] += 1 if e.get("isError") else 0
        elif t == "agent_settled":
            agg["aborted"] = bool(e.get("aborted"))
        elif t == "compaction_end":
            agg["compactions"] += 1
        elif t == "auto_retry_start":
            agg["retries"] += 1
    return agg


async def run_pi(pi: str, arm: dict, ws: Path, prompt: str, args: argparse.Namespace,
                 log_prefix: Path, timeout_s: float, offline: bool) -> dict:
    cmd = [pi, "-p", "--mode", "json", "--no-session", "--agent-dir", str(arm["dir"]), "-na", *arm["extra"]]
    if offline:
        cmd.append("--offline")
    if args.model:
        cmd += ["--model", args.model]
    if args.thinking:
        cmd += ["--thinking", args.thinking]
    cmd += ["--", prompt]
    events, errlog = log_prefix.with_suffix(".jsonl"), log_prefix.with_suffix(".stderr.txt")
    t0 = time.monotonic()
    timed_out = False
    with open(events, "wb") as out, open(errlog, "wb") as err:
        # stdin must be closed: with an open pipe pi waits to read piped input.
        proc = await asyncio.create_subprocess_exec(*cmd, cwd=ws, stdin=subprocess.DEVNULL, stdout=out,
                                                    stderr=err, start_new_session=True)
        try:
            await asyncio.wait_for(proc.wait(), timeout=timeout_s)
        except (asyncio.TimeoutError, asyncio.CancelledError) as exc:
            # pi runs in its own session, so Ctrl+C never reaches it: kill it here.
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            if isinstance(exc, asyncio.CancelledError):
                raise
            timed_out = True
            await proc.wait()
    wall = time.monotonic() - t0
    agg = parse_events(events)
    agg.update(wall_s=wall, exit_code=proc.returncode, timed_out=timed_out)
    return agg


# ------------------------------------------------------------- harness-evals


def make_target_and_metrics(pi: str, plan: dict, tasks_by_id: dict, run_dir: Path, args: argparse.Namespace):
    from harness_evals import EvalCase
    from harness_evals.core.metric import BaseMetric, Dimension
    from harness_evals.core.score import Score
    from harness_evals.core.types import ToolCall
    from harness_evals.metrics.operational import LatencyMetric, TokenCostMetric
    from harness_evals.targets.base import BaseTarget

    class CheckPassed(BaseMetric):
        """Correctness: the task's hidden check passed in the agent's workspace."""

        def __init__(self) -> None:
            super().__init__(name="task_success", dimension=Dimension.CORRECTNESS, threshold=1.0)

        def measure(self, case):
            ok = bool(case.meta("passed"))
            return Score(name=self.name, value=1.0 if ok else 0.0, threshold=self.threshold,
                         reason=case.meta("check_output") or None)

    class ToolErrorRate(BaseMetric):
        """Trajectory: share of tool calls that did not error."""

        def __init__(self) -> None:
            super().__init__(name="tool_reliability", dimension=Dimension.TRAJECTORY, threshold=0.8)

        def measure(self, case):
            n = case.meta("tool_calls_n") or 0
            errs = case.meta("tool_errors") or 0
            return Score(name=self.name, value=1.0 if n == 0 else 1 - errs / n, threshold=self.threshold)

    class PiTarget(BaseTarget):
        async def ainvoke(self, golden):
            meta = golden.metadata
            task = tasks_by_id[meta["task_id"]]
            arm = plan["arms"][meta["arm"]]
            name = f"{meta['task_id']}__{meta['arm']}__r{meta['rep']}"
            ws = run_dir / "work" / name
            prepare_workspace(task, ws)
            r = await run_pi(pi, arm, ws, golden.input, args, run_dir / "logs" / name,
                             task.get("timeout_s", args.timeout), offline=True)
            passed, check_out = await asyncio.to_thread(run_check, task, ws)
            infra = r["assistant_messages"] == 0 and not r["timed_out"]
            return EvalCase.from_golden(
                golden,
                output=r["final_text"],
                latency_ms=r["wall_s"] * 1000,
                token_count=r["tokens"],
                input_tokens=r["input_tokens"],
                output_tokens=r["output_tokens"],
                cost_usd=r["cost"],
                retry_count=r["retries"],
                tool_calls=[ToolCall(name=n) for n in r["tool_calls"]],
                metadata_extra={
                    "passed": passed and not infra, "check_output": check_out, "infra_error": infra,
                    "timed_out": r["timed_out"], "exit_code": r["exit_code"], "turns": r["turns"],
                    "tool_calls_n": len(r["tool_calls"]), "tool_errors": r["tool_errors"],
                    "error": r["error"], "model": r["model"], "compactions": r["compactions"],
                    "wall_s": r["wall_s"], "workspace": str(ws),
                },
            )

    metrics = [CheckPassed(), ToolErrorRate(), LatencyMetric(max_ms=args.timeout * 1000),
               TokenCostMetric(max_tokens=args.token_budget)]
    return PiTarget(), metrics


def record_from(case, scores) -> dict:
    m = case.metadata or {}
    return {
        "task": m.get("task_id"), "arm": m.get("arm"), "rep": m.get("rep"),
        "passed": bool(m.get("passed")), "infra_error": bool(m.get("infra_error", True)),
        "timed_out": bool(m.get("timed_out")), "wall_s": m.get("wall_s"),
        "tokens": case.token_count, "input_tokens": case.input_tokens, "output_tokens": case.output_tokens,
        "cost": case.cost_usd, "turns": m.get("turns"), "tool_calls": m.get("tool_calls_n"),
        "tool_errors": m.get("tool_errors"), "compactions": m.get("compactions"), "model": m.get("model"),
        "error": m.get("error"), "check_output": m.get("check_output"), "exit_code": m.get("exit_code"),
        "scores": [s.to_dict() for s in scores if s is not None],
    }


# ------------------------------------------------------------------- commands


async def warm_up(pi: str, plan: dict, run_dir: Path, args: argparse.Namespace) -> dict:
    """One untimed run per arm: installs/caches `-e` packages and catches broken
    setups (auth, a package that fails to load) before any measured run."""
    out = {}
    for name, arm in plan["arms"].items():
        ws = run_dir / "work" / f"_warmup_{name}"
        ws.mkdir(parents=True, exist_ok=True)
        print(f"warm-up: {name} ...", file=sys.stderr, flush=True)
        r = await run_pi(pi, arm, ws, "Reply with the single word: ready", args,
                         run_dir / "logs" / f"_warmup_{name}", 600, offline=False)
        err = (run_dir / "logs" / f"_warmup_{name}.stderr.txt").read_text(errors="replace")
        out[name] = {"ok": r["assistant_messages"] > 0 and not r["error"], "model": r["model"],
                     "stderr_tail": err[-1500:], "error": r["error"]}
        if not out[name]["ok"]:
            sys.exit(f"warm-up for the {name} arm failed: {r['error'] or 'no response'}\n{err[-1500:]}")
    return out


async def cmd_run(args: argparse.Namespace) -> Path:
    from harness_evals import Golden, evaluate_dataset

    spec = normalize_spec(args.package)
    pi = find_pi(args.pi)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    slug = "".join(c if c.isalnum() else "-" for c in package_identity(spec).split(":", 1)[1]).strip("-")[-40:]
    run_dir = Path(args.out).expanduser() / f"{stamp}-{slug}"
    (run_dir / "logs").mkdir(parents=True)
    tasks = load_tasks(Path(args.tasks).expanduser(), args.only)
    plan = plan_arms(spec, run_dir)
    pi_version = subprocess.run([pi, "--version"], capture_output=True, text=True, stdin=subprocess.DEVNULL).stdout.strip()

    meta = {
        "package": spec, "identity": plan["identity"], "installed": plan["installed"], "how": plan["how"],
        "model": args.model or plan["default_model"], "thinking": args.thinking, "reps": args.reps,
        "tasks": [{"id": t["id"], "title": t.get("title", t["id"]), "category": t.get("category", "")} for t in tasks],
        "other_packages": plan["other_packages"], "pi": pi, "pi_version": pi_version, "seed": args.seed,
        "concurrency": args.concurrency, "timeout_s": args.timeout, "alpha": args.alpha,
        "started": datetime.now().isoformat(timespec="seconds"), "run_dir": str(run_dir),
    }
    (run_dir / "meta.json").write_text(json.dumps(meta, indent=2))
    print(f"run dir: {run_dir}\n{plan['how']}\nmodel: {meta['model']}  pi: {pi_version}", file=sys.stderr)

    try:
        meta["warmup"] = await warm_up(pi, plan, run_dir, args)
        (run_dir / "meta.json").write_text(json.dumps(meta, indent=2))

        # Interleave arms (random order within each task x rep pair) so drift in
        # provider speed or load hits both arms alike.
        rng = random.Random(args.seed)
        goldens = []
        for rep in range(args.reps):
            for t in tasks:
                arms = ["baseline", "candidate"]
                rng.shuffle(arms)
                for arm in arms:
                    goldens.append(Golden(input=t["prompt"] + PROMPT_SUFFIX, id=f"{t['id']}/{arm}/{rep}",
                                          metadata={"task_id": t["id"], "arm": arm, "rep": rep}))
        target, metrics = make_target_and_metrics(pi, plan, {t["id"]: t for t in tasks}, run_dir, args)
        results_path = run_dir / "results.jsonl"

        def on_result(idx, total, case, scores):
            rec = record_from(case, scores)
            with open(results_path, "a") as f:
                f.write(json.dumps(rec, default=str) + "\n")
            status = "INFRA" if rec["infra_error"] else "TIMEOUT" if rec["timed_out"] else "PASS" if rec["passed"] else "FAIL"
            print(f"[{idx + 1}/{total}] {rec['task']:<24} {rec['arm']:<9} r{rec['rep']} {status:<7} "
                  f"{(rec['wall_s'] or 0):6.1f}s {(rec['tokens'] or 0):>8} tok  ${(rec['cost'] or 0):.4f}",
                  file=sys.stderr, flush=True)

        await evaluate_dataset(goldens, target.ainvoke, metrics, concurrency=args.concurrency, on_result=on_result)
        meta["finished"] = datetime.now().isoformat(timespec="seconds")
    except (KeyboardInterrupt, asyncio.CancelledError):
        meta["interrupted"] = True
        print("\ninterrupted: building the report from the runs that finished", file=sys.stderr)
    finally:
        (run_dir / "meta.json").write_text(json.dumps(meta, indent=2))
    return run_dir


def build_report(run_dir: Path, open_it: bool = True) -> Path:
    meta = json.loads((run_dir / "meta.json").read_text())
    results_path = run_dir / "results.jsonl"
    records = [json.loads(l) for l in results_path.read_text().splitlines() if l.strip()] if results_path.exists() else []
    stats = abstats.analyze(records, alpha=meta.get("alpha", 0.05), seed=meta.get("seed", 0))
    stats["harness_evals"] = harness_evals_view(records)
    (run_dir / "summary.json").write_text(json.dumps(stats, indent=2, default=str))
    html_path = run_dir / "report.html"
    html_path.write_text(report.render(meta, stats, records))
    print(f"\nverdict: {stats['verdict']['label']} - {stats['verdict']['sentence']}")
    print(f"report:  {html_path}")
    if open_it:
        opened = False
        try:
            opened = webbrowser.open(html_path.as_uri())
        except Exception:
            pass
        if not opened:
            print(f"could not open a browser; open it with: open '{html_path}'")
    return html_path


def harness_evals_view(records: list[dict]) -> dict:
    """Per-arm harness-evals summary, plus its own tolerance-based baseline compare."""
    from harness_evals import Score, summarize
    from harness_evals.baseline.compare import compare_to_baseline

    view: dict = {}
    by_arm: dict[str, dict[str, list[Score]]] = {}
    for arm in ("baseline", "candidate"):
        rows = [r for r in records if r["arm"] == arm and not r["infra_error"]]
        all_scores = []
        for r in rows:
            scores = []
            for s in r["scores"]:
                sc = Score(name=s["name"], value=s["value"], threshold=s["threshold"], metadata=s.get("metadata"))
                scores.append(sc)
                by_arm.setdefault(arm, {}).setdefault(sc.name, []).append(sc)
            all_scores.append(scores)
        summ = summarize(all_scores)
        view[arm] = {
            "metrics": {k: {"mean": v.mean, "pass_rate": v.pass_rate, "count": v.count} for k, v in summ.by_metric.items()},
            "dimensions": {k: {"mean": v.mean, "pass_rate": v.pass_rate} for k, v in summ.by_dimension.items()},
            "quality_pass_rate": summ.quality_pass_rate,
        }
    if "baseline" in by_arm and "candidate" in by_arm:
        cmp = compare_to_baseline(by_arm["candidate"], by_arm["baseline"], tolerance=0.05)
        view["compare"] = cmp.summary()
    return view


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="run the A/B test, then build and open the report")
    r.add_argument("package", help="npm:name[@ver], git:host/repo[@ref], a local path, or a bare npm name")
    r.add_argument("--tasks", default=str(DEFAULT_TASKS), help="task suite directory (default: the bundled suite)")
    r.add_argument("--only", nargs="*", help="run only these task ids")
    r.add_argument("--reps", type=int, default=3, help="runs per task per arm (default 3)")
    r.add_argument("--concurrency", type=int, default=2, help="pi processes at once (default 2)")
    r.add_argument("--model", help="model for both arms (default: pi's default model)")
    r.add_argument("--thinking", help="thinking level for both arms")
    r.add_argument("--timeout", type=float, default=600, help="seconds per run before it is killed (default 600)")
    r.add_argument("--token-budget", type=int, default=400_000, help="token budget for harness-evals' TokenCost score")
    r.add_argument("--alpha", type=float, default=0.05, help="significance level after Holm correction")
    r.add_argument("--seed", type=int, default=7)
    r.add_argument("--out", default=str(DEFAULT_OUT), help=f"where run dirs go (default {DEFAULT_OUT})")
    r.add_argument("--pi", help="pi binary (default: first pi on PATH that is not a terminal wrapper)")
    rp = sub.add_parser("report", help="rebuild summary.json and report.html for a run dir, and open it")
    rp.add_argument("run_dir")
    tl = sub.add_parser("tasks", help="list the task suite")
    tl.add_argument("--tasks", default=str(DEFAULT_TASKS))
    args = ap.parse_args()

    if args.cmd == "tasks":
        for t in load_tasks(Path(args.tasks).expanduser(), None):
            print(f"{t['id']:<26} {t.get('category', ''):<12} {t.get('title', '')}")
        return
    if args.cmd == "report":
        build_report(Path(args.run_dir).expanduser())
        return
    run_dir = None
    try:
        run_dir = asyncio.run(cmd_run(args))
    except KeyboardInterrupt:
        run_dir = next(iter(sorted(Path(args.out).expanduser().glob("*"), key=os.path.getmtime, reverse=True)), None)
    if run_dir:
        build_report(run_dir)


if __name__ == "__main__":
    main()
