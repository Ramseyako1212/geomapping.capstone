import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'local_notification_service.dart';
import 'notification_service.dart';

/// Polls `/api/notifications` and surfaces new unread items (native tray or PWA banner).
/// Scoped by role so Owner and Customer alerts remain strictly separated on shared accounts.
class NotificationAlertHelper {
  static const _basePrefsKey = 'notification_local_shown_ids_v3';
  static const _baseSeededKey = 'notification_alerts_seeded_v3';
  static final Map<String, Set<String>> _seenIdsByRole = {};
  static final Set<String> _loadedRoles = {};
  static DateTime? _lastAlertAt;

  static String _roleKey(String role) => role.trim().toLowerCase();

  static bool _isUnread(dynamic n) {
    if (n is! Map) return false;
    final v = n['is_read'];
    return v != true && v != 'true';
  }

  static String _idOf(dynamic n) => (n as Map)['notification_id']?.toString() ?? '';

  /// Reset in-memory cache upon logout or account switch.
  static void resetSession() {
    _seenIdsByRole.clear();
    _loadedRoles.clear();
    _lastAlertAt = null;
  }

  static Future<void> ensureLoaded({String role = 'default'}) async {
    final rKey = _roleKey(role);
    if (_loadedRoles.contains(rKey)) return;

    try {
      final prefs = await SharedPreferences.getInstance();
      final storageKey = '${_basePrefsKey}_$rKey';
      final raw = prefs.getString(storageKey);
      final set = _seenIdsByRole.putIfAbsent(rKey, () => <String>{});
      if (raw != null) {
        final list = jsonDecode(raw);
        if (list is List) {
          set.addAll(list.map((e) => e.toString()));
        }
      }
    } catch (e) {
      debugPrint('[NotificationAlertHelper] load seen ids ($rKey): $e');
    }
    _loadedRoles.add(rKey);
  }

  static Future<void> _persist({String role = 'default'}) async {
    final rKey = _roleKey(role);
    try {
      final prefs = await SharedPreferences.getInstance();
      final set = _seenIdsByRole[rKey] ?? <String>{};
      final list = set.toList();
      final capped = list.length > 350 ? list.sublist(list.length - 350) : list;
      final storageKey = '${_basePrefsKey}_$rKey';
      await prefs.setString(storageKey, jsonEncode(capped));
    } catch (e) {
      debugPrint('[NotificationAlertHelper] persist seen ids ($rKey): $e');
    }
  }

  /// First run for this role: mark existing unread as seen so we don't alert old history.
  static Future<void> _seedExistingUnreadOnce(List notifications, {String role = 'default'}) async {
    final rKey = _roleKey(role);
    final prefs = await SharedPreferences.getInstance();
    final seededKey = '${_baseSeededKey}_$rKey';
    if (prefs.getBool(seededKey) == true) return;

    final set = _seenIdsByRole.putIfAbsent(rKey, () => <String>{});
    for (final n in notifications) {
      if (!_isUnread(n)) continue;
      final id = _idOf(n);
      if (id.isNotEmpty) set.add(id);
    }
    await _persist(role: role);
    await prefs.setBool(seededKey, true);
    debugPrint(
      '[NotificationAlertHelper] Seeded ${notifications.length} notifications for role $role (no retroactive alerts)',
    );
  }

  /// Call after user views notifications in the inbox UI.
  static Future<void> markAsSeen(Iterable<String> ids, {String role = 'default'}) async {
    await ensureLoaded(role: role);
    final rKey = _roleKey(role);
    final set = _seenIdsByRole.putIfAbsent(rKey, () => <String>{});
    var changed = false;
    for (final id in ids) {
      if (id.isEmpty) continue;
      if (set.add(id)) changed = true;
    }
    if (changed) await _persist(role: role);
  }

  /// Returns unread count after polling. Shows local/PWA alert only for new unread IDs.
  static Future<int> pollUnreadAndAlert(NotificationService service, {String? role}) async {
    final activeRole = (role ?? 'default').toLowerCase().trim();
    await ensureLoaded(role: activeRole);

    final result = await service.getNotifications(role: role);

    if (result['status'] != 'success') {
      debugPrint(
        '[NotificationAlertHelper] poll failed ($activeRole): ${result['message'] ?? result['code']}',
      );
      return 0;
    }

    final raw = result['data'];
    if (raw is! List) return 0;
    final notifications = raw;

    await _seedExistingUnreadOnce(notifications, role: activeRole);

    final seenSet = _seenIdsByRole.putIfAbsent(activeRole, () => <String>{});
    var unread = 0;
    var alerted = false;

    for (final n in notifications) {
      if (!_isUnread(n)) continue;
      unread++;

      final id = _idOf(n);
      if (id.isEmpty || seenSet.contains(id)) continue;

      seenSet.add(id);
      alerted = true;

      if (_lastAlertAt != null) {
        final gap = DateTime.now().difference(_lastAlertAt!);
        if (gap < const Duration(milliseconds: 2500)) {
          await Future.delayed(const Duration(milliseconds: 2500) - gap);
        }
      }

      final nMap = n is Map ? n : const {};
      await LocalNotificationService().showNotification(
        id: id.hashCode,
        title: nMap['title']?.toString() ?? 'Update',
        body: nMap['body']?.toString() ?? 'You have a new update.',
      );
      _lastAlertAt = DateTime.now();
    }

    if (alerted) await _persist(role: activeRole);
    return unread;
  }
}
