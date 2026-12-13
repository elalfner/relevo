import 'package:flutter/material.dart';

Future<List<String>> fetchOrders() async => const ['Order 1'];

class OrdersPage extends StatefulWidget {
  const OrdersPage({super.key});
  @override
  State<OrdersPage> createState() => _OrdersPageState();
}

class _OrdersPageState extends State<OrdersPage> {
  late final Future<List<String>> orders;

  @override
  void initState() {
    super.initState();
    orders = fetchOrders();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Orders')),
      body: FutureBuilder<List<String>>(
        future: orders,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return Center(
              child: Semantics(liveRegion: true, child: const Text('The orders could not be loaded. Go back and open this page again.')),
            );
          }
          final data = snapshot.data;
          if (data == null) {
            return const Center(child: CircularProgressIndicator(semanticsLabel: 'Loading orders'));
          }
          if (data.isEmpty) {
            return Center(
              child: Semantics(liveRegion: true, child: const Text('There are no orders yet.')),
            );
          }
          return ListView.builder(
            itemCount: data.length,
            itemBuilder: (context, index) => ListTile(title: Text(data[index])),
          );
        },
      ),
    );
  }
}
