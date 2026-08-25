/// Shop open/closed helpers (Philippines local time), matching backend `shop-hours.ts`.
class ShopOpenStatus {
  ShopOpenStatus._();

  static const _weekdayNames = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];

  /// Convert device time to Asia/Manila wall-clock (UTC+8, no DST).
  static DateTime manilaNow([DateTime? now]) {
    final utc = (now ?? DateTime.now()).toUtc();
    return utc.add(const Duration(hours: 8));
  }

  static bool isOpen(
    List<dynamic> hours, {
    DateTime? now,
    bool? apiIsOpen,
  }) {
    if (apiIsOpen != null) return apiIsOpen;
    final manila = manilaNow(now);
    final dayOfWeek = manila.weekday % 7; // DateTime: Mon=1..Sun=7 → Sun=0
    final timeVal = manila.hour * 100 + manila.minute;

    Map<String, dynamic>? today;
    for (final raw in hours) {
      if (raw is! Map) continue;
      final map = Map<String, dynamic>.from(raw);
      if ((map['day_of_week'] as num?)?.toInt() == dayOfWeek) {
        today = map;
        break;
      }
    }

    if (today == null || today['is_closed'] == true) return false;
    final opening = today['opening_time']?.toString();
    final closing = today['closing_time']?.toString();
    if (opening == null || closing == null || opening.isEmpty || closing.isEmpty) {
      return false;
    }

    try {
      final openParts = opening.split(':');
      final closeParts = closing.split(':');
      final openVal = int.parse(openParts[0]) * 100 + int.parse(openParts[1]);
      final closeVal = int.parse(closeParts[0]) * 100 + int.parse(closeParts[1]);
      return timeVal >= openVal && timeVal <= closeVal;
    } catch (_) {
      return false;
    }
  }

  static Map<String, dynamic>? todayHours(List<dynamic> hours, {DateTime? now}) {
    final manila = manilaNow(now);
    final dayOfWeek = manila.weekday % 7;
    for (final raw in hours) {
      if (raw is! Map) continue;
      final map = Map<String, dynamic>.from(raw);
      if ((map['day_of_week'] as num?)?.toInt() == dayOfWeek) return map;
    }
    return null;
  }

  static String todayLabel({DateTime? now}) {
    final manila = manilaNow(now);
    return _weekdayNames[manila.weekday % 7];
  }

  static String hoursLabel(Map<String, dynamic>? today) {
    if (today == null) return 'No hours set for today';
    if (today['is_closed'] == true) return 'Marked closed today';
    final open = today['opening_time']?.toString() ?? '';
    final close = today['closing_time']?.toString() ?? '';
    if (open.isEmpty || close.isEmpty) return 'Hours incomplete';
    return '$open – $close';
  }
}
