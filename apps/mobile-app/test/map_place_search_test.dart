import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/utils/map_place_search.dart';

void main() {
  test('pee station phrases match restrooms only', () {
    for (final query in ['pee', 'pee station', 'restroom', 'CR', 'comfort room']) {
      expect(MapPlaceSearch.matchesPeeStation(query), isTrue, reason: query);
      expect(MapPlaceSearch.matchesPesoVendo(query), isFalse, reason: query);
    }
  });

  test('peso vendo phrases match vendo only', () {
    for (final query in ['peso', 'vendo', 'peso vendo', 'pisonet']) {
      expect(MapPlaceSearch.matchesPesoVendo(query), isTrue, reason: query);
      expect(MapPlaceSearch.matchesPeeStation(query), isFalse, reason: query);
    }
  });

  test('short or unrelated text does not match a whole category', () {
    expect(MapPlaceSearch.matchesPeeStation('pe'), isFalse);
    expect(MapPlaceSearch.matchesPesoVendo('pe'), isFalse);
    expect(MapPlaceSearch.matchesPeeStation('car wash'), isFalse);
    expect(MapPlaceSearch.matchesPesoVendo('jimber'), isFalse);
  });
}
