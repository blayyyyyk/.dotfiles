from shop.pricing import calc_total as _total


def receipt(cart, discount_pct=0):
    lines = [f"{i['qty']} x {i['name']} @ {i['price']}" for i in cart.items]
    lines.append(f"TOTAL {_total(cart.items, discount_pct)}")
    return "\n".join(lines)
