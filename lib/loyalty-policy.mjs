export const PINKBOX_LOYALTY_POLICY = Object.freeze({
  pointValuePaise: 25,
  redemptionCapBasisPoints: 2_000,
  currency: 'INR',
});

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
