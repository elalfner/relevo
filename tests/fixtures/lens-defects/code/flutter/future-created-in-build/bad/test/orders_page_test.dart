import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:app/orders_page.dart';

void main() {
  testWidgets('the orders page shows the orders after they load', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: OrdersPage()));
    await tester.pumpAndSettle();
    expect(find.text('Order 1'), findsOneWidget);
  });
}
