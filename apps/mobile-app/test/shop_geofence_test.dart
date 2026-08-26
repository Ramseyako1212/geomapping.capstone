import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/utils/shop_geofence.dart';

void main() {
  test('allows Bacolod and 3rd District LGU centers', () {
    expect(isOwnerShopLocationAllowed(10.6765, 122.9509), isTrue); // Bacolod
    expect(isOwnerShopLocationAllowed(10.737, 122.966), isTrue); // Talisay
    expect(isOwnerShopLocationAllowed(10.854, 122.968), isTrue); // Silay
    expect(isOwnerShopLocationAllowed(10.901, 123.078), isTrue); // Victorias
    expect(isOwnerShopLocationAllowed(10.8389, 122.9744), isTrue); // E.B. Magalona
    expect(isOwnerShopLocationAllowed(10.605, 123.041), isTrue); // Murcia
  });

  test('blocks locations outside the owner service area', () {
    expect(isOwnerShopLocationAllowed(10.7202, 122.5621), isFalse); // Iloilo
    expect(isOwnerShopLocationAllowed(14.5995, 120.9842), isFalse); // Manila
  });
}
