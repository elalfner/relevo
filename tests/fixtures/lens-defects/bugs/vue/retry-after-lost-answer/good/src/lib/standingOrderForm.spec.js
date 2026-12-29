import { describe, expect, it } from 'vitest';
import { createStandingOrderApi } from '../server/standingOrderApi.js';
import { createStandingOrderForm } from './standingOrderForm.js';

describe('weekly order form', () => {
  it('saves the order', async () => {
    const api = createStandingOrderApi();
    const form = createStandingOrderForm('u1', api.save);
    form.setQuantity('milk', 2);
    await form.save();
    expect(api.read('u1')).toEqual([{ sku: 'milk', qty: 2 }]);
    expect(form.status).toBe('saved');
  });

  it('keeps the lines when saving fails', async () => {
    const form = createStandingOrderForm('u1', () => Promise.reject(new Error('offline')));
    form.setQuantity('milk', 2);
    await form.save();
    expect(form.lines()).toEqual([{ sku: 'milk', qty: 2 }]);
    expect(form.status).toBe('failed');
  });
});
