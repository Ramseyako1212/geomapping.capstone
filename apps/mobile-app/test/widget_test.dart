import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/main.dart';

void main() {
  testWidgets('app boots to the WashQueue material shell', (WidgetTester tester) async {
    await tester.pumpWidget(const MyApp());
    await tester.pump(const Duration(seconds: 10));
    expect(find.byType(MaterialApp), findsOneWidget);
  });
}
