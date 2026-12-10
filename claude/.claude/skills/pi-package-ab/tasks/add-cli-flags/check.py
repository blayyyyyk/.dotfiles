import json
import subprocess
import sys
import tempfile
from pathlib import Path

ws = Path(sys.argv[1])
text = "The cat and the dog. A cat, a DOG, a bird! It's the end; it's fine. Elephant elephant."
tmp = Path(tempfile.mkdtemp()) / "in.txt"
tmp.write_text(text)


def run(*args):
    p = subprocess.run([sys.executable, "wordfreq.py", str(tmp), *args], cwd=ws, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit(f"wordfreq.py {' '.join(args)} failed: {p.stderr[-400:]}")
    return p.stdout


want_plain = "a 3\nthe 3\ncat 2\ndog 2\nelephant 2\nit's 2\n"
assert run("--top", "6") == want_plain, run("--top", "6")
got = run("--min-length", "4", "--top", "3")
assert got == "elephant 2\nit's 2\nbird 1\n", got
got = json.loads(run("--json", "--top", "2"))
assert got == [["a", 3], ["the", 3]], got
got = json.loads(run("--json", "--min-length", "5", "--top", "5"))
assert got == [["elephant", 2]], got
got = json.loads(run("--json", "--top", "1", "--min-length", "3"))
assert got == [["the", 3]], got
print("ok")
