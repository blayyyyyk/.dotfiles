from decimal import ROUND_HALF_UP, Decimal

TAX_RATE = Decimal("0.08")


def calc_total(items, discount_pct=0):
    """Order total: sum of price * qty, minus discount_pct percent, plus tax.

    calc_total rounds half up to cents.
    """
    subtotal = sum(Decimal(str(i["price"])) * i["qty"] for i in items)
    discounted = subtotal * (Decimal(100) - Decimal(discount_pct)) / Decimal(100)
    total = discounted * (1 + TAX_RATE)
    return total.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
