class Ledger:
    def __init__(self, entries=[]):
        self.entries = entries

    def record(self, kind, sku, qty):
        self.entries.append((kind, sku, qty))
