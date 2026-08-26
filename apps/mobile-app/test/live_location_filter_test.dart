import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/utils/live_location_filter.dart';

void main() {
  group('LiveLocationFilter.distanceMeters', () {
    test('same point is ~0', () {
      expect(
        LiveLocationFilter.distanceMeters(
          lat1: 10.3,
          lng1: 123.9,
          lat2: 10.3,
          lng2: 123.9,
        ),
        closeTo(0, 0.01),
      );
    });

    test('~111m per 0.001° latitude', () {
      final d = LiveLocationFilter.distanceMeters(
        lat1: 10.0,
        lng1: 123.0,
        lat2: 10.001,
        lng2: 123.0,
      );
      expect(d, greaterThan(100));
      expect(d, lessThan(120));
    });
  });

  group('LiveLocationFilter.isJitterMove', () {
    test('tiny move inside accuracy circle is jitter', () {
      expect(
        LiveLocationFilter.isJitterMove(
          distanceMovedM: 3,
          newAccuracyM: 12,
          previousAccuracyM: 10,
          minMoveMeters: 4,
        ),
        isTrue,
      );
    });

    test('move beyond max(accuracy, floor) is real', () {
      expect(
        LiveLocationFilter.isJitterMove(
          distanceMovedM: 20,
          newAccuracyM: 8,
          previousAccuracyM: 8,
          minMoveMeters: 4,
        ),
        isFalse,
      );
    });

    test('respects minMoveMeters even with great accuracy', () {
      expect(
        LiveLocationFilter.isJitterMove(
          distanceMovedM: 2,
          newAccuracyM: 1,
          previousAccuracyM: 1,
          minMoveMeters: 4,
        ),
        isTrue,
      );
    });
  });

  group('LiveLocationFilter.smoothCoord', () {
    test('alpha 1 snaps to next', () {
      expect(LiveLocationFilter.smoothCoord(1, 2, 1), closeTo(2, 1e-9));
    });

    test('alpha 0.5 blends halfway', () {
      expect(LiveLocationFilter.smoothCoord(0, 10, 0.5), closeTo(5, 1e-9));
    });
  });
}
