import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:latlong2/latlong.dart';
import 'package:mobile_app_flutter/utils/map_geo.dart';
import 'package:mobile_app_flutter/utils/shop_geofence.dart';

void main() {
  group('Shop registration map and coordinate picker tests', () {
    test('Bacolod City coordinates are valid and inside allowed zone', () {
      const bacolodLat = 10.6765;
      const bacolodLng = 122.9509;

      expect(MapGeo.isValidCoord(bacolodLat, bacolodLng), isTrue);
      expect(isOwnerShopLocationAllowed(bacolodLat, bacolodLng), isTrue);
      expect(getOwnerShopZoneName(bacolodLat, bacolodLng), equals('Bacolod City'));
    });

    test('3rd District Silay City coordinates are inside allowed zone', () {
      const silayLat = 10.7984;
      const silayLng = 122.9774;

      expect(MapGeo.isValidCoord(silayLat, silayLng), isTrue);
      expect(isOwnerShopLocationAllowed(silayLat, silayLng), isTrue);
      expect(getOwnerShopZoneName(silayLat, silayLng), equals('Silay City'));
    });

    test('Coordinates outside Negros Occidental 3rd district are blocked', () {
      // Manila coordinates
      const manilaLat = 14.5995;
      const manilaLng = 120.9842;

      expect(MapGeo.isValidCoord(manilaLat, manilaLng), isTrue);
      expect(isOwnerShopLocationAllowed(manilaLat, manilaLng), isFalse);
      expect(getOwnerShopZoneName(manilaLat, manilaLng), isNull);
    });

    test('Coordinate formatting keeps 6 decimal places as required by GPS precision', () {
      const point = LatLng(10.67654321, 122.95098765);
      final latText = point.latitude.toStringAsFixed(6);
      final lngText = point.longitude.toStringAsFixed(6);

      expect(latText, equals('10.676543'));
      expect(lngText, equals('122.950988'));
      expect(double.parse(latText), closeTo(10.676543, 0.000001));
      expect(double.parse(lngText), closeTo(122.950988, 0.000001));
    });

    test('MapGeo sanitizes extreme or non-finite LatLng points without crashing', () {
      expect(MapGeo.isValidCoord(double.nan, 122.95), isFalse);
      expect(MapGeo.isValidCoord(10.67, double.infinity), isFalse);
      expect(MapGeo.isValidCoord(95.0, 122.95), isFalse); // Lat > 90

      final sanitized = MapGeo.sanitizeLatLng(const LatLng(88.0, 122.95));
      expect(sanitized, isNotNull);
      expect(sanitized!.latitude, lessThanOrEqualTo(85.0)); // Web Mercator clamp
    });
  });
}
