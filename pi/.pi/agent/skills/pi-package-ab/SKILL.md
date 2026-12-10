---
name: pi-package-ab
description: A/B test whether a pi coding-agent package (npm:, git:, or local pi package) significantly improves the user's pi setup. Runs a task suite with and without the package using harness-evals, tests the paired difference for significance (task success, time, tokens, cost, turns, tool calls), and always produces an HTML infographic opened in the browser. Use when the user asks whether a pi package helps, hurts, is worth keeping, or to benchmark/compare/evaluate a pi package or extension.
---

# pi package A/B test

Answers "does package X make my pi setup significantly better, worse, or no
different?" with a controlled experiment, and always ends with an infographic
opened in the browser.

## What it does

`scripts/pi_ab.py` (a uv script; it installs `harness-evals` itself):

1. **Two arms that differ only by the package.** Each arm gets its own agent dir
   under the run dir: symlinks to everything in `~/.pi/agent` except
   `settings.json` (an edited copy), `sessions` and `run-history.jsonl`.
   - Package already installed: the baseline drops it from `packages`; the candidate keeps settings as they are.
   - Not installed: the baseline is the current setup; the candidate adds `pi -e <spec>` for each run.
   The user's real settings are never written.
2. **Warm-up** run per arm (installs/caches the package, catches auth or load errors).
3. **Task suite** (`tasks/`, 8 small coding tasks: bug fixes, implement, refactor,
   feature, code question, debugging, script, regex). Each run copies the task's
   `fixture/` into a fresh git repo, runs
   `pi -p --mode json --no-session --offline --agent-dir <arm>`, and a hidden
   `check.py` decides pass/fail. Arms are interleaved in random order.
4. **harness-evals**: a `BaseTarget` turns each run into an `EvalCase` (latency, tokens,
   cost, tool calls), scored by harness-evals metrics through `evaluate_dataset`
   (task success, tool reliability, latency, token cost), summarised per arm, and
   compared with `compare_to_baseline`.
5. **Significance** (`scripts/abstats.py`): stratified permutation test within each
   task, stratified bootstrap 95% CIs, log scale (ratios) for time/tokens/cost/turns/tool
   calls, and Holm correction across metrics. Verdict: *Significantly better*, *Significantly worse*,
   *Trade-off*, or *No significant difference*.
6. **Infographic** `report.html` (`scripts/report.py`, self-contained, light/dark):
   verdict, stat tiles, forest plot of effects with CIs, per-task success, per-run
   time and token distributions, tables, harness-evals scores, and the method used. It is
   written and opened even if the run is interrupted (Ctrl+C builds it from the finished runs).

## How to run it

Paths below are relative to this skill's directory. The script starts its own
`pi -p` processes, each with a separate agent dir, so running it from inside a
pi session is fine and does not touch the current session.

```bash
S=<this skill's directory>/scripts
uv run --script $S/pi_ab.py run <package> [options]
```

A full run takes 20–60 minutes, longer than a bash tool call should block. Start
it detached with a log, then check the log until it prints `report:`:

```bash
nohup uv run --script $S/pi_ab.py run <package> > /tmp/pi-ab.log 2>&1 &
tail -n 5 /tmp/pi-ab.log
```

`<package>`: `npm:name[@version]`, a bare npm name, `git:github.com/owner/repo[@ref]`,
or a local path. Check `pi list` / `~/.pi/agent/settings.json` if unsure whether it is installed.

Options worth knowing:

| Option | Default | When to change it |
|---|---|---|
| `--reps N` | 3 | 5+ for a firmer answer; each extra rep is 16 more pi runs |
| `--concurrency N` | 2 | raise if the provider's rate limits allow it |
| `--only id ...` | all 8 | quick smoke test (`--only fix-pagination --reps 1`) |
| `--tasks DIR` | bundled suite | the user's own tasks (format below) |
| `--model provider/id`, `--thinking L` | pi's defaults | test on another model |
| `--timeout S` | 600 | per run; a killed run counts as failed |

Cost and time: 8 tasks × 3 reps × 2 arms = **48 pi runs** plus 2 warm-ups,
usually 20–60 minutes at concurrency 2. Tell the user the run count before
starting. Progress lines go to stderr (`[12/48] task arm r1 PASS 34.0s 120000 tok $0.0210`).

Other commands:

```bash
uv run --script $S/pi_ab.py report <run-dir>   # recompute stats + infographic, reopen it
uv run --script $S/pi_ab.py tasks              # list the suite
```

Runs go to `~/.pi/ab-runs/<timestamp>-<package>/`: `meta.json`, `results.jsonl`
(one line per run, with harness-evals scores), `summary.json`, `report.html`,
`logs/` (each run's JSON event stream and stderr), `work/` (each run's workspace).

## After the run

1. Make sure the infographic opened. If the browser could not open (the script prints
   `could not open a browser`), give the user `open '<run-dir>/report.html'` to run.
2. Report the verdict line and the main numbers from `summary.json`: success
   rate per arm, effects with 95% CIs and Holm p-values. Pass on the verdict
   `notes` (e.g. the suite was too easy to show a success gain, or runs failed to start).
3. Be honest about what "no significant difference" means: the CI shows the
   size of effect that could not be ruled out. Suggest `--reps 5` or harder/more
   relevant tasks when the CIs are wide.
4. If many runs are `INFRA` (no model response), read `logs/*.stderr.txt` before
   drawing conclusions; they are left out of the stats.

## What a fair test needs

- A package that only changes the TUI (themes, widgets, status lines) has no
  effect on headless runs. Expect "no significant difference" and say why.
- Packages that hook tools, context or prompts (compaction, lint/LSP feedback,
  tool managers, skills) are what this measures well.
- Packages whose value is interactive (approval UIs, plan review) cannot be
  judged by `pi -p`; say so instead of over-reading the result.
- The verdict covers this suite on this model. If the user's real work differs
  (another language, big repos), write tasks like it.

## Custom tasks

One directory per task:

```
my-tasks/<task-id>/
  task.json      {"title": "...", "category": "bugfix", "prompt": "...", "timeout_s": 900}
  fixture/       files copied into the workspace (optional)
  check.py       python3 check.py <workspace>  -> exit 0 = pass (never copied to the workspace)
```

`task.json` may set `"check": "<shell command>"` instead (run in the workspace,
with `$WORKSPACE` and `$TASK_DIR` set). Checks must be deterministic and hidden from the
agent. Before using a new task, verify its check fails on the untouched fixture and
passes on a correct solution.
