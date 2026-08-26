import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/utils/phone_util.dart';

void main() {
  group('nationalFromStored', () {
    test('strips +63 E.164 for rejection prefill', () {
      expect(nationalFromStored('+639494976767'), '9494976767');
    });

    test('strips 63 without plus', () {
      expect(nationalFromStored('639494976767'), '9494976767');
    });

    test('keeps national digits as-is', () {
      expect(nationalFromStored('9494976767'), '9494976767');
    });

    test('handles empty', () {
      expect(nationalFromStored(null), '');
      expect(nationalFromStored(''), '');
    });
  });

  group('normalizePhilippinePhone', () {
    test('accepts national and E.164', () {
      expect(normalizePhilippinePhone('9494976767'), '+639494976767');
      expect(normalizePhilippinePhone('+639494976767'), '+639494976767');
    });
  });
}
