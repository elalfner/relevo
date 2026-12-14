export function applyDiscount(total, code) {
  if (code.uses >= code.limit) return total;
  return Math.max(0, total - code.amount);
}
