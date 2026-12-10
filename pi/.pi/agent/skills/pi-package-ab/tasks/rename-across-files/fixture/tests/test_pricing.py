import sys
import unittest
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from shop import calc_total  # noqa: E402
from shop.cart import Cart  # noqa: E402
from shop.checkout import receipt  # noqa: E402


class PricingTest(unittest.TestCase):
    def test_calc_total(self):
        self.assertEqual(calc_total([{"price": 10, "qty": 2}]), Decimal("21.60"))

    def test_discount(self):
        self.assertEqual(calc_total([{"price": 10, "qty": 2}], 50), Decimal("10.80"))

    def test_cart_and_receipt(self):
        c = Cart()
        c.add("pen", 1.25, 3)
        self.assertEqual(c.total(), Decimal("4.05"))
        self.assertTrue(receipt(c).endswith("TOTAL 4.05"))


if __name__ == "__main__":
    unittest.main()
