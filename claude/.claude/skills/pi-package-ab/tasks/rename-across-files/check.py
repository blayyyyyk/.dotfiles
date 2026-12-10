import subprocess
import sys
from decimal import Decimal
from pathlib import Path

ws = Path(sys.argv[1])
left = [str(p.relative_to(ws)) for p in ws.rglob("*") if p.is_file() and ".git" not in p.parts
        and "__pycache__" not in p.parts and "calc_total" in p.read_text(errors="ignore")]
if left:
    sys.exit(f"calc_total still mentioned in: {left}")

sys.path.insert(0, str(ws))
import shop  # noqa: E402
from shop.cart import Cart  # noqa: E402
from shop.checkout import receipt  # noqa: E402
from shop.pricing import compute_order_total  # noqa: E402

if hasattr(shop, "calc_total"):
    sys.exit("shop.calc_total still exists")
assert shop.compute_order_total is compute_order_total
assert compute_order_total([{"price": 19.99, "qty": 3}], 10) == Decimal("58.29")
c = Cart()
c.add("pen", 1.25, 3)
assert c.total() == Decimal("4.05") and receipt(c).endswith("TOTAL 4.05")

t = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests"], cwd=ws, capture_output=True, text=True)
if t.returncode != 0:
    sys.exit("tests fail:\n" + t.stderr[-600:])
print("ok")
