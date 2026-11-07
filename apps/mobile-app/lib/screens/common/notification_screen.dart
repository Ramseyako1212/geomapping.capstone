import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../services/notification_alert_helper.dart';
import '../../services/notification_service.dart';
import '../customer/bookings_screen.dart';
import '../customer/loyalty_screen.dart';
import '../owner/bookings_management_screen.dart';
import '../owner/queue_management_screen.dart';
import '../owner/shop_profile_screen.dart';
import '../owner/loyalty_records_screen.dart';

class NotificationScreen extends StatefulWidget {
  final String? role;
  const NotificationScreen({super.key, this.role});

  @override
  State<NotificationScreen> createState() => _NotificationScreenState();
}

class _NotificationScreenState extends State<NotificationScreen> {
  final NotificationService _service = NotificationService();
  final AuthService _authService = AuthService();
  List<Map<String, dynamic>> _notifications = [];
  bool _isLoading = true;
  late String _activeRole;

  @override
  void initState() {
    super.initState();
    _activeRole = widget.role?.trim().toLowerCase() ?? 'customer';
    _initRoleAndLoad();
  }

  Future<void> _initRoleAndLoad() async {
    if (widget.role == null) {
      final r = await _authService.getUserRole();
      if (r != null && r.isNotEmpty) {
        _activeRole = r.trim().toLowerCase();
      }
    }
    await _loadNotifications();
  }

  Future<void> _loadNotifications() async {
    setState(() => _isLoading = true);
    final result = await _service.getNotifications(role: _activeRole);
    if (!mounted) return;
    if (result['status'] == 'success') {
      final raw = result['data'] as List<dynamic>? ?? [];
      final list = raw
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      final ids = list
          .map((n) => (n['id'] ?? n['notification_id'])?.toString() ?? '')
          .where((id) => id.isNotEmpty)
          .toList();
      await NotificationAlertHelper.markAsSeen(ids, role: _activeRole);
      setState(() {
        _isLoading = false;
        _notifications = list;
      });
      return;
    }
    setState(() => _isLoading = false);
  }

  Future<void> _markRead(String id) async {
    if (id.isEmpty) return;
    setState(() {
      for (var n in _notifications) {
        final nId = (n['id'] ?? n['notification_id'])?.toString() ?? '';
        if (nId == id) n['is_read'] = true;
      }
    });
    await NotificationAlertHelper.markAsSeen([id], role: _activeRole);
    await _service.markAsRead(id, role: _activeRole);
  }

  Future<void> _markAllRead() async {
    setState(() {
      for (var n in _notifications) {
        n['is_read'] = true;
      }
    });
    final ids = _notifications
        .map((n) => (n['id'] ?? n['notification_id'])?.toString() ?? '')
        .where((id) => id.isNotEmpty)
        .toList();
    await NotificationAlertHelper.markAsSeen(ids, role: _activeRole);
    await _service.markAllAsRead(role: _activeRole);
  }

  void _handleCardTap(Map<String, dynamic> n) async {
    final id = (n['id'] ?? n['notification_id'])?.toString() ?? '';
    if (n['is_read'] != true) {
      await _markRead(id);
    }
    if (!mounted) return;

    final type = (n['type']?.toString() ?? '').toLowerCase();
    final title = (n['title']?.toString() ?? '').toLowerCase();
    final body = (n['body']?.toString() ?? '').toLowerCase();

    final isBooking = type.contains('appointment') ||
        type.contains('booking') ||
        title.contains('booking') ||
        title.contains('appointment') ||
        body.contains('booking') ||
        body.contains('appointment');

    final isQueue = type.contains('queue') ||
        title.contains('queue') ||
        title.contains('up next') ||
        title.contains('service started') ||
        title.contains('checked in');

    final isLoyalty = type.contains('loyalty') ||
        type.contains('reward') ||
        title.contains('stamp') ||
        title.contains('milestone') ||
        title.contains('reward');

    final isShop = title.contains('shop') || body.contains('shop');

    final nav = Navigator.of(context);

    if (_activeRole == 'customer') {
      if (isBooking || isQueue) {
        nav.push(MaterialPageRoute(builder: (_) => const BookingsScreen()));
        return;
      }
      if (isLoyalty) {
        nav.push(MaterialPageRoute(builder: (_) => const LoyaltyScreen()));
        return;
      }
    } else if (_activeRole == 'owner') {
      if (isBooking) {
        nav.push(MaterialPageRoute(builder: (_) => const BookingsManagementScreen()));
        return;
      }
      if (isQueue) {
        nav.push(MaterialPageRoute(builder: (_) => const QueueManagementScreen()));
        return;
      }
      if (isLoyalty) {
        nav.push(MaterialPageRoute(builder: (_) => const LoyaltyRecordsScreen()));
        return;
      }
      if (isShop) {
        nav.push(MaterialPageRoute(builder: (_) => const ShopProfileScreen()));
        return;
      }
    }

    _showDetailsDialog(n);
  }

  void _showDetailsDialog(Map<String, dynamic> n) {
    final title = n['title']?.toString().trim() ?? 'Notification';
    final body = n['body']?.toString().trim() ?? '';
    final createdAt = n['created_at']?.toString() ?? '';
    final formattedTime = _fmtRelativeTime(createdAt);

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        titlePadding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
        contentPadding: const EdgeInsets.symmetric(horizontal: 20),
        actionsPadding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        title: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(8),
              decoration: BoxDecoration(
                color: const Color(0xFF0D9488).withOpacity(0.12),
                shape: BoxShape.circle,
              ),
              child: const Icon(LucideIcons.bell, size: 20, color: Color(0xFF0D9488)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                title,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
              ),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (formattedTime.isNotEmpty) ...[
              Text(formattedTime, style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
              const SizedBox(height: 12),
            ],
            Text(
              body,
              style: const TextStyle(fontSize: 14, color: Color(0xFF334155), height: 1.45),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            style: TextButton.styleFrom(
              foregroundColor: const Color(0xFF0D9488),
              textStyle: const TextStyle(fontWeight: FontWeight.bold),
            ),
            child: const Text('Dismiss'),
          ),
        ],
      ),
    );
  }

  String _fmtRelativeTime(String dateStr) {
    if (dateStr.isEmpty) return '';
    try {
      final date = DateTime.parse(dateStr).toLocal();
      final now = DateTime.now();
      final diff = now.difference(date);

      if (diff.isNegative || diff.inSeconds < 45) return 'Just now';
      if (diff.inMinutes < 60) {
        final m = diff.inMinutes;
        return '$m ${m == 1 ? 'minute' : 'minutes'} ago';
      }
      if (diff.inHours < 24) {
        final h = diff.inHours;
        return '$h ${h == 1 ? 'hour' : 'hours'} ago';
      }
      if (diff.inDays == 1) return 'Yesterday';
      if (diff.inDays < 7) return '${diff.inDays} days ago';
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      final monthName = (date.month >= 1 && date.month <= 12) ? months[date.month - 1] : '${date.month}';
      return '$monthName ${date.day}';
    } catch (_) {
      return '';
    }
  }

  @override
  Widget build(BuildContext context) {
    final unreadCount = _notifications.where((n) => n['is_read'] != true).length;

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: Row(
          children: [
            const Text('Notifications', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
            if (unreadCount > 0) ...[
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: const Color(0xFF0D9488),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(
                  '$unreadCount',
                  style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ],
        ),
        backgroundColor: Colors.white,
        elevation: 0,
        actions: [
          if (unreadCount > 0)
            TextButton(
              onPressed: _markAllRead,
              child: const Text('Mark all as read', style: TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold)),
            ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : _notifications.isEmpty
              ? _buildEmptyState()
              : RefreshIndicator(
                  onRefresh: _loadNotifications,
                  color: const Color(0xFF0D9488),
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: _notifications.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (context, index) {
                      final n = _notifications[index];
                      return _buildNotificationCard(n);
                    },
                  ),
                ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: const Color(0xFFF1F5F9),
                shape: BoxShape.circle,
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: const Icon(LucideIcons.bellOff, size: 40, color: Color(0xFF94A3B8)),
            ),
            const SizedBox(height: 16),
            const Text(
              'No notifications yet',
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold, color: Color(0xFF334155)),
            ),
            const SizedBox(height: 8),
            const Text(
              "You're all caught up! Updates and announcements will appear here.",
              textAlign: TextAlign.center,
              style: TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildNotificationCard(Map<String, dynamic> n) {
    final isRead = n['is_read'] == true;
    final type = (n['type']?.toString() ?? 'system').toLowerCase();
    final title = n['title']?.toString().trim() ?? 'Notification';
    final body = n['body']?.toString().trim() ?? '';
    final createdAt = n['created_at']?.toString() ?? '';
    final relativeTime = _fmtRelativeTime(createdAt);

    IconData icon;
    Color iconColor;
    Color iconBg;

    if (type.contains('appointment') ||
        type.contains('booking') ||
        title.toLowerCase().contains('booking') ||
        title.toLowerCase().contains('appointment')) {
      icon = LucideIcons.calendar;
      iconColor = const Color(0xFF2563EB);
      iconBg = const Color(0xFFEFF6FF);
    } else if (type.contains('queue') ||
        title.toLowerCase().contains('queue') ||
        title.toLowerCase().contains('up next') ||
        title.toLowerCase().contains('checked in')) {
      icon = LucideIcons.users;
      iconColor = const Color(0xFFEA580C);
      iconBg = const Color(0xFFFFF7ED);
    } else if (type.contains('announcement') ||
        title.toLowerCase().contains('announcement')) {
      icon = LucideIcons.megaphone;
      iconColor = const Color(0xFF9333EA);
      iconBg = const Color(0xFFFAF5FF);
    } else if (type.contains('loyalty') ||
        type.contains('reward') ||
        title.toLowerCase().contains('stamp') ||
        title.toLowerCase().contains('reward')) {
      icon = LucideIcons.award;
      iconColor = const Color(0xFFD97706);
      iconBg = const Color(0xFFFFFBEB);
    } else {
      icon = LucideIcons.bell;
      iconColor = const Color(0xFF0D9488);
      iconBg = const Color(0xFFF0FDFA);
    }

    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () => _handleCardTap(n),
        borderRadius: BorderRadius.circular(16),
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: isRead ? Colors.white : const Color(0xFFF0FDFA),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: isRead ? const Color(0xFFE2E8F0) : const Color(0xFF0D9488).withOpacity(0.35),
              width: isRead ? 1 : 1.3,
            ),
            boxShadow: [
              BoxShadow(
                color: isRead
                    ? const Color(0x08000000)
                    : const Color(0xFF0D9488).withOpacity(0.08),
                blurRadius: 8,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(9),
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: iconColor.withOpacity(0.2), width: 1),
                ),
                child: Icon(icon, color: iconColor, size: 18),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        if (!isRead) ...[
                          Container(
                            width: 7,
                            height: 7,
                            margin: const EdgeInsets.only(right: 6),
                            decoration: const BoxDecoration(
                              color: Color(0xFF0D9488),
                              shape: BoxShape.circle,
                            ),
                          ),
                        ],
                        Expanded(
                          child: Text(
                            title,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontWeight: isRead ? FontWeight.w600 : FontWeight.w700,
                              fontSize: 14,
                              color: isRead ? const Color(0xFF334155) : const Color(0xFF0F172A),
                            ),
                          ),
                        ),
                      ],
                    ),
                    if (body.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        body,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12.5,
                          color: isRead ? const Color(0xFF64748B) : const Color(0xFF475569),
                          height: 1.35,
                        ),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        if (relativeTime.isNotEmpty) ...[
                          Icon(LucideIcons.clock, size: 11, color: isRead ? const Color(0xFF94A3B8) : const Color(0xFF0D9488)),
                          const SizedBox(width: 4),
                          Text(
                            relativeTime,
                            style: TextStyle(
                              fontSize: 11,
                              color: isRead ? const Color(0xFF94A3B8) : const Color(0xFF0D9488),
                              fontWeight: isRead ? FontWeight.normal : FontWeight.w600,
                            ),
                          ),
                        ],
                        const Spacer(),
                        const Icon(LucideIcons.chevronRight, size: 14, color: Color(0xFFCBD5E1)),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
