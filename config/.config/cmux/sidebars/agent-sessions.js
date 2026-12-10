// agent-sessions: every coding-agent session cmux tracks, grouped by workspace.
// Each row shows the model's provider icon, a session summary, live status
// (with a spinner while working), the latest thinking sentence, model, effort,
// running subagents and the agent's todo list. "More" reveals the details.
// Click a row to bring the agent's terminal into view and flash its pane; the
// row whose terminal is focused is outlined.
//
// Under each session are its artifacts: the cmux browser tabs it opened or
// controlled (title, URL, last action, how long ago), and the files, images
// and links it read, wrote, edited or fetched. An artifact sits under the
// session that acted on it last. A browser tab disappears when it closes or
// when its workspace is outside the This/All workspaces filter. Artifacts of
// one kind fold into a single row; click it to unfold them.
//
// cmux supplies status, title, subagents and the terminal to jump to. Model,
// effort, thinking, summary, todos and artifacts come from the agent-sessions
// feed (~/.local/lib/cmux-agent-feed/feed.py), which reads each transcript and
// passes the results in the workspace description after MARKER.

const MARKER = "⟪agent-sessions:v1⟫";
const ENDED_VISIBLE_SECS = 15 * 60;

const [scopeAll, setScopeAll] = signal(false);
const [showEnded, setShowEnded] = signal(false);
const [expanded, setExpanded] = signal({});

const isExpanded = (key) => !!expanded()[key];
const toggleExpanded = (key) => {
  const next = { ...expanded() };
  if (next[key]) delete next[key];
  else next[key] = true;
  setExpanded(next);
};

// Artifact folds ("ag:" keys): an explicit open/closed state per fold, or the
// kind's default (review open, the rest closed) until the user touches it.
// Session details ("a:" keys, in `expanded`) are not folds.
const [folds, setFolds] = signal({});
const toggleFold = (key, type) => setFolds({ ...folds(), [key]: !isOpen(key, type) });

// Clicking anywhere else closes every fold, review folds included. `keep` is
// the fold the click belongs to (its header, or a file inside it), left as is.
// Folds shown now are read from `entries`; any fold remembered as open is
// closed too. A fold that appears later starts in its default state.
function closeAllFolds(keep) {
  const next = { ...folds() };
  for (const k of Object.keys(next)) if (k !== keep) next[k] = false;
  for (const e of entries()) if (e.kind === "group" && e.key !== keep) next[e.key] = false;
  const current = folds();
  const changed = Object.keys(next).some((k) => next[k] !== current[k]);
  if (changed) setFolds(next);
}

// A click inside the sidebar can move cmux's focus (jumping to a terminal,
// opening a file); the focus watcher below ignores that move for a moment so
// the fold kept by the click stays open.
let ignoreFocusUntil = 0;
const closingFolds = (fn, keep) => () => {
  ignoreFocusUntil = Date.now() + 2500;
  closeAllFolds(keep ? keep() : null);
  fn();
};

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

const STATUS = {
  needs_input: { color: "#FF9F0A", label: "Needs input", rank: 0 },
  working: { color: "#0A84FF", label: "Working", rank: 1 },
  idle: { color: "#34C759", label: "Idle", rank: 2 },
  ended: { color: "#8E8E93", label: "Done", rank: 3 },
};
const statusOf = (a) => STATUS[a.status] ?? { color: "#8E8E93", label: a.status || "Unknown", rank: 9 };

const AGENT_NAMES = {
  claude: "Claude Code", codex: "Codex", pi: "pi", omp: "omp",
  antigravity: "Antigravity", opencode: "OpenCode", gemini: "Gemini CLI",
};
const agentName = (a) => AGENT_NAMES[a.kind] ?? a.name ?? a.kind ?? "Agent";

// Provider/model -> icon badge. pi and omp report the provider per model, so
// they get the specific vendor (GLM, Claude, GPT, ...); other agents fall back
// to their own vendor.
const BRANDS = [
  { test: (p, m) => /glm|zhipu/.test(m) || /^(zai|z-ai|zhipu|bigmodel)/.test(p), name: "GLM", glyph: "Z", color: "#3B5BFF" },
  { test: (p, m) => /claude|opus|sonnet|haiku/.test(m) || /anthropic/.test(p), name: "Claude", glyph: "✳", color: "#D97757" },
  { test: (p, m) => /gemini|gemma/.test(m) || /google|vertex/.test(p), name: "Gemini", glyph: "✦", color: "#4285F4" },
  { test: (p, m) => /^(gpt|o\d|codex|chatgpt)/.test(m) || /openai/.test(p), name: "OpenAI", glyph: "◎", color: "#10A37F" },
  { test: (p, m) => /qwen|qwq/.test(m) || /alibaba|dashscope|qwen/.test(p), name: "Qwen", glyph: "Q", color: "#615CED" },
  { test: (p, m) => /deepseek/.test(m) || /deepseek/.test(p), name: "DeepSeek", glyph: "D", color: "#4D6BFE" },
  { test: (p, m) => /kimi|moonshot/.test(m) || /moonshot|kimi/.test(p), name: "Kimi", glyph: "K", color: "#2B2B2B" },
  { test: (p, m) => /grok/.test(m) || /xai|x-ai/.test(p), name: "Grok", glyph: "X", color: "#1F1F1F" },
  { test: (p, m) => /mistral|codestral|devstral/.test(m) || /mistral/.test(p), name: "Mistral", glyph: "M", color: "#FA520F" },
  { test: (p, m) => /minimax|abab/.test(m) || /minimax/.test(p), name: "MiniMax", glyph: "Mx", color: "#E2167E" },
  { test: (p, m) => /llama/.test(m) || /meta/.test(p), name: "Llama", glyph: "∞", color: "#0668E1" },
];
const KIND_BRANDS = { claude: 1, antigravity: 2, codex: 3, gemini: 2 };

function brandOf(a, meta) {
  const p = String(meta.p ?? "").toLowerCase();
  const m = String(meta.m ?? "").toLowerCase();
  const hit = BRANDS.find((b) => (p || m) && b.test(p, m));
  if (hit) return hit;
  const index = KIND_BRANDS[a.kind];
  if (index !== undefined) return BRANDS[index];
  return { name: meta.p || agentName(a), glyph: "◆", color: "#8E8E93" };
}

function modelLabel(model) {
  const m = String(model ?? "");
  const claude = /^claude-(opus|sonnet|haiku)-(\d+)-(\d+)/.exec(m);
  if (claude) return claude[1][0].toUpperCase() + claude[1].slice(1) + " " + claude[2] + "." + claude[3];
  if (/^glm-/i.test(m)) return "GLM-" + m.slice(4);
  return m;
}

const effortLabel = (e) => (e ? String(e).charAt(0).toUpperCase() + String(e).slice(1) : "");

const TODO_GLYPH = { completed: "checkmark.circle.fill", in_progress: "circle.lefthalf.filled", pending: "circle" };
const TODO_COLOR = { completed: "#34C759", in_progress: "#0A84FF", pending: "tertiary" };

// Artifact kinds; any other kind is a file extension (pdf, docx, ...).
const ARTIFACT_KINDS = {
  review: { icon: "eye", one: "needs user review", many: "needs user review" },
  file: { icon: "doc.on.doc", one: "file", many: "files" },
  browser: { icon: "globe", one: "browser tab", many: "browser tabs" },
  url: { icon: "link", one: "link", many: "links" },
};
// Folds always shown (even for one item), in this order, before the rest.
// Review starts unfolded; a click on its header folds it.
const ALWAYS_FOLDED = ["review", "file"];
const OPEN_BY_DEFAULT = { review: true };
const ADDED_COLOR = "#34C759";
const REMOVED_COLOR = "#FF453A";
function artifactKind(t) {
  if (ARTIFACT_KINDS[t]) return ARTIFACT_KINDS[t];
  const ext = String(t || "file").toUpperCase();
  return { icon: "doc", one: ext + " file", many: ext + " files" };
}
const artifactId = (x) => x.t + ":" + (x.sf ?? x.p ?? x.u ?? "");
const baseName = (p) => String(p ?? "").split("/").filter((s) => s).pop() ?? String(p ?? "");
const HOME_DIR = /^\/Users\/[^/]+/;
const tildePath = (p) => String(p ?? "").replace(HOME_DIR, "~");
const parentDir = (p) => tildePath(String(p ?? "").split("/").slice(0, -1).join("/") || "/");
const urlHost = (u) => (/^[a-z]+:\/\/([^/?#]+)/i.exec(String(u ?? "")) ?? [])[1] ?? String(u ?? "");

// Generated by gen_badges.py from the badge swarm's checked output:
// TIOBE Dec 2026 top 100 languages (colors from GitHub Linguist) and
// 100 common non-code file types. [label, color] per style.
const BADGE_STYLES = [["PY","#3572A5"],["C","#555555"],["JAVA","#B07219"],["C++","#F34B7D"],["C#","#7355DD"],["JS","#F1E05A"],["R","#198CE7"],["SQL","#E38C00"],["RS","#DEA584"],["PHP","#4F5D95"],["VB","#945DB7"],["SB","#FFAB19"],["GO","#00ADD8"],["M","#E16737"],["PL","#0298C3"],["SW","#F05138"],["F","#4D41B1"],["DART","#00B4AB"],["ASM","#6E4C13"],["PAS","#E3F171"],["SAS","#B34936"],["VB","#2C6353"],["LUA","#000080"],["ADA","#02F88C"],["ABAP","#E8274B"],["JL","#A270BA"],["VBS","#15DCDC"],["PLS","#DAD8D8"],["OBJC","#438EFF"],["COB","#005CA9"],["PRO","#74283C"],["RB","#701516"],["LISP","#3FB68B"],["KT","#A97BFF"],["ML","#DC566D"],["SC","#C22D40"],["WL","#DD1100"],["D","#BA595E"],["OC","#EF7A08"],["HS","#5E5086"],["TS","#3178C6"],["LV","#FEDE06"],["XOJO","#81BD41"],["XSLT","#EB8CEB"],["BAT","#C1F12E"],["FP","#3A7CA8"],["TSQL","#E38C00"],["SOL","#AA6746"],["SV","#DAE1C2"],["AS","#882B0F"],["APEX","#1797C0"],["SCPT","#101F1F"],["SH","#89E051"],["BAS","#004499"],["BMX","#CD6400"],["CSH","#0F7D7D"],["ML","#EF7A08"],["CJ","#00868B"],["CLP","#00A300"],["CLJ","#DB5855"],["CL","#3FB68B"],["EX","#8847B9"],["ERL","#B83998"],["F#","#B845FC"],["FB","#141AC9"],["GML","#71B417"],["GRV","#4298B8"],["HACK","#878787"],["I7","#7F8FA6"],["IO","#A9188D"],["FX","#F89820"],["LOGO","#76D51B"],["M2","#10253F"],["MQL5","#4A76B8"],["OCL","#ED2E2D"],["ABL","#5CE600"],["PLI","#0F62FE"],["PS","#012456"],["Q","#0040CD"],["RPG","#2BDE21"],["S","#1E6AE1"],["SLX","#0096D6"],["ST","#E4002B"],["TCL","#E4CC98"],["TB","#0080C0"],["VHDL","#ADB2CB"],["WASM","#04133B"],["X++","#0078D4"],["XB","#403A40"],["XQ","#5232E7"],["ZIG","#EC915C"],["PDF","#B30B00"],["DOCX","#2B579A"],["TXT","#6B7280"],["RTF","#5A8FBB"],["ODT","#18A303"],["PGES","#F5A623"],["MD","#4A5568"],["TEX","#008080"],["EPUB","#E8A33D"],["EML","#0F6CBD"],["MSG","#0F6CBD"],["XLSX","#217346"],["CSV","#2E7D32"],["ODS","#18A303"],["NUMS","#3EAA4C"],["PPTX","#D24726"],["KEY","#3E7DE0"],["JPG","#7C5CBF"],["PNG","#8E6CC9"],["GIF","#5B6BC0"],["SVG","#FFB13B"],["WEBP","#4285F4"],["HEIC","#88C9F9"],["AVIF","#6CDAE7"],["BMP","#0078D7"],["TIF","#7A6A8A"],["ICO","#0078D7"],["ICNS","#A2AAAD"],["PSD","#31A8FF"],["AI","#FF9A00"],["EPS","#FFD54F"],["SK","#FDB300"],["FIG","#F24E1E"],["RAW","#8D6E63"],["MP3","#3D5AFE"],["WAV","#5C6BC0"],["FLAC","#26A69A"],["AAC","#7E57C2"],["M4A","#1DB1E9"],["OGG","#9E9D24"],["AIFF","#8E44AD"],["MIDI","#16A085"],["WMA","#0072C6"],["MP4","#1B7FBD"],["MOV","#5B9BD5"],["AVI","#4A90D9"],["MKV","#2E86C1"],["WEBM","#E8710A"],["WMV","#0072C6"],["FLV","#B3231C"],["M4V","#EC5B9B"],["MPG","#3498DB"],["3GP","#27AE60"],["ZIP","#F0A32E"],["RAR","#7B4E2C"],["7Z","#C0392B"],["TAR","#95A5A6"],["GZ","#7F8C8D"],["BZ2","#6E7B8B"],["XZ","#5D6D7E"],["DMG","#7D7D7D"],["ISO","#5A6B7D"],["DEB","#D70A53"],["RPM","#EE0000"],["PKG","#6E6E73"],["JAR","#E76F00"],["APK","#3DDC84"],["IPA","#147EFB"],["MSI","#0078D4"],["EXE","#0078D6"],["DLL","#5C8AE6"],["JSON","#8CA102"],["JSNL","#7A8B02"],["XML","#F0652F"],["YAML","#CB171E"],["TOML","#9C4121"],["INI","#6E56CF"],["ENV","#8CC84B"],["PLST","#7D7D7D"],["LOCK","#B7950B"],["LOG","#6B7280"],["DB","#003B57"],["NB","#F37726"],["HTML","#E34C26"],["CSS","#264DE4"],["WASM","#604CBC"],["TTF","#8B5CF6"],["OTF","#7C3AED"],["WOFF","#A78BFA"],["OBJ","#D97706"],["STL","#EA580C"],["GLTF","#0EA5E9"],["B3D","#F5792A"],["DWG","#C7102E"],["ICS","#EF4444"],["VCF","#3B82F6"],["SRT","#64748B"],["TOR","#16A34A"],["PEM","#F59E0B"],["BAK","#9CA3AF"],["DOCK","#2496ED"],["MAKE","#427819"],["CMAK","#DA3434"],["GIT","#F05032"]];
const BADGE_BY_EXT = {"3gp":143,"7z":146,"a51":18,"aab":157,"aac":128,"abap":24,"ada":23,"adb":23,"adp":83,"ads":23,"ai":120,"aif":131,"aiff":131,"apex":50,"apk":157,"applescript":51,"arw":124,"as":49,"asd":60,"asm":18,"avi":136,"avif":114,"bak":190,"bas":21,"bash":52,"bat":44,"bats":52,"bb":59,"bdy":27,"bi":64,"blend":183,"bmp":115,"bmx":54,"bz2":149,"c":1,"c++":3,"cbl":29,"cc":3,"cer":189,"cfg":167,"cj":57,"cjs":5,"cl":32,"clj":59,"cljc":59,"cljs":59,"cljx":59,"clp":58,"cls":21,"cmd":44,"cob":29,"cobol":29,"command":52,"conf":167,"cp":3,"cpp":3,"cppm":3,"cr2":124,"crt":189,"cs":4,"csh":55,"css":175,"csv":103,"csx":4,"ctl":21,"cts":40,"cxx":3,"d":37,"dart":17,"db":172,"ddl":7,"deb":153,"dfm":19,"di":37,"dll":161,"dmg":151,"dng":124,"doc":92,"docx":92,"dpr":19,"dsr":21,"dwg":184,"dxf":184,"eliom":38,"eliomi":38,"eml":100,"env":168,"eps":121,"epub":99,"erl":62,"escript":62,"ex":61,"exe":160,"exs":61,"f":16,"f77":16,"fig":123,"flac":127,"flv":140,"fnc":27,"for":16,"fpp":16,"frm":21,"fs":63,"fsi":63,"fsx":63,"fun":34,"fx":70,"gemspec":31,"gif":110,"glb":182,"gltf":182,"gml":65,"go":12,"groovy":66,"grt":66,"gtpl":66,"gvy":66,"gz":148,"h":1,"h++":3,"hack":67,"heic":113,"heif":113,"hh":3,"hhi":67,"hpp":3,"hrl":62,"hs":39,"hs-boot":39,"hsc":39,"htm":174,"html":174,"hxx":3,"i7x":68,"icns":118,"ico":117,"ics":185,"idc":1,"img":152,"ini":167,"io":69,"ipa":158,"ipynb":173,"iso":152,"jar":156,"java":2,"jl":25,"jpeg":108,"jpg":108,"js":5,"json":162,"json5":162,"jsonc":162,"jsonl":163,"jsx":5,"key":107,"ksh":52,"kt":33,"ktm":33,"kts":33,"lgo":71,"lisp":32,"lock":170,"log":171,"logo":71,"lpr":19,"lsp":32,"lua":22,"lvclass":41,"lvlib":41,"lvproj":41,"m":28,"m4a":129,"m4v":141,"ma":36,"markdown":97,"mathematica":36,"matlab":13,"md":97,"mdl":81,"mdx":97,"mid":132,"midi":132,"mjs":5,"mkv":137,"ml":38,"ml4":56,"mli":38,"mll":38,"mly":38,"mod":72,"mov":135,"mp3":125,"mp4":134,"mpeg":142,"mpg":142,"mq5":73,"mqh":73,"msg":101,"msi":159,"mt":36,"mts":40,"nas":18,"nasm":18,"nb":36,"ndjson":163,"nef":124,"ni":68,"numbers":105,"obj":180,"ods":104,"odt":95,"oga":130,"ogg":130,"opencl":74,"otf":178,"pages":96,"pas":19,"pck":27,"pd_lua":22,"pdf":91,"pem":189,"perl":14,"ph":14,"php":9,"php3":9,"php4":9,"php5":9,"phps":9,"pkb":27,"pkg":155,"pks":27,"pl":14,"pl1":76,"plb":27,"pli":76,"plist":169,"pls":27,"plsql":27,"plt":30,"plx":14,"pm":14,"png":109,"podspec":31,"pp":19,"ppt":106,"pptx":106,"prc":27,"prg":45,"prolog":30,"prw":88,"ps1":77,"psd":119,"psd1":77,"psm1":77,"py":0,"py3":0,"pyi":0,"pyw":0,"q":78,"r":6,"rabl":31,"rar":145,"raw":124,"rb":31,"rbxs":22,"rpgle":79,"rpm":154,"rs":8,"rtf":94,"s":18,"sas":20,"sb2":11,"sb3":11,"sbt":35,"sc":35,"scala":35,"scl":82,"scpt":51,"sh":52,"sig":34,"sketch":122,"slx":81,"sml":34,"sol":47,"spc":27,"sql":7,"sqlite":172,"sqlite3":172,"sqlrpgle":79,"srt":187,"st":82,"stl":181,"sv":48,"svg":111,"svh":48,"swf":140,"swift":15,"tar":147,"tbasic":84,"tcl":83,"tcsh":55,"tex":98,"tgz":148,"tif":116,"tiff":116,"tm":83,"toml":166,"torrent":188,"trigger":50,"ts":40,"tsv":103,"tsx":40,"ttf":177,"txt":93,"vb":10,"vbhtml":10,"vbs":26,"vcf":186,"vhd":85,"vhdl":85,"vtt":187,"war":156,"wasm":176,"wast":86,"wat":86,"wav":126,"webm":138,"webp":112,"wl":36,"wls":36,"wlt":36,"wlua":22,"wma":133,"wmv":139,"woff":179,"woff2":179,"xhtml":174,"xls":102,"xlsx":102,"xml":164,"xojo_code":42,"xojo_menu":42,"xojo_report":42,"xojo_script":42,"xojo_toolbar":42,"xojo_window":42,"xpp":87,"xq":89,"xql":89,"xqm":89,"xquery":89,"xqy":89,"xrl":62,"xsl":43,"xslt":43,"xz":150,"yaml":165,"yap":30,"yml":165,"yrl":62,"zig":90,"zip":144,"zsh":52};
const BADGE_BY_NAME = {"dockerfile":191,"makefile":192,"gnumakefile":192,"cmakelists.txt":193,"go.mod":12,"go.sum":12,"gemfile":31,"rakefile":31,"podfile":31,"brewfile":31,"package.swift":15,".gitignore":194,".gitattributes":194,".gitmodules":194,".env":168,".zshrc":52,".bashrc":52,".zprofile":52,".bash_profile":52};

// A file's badge: [label, background, text color] from its name or extension,
// or null when neither is known. Text is white unless white falls below a
// 3.4:1 contrast with the background (WCAG luminance); then it is black.
function luminance(hex) {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
const BADGE_TEXT = BADGE_STYLES.map(([, color]) => {
  return 1.05 / (luminance(color) + 0.05) >= 3.4 ? "#FFFFFF" : "#000000";
});
function badgeOf(x) {
  if (!x || x.t === "browser" || x.t === "url" || !x.p) return null;
  const name = baseName(x.p).toLowerCase();
  let index = BADGE_BY_NAME[name];
  if (index === undefined && name.startsWith(".env")) index = BADGE_BY_NAME[".env"];
  if (index === undefined) {
    const dot = name.lastIndexOf(".");
    if (dot > 0) index = BADGE_BY_EXT[name.slice(dot + 1)];
    else if (dot === 0) index = BADGE_BY_EXT[name.slice(1)]; // .env, .zshrc ...
  }
  if (index === undefined) return null;
  const [label, color] = BADGE_STYLES[index];
  return [label, color, BADGE_TEXT[index]];
}

function artifactTitle(x) {
  if (x.t === "browser") return x.n || urlHost(x.u) || "Untitled page";
  if (x.t === "url") return urlHost(x.u);
  return baseName(x.p);
}
function artifactSubtitle(x) {
  if (x.t === "browser" || x.t === "url") return x.u || "";
  return parentDir(x.p);
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

function feedOf(w) {
  const text = String(w.description ?? "");
  const index = text.indexOf(MARKER);
  if (index < 0) return {};
  try {
    return JSON.parse(text.slice(index + MARKER.length)) ?? {};
  } catch (_) {
    return {};
  }
}

function fmtElapsed(secs) {
  const s = Math.max(0, Math.floor(secs));
  if (s < 60) return s + "s";
  const m = Math.floor(s / 60);
  if (m < 60) return m + "m";
  const h = Math.floor(m / 60);
  return h < 24 ? h + "h " + (m % 60) + "m" : Math.floor(h / 24) + "d";
}

function timeText(a, epoch) {
  if ((a.status === "working" || a.status === "needs_input") && a.sinceEpoch) {
    return fmtElapsed(epoch - a.sinceEpoch);
  }
  return a.lastActivityAt ? fmtElapsed(epoch - a.lastActivityAt) + " ago" : "";
}

const dirTail = (d) => String(d ?? "").split("/").filter((p) => p).pop() ?? "";
const runningChildren = (a) => (a.children ?? []).filter((c) => c.running);

// One flat list of workspace headers and agent rows, so a single keyed ForEach
// owns the roster and rows keep their identity (and expanded state) live.
// One row per terminal. cmux keeps a record for every session a terminal has
// hosted (resumed, forked or restarted agents), so several can share one tab;
// show the one the feed reports as live there, else the most relevant.
// cmux's agent list can miss live sessions (it may never have seen a hook
// from them, or consider them over) and keep dead ones. The feed's "~live"
// list is checked against running processes and open tabs, so it wins: every
// live session gets a row, and cmux entries whose process is gone are done.
function mergedAgents(w, feed) {
  const live = feed["~live"];
  const agents = w.agents ?? [];
  if (!Array.isArray(live)) return agents;
  const liveById = new Map(live.map((l) => [l.id, l]));
  const out = agents.map((a) => {
    const l = liveById.get(a.id);
    if (!l) return a.status === "ended" ? a : { ...a, status: "ended" };
    liveById.delete(a.id);
    return a.status === "ended" ? { ...a, status: l.st } : a;
  });
  for (const l of liveById.values()) {
    out.push({
      id: l.id,
      kind: l.k,
      name: AGENT_NAMES[l.k] ?? l.k,
      status: l.st,
      lastActivityAt: l.up,
      sinceEpoch: l.st === "idle" ? undefined : l.up,
      panelId: l.sf,
      surfaceId: l.sf,
    });
  }
  return out;
}

function agentRows(w, epoch) {
  const feed = feedOf(w);
  const byTerminal = new Map();
  for (const a of mergedAgents(w, feed)) {
    const meta = feed[a.id] ?? {};
    // The hosting terminal tab: its surface id is what focus/flash accept,
    // and its focus state tells which session is the one in view.
    const tab = (w.tabs ?? []).find((t) =>
      (a.panelId && t.id === a.panelId) || (a.surfaceId && t.surfaceId === a.surfaceId));
    const row = {
      key: "a:" + w.id + ":" + a.id,
      kind: "agent",
      wsId: w.id,
      wsTitle: w.title,
      agent: a,
      meta,
      surfaceId: a.surfaceId ?? tab?.surfaceId ?? meta.sf ?? null,
      inView: !!(w.selected && tab?.focused),
      hidden: 0,
    };
    const terminal = String(a.panelId ?? row.surfaceId ?? a.id).toUpperCase();
    const current = byTerminal.get(terminal);
    if (!current) {
      byTerminal.set(terminal, row);
      continue;
    }
    const better = (x, y) =>
      (!!y.meta.af - !!x.meta.af)
      || (statusOf(x.agent).rank - statusOf(y.agent).rank)
      || ((y.agent.lastActivityAt ?? 0) - (x.agent.lastActivityAt ?? 0));
    const [keep] = [current, row].sort(better);
    keep.hidden = current.hidden + 1;
    byTerminal.set(terminal, keep);
  }
  return [...byTerminal.values()].filter((r) =>
    r.agent.status !== "ended" || showEnded()
    || epoch - (r.agent.lastActivityAt ?? 0) <= ENDED_VISIBLE_SECS);
}

// A fold's open state: the default for its kind, flipped by each click.
function isOpen(groupKey, type) {
  const state = folds()[groupKey];
  return state === undefined ? !!OPEN_BY_DEFAULT[type] : state;
}

// A session's artifacts as rows under it: "needs user review" files, then the
// files it created, modified or deleted, each in a fold of its own; then
// browser tabs and links. Browser tabs must still be open in one of the shown
// workspaces (`openTabs`). Two or more tabs or links fold together too.
function artifactEntries(row, openTabs) {
  const items = (row.meta.ar ?? []).filter((x) =>
    x.t !== "browser" || openTabs.has(String(x.sf ?? "").toUpperCase()));
  const groups = new Map(ALWAYS_FOLDED.map((t) => [t, []]));
  for (const x of items) {
    if (!groups.has(x.t)) groups.set(x.t, []); // insertion order = most recent kind first
    groups.get(x.t).push(x);
  }
  const out = [];
  for (const [t, list] of groups) {
    if (list.length === 0) continue;
    const groupKey = "ag:" + row.key + ":" + t;
    const folded = ALWAYS_FOLDED.includes(t) || list.length > 1;
    if (folded) {
      out.push({ key: groupKey, kind: "group", type: t, items: list });
      if (!isOpen(groupKey, t)) continue;
    }
    for (const x of list) {
      out.push({
        key: "ar:" + row.key + ":" + artifactId(x), kind: "artifact", item: x, nested: folded,
        groupKey: folded ? groupKey : null, wsId: row.wsId, agentSurface: row.surfaceId,
      });
    }
  }
  return out;
}

const entries = computed(() => {
  const epoch = data.clock()?.epoch ?? 0;
  const all = data.workspaces() ?? [];
  const scoped = scopeAll() ? all : all.filter((w) => w.selected);
  const openTabs = new Set();
  for (const w of scoped) {
    for (const t of w.tabs ?? []) {
      if (t.id) openTabs.add(String(t.id).toUpperCase());
      if (t.surfaceId) openTabs.add(String(t.surfaceId).toUpperCase());
    }
  }
  const out = [];
  for (const w of scoped) {
    const rows = agentRows(w, epoch);
    if (rows.length === 0) continue;
    rows.sort((x, y) =>
      (statusOf(x.agent).rank - statusOf(y.agent).rank)
      || ((y.agent.lastActivityAt ?? 0) - (x.agent.lastActivityAt ?? 0)));
    out.push({
      key: "h:" + w.id,
      kind: "header",
      wsId: w.id,
      wsTitle: w.title,
      wsSelected: w.selected,
      dots: rows.map((r) => statusOf(r.agent).color),
    });
    for (const row of rows.slice(0, 40)) {
      out.push(row);
      out.push(...artifactEntries(row, openTabs));
    }
  }
  return out;
});

// Clicking away from the sidebar (into a terminal, a browser tab, another
// workspace) closes every fold too. The sidebar cannot see clicks outside
// itself, so it watches what they change: the selected workspace and its
// focused tab. `computed` re-runs on every data change; it acts only when that
// focus moves and no sidebar click caused it.
let lastFocus = null;
computed(() => {
  const selected = (data.workspaces() ?? []).find((w) => w.selected);
  const tab = (selected?.tabs ?? []).find((t) => t.focused);
  const focus = (selected?.id ?? "") + "/" + (tab?.id ?? "");
  if (lastFocus !== null && focus !== lastFocus && Date.now() >= ignoreFocusUntil) {
    closeAllFolds(null);
  }
  lastFocus = focus;
  return focus;
});

const counts = computed(() => {
  const c = { working: 0, needs_input: 0, idle: 0, ended: 0 };
  const epoch = data.clock()?.epoch ?? 0;
  for (const w of data.workspaces() ?? []) {
    for (const r of agentRows(w, epoch)) if (c[r.agent.status] !== undefined) c[r.agent.status] += 1;
  }
  return c;
});

// Bring the session's terminal into view: select its tab (and its workspace
// and pane), scroll a canvas-layout workspace to it (a no-op otherwise), then
// flash the pane so it is easy to spot.
//
// surface.focus selects the workspace itself after recording this tab as the
// one to restore. A separate workspace.select first would schedule a restore
// of the previously selected tab, which can land after it and win.
function jump(row) {
  if (!row.surfaceId) {
    cmux("workspace.select", { workspace_id: row.wsId });
    return;
  }
  focusSurface(row.wsId, row.surfaceId);
}

function focusSurface(workspaceId, surfaceId) {
  const target = { workspace_id: workspaceId, surface_id: surfaceId };
  cmux("surface.focus", target);
  cmux("canvas.reveal", target);
  cmux("surface.trigger_flash", target);
  // Commands run in order, each after the previous finished: focusing again
  // re-selects the tab if a restore triggered by the first focus reverted it.
  cmux("surface.focus", target);
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

// Shows `build()` only while `cond()` holds (the runtime has no `if` view).
function when(cond, build) {
  return ForEach({ items: () => (cond() ? [{ id: "on" }] : []), key: (x) => x.id }, () => build());
}

function toggleButton(label, activeFn, onTapFn) {
  return Text(label)
    .font(11).weight("semibold")
    .paddingHorizontal(8).paddingVertical(3)
    .cornerRadius(6)
    .color(() => (activeFn() ? "primary" : "tertiary"))
    .background(() => (activeFn() ? "#7f7f7f3d" : null))
    .hoverBackground("#7f7f7f3d")
    .cursor("pointer")
    .onTap(closingFolds(onTapFn));
}

function badge(row) {
  const brand = () => brandOf(row().agent, row().meta);
  return ZStack([
    RoundedRectangle({ width: 22, height: 22, cornerRadius: 6 }).fill(() => brand().color),
    Text(() => brand().glyph).font(12).weight("bold").color("#FFFFFF"),
  ])
    .help(() => brand().name + " via " + agentName(row().agent))
    .fixedSize();
}

function statusPill(row) {
  const a = () => row().agent;
  return HStack({ spacing: 4 }, [
    when(() => a().status === "working", () =>
      Image("arrow.triangle.2.circlepath")
        .font(9).color("#0A84FF")
        .rotation(() => (data.clock()?.epoch ?? 0) * 180)),
    Text(() => statusOf(a()).label).font(10).weight("semibold").color(() => statusOf(a()).color),
  ])
    .paddingHorizontal(6).paddingVertical(2)
    .cornerRadius(5)
    .background(() => statusOf(a()).color + "24")
    .fixedSize()
    .layoutPriority(2);
}

function headerRow(entry) {
  return HStack({ spacing: 6 }, [
    Image("rectangle.stack").font(10).color("tertiary"),
    Text(() => entry().wsTitle || "Untitled workspace")
      .font(11).weight("semibold").lineLimit(1).truncation("tail")
      .color(() => (entry().wsSelected ? "primary" : "secondary")),
    Spacer(),
    ForEach(
      { items: () => entry().dots.map((c, i) => ({ id: i + c, color: c })), key: (d) => d.id },
      (d) => Circle({ size: 5 }).fill(() => d().color)
    ),
  ])
    .paddingHorizontal(10).paddingTop(8).paddingBottom(2)
    .frame({ maxWidth: "infinity" })
    .cursor("pointer")
    .onTap(closingFolds(() => cmux("workspace.select", { workspace_id: entry().wsId })));
}

function metaLine(row) {
  return Text(() => {
    const { agent, meta } = row();
    const bits = [];
    if (meta.m) bits.push(modelLabel(meta.m));
    if (meta.e) bits.push(effortLabel(meta.e) + " effort");
    const running = runningChildren(agent).length;
    if (running > 0) bits.push(running + (running === 1 ? " subagent" : " subagents"));
    bits.push(timeText(agent, data.clock()?.epoch ?? 0));
    return bits.filter((b) => b).join(" · ");
  }).font(10).monospaced().color("secondary").lineLimit(1).truncation("tail");
}

function todoSummary(row) {
  const todos = () => row().meta.td ?? [];
  return HStack({ spacing: 5 }, [
    Image("checklist").font(9).color("tertiary"),
    Text(() => {
      const list = todos();
      const done = list.filter((t) => t.st === "completed").length;
      const current = list.find((t) => t.st === "in_progress");
      return done + "/" + list.length + (current ? " · " + current.c : "");
    }).font(10).color("tertiary").lineLimit(1).truncation("tail"),
  ]);
}

function detailLine(icon, textFn) {
  return HStack({ spacing: 6 }, [
    Image(icon).font(9).color("tertiary").frame({ width: 12 }),
    Text(textFn).font(10).color("secondary").lineLimit(1).truncation("middle"),
    Spacer(),
  ]);
}

function details(row) {
  const a = () => row().agent;
  return VStack({ spacing: 3, alignment: "leading" }, [
    detailLine("rectangle.stack", () => "Workspace: " + (row().wsTitle || "Untitled")),
    when(() => !!a().directory, () => detailLine("folder", () => a().directory)),
    when(() => row().hidden > 0, () => detailLine("clock.arrow.circlepath", () =>
      row().hidden + (row().hidden === 1 ? " earlier session" : " earlier sessions") + " in this terminal")),
    detailLine("cpu", () => agentName(a()) + " · " + brandOf(a(), row().meta).name
      + (row().meta.p ? " (" + row().meta.p + ")" : "")),
    detailLine("arrow.triangle.branch", () => {
      const kids = a().children ?? [];
      const running = kids.filter((c) => c.running).length;
      return "Subagents: " + running + " running" + (kids.length > running ? ", " + (kids.length - running) + " finished" : "");
    }),
    ForEach(
      { items: () => runningChildren(a()), key: (c) => c.id },
      (c) => HStack({ spacing: 5 }, [
        Text("└").font(10).monospaced().color("tertiary"),
        Circle({ size: 5 }).fill("#0A84FF"),
        Text(() => c().label || "subagent").font(10).color("secondary").lineLimit(1).truncation("tail"),
        Spacer(),
        Text(() => fmtElapsed((data.clock()?.epoch ?? 0) - (c().startedEpoch ?? 0)))
          .font(9).monospaced().color("tertiary"),
      ]).paddingLeading(12)
    ),
    when(() => (row().meta.td ?? []).length > 0, () =>
      VStack({ spacing: 2, alignment: "leading" }, [
        Text("Todos").font(10).weight("semibold").color("secondary").paddingTop(3),
        ForEach(
          { items: () => (row().meta.td ?? []).map((t, i) => ({ ...t, id: i + ":" + t.c })), key: (t) => t.id },
          (t) => HStack({ spacing: 5 }, [
            Image(() => TODO_GLYPH[t().st] ?? "circle").font(9).color(() => TODO_COLOR[t().st] ?? "tertiary"),
            Text(() => t().c).font(10).lineLimit(1).truncation("tail")
              .color(() => (t().st === "completed" ? "tertiary" : "primary")),
            Spacer(),
          ])
        ),
      ])),
  ])
    .paddingLeading(30).paddingTop(2);
}

function agentRow(row) {
  const a = () => row().agent;
  const key = () => row().key;
  const body = VStack({ spacing: 3, alignment: "leading" }, [
    HStack({ spacing: 7 }, [
      badge(row),
      // The text column takes all the width the badge and status pill leave
      // (a Spacer here would split that width with it and truncate early).
      VStack({ spacing: 1, alignment: "leading" }, [
        Text(() => row().meta.s || a().title || agentName(a()))
          .font(12).weight("semibold").lineLimit(1).truncation("tail")
          .color(() => (a().status === "ended" ? "tertiary" : "primary")),
        metaLine(row),
      ])
        .frame({ maxWidth: "infinity" })
        .layoutPriority(1)
        .paddingTrailing(8),
      statusPill(row),
    ]),
    when(() => !!row().meta.t, () =>
      Text(() => "“" + row().meta.t + "”")
        .font(10).italic().color("tertiary").lineLimit(1).truncation("tail")
        .help(() => row().meta.t)
        .paddingLeading(29)),
    when(() => (row().meta.td ?? []).length > 0 && !isExpanded(key()), () =>
      todoSummary(row).paddingLeading(29)),
    when(() => isExpanded(key()), () => details(row)),
  ])
    .frame({ maxWidth: "infinity" })
    .cursor("pointer")
    .onTap(closingFolds(() => jump(row())));

  return HStack({ spacing: 4, alignment: "top" }, [
    body,
    Image(() => (isExpanded(key()) ? "chevron.up" : "chevron.down"))
      .font(9).color("tertiary")
      .padding(4).cornerRadius(5)
      .hoverBackground("#7f7f7f33")
      .help(() => (isExpanded(key()) ? "Show less" : "Show more"))
      .cursor("pointer")
      .onTap(closingFolds(() => toggleExpanded(key()))),
  ])
    .paddingHorizontal(8).paddingVertical(6)
    .cornerRadius(8)
    .background(() => (row().inView ? "#0A84FF1F" : a().status === "needs_input" ? "#FF9F0A14" : null))
    .borderColor(() => (row().inView ? "#0A84FF8C" : "#00000000"))
    .borderWidth(1)
    .help(() => (row().inView ? "This session's terminal is focused" : "Click to show this session's terminal"))
    .hoverBackground("#7f7f7f1f")
    .frame({ maxWidth: "infinity" })
    .contextMenu([
      Button("Jump to Terminal", () => jump(row())),
      Button(() => (isExpanded(key()) ? "Show Less" : "Show More"), () => toggleExpanded(key())),
      Divider(),
      Button("Copy Session ID", () => clipboard.write(a().id)),
    ]);
}

const sinceText = (at) => fmtElapsed((data.clock()?.epoch ?? 0) - (at ?? 0)) + " ago";

// Second-level rows sit under the session's text column (past the badge).
const ARTIFACT_INDENT = 37;
const NESTED_INDENT = 53;

// Colored text runs side by side (a Text has one color): [[text, color], ...];
// empty runs are left out.
function runs(listFn, size) {
  return HStack({ spacing: 5 }, [
    ForEach(
      { items: () => listFn().filter((r) => r[0]).map((r, i) => ({ id: i + ":" + r[1], r })),
        key: (r) => r.id },
      (r) => Text(() => r().r[0]).font(size).monospaced().color(() => r().r[1]).lineLimit(1)
    ),
  ]).fixedSize();
}

// "+12 −3" for a file (or a fold of files); zero counts are left out.
const lineRuns = (adds, dels) => [
  [adds > 0 ? "+" + adds : "", ADDED_COLOR],
  [dels > 0 ? "−" + dels : "", REMOVED_COLOR],
];
const sum = (items, field) => items.reduce((n, x) => n + (x[field] ?? 0), 0);

function groupTitle(g) {
  const n = g.items.length;
  if (g.type === "review") return n + " needs user review";
  const kind = artifactKind(g.type);
  return n + " " + (n === 1 ? kind.one : kind.many);
}

// Created / modified / deleted counts under a fold of changed files.
function fileCountRuns(items) {
  const count = (st) => items.filter((x) => x.st === st).length;
  const c = count("c"), m = count("m"), d = count("d");
  return [
    [c ? c + " created" : "", ADDED_COLOR],
    [m ? m + " modified" : "", "#FF9F0A"],
    [d ? d + " deleted" : "", REMOVED_COLOR],
  ];
}

// A fold: chevron, kind icon and title ("5 files", "2 needs user review").
// Files add their created/modified/deleted counts below and the total
// lines added and removed at the right; other folds show the newest item's
// action and age. Click to fold or unfold.
function artifactGroupRow(entry) {
  const g = () => entry();
  const open = () => isOpen(g().key, g().type);
  const isFiles = () => g().type === "file";
  return VStack({ spacing: 1, alignment: "leading" }, [
    HStack({ spacing: 6 }, [
      Image("chevron.right")
        .font(8).color("tertiary")
        .rotation(() => (open() ? 90 : 0))
        .frame({ width: 10 }),
      Image(() => artifactKind(g().type).icon)
        .font(10).color(() => (g().type === "review" ? "#FF9F0A" : "secondary"))
        .frame({ width: 14 }),
      Text(() => groupTitle(g()))
        .font(11).weight("medium").lineLimit(1).truncation("tail")
        .color(() => (g().type === "review" ? "#FF9F0A" : "primary"))
        .layoutPriority(1),
      Spacer(),
      when(isFiles, () => runs(() => lineRuns(sum(g().items, "ad"), sum(g().items, "de")), 10)),
      when(() => !isFiles(), () =>
        Text(() => {
          const newest = g().items[0];
          if (!newest) return "";
          return newest.t === "review" ? sinceText(newest.at) : newest.a + " · " + sinceText(newest.at);
        }).font(10).color("tertiary").lineLimit(1).truncation("tail")),
    ]),
    when(isFiles, () => runs(() => fileCountRuns(g().items), 10).paddingLeading(36)),
  ])
    .paddingLeading(ARTIFACT_INDENT - 16).paddingTrailing(10).paddingVertical(3)
    .cornerRadius(6)
    .hoverBackground("#7f7f7f1f")
    .frame({ maxWidth: "infinity" })
    .cursor("pointer")
    .help(() => (open() ? "Fold" : "Show") + " " + groupTitle(g()))
    .onTap(closingFolds(() => toggleFold(g().key, g().type), () => g().key));
}

// A file badge: the label in bold on its language or file-type color.
// `badge` returns [label, background, text color] (or null while unmounting).
function fileBadge(badge) {
  return ZStack([
    RoundedRectangle({ width: 26, height: 13, cornerRadius: 3.5 })
      .fill(() => (badge() ?? [])[1] ?? "#8E8E93"),
    Text(() => (badge() ?? [])[0] ?? "")
      .font(7.5).weight("heavy").monospaced()
      .color(() => (badge() ?? [])[2] ?? "#FFFFFF")
      .lineLimit(1),
  ])
    .help(() => ((badge() ?? [])[0] ?? "") + " file")
    .fixedSize();
}

const fileUrl = (p) => "file://" + encodeURI(p).replace(/#/g, "%23").replace(/\?/g, "%3F");

// Opens a file in cmux (Markdown and file preview tabs) beside the agent's
// terminal, the way `cmux open <path>` does.
function openFile(entryValue) {
  const params = { paths: [entryValue.item.p], focus: true };
  if (entryValue.wsId) params.workspace_id = entryValue.wsId;
  if (entryValue.agentSurface) params.surface_id = entryValue.agentSurface;
  cmux("file.open", params);
}

function artifactAction(x) {
  if (x.t === "review") return "in latest reply · " + sinceText(x.at);
  return x.a + " · " + sinceText(x.at);
}

// One artifact: icon or badge, title (page title or file name), the URL or
// folder (truncated to the row's width), and the last action with how long
// ago. Changed files add "+added −removed" lines at the right. A browser tab
// click shows the tab, a link click opens it, a file click opens it in cmux.
function artifactRow(entry) {
  const x = () => entry().item;
  const isTab = () => x().t === "browser";
  const isLink = () => x().t === "url";
  const isGone = () => x().st === "d";
  const isFile = () => x().t === "file" || x().t === "review";
  const open = () => {
    const item = x();
    if (item.t === "browser") focusSurface(item.ws, item.sf);
    else if (item.t === "url") openURL(item.u);
    else if (item.st !== "d") openFile(entry());
  };
  const badge = () => badgeOf(x());
  return HStack({ spacing: 6, alignment: "top" }, [
    // A colored language/file-type badge when the file is known, otherwise
    // the kind's symbol; both sit in the same 26pt slot so titles line up.
    ZStack([
      when(() => !!badge(), () => fileBadge(badge)),
      when(() => !badge(), () =>
        Image(() => artifactKind(x().t).icon)
          .font(10).color(() => (isTab() ? "#0A84FF" : "secondary"))),
    ]).frame({ width: 26 }).paddingTop(1),
    VStack({ spacing: 1, alignment: "leading" }, [
      HStack({ spacing: 6 }, [
        Text(() => artifactTitle(x()))
          .font(11).weight("medium").lineLimit(1).truncation("tail")
          .color(() => (isGone() ? "tertiary" : "primary"))
          .layoutPriority(1),
        Spacer(),
        when(() => x().t === "file", () => runs(() => lineRuns(x().ad, x().de), 10)),
      ]),
      Text(() => artifactSubtitle(x()))
        .font(10).monospaced().color("tertiary").lineLimit(1)
        .truncation(() => (isTab() || isLink() ? "tail" : "head")),
      Text(() => artifactAction(x()))
        .font(10).lineLimit(1).truncation("tail")
        .color(() => (isGone() ? REMOVED_COLOR : "secondary")),
    ])
      .frame({ maxWidth: "infinity" })
      .layoutPriority(1),
  ])
    .paddingLeading(() => (entry().nested ? NESTED_INDENT : ARTIFACT_INDENT))
    .paddingTrailing(10).paddingVertical(3)
    .cornerRadius(6)
    .hoverBackground("#7f7f7f1f")
    .frame({ maxWidth: "infinity" })
    .cursor(() => (isGone() ? "arrow" : "pointer"))
    .help(() => {
      const item = x();
      if (item.t === "browser") return (item.n ? item.n + "\n" : "") + item.u + "\nClick to show this tab";
      if (item.t === "url") return item.u + "\nClick to open";
      if (item.st === "d") return item.p + "\nDeleted by this session";
      return item.p + "\nClick to open in cmux";
    })
    .onTap(closingFolds(open, () => entry().groupKey))
    .contextMenu([
      Button(() => (isTab() ? "Show Tab" : isLink() ? "Open Link" : "Open in cmux"), open),
      Button(() => (isFile() ? "Open in Default App" : "Open in Default Browser"), () => {
        const item = x();
        if (item.t === "browser" || item.t === "url") openURL(item.u);
        else if (item.st !== "d") openURL(fileUrl(item.p));
      }),
      Button(() => (isTab() || isLink() ? "Copy URL" : "Copy Path"), () => {
        const item = x();
        clipboard.write(item.t === "browser" || item.t === "url" ? item.u : item.p);
      }),
    ]);
}

sidebar(() =>
  VStack({ spacing: 6, alignment: "leading" }, [
    HStack({ spacing: 6 }, [
      Text("Agents").font(14).weight("semibold"),
      Spacer(),
      Text(() => {
        const c = counts();
        const bits = [];
        if (c.needs_input) bits.push(c.needs_input + " waiting");
        if (c.working) bits.push(c.working + " working");
        if (c.idle) bits.push(c.idle + " idle");
        return bits.join(" · ");
      }).font(10).monospaced().color("tertiary"),
    ]).paddingHorizontal(10).paddingTop(4),

    HStack({ spacing: 4 }, [
      toggleButton("This workspace", () => !scopeAll(), () => setScopeAll(false)),
      toggleButton("All workspaces", () => scopeAll(), () => setScopeAll(true)),
      Spacer(),
      toggleButton("Done", () => showEnded(), () => setShowEnded(!showEnded())),
    ]).paddingHorizontal(6),

    Divider(),

    ForEach(
      { items: entries, key: (e) => e.key },
      (e) => {
        // A key's kind never changes (its prefix encodes it), so the row
        // template chosen when the key first appears stays right.
        const kind = e().kind;
        if (kind === "header") return headerRow(e);
        if (kind === "group") return artifactGroupRow(e);
        if (kind === "artifact") return artifactRow(e);
        return agentRow(e);
      }
    ),

    Text(() => (entries().length === 0
      ? (scopeAll()
        ? "No agent sessions. Agents started in cmux terminals show up here."
        : "No agents in this workspace. Switch to All workspaces to see the rest.")
      : ""))
      .font(11).color("tertiary").paddingHorizontal(10),
    Spacer(),
  ]).paddingHorizontal(4),
  { surface: "glass" }
);
