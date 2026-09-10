/// Helpers for parsing queue data from booking/queue API responses.
class QueueHelpers {
  static Map<String, dynamic>? queueMap(dynamic raw) {
    if (raw is Map<String, dynamic>) return raw;
    if (raw is Map) return Map<String, dynamic>.from(raw);
    if (raw is List && raw.isNotEmpty) {
      final first = raw.first;
      if (first is Map<String, dynamic>) return first;
      if (first is Map) return Map<String, dynamic>.from(first);
    }
    return null;
  }

  static String? queueStatus(dynamic raw) =>
      queueMap(raw)?['queue_status']?.toString();

  static bool isLiveQueueStatus(String? status) =>
      status != null &&
      ['waiting', 'called', 'in_service', 'drying'].contains(status);

  static bool appointmentInLiveQueue(dynamic appt) {
    if (appt is! Map) return false;
    return isLiveQueueStatus(queueStatus(appt['queue']));
  }
}
