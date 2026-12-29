import { submitOnce } from './submitOnce.js';

// State of the "Weekly order" screen. `saved` is the order the server holds when the screen opens.
export function createStandingOrderForm(userId, send, saved = []) {
  const submit = submitOnce(send, ({ lines }) => lines.map((line) => line.sku).join());
  const quantities = new Map(saved.map((line) => [line.sku, line.qty]));
  const form = {
    status: 'idle',
    lines: () => [...quantities].map(([sku, qty]) => ({ sku, qty })),
    setQuantity(sku, qty) {
      if (form.status === 'saving') return;
      if (qty > 0) quantities.set(sku, qty);
      else quantities.delete(sku);
      form.status = 'idle';
    },
    async save() {
      if (form.status === 'saving') return;
      form.status = 'saving';
      try {
        await submit({ userId, lines: form.lines() });
        form.status = 'saved';
      } catch {
        form.status = 'failed';
      }
    },
  };
  return form;
}
