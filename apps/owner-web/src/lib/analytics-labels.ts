/** Maps backend theme keys to readable chart labels */
export const THEME_LABELS: Record<string, string> = {
  'Service Quality': 'Service quality',
  'Service Speed': 'Wait time & speed',
  'Staff Behavior': 'Staff attitude',
  Payment: 'Price & payment',
  'Shop Facility': 'Cleanliness & facility',
  'Place Ambiance': 'Comfort & ambiance',
  'Booking & Queue': 'Booking & queue',
  'Customer Experience': 'Overall experience',
  Other: 'Other mentions',
};

export function themeLabel(key: string): string {
  return THEME_LABELS[key] ?? key;
}

export function mapToChartData(
  record: Record<string, number> | undefined,
  limit = 6
): { name: string; value: number; key: string }[] {
  if (!record) return [];
  return Object.entries(record)
    .map(([key, value]) => ({ name: themeLabel(key), value: Number(value), key }))
    .filter((e) => e.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}
