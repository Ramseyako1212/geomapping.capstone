/// Phrases customers type when looking up pee stations or peso vendo.
class MapPlaceSearch {
  static const peeStationAliases = <String>[
    'pee',
    'pee station',
    'pee stations',
    'public pee',
    'public restroom',
    'public restrooms',
    'restroom',
    'restrooms',
    'comfort room',
    'comfort rooms',
    'toilet',
    'toilets',
    'bathroom',
    'bathrooms',
    'cr',
  ];

  static const pesoVendoAliases = <String>[
    'peso',
    'vendo',
    'peso vendo',
    'peso vendos',
    'peso carwash',
    'peso car wash',
    'vendo carwash',
    'vendo car wash',
    'peso wash',
    'vendo wash',
    'carwash vendo',
    'car wash vendo',
    'pisonet',
    'coin wash',
    'coin carwash',
    'coin car wash',
    'diy wash',
    'diy carwash',
    'diy car wash',
    'self-service',
    'self service',
    'self-service carwash',
    'self service carwash',
  ];

  static bool matchesPeeStation(String rawQuery) =>
      _matchesCategory(rawQuery, peeStationAliases);

  static bool matchesPesoVendo(String rawQuery) =>
      _matchesCategory(rawQuery, pesoVendoAliases);

  static bool _matchesCategory(String rawQuery, List<String> aliases) {
    final raw = rawQuery.trim().toLowerCase();
    if (raw.isEmpty) return false;
    for (final alias in aliases) {
      if (alias == raw) return true;
      if (raw.length >= 3 && (alias.startsWith(raw) || alias.contains(raw))) {
        return true;
      }
      if (alias.length >= 3 && raw.contains(alias)) return true;
    }
    return false;
  }
}
