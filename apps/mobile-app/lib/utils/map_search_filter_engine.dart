import 'package:latlong2/latlong.dart';
import 'map_geo.dart';
import 'map_place_search.dart';
import 'shop_geofence.dart';

/// Normalized city/municipality resolver from coordinates and address.
String resolveLocationCity(double lat, double lng, String address) {
  final zone = getOwnerShopZoneName(lat, lng);
  if (zone != null && zone.isNotEmpty) return zone;
  final matched = matchThirdDistrictPlace(address);
  if (matched != null && matched.isNotEmpty) return matched;
  final addrLower = address.toLowerCase();
  for (final place in kThirdDistrictPlaces) {
    final clean = place.toLowerCase().replaceAll(' city', '').trim();
    if (clean.isNotEmpty && addrLower.contains(clean)) return place;
  }
  return '';
}

/// Normalizes a city name for consistent comparison.
String normalizeCityKey(String raw) {
  var s = raw.trim().toLowerCase().replaceAll(' city', '').trim();
  if (s.contains('magalona') || s.contains('enrique b')) {
    return 'magalona';
  }
  return s;
}

/// Detects if the user's search query targets a specific city/municipality.
String? detectQueriedCity(String rawQuery) {
  final raw = rawQuery.trim().toLowerCase();
  if (raw.isEmpty) return null;
  final terms = raw.split(RegExp(r'\s+')).where((t) => t.isNotEmpty).toList();

  for (final place in kThirdDistrictPlaces) {
    final clean = normalizeCityKey(place);
    if (clean.isNotEmpty &&
        (raw == clean ||
            terms.contains(clean) ||
            (clean.length >= 4 && clean.startsWith(raw)))) {
      return clean;
    }
  }

  if (raw.startsWith('tali') || terms.any((t) => t.startsWith('tali'))) return 'talisay';
  if (raw.startsWith('baco') || terms.any((t) => t.startsWith('baco'))) return 'bacolod';
  if (raw.startsWith('sila') || terms.any((t) => t.startsWith('sila'))) return 'silay';
  if (raw.startsWith('vict') || terms.any((t) => t.startsWith('vict'))) return 'victorias';
  if (raw.startsWith('murc') || terms.any((t) => t.startsWith('murc'))) return 'murcia';
  if (raw.contains('magalona') || terms.any((t) => t.contains('magalona'))) return 'magalona';

  return null;
}

/// Checks whether a location's geographic position or address belongs to the queried city.
bool locationBelongsToCity({
  required String queriedCity,
  required double lat,
  required double lng,
  required String address,
}) {
  final resolved = normalizeCityKey(resolveLocationCity(lat, lng, address));
  if (resolved.contains(queriedCity) || queriedCity.contains(resolved)) {
    return true;
  }
  final lowerAddr = address.toLowerCase();
  if (lowerAddr.contains(queriedCity)) {
    return true;
  }
  return false;
}

/// Core search query matching function for any location.
bool matchesLocationQuery({
  required String rawQuery,
  required double lat,
  required double lng,
  required String name,
  required String address,
  String extraText = '',
  required String category, // 'carwash', 'public_restroom', 'peso_vendo'
  List<String> serviceNames = const [],
}) {
  final raw = rawQuery.trim().toLowerCase();
  if (raw.isEmpty) return true;

  final terms = raw.split(RegExp(r'\s+')).where((t) => t.isNotEmpty).toList();
  if (terms.isEmpty) return true;

  // 1. City constraint
  final queriedCity = detectQueriedCity(raw);
  if (queriedCity != null) {
    final belongs = locationBelongsToCity(
      queriedCity: queriedCity,
      lat: lat,
      lng: lng,
      address: address,
    );
    if (!belongs) return false;
  }

  // 2. Category aliases
  final List<String> categoryKeywords = [];
  if (category == 'carwash') {
    categoryKeywords.addAll(['car wash', 'carwash', 'auto detailing', 'car care', 'wash']);
  } else if (category == 'public_restroom') {
    categoryKeywords.addAll(MapPlaceSearch.peeStationAliases);
  } else if (category == 'peso_vendo') {
    categoryKeywords.addAll(MapPlaceSearch.pesoVendoAliases);
  }

  final resolvedCity = resolveLocationCity(lat, lng, address);
  final allText = [
    name,
    address,
    resolvedCity,
    extraText,
    ...serviceNames,
    ...categoryKeywords,
  ].join(' ').toLowerCase();

  // 3. Every search term must match something in the location
  for (final t in terms) {
    if (queriedCity != null && queriedCity.contains(t)) {
      continue;
    }

    if (category == 'public_restroom' &&
        (t == 'pee' || t == 'cr' || t == 'restroom' || t == 'toilet' || t == 'comfort')) {
      continue;
    }
    if (category == 'peso_vendo' &&
        (t == 'peso' || t == 'vendo' || t == 'pisonet' || t == 'coin' || t == 'diy')) {
      continue;
    }
    if (category == 'carwash' &&
        (t == 'car' || t == 'wash' || t == 'carwash' || t == 'auto')) {
      continue;
    }

    // Partial match across name, address, city, services, notes, and category keywords
    if (!allText.contains(t)) return false;
  }

  return true;
}

/// Calculate ranking score for search suggestion ordering.
int scoreLocationMatch({
  required String rawQuery,
  required double lat,
  required double lng,
  required String name,
  required String address,
  List<String> serviceNames = const [],
  bool isOpen = false,
  bool isCategoryMatch = false,
}) {
  final raw = rawQuery.trim().toLowerCase();
  if (raw.isEmpty) return 0;

  int score = 0;
  final lowerName = name.toLowerCase();
  final lowerAddr = address.toLowerCase();
  final city = resolveLocationCity(lat, lng, address).toLowerCase();

  if (lowerName == raw) {
    score += 150;
  } else if (lowerName.startsWith(raw)) {
    score += 100;
  } else if (lowerName.contains(raw)) {
    score += 60;
  }

  if (city.isNotEmpty) {
    if (city == raw || city.startsWith(raw)) {
      score += 80;
    } else if (city.contains(raw)) {
      score += 50;
    }
  }

  if (lowerAddr.contains(raw)) {
    score += 40;
  }

  for (final s in serviceNames) {
    final lowerS = s.toLowerCase();
    if (lowerS == raw || lowerS.startsWith(raw)) {
      score += 70;
      break;
    } else if (lowerS.contains(raw)) {
      score += 40;
      break;
    }
  }

  if (isCategoryMatch) score += 50;
  if (isOpen) score += 5;
  return score;
}

/// Checks whether a location passes category and chip filters.
bool checkCategoryAndChipFilter({
  required String locationCategory, // 'carwash', 'public_restroom', 'peso_vendo'
  required String activeFilter,
  required bool showCarWash,
  required bool showPeeStations,
  required bool showPisonet,
  bool isOpen = true,
  bool isSaved = false,
  DateTime? createdAt,
  List<String> serviceNames = const [],
  List<String> cateredVehicles = const [],
}) {
  // Layer visibility toggles
  if (locationCategory == 'carwash' && !showCarWash) return false;
  if (locationCategory == 'public_restroom' && !showPeeStations) return false;
  if (locationCategory == 'peso_vendo' && !showPisonet) return false;

  // Active filter chip check
  if (activeFilter == 'All') return true;

  if (activeFilter == 'Car Wash') {
    return locationCategory == 'carwash';
  }
  if (activeFilter == 'Peso Vendo' || activeFilter == 'Pisonet') {
    return locationCategory == 'peso_vendo';
  }
  if (activeFilter == 'Comfort Room' ||
      activeFilter == 'Pee Station' ||
      activeFilter == 'Pee Stations') {
    return locationCategory == 'public_restroom';
  }

  // Non-carwash amenities do not have hours, saved status, or services
  if (locationCategory != 'carwash') {
    return false;
  }

  if (activeFilter == 'Open now') {
    return isOpen;
  }
  if (activeFilter == 'New') {
    if (createdAt == null) return false;
    final sevenDaysAgo = DateTime.now().subtract(const Duration(days: 7));
    return createdAt.isAfter(sevenDaysAgo);
  }
  if (activeFilter == 'Saved') {
    return isSaved;
  }

  // Service and vehicle filter chip (e.g. 'SUV Services', 'SUV Only', 'Underwash', 'Sedan')
  final filterLower = activeFilter
      .toLowerCase()
      .replaceAll(' services', '')
      .replaceAll(' service', '')
      .replaceAll(' only', '')
      .trim();

  // 1. Check if filter is vehicle-targeted (e.g. suv, sedan, motorcycle, van, pickup, hatchback, truck)
  final isVehicleTarget = filterLower == 'suv' ||
      filterLower == 'sedan' ||
      filterLower == 'motorcycle' ||
      filterLower == 'van' ||
      filterLower == 'pickup' ||
      filterLower == 'hatchback' ||
      filterLower == 'truck';

  if (isVehicleTarget) {
    // If shop offers an explicit vehicle service (e.g. SUV Heavy-Duty Mud Wash)
    final hasDedicatedService = serviceNames.any((n) => n.toLowerCase().contains(filterLower));
    if (hasDedicatedService) return true;

    // Otherwise check if shop officially caters to this vehicle type
    return cateredVehicles.any((v) => v.toLowerCase().contains(filterLower));
  }

  // 2. Service name keyword match (e.g. underwash, detailing, basic wash)
  return serviceNames.any((n) => n.toLowerCase().contains(filterLower));
}
