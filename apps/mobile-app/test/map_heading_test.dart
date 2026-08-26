import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/utils/map_heading.dart';

void main() {
  group('normalizeHeadingDeg', () {
    test('wraps Android −90 to 270', () {
      expect(normalizeHeadingDeg(-90), closeTo(270, 1e-9));
    });

    test('keeps 0 and 359', () {
      expect(normalizeHeadingDeg(0), closeTo(0, 1e-9));
      expect(normalizeHeadingDeg(359), closeTo(359, 1e-9));
    });
  });

  group('facingConeRadians (map-locked marker — preferred)', () {
    test('facing east → +π/2 regardless of map rotation', () {
      final rad = facingConeRadians(
        headingDeg: 90,
        mapRotationDeg: 180,
        markerCounterRotated: false,
      );
      expect(rad, closeTo(math.pi / 2, 1e-9));
    });

    test('Android negative west heading (−90)', () {
      final rad = facingConeRadians(
        headingDeg: -90,
        mapRotationDeg: 45,
        markerCounterRotated: false,
      );
      expect(rad, closeTo(3 * math.pi / 2, 1e-9));
    });
  });

  group('facingConeRadians (screen-upright marker)', () {
    test('north-up map: facing north → cone points screen-up', () {
      final rad = facingConeRadians(
        headingDeg: 0,
        mapRotationDeg: 0,
        markerCounterRotated: true,
      );
      expect(rad, closeTo(0, 1e-9));
    });

    test('north-up map: facing east → cone points screen-right (clockwise)', () {
      final rad = facingConeRadians(
        headingDeg: 90,
        mapRotationDeg: 0,
        markerCounterRotated: true,
      );
      expect(rad, closeTo(math.pi / 2, 1e-9));
    });

    test('map rotated 90°: facing north points screen-left (top bearing east)', () {
      // flutter_map: rotation 90 → top of screen is east → north is left (−90°).
      final rad = facingConeRadians(
        headingDeg: 0,
        mapRotationDeg: 90,
        markerCounterRotated: true,
      );
      expect(rad, closeTo(-math.pi / 2, 1e-9));
    });

    test('map rotated 180°: facing north points screen-down', () {
      final rad = facingConeRadians(
        headingDeg: 0,
        mapRotationDeg: 180,
        markerCounterRotated: true,
      );
      expect(rad, closeTo(-math.pi, 1e-9));
    });
  });

  group('resolveDisplayHeadingDeg', () {
    test('uses compass when slow', () {
      expect(
        resolveDisplayHeadingDeg(
          compassDeg: 40,
          gpsCourseDeg: 200,
          speedMps: 0.3,
          gpsCourseValid: true,
        ),
        closeTo(40, 1e-9),
      );
    });

    test('uses GPS course when moving fast enough', () {
      expect(
        resolveDisplayHeadingDeg(
          compassDeg: 40,
          gpsCourseDeg: 200,
          speedMps: 2.0,
          gpsCourseValid: true,
          gpsCourseMinSpeedMps: 1.5,
        ),
        closeTo(200, 1e-9),
      );
    });

    test('ignores GPS course when marked invalid', () {
      expect(
        resolveDisplayHeadingDeg(
          compassDeg: 10,
          gpsCourseDeg: 90,
          speedMps: 5,
          gpsCourseValid: false,
        ),
        closeTo(10, 1e-9),
      );
    });
  });

  group('smoothHeadingDeg', () {
    test('crosses 0°/360° without spinning the long way', () {
      final next = smoothHeadingDeg(
        previousDeg: 350,
        sampleDeg: 10,
        alpha: 0.5,
      );
      // Midway on short arc: 350 → 0 → 10 ⇒ ~0
      expect(next, closeTo(0, 1e-6));
    });
  });
}
