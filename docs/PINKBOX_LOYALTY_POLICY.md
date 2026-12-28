# PinkBox Loyalty — policy and launch gates

## Approved redemption value

- 1 loyalty point = ₹0.25 (25 paise).
- 100 points = ₹25.
- 200 points = ₹50.
- 400 points = ₹100.
- Maximum redemption = 20% of the eligible order value.
- Redemption uses whole points only. All money calculations use integer paise.

The calculator accepts an `eligibleSubtotalPaise` value from the checkout layer. The recommended base is the merchandise subtotal after coupon/other product discounts; shipping and COD fees should remain outside the eligible amount so reward points do not discount delivery or collection costs. Confirm this interpretation before checkout integration.

## Safety and eligibility rules

- Never award or redeem points on `is_test = true` orders.
- Award points only once per genuine order, after the order is delivered and its payment is confirmed as paid.
- ONLINE orders require a captured/paid payment state.
- COD orders require an explicit payment-collected confirmation. An order-status change to `delivered` alone is not proof that cash was collected.
- Cancelled, returned, refunded, failed, or unverifiable orders must not earn points. Reversals must be ledger entries, not silent balance edits.
- Use an immutable, company-scoped ledger with idempotency on the order + event type. Do not expose service-role access to browser clients.
- Checkout redemption must validate the signed-in account, company, current point balance, requested points, eligible subtotal, and the 20% cap inside the same database transaction that creates the order and debits points.

## Launch blockers

1. **Earning rate is not approved yet.** The redemption value does not determine how many points a customer earns. Keep earning disabled until the owner confirms the earning formula.
2. **COD collection flow is not recorded yet.** The current admin order-status RPC changes only `order_status`; it does not set `payment_status`. COD orders currently begin with `payment_status = 'pending'`. A delivered status is not sufficient evidence of collection.
3. **Account linking is required.** Current storefront checkout allows guest orders, and `website_orders` does not store an authenticated customer user ID. Redemption should be available only to an authenticated customer whose verified account is linked safely to the order.

## Current code scope

`lib/loyalty-policy.mjs` contains the pure paise-based redemption calculator.
`tests/loyalty-policy.test.mjs` covers the conversion, 20% cap, balance limit, coupon-adjusted eligible base, rounding, and invalid inputs.

This module is a calculation foundation only. It is not wired to checkout, does not create balances or ledger rows, and does not activate loyalty on Production. Do not set a loyalty enable flag until the launch blockers above are resolved.
