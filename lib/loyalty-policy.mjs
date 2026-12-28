export const PINKBOX_LOYALTY_POLICY = Object.freeze({
  pointValuePaise: 25,
  pointsPerHundredRupees: 4,
  earningBlockPaise: 10_000,
  redemptionCapBasisPoints: 2_000,
  currency: 'INR',
});

/**
 * Estimate points from an eligible merchandise subtotal.
 * Earn 4 whole points for each complete ₹100 (10,000 paise).
 * Shipping and COD fees must not be included in eligibleSubtotalPaise.
 */
export function calculateLoyaltyEarning({
  eligibleSubtotalPaise = 0,
  isTestOrder,
  orderStatus = '',
  paymentMethod = '',
  paymentStatus = '',
} = {}) {
  const amount = Number(eligibleSubtotalPaise);
  const validAmount = Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
  const status = String(orderStatus || '').trim().toLowerCase();
  const method = String(paymentMethod || '').trim().toUpperCase();
  const paid = String(paymentStatus || '').trim().toLowerCase() === 'paid';

  let reason = null;
  if (isTestOrder !== false) reason = 'test_or_unverified_order';
  else if (!['COD', 'ONLINE'].includes(method)) reason = 'unsupported_payment_method';
  else if (status !== 'delivered') reason = 'order_not_delivered';
  else if (!paid) reason = 'payment_not_confirmed';
  else if (validAmount <= 0) reason = 'invalid_eligible_amount';

  const earnedPoints = reason
    ? 0
    : Number(
        (BigInt(validAmount) * BigInt(PINKBOX_LOYALTY_POLICY.pointsPerHundredRupees))
          / BigInt(PINKBOX_LOYALTY_POLICY.earningBlockPaise),
      );

  return Object.freeze({
    eligible: earnedPoints > 0,
    earnedPoints,
    eligibleSubtotalPaise: validAmount,
    reason,
    currency: PINKBOX_LOYALTY_POLICY.currency,
  });
}

/**
 * Calculate a redemption quote using integer paise only.
 *
 * eligibleSubtotalPaise must be the product/order amount that is eligible for
 * loyalty redemption after any other discounts. Pass shipping and COD fees
 * separately in the checkout; they must not be reduced by loyalty points.
 */
export function calculateLoyaltyRedemption({
  availablePoints = 0,
  requestedPoints = 0,
  eligibleSubtotalPaise = 0,
} = {}) {
  const safeInteger = (value) => {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : 0;
  };

  const balance = safeInteger(availablePoints);
  const requested = safeInteger(requestedPoints);
  const eligibleAmount = safeInteger(eligibleSubtotalPaise);

  const capPaise = Number(
    (BigInt(eligibleAmount) * BigInt(PINKBOX_LOYALTY_POLICY.redemptionCapBasisPoints)) / 10_000n,
  );
  const maxRedeemablePoints = Math.floor(
    capPaise / PINKBOX_LOYALTY_POLICY.pointValuePaise,
  );
  const pointsToRedeem = Math.min(balance, requested, maxRedeemablePoints);
  const discountPaise = pointsToRedeem * PINKBOX_LOYALTY_POLICY.pointValuePaise;

  return Object.freeze({
    availablePoints: balance,
    requestedPoints: requested,
    maxRedeemablePoints,
    pointsToRedeem,
    discountPaise,
    eligibleSubtotalPaise: eligibleAmount,
    maxDiscountPaise: capPaise,
    currency: PINKBOX_LOYALTY_POLICY.currency,
  });
}
