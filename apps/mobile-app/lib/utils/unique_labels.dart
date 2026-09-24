List<String> uniqueLabelsCaseInsensitive(Iterable<String> labels) {
  final seen = <String>{};
  final names = <String>[];
  for (final label in labels) {
    final trimmed = label.trim();
    if (trimmed.isEmpty) continue;
    final key = trimmed.toLowerCase();
    if (seen.contains(key)) continue;
    seen.add(key);
    names.add(trimmed);
  }
  return names;
}
