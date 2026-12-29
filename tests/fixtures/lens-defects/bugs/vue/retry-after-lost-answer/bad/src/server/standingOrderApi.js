export function createStandingOrderApi(orders = new Map(), handled = new Set()) {
  return {
    async save({ key, body }) {
      if (!handled.has(key)) {
        orders.set(body.userId, body.lines);
        handled.add(key);
      }
      return { ok: true };
    },
    read: (userId) => orders.get(userId) ?? [],
  };
}
