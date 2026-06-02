import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'local_notification_service.dart';
import 'notification_service.dart';

/// Polls `/api/notifications` and surfaces new unread items (native tray or PWA banner).
class NotificationAlertHelper {
  static const _prefsKey = 'notification_local_shown_ids_v2';
  static const _seededKey = 'notification_alerts_seeded_v1';
  static final Set<String> _seenIds = {};
  static bool _loaded = false;
  static DateTime? _lastAlertAt;

  static bool _isUnread(dynamic n) {
    if (n is! Map) return false;
    final v = n['is_read'];
    return v != true && v != 'true';
  }

  static String _idOf(dynamic n) => (n as Map)['notification_id']?.toString() ?? '';

  static Future<void> ensureLoaded() async {
    if (_loaded) return;
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_prefsKey);
      if (raw != null) {
        final list = jsonDecode(raw);
        if (list is List) {
          _seenIds.addAll(list.map((e) => e.toString()));
        }
      }
    } catch (e) {
      debugPrint('[NotificationAlertHelper] load seen ids: $e');
    }
    _loaded = true;
  }

  static Future<void> _persist() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final list = _seenIds.toList();
      final capped =
          list.length > 350 ? list.sublist(list.length - 350) : list;
      await prefs.setString(_prefsKey, jsonEncode(capped));
    } catch (e) {
      debugPrint('[NotificationAlertHelper] persist seen ids: $e');
    }
  }

  /// First install: mark existing unread as seen so we don't banner-alert old history.
  static Future<void> _seedExistingUnreadOnce(List notifications) async {
    final prefs = await SharedPreferences.getInstance();
    if (prefs.getBool(_seededKey) == true) return;

    for (final n in notifications) {
      if (!_isUnread(n)) continue;
      final id = _idOf(n);
      if (id.isNotEmpty) _seenIds.add(id);
    }
    await _persist();
    await prefs.setBool(_seededKey, true);
    debugPrint(
      '[NotificationAlertHelper] Seeded ${notifications.length} notifications (no retroactive alerts)',
    );
  }

  /// Call after user reads notifications in the inbox UI.
  static Future<void> markAsSeen(Iterable<String> ids) async {
    await ensureLoaded();
    var changed = false;
    for (final id in ids) {
      if (id.isEmpty) continue;
      if (_seenIds.add(id)) changed = true;
    }
    if (changed) await _persist();
  }

  /// Returns unread count after polling. Shows local/PWA alert only for new unread IDs.
  static Future<int> pollUnreadAndAlert(NotificationService service) async {
    await ensureLoaded();
    final result = await service.getNotifications();

    if (result['status'] != 'success') {
      debugPrint(
        '[NotificationAlertHelper] poll failed: ${result['message'] ?? result['code']}',
      );
      return 0;
    }

    final raw = result['data'];
    if (raw is! List) return 0;
    final notifications = raw;

    await _seedExistingUnreadOnce(notifications);

    var unread = 0;
    var alerted = false;

    for (final n in notifications) {
      if (!_isUnread(n)) continue;
      unread++;

      final id = _idOf(n);
      if (id.isEmpty || _seenIds.contains(id)) continue;

      _seenIds.add(id);
      alerted = true;

      if (_lastAlertAt != null) {
        final gap = DateTime.now().difference(_lastAlertAt!);
        if (gap < const Duration(milliseconds: 2500)) {
          await Future.delayed(const Duration(milliseconds: 2500) - gap);
        }
      }

      await LocalNotificationService().showNotification(
        id: id.hashCode,
        title: (n as Map)['title']?.toString() ?? 'Update',
        body: (n as Map)['body']?.toString() ?? 'You have a new update.',
      );
      _lastAlertAt = DateTime.now();
    }

    if (alerted) await _persist();
    return unread;
  }
}
