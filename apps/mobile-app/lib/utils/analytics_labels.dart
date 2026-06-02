const Map<String, String> themeLabels = {
  'Service Quality': 'Service quality',
  'Service Speed': 'Wait time & speed',
  'Staff Behavior': 'Staff attitude',
  'Payment': 'Price & payment',
  'Shop Facility': 'Cleanliness & facility',
  'Place Ambiance': 'Comfort & ambiance',
  'Booking & Queue': 'Booking & queue',
  'Customer Experience': 'Overall experience',
  'Other': 'Other mentions',
};

String themeLabel(String key) => themeLabels[key] ?? key;

List<MapEntry<String, int>> topThemes(Map? record, {int limit = 4}) {
  if (record == null) return [];
  final entries = record.entries
      .map((e) => MapEntry(e.key.toString(), (e.value as num).toInt()))
      .where((e) => e.value > 0)
      .toList();
  entries.sort((a, b) => b.value.compareTo(a.value));
  return entries.take(limit).toList();
}
