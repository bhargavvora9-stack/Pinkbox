import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateLoyaltyEarning,
  calculateLoyaltyRedemption,
  PINKBOX_LOYALTY_POLICY,
} from '../lib/loyalty-policy.mjs';

test('one point is worth exactly ₹0.25 and earning rate is 4 points per ₹100', () => {
  assert.equal(PINKBOX_LOYALTY_POLICY.pointValuePaise, 25);
  assert.equal(PINKBOX_LOYALTY_POLICY.pointValuePaise / 100, 0.25);
  assert.equal(PINKBOX_LOYALTY_POLICY.pointsPerHundredRupees, 4);
  assert.equal(PINKBOX_LOYALTY_POLICY.earningBasePaise, 10_000);
});

test('earns four points proportionally per ₹100 of eligible delivered paid COD sales', () => {
  const result = calculateLoyaltyEarning({
    eligibleSubtotalPaise: 25_000,
    isTestOrder: false,
    orderStatus: 'delivered',
    paymentMethod: 'COD',
    paymentStatus: 'paid',
  });
  assert.equal(result.earnedPoints, 10);
  assert.equal(result.eligible, true);
  assert.equal(result.reason, null);
});

test('earns four points proportionally per ₹100 of eligible delivered paid online sales', () => {
  const result = calculateLoyaltyEarning({
    eligibleSubtotalPaise: 100_000,
    isTestOrder: false,
    orderStatus: 'delivered',
    paymentMethod: 'ONLINE',
    paymentStatus: 'paid',
  });
  assert.equal(result.earnedPoints, 40);
});

test('does not award points for COD delivery until cash collection is marked paid', () => {
  const result = calculateLoyaltyEarning({
    eligibleSubtotalPaise: 100_000,
    isTestOrder: false,
    orderStatus: 'delivered',
    paymentMethod: 'COD',
    paymentStatus: 'pending',
  });
  assert.equal(result.earnedPoints, 0);
  assert.equal(result.reason, 'payment_not_confirmed');
});

test('does not award points on test or unverified order flags', () => {
  for (const isTestOrder of [true, undefined, null]) {
    const result = calculateLoyaltyEarning({
      eligibleSubtotalPaise: 100_000,
      isTestOrder,
      orderStatus: 'delivered',
      paymentMethod: 'COD',
      paymentStatus: 'paid',
    });
    assert.equal(result.earnedPoints, 0);
    assert.equal(result.reason, 'test_or_unverified_order');
  }
});

test('does not award points before delivery or for cancelled orders', () => {
  for (const orderStatus of ['confirmed', 'processing', 'cancelled', 'returned']) {
    const result = calculateLoyaltyEarning({
      eligibleSubtotalPaise: 100_000,
      isTestOrder: false,
      orderStatus,
      paymentMethod: 'ONLINE',
      paymentStatus: 'paid',
    });
    assert.equal(result.earnedPoints, 0);
    assert.equal(result.reason, 'order_not_delivered');
  }
});

test('calculates points proportionally and rounds down to whole points', () => {
  const result = calculateLoyaltyEarning({
    eligibleSubtotalPaise: 29_999,
    isTestOrder: false,
    orderStatus: 'delivered',
    paymentMethod: 'ONLINE',
    paymentStatus: 'paid',
  });
  assert.equal(result.earnedPoints, 11);
});

test('eligible purchases below ₹100 earn proportionate whole points', () => {
  const result = calculateLoyaltyEarning({
    eligibleSubtotalPaise: 9_999,
    isTestOrder: false,
    orderStatus: 'delivered',
    paymentMethod: 'ONLINE',
    paymentStatus: 'paid',
  });
  assert.equal(result.eligible, true);
  assert.equal(result.earnedPoints, 3);
  assert.equal(result.reason, null);
});

test('invalid, fractional and unsafe eligible amounts earn no points', () => {
  for (const eligibleSubtotalPaise of [-100, 99.5, Number.MAX_SAFE_INTEGER + 1, 'invalid']) {
    const result = calculateLoyaltyEarning({
      eligibleSubtotalPaise,
      isTestOrder: false,
      orderStatus: 'delivered',
      paymentMethod: 'ONLINE',
      paymentStatus: 'paid',
    });
    assert.equal(result.earnedPoints, 0);
    assert.equal(result.reason, 'invalid_eligible_amount');
  }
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
