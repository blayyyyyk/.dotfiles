"""Self-contained HTML infographic for a pi package A/B run (no external assets)."""

from __future__ import annotations

import html
import math

ARMS = ("baseline", "candidate")
ARM_LABEL = {"baseline": "Without package", "candidate": "With package"}

CSS = """
:root{color-scheme:light;
 --page:#f9f9f7;--surface:#fcfcfb;--ink:#0b0b0b;--ink2:#52514e;--muted:#898781;--grid:#e1e0d9;--axis:#c3c2b7;
 --ring:rgba(11,11,11,.10);--base:#2a78d6;--cand:#eb6834;--good:#0ca30c;--good-ink:#006300;--bad:#d03b3b;
 --warn:#fab219;--none:#898781}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){color-scheme:dark;
 --page:#0d0d0d;--surface:#1a1a19;--ink:#fff;--ink2:#c3c2b7;--muted:#898781;--grid:#2c2c2a;--axis:#383835;
 --ring:rgba(255,255,255,.10);--base:#3987e5;--cand:#d95926;--good-ink:#0ca30c}}
:root[data-theme="dark"]{color-scheme:dark;--page:#0d0d0d;--surface:#1a1a19;--ink:#fff;--ink2:#c3c2b7;
 --grid:#2c2c2a;--axis:#383835;--ring:rgba(255,255,255,.10);--base:#3987e5;--cand:#d95926;--good-ink:#0ca30c}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:1040px;margin:0 auto;padding:32px 16px 64px}
.eyebrow{color:var(--muted);font-size:13px;letter-spacing:.04em;text-transform:uppercase;margin:0}
h1{font-size:28px;line-height:1.2;margin:4px 0 20px;font-weight:650;overflow-wrap:anywhere}
h1 code{font-size:.9em;background:var(--surface);border:1px solid var(--ring);border-radius:6px;padding:1px 6px}
h2{font-size:17px;margin:0 0 2px;font-weight:620}
.sub{color:var(--ink2);margin:0 0 14px;font-size:14px}
.card{background:var(--surface);border:1px solid var(--ring);border-radius:12px;padding:20px;margin:16px 0}
.verdict{display:flex;gap:16px;align-items:flex-start}
.badge{flex:none;width:48px;height:48px;border-radius:50%;display:grid;place-items:center;font-size:24px;font-weight:700;color:#fff}
.v-better .badge{background:var(--good)}.v-worse .badge{background:var(--bad)}
.v-tradeoff .badge{background:var(--warn);color:#0b0b0b}.v-none .badge,.v-insufficient .badge{background:var(--none)}
.verdict h2{font-size:22px}.verdict p{margin:4px 0 0;color:var(--ink2)}
.notes{margin:10px 0 0;padding-left:18px;color:var(--ink2);font-size:14px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
.chip{border:1px solid var(--ring);border-radius:999px;padding:3px 10px;font-size:13px;color:var(--ink2);background:var(--surface)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:16px 0}
.tile{background:var(--surface);border:1px solid var(--ring);border-radius:12px;padding:16px}
.tile .lbl{color:var(--ink2);font-size:13px}
.tile .vals{display:flex;gap:14px;align-items:baseline;margin:6px 0 4px;flex-wrap:wrap}
.tile .v{font-size:24px;font-weight:650}.tile .v small{font-size:12px;color:var(--muted);font-weight:400;display:block}
.tile .d{font-size:13px;color:var(--ink2)}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:baseline}
.legend{display:flex;gap:16px;font-size:13px;color:var(--ink2);margin:0 0 8px}
.pill{display:inline-block;font-size:12px;border-radius:999px;padding:0 8px;border:1px solid var(--ring)}
.pill.better{color:var(--good-ink)}.pill.worse{color:var(--bad)}.pill.none{color:var(--muted)}
svg{display:block;width:100%;height:auto;overflow:visible}
svg text{fill:var(--ink2);font:12px system-ui,-apple-system,"Segoe UI",sans-serif}
svg .muted{fill:var(--muted)}svg .ink{fill:var(--ink)}
svg .grid{stroke:var(--grid);stroke-width:1}svg .axis{stroke:var(--axis);stroke-width:1}
svg .hit{fill:transparent}
table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--grid)}th{color:var(--muted);font-weight:500}
td.num,th.num{text-align:right}
.scroll{overflow-x:auto}
details summary{cursor:pointer;color:var(--ink2)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media (max-width:760px){.grid2{grid-template-columns:1fr}}
#tip{position:fixed;pointer-events:none;background:var(--surface);color:var(--ink);border:1px solid var(--ring);
 border-radius:8px;padding:6px 10px;font-size:12px;box-shadow:0 4px 16px rgba(0,0,0,.15);display:none;max-width:320px;white-space:pre-line;z-index:9}
.method p,.method li{color:var(--ink2);font-size:14px}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.92em}
"""

JS = """
const tip=document.getElementById('tip');
document.addEventListener('mousemove',e=>{const t=e.target.closest('[data-tip]');
 if(!t){tip.style.display='none';return}
 tip.textContent=t.getAttribute('data-tip');tip.style.display='block';
 const w=tip.offsetWidth,h=tip.offsetHeight;let x=e.clientX+14,y=e.clientY+14;
 if(x+w>innerWidth-8)x=e.clientX-w-14;if(y+h>innerHeight-8)y=e.clientY-h-14;
 tip.style.left=x+'px';tip.style.top=y+'px'});
"""

ICON = {"better": "✓", "worse": "✕", "tradeoff": "⇄", "none": "=", "insufficient": "?"}
E = html.escape


def _fmt(key: str, v) -> str:
    if v is None:
        return "–"
    if key == "passed":
        return f"{100 * v:.0f}%"
    if key == "wall_s":
        return f"{v:.0f}s" if v < 120 else f"{v / 60:.1f}m"
    if key == "cost":
        return f"${v:.3f}" if v < 1 else f"${v:.2f}"
    if key in ("tokens", "output_tokens", "input_tokens"):
        return f"{v / 1000:.1f}k" if v < 1e6 else f"{v / 1e6:.2f}M"
    return f"{v:.1f}"


def _eff(m: dict, v: float) -> str:
    return f"{v:+.0f} pts" if m["kind"] == "rate" else f"{v:+.0f}%"


def _p(p) -> str:
    return "–" if p is None else ("p < 0.001" if p < 0.001 else f"p = {p:.3f}")


def _status_color(direction: str) -> str:
    return {"better": "var(--good)", "worse": "var(--bad)"}.get(direction, "var(--none)")


# ----------------------------------------------------------------- components


def tiles(stats: dict) -> str:
    out = []
    want = ["passed", "wall_s", "tokens", "cost"]
    titles = {"passed": "Task success rate", "wall_s": "Median wall time per run",
              "tokens": "Median tokens per run", "cost": "Mean cost per run"}
    for key in want:
        m = next((x for x in stats["metrics"] if x["key"] == key), None)
        if not m:
            continue
        stat = "mean" if key in ("passed", "cost") else "median"
        vals = "".join(
            f'<div class="v"><small><span class="dot" style="background:var(--{"base" if a == "baseline" else "cand"})"></span>'
            f'{ARM_LABEL[a]}</small>{_fmt(key, m[a][stat])}</div>' for a in ARMS)
        d = ""
        if m.get("effect") is not None and "direction" in m:
            d = (f'<div class="d"><span class="pill {m["direction"].split()[0]}">{ICON.get(m["direction"].split()[0], "=")} '
                 f'{E(m["direction"])}</span> {_eff(m, m["effect"])} · {_p(m.get("p_holm"))}</div>')
        out.append(f'<div class="tile"><div class="lbl">{titles[key]}</div><div class="vals">{vals}</div>{d}</div>')
    return f'<div class="tiles">{"".join(out)}</div>'


def forest(stats: dict) -> str:
    """Effect + 95% CI per metric. Success (points) and the ratio metrics (%)
    use different units, so each gets its own axis rather than sharing one."""
    ms = [m for m in stats["metrics"] if m.get("ci")]
    if not ms:
        return '<p class="sub">No metric could be compared.</p>'
    parts = []
    for group, unit_label in ((["rate"], "Change in percentage points (with package − without)"),
                              (["log", "log1p"], "Change in % (with package vs without) · lower is better for all of these")):
        rows = [m for m in ms if m["kind"] in group]
        if not rows:
            continue
        lim = max(10.0, *(abs(v) for m in rows for v in (m["ci"][0], m["ci"][1], m["effect"])))
        lim = min(lim * 1.1, 100.0) if group == ["rate"] else lim * 1.1
        W, L, R, rowh, top = 720, 150, 210, 34, 8
        H = top + rowh * len(rows) + 30
        x = lambda v: L + (max(-lim, min(lim, v)) + lim) / (2 * lim) * (W - L - R)
        g = []
        for t in _ticks(lim):
            g.append(f'<line class="grid" x1="{x(t):.1f}" x2="{x(t):.1f}" y1="{top}" y2="{H - 26}"/>'
                     f'<text class="muted" x="{x(t):.1f}" y="{H - 10}" text-anchor="middle">{t:+g}</text>')
        g.append(f'<line class="axis" x1="{x(0):.1f}" x2="{x(0):.1f}" y1="{top}" y2="{H - 26}" stroke-width="1.5"/>')
        for i, m in enumerate(rows):
            cy = top + rowh * i + rowh / 2
            col = _status_color(m.get("direction", ""))
            lo, hi = x(m["ci"][0]), x(m["ci"][1])
            tipt = (f"{m['label']}\nEffect {_eff(m, m['effect'])}\n95% CI {_eff(m, m['ci'][0])} to {_eff(m, m['ci'][1])}\n"
                    f"{_p(m.get('p_holm'))} (Holm) · raw {_p(m.get('p'))}\n"
                    f"Tasks better/worse/tied: {m.get('tasks_better')}/{m.get('tasks_worse')}/{m.get('tasks_tied')}")
            g.append(f'<g data-tip="{E(tipt)}"><rect class="hit" x="0" y="{cy - rowh / 2}" width="{W}" height="{rowh}"/>'
                     f'<text class="ink" x="0" y="{cy + 4}">{E(m["label"])}</text>'
                     f'<line x1="{lo:.1f}" x2="{hi:.1f}" y1="{cy}" y2="{cy}" stroke="{col}" stroke-width="2" stroke-linecap="round"/>'
                     f'<circle cx="{x(m["effect"]):.1f}" cy="{cy}" r="6" fill="{col}" stroke="var(--surface)" stroke-width="2"/>'
                     f'<text x="{W - R + 14}" y="{cy + 4}"><tspan class="ink">{_eff(m, m["effect"])}</tspan>'
                     f' · {ICON.get(m.get("direction", "none").split()[0], "=")} {E(m.get("direction", ""))} · {_p(m.get("p_holm"))}</text></g>')
        parts.append(f'<p class="sub" style="margin:10px 0 4px">{unit_label}</p>'
                     f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{E(unit_label)}">{"".join(g)}</svg>')
    return "".join(parts)


def _ticks(lim: float) -> list[float]:
    raw = lim / 3  # aim for 2-3 ticks each side of zero
    mag = 10 ** math.floor(math.log10(raw))
    step = min((s * mag for s in (1, 2, 5, 10) if s * mag >= raw), default=raw)
    n = int(lim // step)
    return [k * step for k in range(-n, n + 1)]


def dumbbell(stats: dict) -> str:
    rows = [r for r in stats["per_task"] if r["baseline"]["n"] or r["candidate"]["n"]]
    W, L, R, rowh, top = 720, 200, 70, 30, 8
    H = top + rowh * len(rows) + 30
    x = lambda v: L + v * (W - L - R)
    g = []
    for t in (0, .25, .5, .75, 1):
        g.append(f'<line class="grid" x1="{x(t):.1f}" x2="{x(t):.1f}" y1="{top}" y2="{H - 26}"/>'
                 f'<text class="muted" x="{x(t):.1f}" y="{H - 10}" text-anchor="middle">{t * 100:.0f}%</text>')
    for i, r in enumerate(rows):
        cy = top + rowh * i + rowh / 2
        rates = {a: (r[a]["passed"] / r[a]["n"] if r[a]["n"] else None) for a in ARMS}
        tipt = f"{r['task']}\n" + "\n".join(f"{ARM_LABEL[a]}: {r[a]['passed']}/{r[a]['n']} passed" for a in ARMS)
        seg = ""
        if None not in rates.values() and rates["baseline"] != rates["candidate"]:
            seg = (f'<line x1="{x(rates["baseline"]):.1f}" x2="{x(rates["candidate"]):.1f}" y1="{cy}" y2="{cy}" '
                   f'stroke="var(--axis)" stroke-width="2"/>')
        dots = ""
        for a, dy in (("baseline", -4), ("candidate", 4)):
            if rates[a] is not None:
                dy = dy if rates["baseline"] == rates["candidate"] else 0
                dots += (f'<circle cx="{x(rates[a]):.1f}" cy="{cy + dy}" r="6" fill="var(--{"base" if a == "baseline" else "cand"})" '
                         f'stroke="var(--surface)" stroke-width="2"/>')
        delta = ""
        if None not in rates.values():
            dv = 100 * (rates["candidate"] - rates["baseline"])
            delta = f'<text x="{W - R + 12}" y="{cy + 4}" class="{"ink" if dv else "muted"}">{dv:+.0f} pts</text>'
        g.append(f'<g data-tip="{E(tipt)}"><rect class="hit" x="0" y="{cy - rowh / 2}" width="{W}" height="{rowh}"/>'
                 f'<text class="ink" x="0" y="{cy + 4}">{E(r["task"])}</text>{seg}{dots}{delta}</g>')
    return f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="Success rate per task, both arms">{"".join(g)}</svg>'


def strip(records: list[dict], key: str, label: str) -> str:
    """Every valid run as a dot, per task, on a log axis (tasks differ by orders of magnitude)."""
    rs = [r for r in records if not r.get("infra_error") and (r.get(key) or 0) > 0]
    if not rs:
        return '<p class="sub">No data.</p>'
    tasks = sorted({r["task"] for r in rs})
    lo = min(r[key] for r in rs) / 1.3
    hi = max(r[key] for r in rs) * 1.3
    if hi / lo < 4:
        lo, hi = lo / 2, hi * 2
    W, L, R, rowh, top = 480, 150, 16, 30, 8
    H = top + rowh * len(tasks) + 30
    x = lambda v: L + (math.log10(v) - math.log10(lo)) / (math.log10(hi) - math.log10(lo)) * (W - L - R)
    g = []
    ticks = [d * m for e in range(math.floor(math.log10(lo)), math.ceil(math.log10(hi)) + 1)
             for d in (10 ** e,) for m in (1, 2, 5) if lo <= d * m <= hi]
    if len(ticks) > 6:
        ticks = [t for t in ticks if f"{t:e}".startswith(("1", "5"))]
    for v in ticks:
        g.append(f'<line class="grid" x1="{x(v):.1f}" x2="{x(v):.1f}" y1="{top}" y2="{H - 26}"/>'
                 f'<text class="muted" x="{x(v):.1f}" y="{H - 10}" text-anchor="middle">{_fmt(key, v)}</text>')
    for i, t in enumerate(tasks):
        cy = top + rowh * i + rowh / 2
        g.append(f'<text class="ink" x="0" y="{cy + 4}">{E(t)}</text>')
        for r in (r for r in rs if r["task"] == t):
            dy = -5 if r["arm"] == "baseline" else 5
            col = "base" if r["arm"] == "baseline" else "cand"
            tipt = f"{t} · {ARM_LABEL[r['arm']]} · run {r['rep'] + 1}\n{label}: {_fmt(key, r[key])}\n{'passed' if r['passed'] else 'failed'}"
            shape = (f'<circle cx="{x(r[key]):.1f}" cy="{cy + dy}" r="4.5" fill="var(--{col})" stroke="var(--surface)" stroke-width="1.5"/>'
                     if r["passed"] else
                     f'<circle cx="{x(r[key]):.1f}" cy="{cy + dy}" r="4" fill="var(--surface)" stroke="var(--{col})" stroke-width="2"/>')
            g.append(f'<g data-tip="{E(tipt)}"><circle class="hit" cx="{x(r[key]):.1f}" cy="{cy + dy}" r="9"/>{shape}</g>')
    return f'<svg viewBox="0 0 {W} {H}" role="img" aria-label="{E(label)} per run">{"".join(g)}</svg>'


def task_table(stats: dict) -> str:
    head = ("<tr><th>Task</th>" + "".join(f'<th class="num">{h} · {ARM_LABEL[a].split()[0].lower()}</th>'
            for h in ("Passed", "Median time", "Median tokens") for a in ARMS) + "</tr>")
    body = []
    for r in stats["per_task"]:
        cells = "".join(f'<td class="num">{r[a]["passed"]}/{r[a]["n"]}</td>' for a in ARMS)
        cells += "".join(f'<td class="num">{_fmt("wall_s", r[a]["wall_s"])}</td>' for a in ARMS)
        cells += "".join(f'<td class="num">{_fmt("tokens", r[a]["tokens"])}</td>' for a in ARMS)
        body.append(f"<tr><td>{E(r['task'])}</td>{cells}</tr>")
    return f'<div class="scroll"><table>{head}{"".join(body)}</table></div>'


def runs_table(records: list[dict]) -> str:
    cols = [("task", "Task"), ("arm", "Arm"), ("rep", "Run"), ("result", "Result"), ("wall_s", "Time"),
            ("tokens", "Tokens"), ("cost", "Cost"), ("turns", "Turns"), ("tool_calls", "Tools"), ("tool_errors", "Tool errors")]
    head = "<tr>" + "".join(f'<th class="{"num" if k not in ("task", "arm", "result") else ""}">{h}</th>' for k, h in cols) + "</tr>"
    body = []
    for r in sorted(records, key=lambda r: (r["task"] or "", r["arm"] or "", r["rep"] or 0)):
        res = "infra error" if r.get("infra_error") else "timeout" if r.get("timed_out") else "pass" if r["passed"] else "fail"
        vals = {"task": E(str(r["task"])), "arm": ARM_LABEL.get(r["arm"], r["arm"]), "rep": (r["rep"] or 0) + 1,
                "result": f'<span title="{E(r.get("check_output") or r.get("error") or "")}">{res}</span>',
                "wall_s": _fmt("wall_s", r.get("wall_s")), "tokens": _fmt("tokens", r.get("tokens")),
                "cost": _fmt("cost", r.get("cost")), "turns": r.get("turns"), "tool_calls": r.get("tool_calls"),
                "tool_errors": r.get("tool_errors")}
        body.append("<tr>" + "".join(f'<td class="{"num" if k not in ("task", "arm", "result") else ""}">{vals[k]}</td>' for k, _ in cols) + "</tr>")
    return f'<div class="scroll"><table>{head}{"".join(body)}</table></div>'


def he_panel(stats: dict) -> str:
    he = stats.get("harness_evals") or {}
    if not he.get("baseline"):
        return ""
    names = sorted(set(he["baseline"]["metrics"]) | set(he.get("candidate", {}).get("metrics", {})))
    rows = []
    for n in names:
        cells = ""
        for a in ARMS:
            mm = he.get(a, {}).get("metrics", {}).get(n)
            cells += f'<td class="num">{mm["mean"]:.3f}</td><td class="num">{100 * mm["pass_rate"]:.0f}%</td>' if mm else "<td></td><td></td>"
        rows.append(f"<tr><td><code>{E(n)}</code></td>{cells}</tr>")
    dims = sorted(set(he["baseline"]["dimensions"]) | set(he.get("candidate", {}).get("dimensions", {})))
    drows = "".join(
        f"<tr><td>{E(d)}</td>" + "".join(
            f'<td class="num">{he.get(a, {}).get("dimensions", {}).get(d, {}).get("mean", float("nan")):.3f}</td>' for a in ARMS) + "</tr>"
        for d in dims)
    return f"""<div class="card"><h2>harness-evals scores</h2>
<p class="sub">Every run is an <code>EvalCase</code> scored by harness-evals metrics (0–1, pass at the metric's threshold).
Its own baseline compare (mean delta, tolerance 0.05, no significance test): <b>{E(he.get('compare', '–'))}</b></p>
<div class="grid2"><div class="scroll"><table><tr><th>Metric</th><th class="num">Mean · without</th><th class="num">Pass · without</th>
<th class="num">Mean · with</th><th class="num">Pass · with</th></tr>{''.join(rows)}</table></div>
<div class="scroll"><table><tr><th>Dimension</th><th class="num">Mean · without</th><th class="num">Mean · with</th></tr>{drows}</table></div></div></div>"""


# ---------------------------------------------------------------------- page


def render(meta: dict, stats: dict, records: list[dict]) -> str:
    v = stats["verdict"]
    legend = ('<div class="legend"><span><span class="dot" style="background:var(--base)"></span>Without package</span>'
              '<span><span class="dot" style="background:var(--cand)"></span>With package</span></div>')
    n_tasks = len(meta.get("tasks", []))
    chips = [f"model {meta.get('model')}", f"pi {meta.get('pi_version', '?')}",
             f"{n_tasks} tasks × {meta.get('reps')} runs × 2 arms",
             f"{stats['n_valid']} runs analysed", meta.get("started", "")]
    if meta.get("interrupted"):
        chips.append("interrupted: partial results")
    notes = "".join(f"<li>{E(n)}</li>" for n in v.get("notes", []))
    pkg = E(meta.get("package", "?"))
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>pi A/B: {pkg}</title><style>{CSS}</style></head><body><main>
<p class="eyebrow">pi package A/B test · harness-evals</p>
<h1>Does <code>{pkg}</code> improve your pi setup?</h1>
<div class="chips">{''.join(f'<span class="chip">{E(c)}</span>' for c in chips if c)}</div>
<div class="card verdict v-{v['code']}"><div class="badge" aria-hidden="true">{ICON[v['code']]}</div>
<div><h2>{E(v['label'])}</h2><p>{E(v['sentence'])}</p>{f'<ul class="notes">{notes}</ul>' if notes else ''}</div></div>
{tiles(stats)}
<div class="card"><h2>Effect of the package</h2>
<p class="sub">Dot = estimated effect, bar = 95% confidence interval. Green = significantly better, red = significantly worse,
grey = no significant difference (α = {stats['alpha']:g}, Holm-corrected over {sum(1 for m in stats['metrics'] if 'p_holm' in m)} metrics).</p>
{forest(stats)}</div>
<div class="card"><h2>Success rate by task</h2><p class="sub">Share of runs whose hidden check passed.</p>{legend}{dumbbell(stats)}</div>
<div class="grid2">
<div class="card"><h2>Wall time per run</h2><p class="sub">Log scale. Hollow = run failed its check.</p>{legend}{strip(records, 'wall_s', 'Wall time')}</div>
<div class="card"><h2>Tokens per run</h2><p class="sub">Log scale, input + output incl. cache. Hollow = failed.</p>{legend}{strip(records, 'tokens', 'Tokens')}</div>
</div>
<div class="card"><h2>Per task</h2>{task_table(stats)}
<details style="margin-top:12px"><summary>All {len(records)} runs</summary>{runs_table(records)}</details></div>
{he_panel(stats)}
<div class="card method"><h2>How this was measured</h2>
<ul><li>{E(meta.get('how', ''))}. Both arms otherwise share settings, model, auth and the other
{len(meta.get('other_packages') or [])} packages; each arm has its own copy of the agent dir's settings, and nothing is written to your real settings.</li>
<li>Each run starts from a fresh copy of the task's files (a new git repo), runs <code>pi -p --mode json --no-session</code>, and is
scored by a hidden check the agent never sees. Arms are interleaved in random order so changes in provider speed affect both.</li>
<li>Tests compare the arms within each task: a stratified permutation test (10,000 shuffles of the arm labels within a task)
for p-values and a stratified bootstrap for 95% intervals; time, tokens, cost, turns and tool calls are compared on a log scale,
so effects are ratios. The conclusions hold for this suite of tasks with this model.</li>
<li>Run dir: <code>{E(meta.get('run_dir', ''))}</code> (logs, workspaces, <code>results.jsonl</code>, <code>summary.json</code>).</li></ul></div>
</main><div id="tip" role="tooltip"></div><script>{JS}</script></body></html>"""
