import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/utils/shop_open_status.dart';

void main() {
  final hours = [
    {
      'day_of_week': 2, // Tuesday
      'is_closed': false,
      'opening_time': '08:00',
      'closing_time': '18:00',
    },
  ];

  test('is open during Tuesday hours', () {
    // 2026-08-25 is Tuesday; 10:00 Manila = 02:00 UTC
    final now = DateTime.utc(2026, 8, 25, 2, 0);
    expect(ShopOpenStatus.isOpen(hours, now: now), isTrue);
  });

  test('is closed outside Tuesday hours', () {
    final now = DateTime.utc(2026, 8, 25, 12, 0); // 20:00 Manila
    expect(ShopOpenStatus.isOpen(hours, now: now), isFalse);
  });

  test('is closed when day marked closed', () {
    final closed = [
      {
        'day_of_week': 2,
        'is_closed': true,
        'opening_time': '08:00',
        'closing_time': '18:00',
      },
    ];
    final now = DateTime.utc(2026, 8, 25, 2, 0);
    expect(ShopOpenStatus.isOpen(closed, now: now), isFalse);
  });
}
