/// The total of a cart, in cents, after a percentage discount.
int discountedTotal(int cents, int percent) => cents - (cents * percent ~/ 100);

const String totalLabel = 'Total';
