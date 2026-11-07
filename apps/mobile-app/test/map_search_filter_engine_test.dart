import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/utils/map_search_filter_engine.dart';

void main() {
  // Test data points:
  // Talisay: (10.737, 122.966)
  // Bacolod: (10.6765, 122.9509)
  // Silay: (10.854, 122.968)
  // Victorias: (10.901, 123.078)

  const talisayCarWash = {
    'name': 'Talisay Sparkle Car Wash',
    'address': 'Zone 12, Highway, Talisay City',
    'lat': 10.737,
    'lng': 122.966,
    'category': 'carwash',
    'serviceNames': ['Basic Wash', 'Underwash', 'Car Detailing'],
    'isOpen': true,
  };

  const talisayPesoVendo = {
    'name': 'Talisay DIY Vendo Station',
    'address': 'Mabini St, Talisay City',
    'lat': 10.7372,
    'lng': 122.9665,
    'category': 'peso_vendo',
    'serviceNames': <String>[],
    'isOpen': true,
  };

  const talisayComfortRoom = {
    'name': 'Talisay Public Restroom',
    'address': 'Plaza, Talisay City',
    'lat': 10.7375,
    'lng': 122.967,
    'category': 'public_restroom',
    'serviceNames': <String>[],
    'isOpen': true,
  };

  const bacolodCarWash = {
    'name': 'Bacolod Prime Auto Wash',
    'address': 'Lacson St, Bacolod City',
    'lat': 10.6765,
    'lng': 122.9509,
    'category': 'carwash',
    'serviceNames': ['Basic Wash', 'Aqua Rush'],
    'isOpen': true,
  };

  const silayCarWash = {
    'name': 'Silay Express Carwash',
    'address': 'Rizal St, Silay City',
    'lat': 10.854,
    'lng': 122.968,
    'category': 'carwash',
    'serviceNames': ['Basic Wash'],
    'isOpen': true,
  };

  final allItems = [
    talisayCarWash,
    talisayPesoVendo,
    talisayComfortRoom,
    bacolodCarWash,
    silayCarWash,
  ];

  List<Map<String, dynamic>> filterItems({
    required String query,
    required String activeFilter,
    bool showCarWash = true,
    bool showPee = true,
    bool showVendo = true,
  }) {
    return allItems.where((item) {
      final category = item['category'] as String;
      final lat = item['lat'] as double;
      final lng = item['lng'] as double;
      final name = item['name'] as String;
      final address = item['address'] as String;
      final services = List<String>.from(item['serviceNames'] as List);
      final isOpen = item['isOpen'] as bool;

      final passesFilter = checkCategoryAndChipFilter(
        locationCategory: category,
        activeFilter: activeFilter,
        showCarWash: showCarWash,
        showPeeStations: showPee,
        showPisonet: showVendo,
        isOpen: isOpen,
        serviceNames: services,
      );
      if (!passesFilter) return false;

      return matchesLocationQuery(
        rawQuery: query,
        lat: lat,
        lng: lng,
        name: name,
        address: address,
        category: category,
        serviceNames: services,
      );
    }).toList();
  }

  test('Test 1: Search Talisay returns Talisay locations only', () {
    final results = filterItems(query: 'Talisay', activeFilter: 'All');
    expect(results.length, 3);
    for (final r in results) {
      expect(r['address'], contains('Talisay'));
    }
  });

  test('Test 2: Search talisay is case-insensitive', () {
    final lower = filterItems(query: 'talisay', activeFilter: 'All');
    final upper = filterItems(query: 'TALISAY', activeFilter: 'All');
    final proper = filterItems(query: 'Talisay', activeFilter: 'All');
    expect(lower.length, proper.length);
    expect(upper.length, proper.length);
  });

  test('Test 3: Search Tali matches Talisay by partial prefix', () {
    final results = filterItems(query: 'Tali', activeFilter: 'All');
    expect(results.length, 3);
    for (final r in results) {
      expect(r['address'], contains('Talisay'));
    }
  });

  test('Test 4: Search Talisay + Car Wash filter returns only Talisay car washes', () {
    final results = filterItems(query: 'Talisay', activeFilter: 'Car Wash');
    expect(results.length, 1);
    expect(results.first['name'], 'Talisay Sparkle Car Wash');
  });

  test('Test 5: Search Talisay + Peso Vendo filter returns only Talisay Peso Vendo', () {
    final results = filterItems(query: 'Talisay', activeFilter: 'Peso Vendo');
    expect(results.length, 1);
    expect(results.first['name'], 'Talisay DIY Vendo Station');
  });

  test('Test 6: Search Talisay + Comfort Room filter returns only Talisay Comfort Room', () {
    final results = filterItems(query: 'Talisay', activeFilter: 'Comfort Room');
    expect(results.length, 1);
    expect(results.first['name'], 'Talisay Public Restroom');
  });

  test('Test 7: Search Talisay + multiple categories (layer toggles)', () {
    // Carwash and Comfort Room enabled, Peso Vendo disabled
    final results = filterItems(
      query: 'Talisay',
      activeFilter: 'All',
      showCarWash: true,
      showPee: true,
      showVendo: false,
    );
    expect(results.length, 2);
    expect(results.map((r) => r['category']).toSet(), {'carwash', 'public_restroom'});
  });

  test('Test 8: Search Bacolod then Talisay replaces markers completely', () {
    final bacolod = filterItems(query: 'Bacolod', activeFilter: 'All');
    expect(bacolod.length, 1);
    expect(bacolod.first['name'], 'Bacolod Prime Auto Wash');

    final talisay = filterItems(query: 'Talisay', activeFilter: 'All');
    expect(talisay.length, 3);
    expect(talisay.any((r) => r['name'].toString().contains('Bacolod')), isFalse);
  });

  test('Test 9: Search Talisay then clear search restores all according to active filter', () {
    final talisay = filterItems(query: 'Talisay', activeFilter: 'Car Wash');
    expect(talisay.length, 1);

    // Clear search query
    final restored = filterItems(query: '', activeFilter: 'Car Wash');
    expect(restored.length, 3); // Talisay, Bacolod, Silay car washes
  });

  test('Test 10: Apply filter, then remove it', () {
    final withFilter = filterItems(query: '', activeFilter: 'Comfort Room');
    expect(withFilter.length, 1);

    final resetFilter = filterItems(query: '', activeFilter: 'All');
    expect(resetFilter.length, 5);
  });

  test('Empty search query with no matching location returns empty list', () {
    final results = filterItems(query: 'NonExistentCity', activeFilter: 'All');
    expect(results, isEmpty);
  });

  test('Test partial query "j" filters and matches across items with "j"', () {
    final matches = filterItems(query: 'j', activeFilter: 'All');
    // None of the mock items contain 'j', so it should return empty
    expect(matches, isEmpty);

    // If an item contains 'j' (like JDM Autospa or Jose), it matches
    final jdmMatch = matchesLocationQuery(
      rawQuery: 'j',
      lat: 10.6765,
      lng: 122.9509,
      name: "Don's JDM Autospa",
      address: "4th road, Burgos Ave, Bacolod",
      category: 'carwash',
    );
    expect(jdmMatch, isTrue);

    final nonMatch = matchesLocationQuery(
      rawQuery: 'j',
      lat: 10.6765,
      lng: 122.9509,
      name: "Bacolod Prime Auto Wash",
      address: "Lacson St, Bacolod City",
      category: 'carwash',
    );
    expect(nonMatch, isFalse);
  });

  test('Test 11: Filter by SUV Services matches shops with SUV services or catered vehicles', () {
    final suvShopPass = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'SUV Services',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Basic Wash', 'SUV Heavy-Duty Mud Wash'],
      cateredVehicles: ['Sedan', 'SUV'],
    );
    expect(suvShopPass, isTrue);

    final nonSuvPass = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'SUV Services',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Motorcycle Quick Clean'],
      cateredVehicles: ['Motorcycle'],
    );
    expect(nonSuvPass, isFalse);
  });

  test('Test 12: Filter by Underwash matches only shops with underwash service', () {
    final hasUnderwash = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'Underwash',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Basic Wash', 'Underwash', 'Wax'],
    );
    expect(hasUnderwash, isTrue);

    final noUnderwash = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'Underwash',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Quick Wash', 'Interior Vacuum'],
    );
    expect(noUnderwash, isFalse);
  });

  test('Test 13: Filter by Sedan matches shops with Sedan services or catered vehicles', () {
    final sedanShopPass = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'Sedan',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Sedan Daily Commute Express'],
      cateredVehicles: ['Sedan'],
    );
    expect(sedanShopPass, isTrue);

    final motoOnlyShop = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'Sedan',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Motorcycle Quick Clean'],
      cateredVehicles: ['Motorcycle'],
    );
    expect(motoOnlyShop, isFalse);
  });

  test('Test 14: Filter by Pickup matches shops with Pickup services or catered vehicles', () {
    final pickupShopPass = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'Pickup',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Pickup Truck Heavy Bed Rinse & High-Pressure Wash'],
      cateredVehicles: ['Pickup'],
    );
    expect(pickupShopPass, isTrue);
  });

  test('Test 15: Filter by Van matches shops with Van services or catered vehicles', () {
    final vanShopPass = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'Van',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Van 12-15 Seater Complete Interior Steam & Disinfection'],
      cateredVehicles: ['Van'],
    );
    expect(vanShopPass, isTrue);
  });

  test('Test 16: Filter by Motorcycle matches shops catering to motorcycles', () {
    final motoShopPass = checkCategoryAndChipFilter(
      locationCategory: 'carwash',
      activeFilter: 'Motorcycle',
      showCarWash: true,
      showPeeStations: true,
      showPisonet: true,
      serviceNames: ['Motorcycle Quick Rinse & Chain Lube'],
      cateredVehicles: ['Motorcycle'],
    );
    expect(motoShopPass, isTrue);
  });
}
