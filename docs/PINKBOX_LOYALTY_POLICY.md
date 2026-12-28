# PinkBox Loyalty — policy and launch gates

## Approved earning and redemption policy

- Earn **4 points per ₹100** of eligible merchandise value.
- 1 loyalty point = ₹0.25 (25 paise).
- 100 points = ₹25.
- 200 points = ₹50.
- 400 points = ₹100.
- Maximum redemption = 20% of the eligible order value.
- Earning and redemption use whole points only. All money calculations use integer paise.
- Earning is proportional: calculate `eligibleSubtotalPaise × 4 ÷ 10,000`, then round down to a whole point. Example: ₹99.99 earns 3 points; ₹299.99 earns 11 points.
- Example: ₹2,500 eligible merchandise value earns 100 points (₹25 redemption value).

The eligible earning/redemption base is the merchandise subtotal after coupon and other product discounts. Shipping charges and COD fees are excluded. Fractional point remainders are discarded.

## Safety and eligibility rules

- Never award or redeem points on `is_test = true` orders. Missing/unverified test flags are also ineligible.
- Award points only once per genuine order, after the order is delivered and its payment is confirmed as paid.
- ONLINE orders require a captured/paid payment state.
- COD orders require an explicit payment-collected confirmation reflected as `payment_status = 'paid'`. An order-status change to `delivered` alone is not proof of collection.
- Cancelled, returned, refunded, failed, unpaid, or unverifiable orders must not earn points. Reversals must be ledger entries, not silent balance edits.
- Use an immutable, company-scoped ledger with idempotency on the order + event type. Do not expose service-role access to browser clients.
- Checkout redemption must validate the signed-in account, company, current point balance, requested points, eligible subtotal, and the 20% cap inside the same database transaction that creates the order and debits points.

## Launch blockers

1. **COD collection flow is not recorded yet.** The current admin order-status RPC changes only `order_status`; it does not set `payment_status`. COD orders currently begin with `payment_status = 'pending'`. A delivered status is not sufficient evidence of collection.
2. **Account linking is required.** Current storefront checkout allows guest orders, and `website_orders` does not store an authenticated customer user ID. Redemption should be available only to an authenticated customer whose verified account is linked safely to the order.
3. **Ledger/idempotency and transaction integration are still required.** The pure policy helper is not a substitute for a database transaction. No balance or points ledger has been created.

## Current code scope

`lib/loyalty-policy.mjs` contains the pure paise-based earning and redemption calculators.
`tests/loyalty-policy.test.mjs` covers earning eligibility, COD payment confirmation, test/cancelled orders, proportional rate rounding, the 20% redemption cap, balance limits, and invalid inputs.

These helpers are policy foundations only. They are not wired to checkout or order automation, do not create balances or ledger rows, and do not activate loyalty on Production. Do not set a loyalty enable flag until the launch blockers above are resolved.
