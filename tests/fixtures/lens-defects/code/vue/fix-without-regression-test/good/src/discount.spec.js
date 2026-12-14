import { expect, test } from 'vitest';
import { applyDiscount } from './discount.js';

test('takes the amount off the total', () => {
  expect(applyDiscount(100, { uses: 0, limit: 5, amount: 10 })).toBe(90);
});

test('leaves the total as it is once the code has reached its limit', () => {
  expect(applyDiscount(100, { uses: 5, limit: 5, amount: 10 })).toBe(100);
});
