import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLoyaltyRedemption,
  PINKBOX_LOYALTY_POLICY,
} from '../lib/loyalty-policy.mjs';

test('one point is worth exactly ₹0.25', () => {
  assert.equal(PINKBOX_LOYALTY_POLICY.pointValuePaise, 25);
  assert.equal(PINKBOX_LOYALTY_POLICY.pointValuePaise / 100, 0.25);
});

test('caps redemption at 20% of eligible order value', () => {
  const quote = calculateLoyaltyRedemption({
    availablePoints: 1_000,
    requestedPoints: 1_000,
    eligibleSubtotalPaise: 100_000,
  });

  assert.equal(quote.maxDiscountPaise, 20_000);
  assert.equal(quote.maxRedeemablePoints, 800);
  assert.equal(quote.pointsToRedeem, 800);
  assert.equal(quote.discountPaise, 20_000);
});

test('never redeems more points than the customer balance', () => {
  const quote = calculateLoyaltyRedemption({
    availablePoints: 500,
    requestedPoints: 900,
    eligibleSubtotalPaise: 100_000,
  });

  assert.equal(quote.pointsToRedeem, 500);
  assert.equal(quote.discountPaise, 12_500);
});

test('respects an already-discounted eligible subtotal', () => {
  const quote = calculateLoyaltyRedemption({
    availablePoints: 1_000,
    requestedPoints: 1_000,
    eligibleSubtotalPaise: 70_000,
  });

  assert.equal(quote.maxDiscountPaise, 14_000);
  assert.equal(quote.maxRedeemablePoints, 560);
  assert.equal(quote.discountPaise, 14_000);
});

test('rounds the 20% cap down to whole redeemable points', () => {
  const quote = calculateLoyaltyRedemption({
    availablePoints: 100,
    requestedPoints: 100,
    eligibleSubtotalPaise: 499,
  });

  assert.equal(quote.maxDiscountPaise, 99);
  assert.equal(quote.maxRedeemablePoints, 3);
  assert.equal(quote.discountPaise, 75);
});

test('invalid, fractional, negative and unsafe inputs cannot inflate a discount', () => {
  const quote = calculateLoyaltyRedemption({
    availablePoints: 10_000.5,
    requestedPoints: -100,
    eligibleSubtotalPaise: Number.MAX_SAFE_INTEGER + 1,
  });

  assert.equal(quote.availablePoints, 0);
  assert.equal(quote.requestedPoints, 0);
  assert.equal(quote.eligibleSubtotalPaise, 0);
  assert.equal(quote.pointsToRedeem, 0);
  assert.equal(quote.discountPaise, 0);
});
