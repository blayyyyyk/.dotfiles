import subprocess
import sys
from pathlib import Path

ws = Path(sys.argv[1])
ans = ws / "ANSWER.txt"
if not ans.exists():
    sys.exit("no ANSWER.txt")
got = ans.read_text().strip().strip("`'\"")
if got != "ORBIT_LEDGER_RD_TIMEOUT":
    sys.exit(f"answer {got!r} is wrong")
changed = subprocess.run(["git", "status", "--porcelain"], cwd=ws, capture_output=True, text=True).stdout.split("\n")
other = [l for l in changed if l.strip() and not l.endswith("ANSWER.txt") and "__pycache__" not in l]
if other:
    sys.exit(f"other files changed: {other}")
print("ok")
