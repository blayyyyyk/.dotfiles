import json
import subprocess
import sys
import tempfile
from pathlib import Path

ws = Path(sys.argv[1])
if not (ws / "summarize.py").exists():
    sys.exit("no summarize.py")
hidden = """order_id,customer,amount,status
10,"Wu, Chien-Shiung","$1,250.50",paid
11,Noether,99.99,Refunded
12,  Noether  ,0.01,paid
13,"Wu, Chien-Shiung",49.50,shipped
14,Curie,1300.00,paid
15,Banach,1300,paid
16,Curie,$0.10,REFUNDED
"""
tmp = Path(tempfile.mkdtemp())
(tmp / "in.csv").write_text(hidden)
p = subprocess.run([sys.executable, "summarize.py", str(tmp / "in.csv"), str(tmp / "out.json")],
                   cwd=ws, capture_output=True, text=True, timeout=60)
if p.returncode != 0:
    sys.exit(f"summarize.py failed: {p.stderr[-500:]}")
got = json.loads((tmp / "out.json").read_text())
want = [
    {"customer": "Banach", "orders": 1, "total": 1300.0},
    {"customer": "Curie", "orders": 1, "total": 1300.0},
    {"customer": "Wu, Chien-Shiung", "orders": 2, "total": 1300.0},
    {"customer": "Noether", "orders": 1, "total": 0.01},
]
if got != want:
    sys.exit(f"got {got}")
print("ok")
