# shop

Tiny order pricing package. `shop.calc_total(items, discount_pct=0)` returns the
order total with tax, rounded half up to cents. `Cart.total()` and
`checkout.receipt()` both use `calc_total`.
