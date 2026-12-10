from ledger import Ledger


class OutOfStock(Exception):
    pass


class Warehouse:
    stock = {}

    def __init__(self, name, ledger=Ledger()):
        self.name = name
        self.ledger = ledger

    def restock(self, sku, qty):
        self.stock[sku] = self.stock.get(sku, 0) + qty
        self.ledger.record("restock", sku, qty)

    def order(self, sku, qty):
        if self.stock.get(sku, 0) < qty:
            raise OutOfStock(sku)
        self.stock[sku] -= qty
        self.ledger.record("order", sku, qty)

    def history(self):
        return self.ledger.entries
