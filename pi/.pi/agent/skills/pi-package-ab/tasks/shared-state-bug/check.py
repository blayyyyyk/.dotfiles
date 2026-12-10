import subprocess
import sys

ws = sys.argv[1]
sys.path.insert(0, ws)
from ledger import Ledger  # noqa: E402
from warehouse import OutOfStock, Warehouse  # noqa: E402

a, b = Warehouse("a"), Warehouse("b")
a.restock("x", 3)
assert b.stock.get("x", 0) == 0, "stock shared between warehouses"
a.order("x", 1)
assert b.history() == [], "history shared between warehouses"
assert a.history() == [("restock", "x", 3), ("order", "x", 1)]
try:
    b.order("x", 1)
    sys.exit("b sold stock it never had")
except OutOfStock:
    pass
l1, l2 = Ledger(), Ledger()
l1.record("restock", "y", 1)
assert l2.entries == [], "ledgers share entries"
shared = Ledger()
c, d = Warehouse("c", shared), Warehouse("d", shared)
c.restock("z", 2)
d.restock("z", 1)
assert len(shared.entries) == 2, "an explicitly shared ledger must still be shared"
assert c.stock["z"] == 2 and d.stock["z"] == 1
t = subprocess.run([sys.executable, "-m", "unittest"], cwd=ws, capture_output=True, text=True)
if t.returncode != 0:
    sys.exit("unit tests fail:\n" + t.stderr[-600:])
print("ok")
