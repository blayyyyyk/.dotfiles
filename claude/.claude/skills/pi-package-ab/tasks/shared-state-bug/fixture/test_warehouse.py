import unittest

from warehouse import OutOfStock, Warehouse


class WarehouseTest(unittest.TestCase):
    def test_restock_and_order(self):
        w = Warehouse("north")
        w.restock("apple", 5)
        w.order("apple", 2)
        self.assertEqual(w.stock["apple"], 3)
        self.assertEqual(w.history(), [("restock", "apple", 5), ("order", "apple", 2)])

    def test_out_of_stock(self):
        w = Warehouse("south")
        with self.assertRaises(OutOfStock):
            w.order("pear", 1)


if __name__ == "__main__":
    unittest.main()
