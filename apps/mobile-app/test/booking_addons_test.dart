import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile_app_flutter/screens/customer/booking_form_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  testWidgets('vehicle shows and clears only linked add-ons on a narrow screen',
      (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    SharedPreferences.setMockInitialValues({});
    await http.runWithClient(() async {
      await tester.pumpWidget(const MaterialApp(
        home: BookingFormScreen(
          shopId: 'test-shop',
          shopName: 'Test Wash',
          preselectedServiceId: 'basic',
          services: [
            {'service_id': 'basic', 'service_name': 'Basic Wash', 'price': 200},
            {
              'service_id': 'premium',
              'service_name': 'Premium Wash',
              'price': 400
            },
            {
              'service_id': 'wax',
              'service_name': 'Waxing',
              'service_kind': 'addon',
              'compatible_service_ids': ['basic'],
              'price': 75,
              'estimated_duration_minutes': 15,
            },
            {
              'service_id': 'polish',
              'service_name': 'Polishing',
              'service_kind': 'addon',
              'compatible_service_ids': ['premium'],
            },
          ],
        ),
      ));
      await tester.pump(const Duration(seconds: 16));
      await tester.pump();
      if (find.widgetWithText(CheckboxListTile, 'Waxing').evaluate().isEmpty) {
        await tester.tap(find.text('Add Car'));
        await tester.pump();
      }

      final waxing = find.widgetWithText(CheckboxListTile, 'Waxing');
      await tester.ensureVisible(waxing);
      expect(find.text('Optional add-ons'), findsOneWidget);
      expect(find.widgetWithText(CheckboxListTile, 'Polishing'), findsNothing);
      expect(tester.widget<CheckboxListTile>(waxing).value, isFalse);

      await tester.tap(waxing);
      await tester.pump();
      expect(tester.widget<CheckboxListTile>(waxing).value, isTrue);

      final clear = find.text('Clear');
      await tester.ensureVisible(clear);
      await tester.tap(clear);
      await tester.pump();
      expect(find.text('Optional add-ons'), findsNothing);
    },
        () => MockClient((request) async => http.Response(
              request.url.path.endsWith('/customers/vehicles')
                  ? '{"vehicles":[]}'
                  : '{}',
              request.url.path.endsWith('/customers/vehicles') ? 200 : 404,
            )));
  });
}
