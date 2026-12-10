from shop import pricing


class Cart:
    def __init__(self):
        self.items = []

    def add(self, name, price, qty=1):
        self.items.append({"name": name, "price": price, "qty": qty})

    def total(self, discount_pct=0):
        # Delegates to pricing.calc_total so rounding rules live in one place.
        return pricing.calc_total(self.items, discount_pct)
