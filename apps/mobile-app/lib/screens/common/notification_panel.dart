import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../services/notification_service.dart';
import '../../services/notification_alert_helper.dart';
import '../customer/bookings_screen.dart';
import '../customer/loyalty_screen.dart';
import '../owner/bookings_management_screen.dart';
import '../owner/queue_management_screen.dart';
import '../owner/shop_profile_screen.dart';
import '../owner/loyalty_records_screen.dart';

/// Modal Notification Panel opened when tapping the notification bell / bar.
/// Displays individual notification cards with title, short message, date/time,
/// read/unread status, and icon. Clicking outside closes the panel.
class NotificationPanel extends StatefulWidget {
  final String role;
  final ValueChanged<int>? onCountChanged;

  const NotificationPanel({
    super.key,
    required this.role,
    this.onCountChanged,
  });

  /// Opens the notification panel as a modal sheet / popover.
  static Future<void> show(
    BuildContext context, {
    required String role,
    ValueChanged<int>? onCountChanged,
  }) {
    return showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      isDismissible: true,
      enableDrag: true,
      backgroundColor: Colors.transparent,
      barrierColor: Colors.black.withOpacity(0.55),
      builder: (sheetContext) => NotificationPanel(
        role: role,
        onCountChanged: onCountChanged,
      ),
    );
  }

  @override
  State<NotificationPanel> createState() => _NotificationPanelState();
}

class _NotificationPanelState extends State<NotificationPanel> {
  final NotificationService _service = NotificationService();
  final AuthService _authService = AuthService();

  List<Map<String, dynamic>> _notifications = [];
  bool _isLoading = true;
  int _unreadCount = 0;
  late String _activeRole;
  Map<String, dynamic>? _selectedNotification;

  @override
  void initState() {
    super.initState();
    _activeRole = widget.role.trim().toLowerCase();
    _initRoleAndLoad();
  }

  Future<void> _initRoleAndLoad() async {
    if (_activeRole.isEmpty) {
      final r = await _authService.getUserRole();
      if (r != null && r.isNotEmpty) {
        _activeRole = r.trim().toLowerCase();
      } else {
        _activeRole = 'customer';
      }
    }
    await _loadNotifications();
  }

  Future<void> _loadNotifications() async {
    setState(() => _isLoading = true);
    try {
      final result = await _service.getNotifications(role: _activeRole);
      if (!mounted) return;

      if (result['status'] == 'success') {
        final raw = result['data'] as List<dynamic>? ?? [];
        final list = raw
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();

        final unread = list.where((n) => n['is_read'] != true).length;
        final ids = list
            .map((n) => (n['id'] ?? n['notification_id'])?.toString() ?? '')
            .where((id) => id.isNotEmpty)
            .toList();

        await NotificationAlertHelper.markAsSeen(ids, role: _activeRole);

        if (mounted) {
          setState(() {
            _notifications = list;
            _unreadCount = unread;
            _isLoading = false;
          });
          widget.onCountChanged?.call(unread);
        }
        return;
      }
    } catch (e) {
      debugPrint('[NotificationPanel] load error: $e');
    }

    if (mounted) {
      setState(() => _isLoading = false);
    }
  }

  Future<void> _markRead(String id) async {
    if (id.isEmpty) return;

    // Immediately update local state for responsive UI
    setState(() {
      for (var n in _notifications) {
        final nId = (n['id'] ?? n['notification_id'])?.toString() ?? '';
        if (nId == id && n['is_read'] != true) {
          n['is_read'] = true;
          if (_unreadCount > 0) _unreadCount--;
        }
      }
      if (_selectedNotification != null) {
        final curId = (_selectedNotification!['id'] ?? _selectedNotification!['notification_id'])?.toString() ?? '';
        if (curId == id) {
          _selectedNotification!['is_read'] = true;
        }
      }
    });
    widget.onCountChanged?.call(_unreadCount);

    await NotificationAlertHelper.markAsSeen([id], role: _activeRole);
    await _service.markAsRead(id, role: _activeRole);
  }

  Future<void> _markAllRead() async {
    if (_unreadCount == 0) return;

    setState(() {
      for (var n in _notifications) {
        n['is_read'] = true;
      }
      if (_selectedNotification != null) {
        _selectedNotification!['is_read'] = true;
      }
      _unreadCount = 0;
    });
    widget.onCountChanged?.call(0);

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

    setState(() {
      _selectedNotification = n;
    });
  }

  void _handleDetailAction(Map<String, dynamic> n) {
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
        title.contains('service complete') ||
        title.contains('checked in') ||
        body.contains('queue') ||
        body.contains('pickup');

    final isLoyalty = type.contains('loyalty') ||
        type.contains('reward') ||
        title.contains('stamp') ||
        title.contains('milestone') ||
        title.contains('points') ||
        title.contains('reward') ||
        body.contains('points');

    final isShop = title.contains('shop') || body.contains('shop');

    final nav = Navigator.of(context);

    if (_activeRole == 'customer') {
      if (isBooking || isQueue) {
        nav.pop();
        nav.push(MaterialPageRoute(builder: (_) => const BookingsScreen()));
        return;
      }
      if (isLoyalty) {
        nav.pop();
        nav.push(MaterialPageRoute(builder: (_) => const LoyaltyScreen()));
        return;
      }
    } else if (_activeRole == 'owner') {
      if (isBooking) {
        nav.pop();
        nav.push(MaterialPageRoute(builder: (_) => const BookingsManagementScreen()));
        return;
      }
      if (isQueue) {
        nav.pop();
        nav.push(MaterialPageRoute(builder: (_) => const QueueManagementScreen()));
        return;
      }
      if (isLoyalty) {
        nav.pop();
        nav.push(MaterialPageRoute(builder: (_) => const LoyaltyRecordsScreen()));
        return;
      }
      if (isShop) {
        nav.pop();
        nav.push(MaterialPageRoute(builder: (_) => const ShopProfileScreen()));
        return;
      }
    }

    nav.pop();
  }

  String _getActionLabel(Map<String, dynamic> n) {
    final type = (n['type']?.toString() ?? '').toLowerCase();
    final title = (n['title']?.toString() ?? '').toLowerCase();
    final body = (n['body']?.toString() ?? '').toLowerCase();

    if (title.contains('service complete') || body.contains('ready for pickup')) {
      return 'View Service Details';
    }
    if (type.contains('queue') ||
        title.contains('queue') ||
        title.contains('service started') ||
        title.contains('checked in')) {
      return _activeRole == 'owner' ? 'View Queue Manager' : 'View Service Queue';
    }
    if (type.contains('booking') || title.contains('booking') || title.contains('appointment')) {
      return _activeRole == 'owner' ? 'View Booking Manager' : 'View Booking Details';
    }
    if (type.contains('loyalty') ||
        title.contains('point') ||
        title.contains('reward') ||
        body.contains('points')) {
      return _activeRole == 'owner' ? 'View Loyalty Records' : 'View Points & Rewards';
    }
    if (title.contains('shop') || body.contains('shop')) {
      return 'View Shop Profile';
    }
    return 'View Details';
  }

  String _fmtSentDateTime(String dateStr) {
    if (dateStr.isEmpty) return '';
    try {
      final date = DateTime.parse(dateStr).toLocal();
      final now = DateTime.now();
      final isToday = date.year == now.year && date.month == now.month && date.day == now.day;
      final hour = date.hour == 0 ? 12 : (date.hour > 12 ? date.hour - 12 : date.hour);
      final minute = date.minute.toString().padLeft(2, '0');
      final ampm = date.hour >= 12 ? 'PM' : 'AM';
      final timeStr = '$hour:$minute $ampm';

      if (isToday) {
        return 'Today, $timeStr';
      }
      final yesterday = now.subtract(const Duration(days: 1));
      if (date.year == yesterday.year && date.month == yesterday.month && date.day == yesterday.day) {
        return 'Yesterday, $timeStr';
      }
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      final monthName = (date.month >= 1 && date.month <= 12) ? months[date.month - 1] : '${date.month}';
      return '$monthName ${date.day}, $timeStr';
    } catch (_) {
      return dateStr;
    }
  }

  String _fmtFullDateTime(String dateStr) {
    if (dateStr.isEmpty) return 'Recent';
    try {
      final dt = DateTime.parse(dateStr).toLocal();
      const months = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ];
      final month = months[dt.month - 1];
      final hour = dt.hour == 0 ? 12 : (dt.hour > 12 ? dt.hour - 12 : dt.hour);
      final minute = dt.minute.toString().padLeft(2, '0');
      final ampm = dt.hour >= 12 ? 'PM' : 'AM';
      return '$month ${dt.day}, ${dt.year} at $hour:$minute $ampm';
    } catch (_) {
      return dateStr;
    }
  }

  String? _extractLocation(String text, String title) {
    final match = RegExp(
      r'\bat\s+([a-zA-Z0-9_\-\s]{2,20}?)(?:\.|\,|\s+(?:you|on|at|for|has)|\b$)',
      caseSensitive: false,
    ).firstMatch(text);
    if (match != null && match.group(1) != null) {
      final candidate = match.group(1)!.trim();
      final cLower = candidate.toLowerCase();
      if (!cLower.contains('pickup') &&
          !cLower.contains('queue') &&
          !cLower.contains('once') &&
          !cLower.contains('time')) {
        if (candidate.length <= 4) {
          return candidate.toUpperCase();
        }
        return candidate[0].toUpperCase() + candidate.substring(1);
      }
    }
    if (text.toLowerCase().contains('nsks') || title.toLowerCase().contains('nsks')) {
      return 'NSKS';
    }
    return null;
  }

  String? _extractPoints(String text, String title) {
    final combined = '$title $text';
    final match = RegExp(r'(?:earned|\+)\s*(\d+)\s*points?', caseSensitive: false).firstMatch(combined);
    if (match != null && match.group(1) != null) {
      return '+${match.group(1)} points';
    }
    final match2 = RegExp(r'(\d+)\s*points', caseSensitive: false).firstMatch(combined);
    if (match2 != null && match2.group(1) != null) {
      return '+${match2.group(1)} points';
    }
    return null;
  }

  String? _extractService(String text, String title) {
    final match = RegExp(
      r'(?:service|booking|for)\s+([A-Za-z0-9\s&]{3,25}?)(?:\s+at|\s+on|\.|\,|$)',
      caseSensitive: false,
    ).firstMatch(text);
    if (match != null && match.group(1) != null) {
      final s = match.group(1)!.trim();
      final sLower = s.toLowerCase();
      if (!sLower.contains('nsks') &&
          !sLower.contains('pickup') &&
          !sLower.contains('queue') &&
          !sLower.contains('started') &&
          !sLower.contains('complete')) {
        return s;
      }
    }
    if (text.toLowerCase().contains('vehicle') ||
        title.toLowerCase().contains('vehicle') ||
        title.toLowerCase().contains('service complete')) {
      return 'Vehicle Maintenance';
    }
    if (text.toLowerCase().contains('wash') || title.toLowerCase().contains('wash')) {
      return 'Car Wash & Detailing';
    }
    return null;
  }

  (String, Color, IconData) _extractStatus(String title, String body, String type) {
    final t = title.toLowerCase();
    final b = body.toLowerCase();
    if (t.contains('complete') || b.contains('ready for pickup') || b.contains('completed successfully')) {
      return ('Completed', const Color(0xFF16A34A), LucideIcons.checkCircle);
    }
    if (t.contains('started') || b.contains('service has started') || b.contains('in progress')) {
      return ('In Service', const Color(0xFFEA580C), LucideIcons.wrench);
    }
    if (t.contains('checked in') || t.contains('up next') || t.contains('queue')) {
      return ('In Queue', const Color(0xFF2563EB), LucideIcons.users);
    }
    if (t.contains('confirmed') || b.contains('confirmed')) {
      return ('Confirmed', const Color(0xFF0D9488), LucideIcons.calendarCheck);
    }
    if (t.contains('rescheduled') || b.contains('rescheduled')) {
      return ('Rescheduled', const Color(0xFFD97706), LucideIcons.calendarClock);
    }
    if (t.contains('cancel') || t.contains('missed') || t.contains('removed')) {
      return ('Cancelled', const Color(0xFFDC2626), LucideIcons.alertCircle);
    }
    if (type.contains('loyalty') || t.contains('stamp') || t.contains('milestone') || b.contains('points')) {
      return ('Rewarded', const Color(0xFFD97706), LucideIcons.award);
    }
    return ('Notice', const Color(0xFF0D9488), LucideIcons.bell);
  }

  String _extractHeroHeadline(String title, String body) {
    final t = title.toLowerCase();
    final b = body.toLowerCase();
    if (t.contains('complete') || b.contains('ready for pickup')) {
      return 'Your vehicle is ready for pickup';
    }
    if (t.contains('started') || b.contains('service has started')) {
      return 'Your vehicle service is underway';
    }
    if (t.contains('checked in') || t.contains('queue')) {
      return 'You are currently in the queue';
    }
    if (t.contains('confirmed')) {
      return 'Your booking is confirmed';
    }
    if (t.contains('loyalty') || b.contains('points')) {
      return 'Rewards & points updated';
    }
    return title;
  }

  String _fmtRelativeTime(String dateStr) {
    if (dateStr.isEmpty) return '';
    try {
      final date = DateTime.parse(dateStr).toLocal();
      final now = DateTime.now();
      final diff = now.difference(date);

      if (diff.isNegative || diff.inSeconds < 45) {
        return 'Just now';
      }
      if (diff.inMinutes < 60) {
        final m = diff.inMinutes;
        return '$m ${m == 1 ? 'minute' : 'minutes'} ago';
      }
      if (diff.inHours < 24) {
        final h = diff.inHours;
        return '$h ${h == 1 ? 'hour' : 'hours'} ago';
      }
      if (diff.inDays == 1) {
        return 'Yesterday';
      }
      if (diff.inDays < 7) {
        return '${diff.inDays} days ago';
      }
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      final monthName = (date.month >= 1 && date.month <= 12) ? months[date.month - 1] : '${date.month}';
      return '$monthName ${date.day}';
    } catch (_) {
      return '';
    }
  }

  @override
  Widget build(BuildContext context) {
    final mediaQuery = MediaQuery.of(context);
    final maxHeight = mediaQuery.size.height * 0.88;

    return PopScope(
      canPop: _selectedNotification == null,
      onPopInvokedWithResult: (didPop, result) {
        if (didPop) return;
        if (_selectedNotification != null) {
          setState(() => _selectedNotification = null);
        }
      },
      child: Center(
        child: ConstrainedBox(
          constraints: BoxConstraints(
            maxWidth: 540,
            maxHeight: maxHeight,
          ),
          child: Container(
            decoration: const BoxDecoration(
              color: Color(0xFFF8FAFC),
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              boxShadow: [
                BoxShadow(
                  color: Color(0x33000000),
                  blurRadius: 24,
                  offset: Offset(0, -6),
                ),
              ],
            ),
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 220),
              transitionBuilder: (child, animation) {
                return FadeTransition(opacity: animation, child: child);
              },
              child: _selectedNotification != null
                  ? KeyedSubtree(
                      key: ValueKey('detail_${_selectedNotification!['id'] ?? _selectedNotification!['notification_id']}'),
                      child: _buildDetailView(_selectedNotification!),
                    )
                  : KeyedSubtree(
                      key: const ValueKey('notification_list'),
                      child: _buildListView(),
                    ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildListView() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _buildTopDragHandle(),
        _buildHeader(),
        const Divider(height: 1, thickness: 1, color: Color(0xFFE2E8F0)),
        Flexible(
          child: _isLoading
              ? const Center(
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 48),
                    child: CircularProgressIndicator(color: Color(0xFF0D9488)),
                  ),
                )
              : _notifications.isEmpty
                  ? _buildEmptyState()
                  : RefreshIndicator(
                      onRefresh: _loadNotifications,
                      color: const Color(0xFF0D9488),
                      child: ListView.separated(
                        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
                        itemCount: _notifications.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 10),
                        itemBuilder: (context, index) {
                          final n = _notifications[index];
                          return _buildNotificationCard(n);
                        },
                      ),
                    ),
        ),
      ],
    );
  }

  Widget _buildDetailHeader() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
      child: Row(
        children: [
          InkWell(
            onTap: () => setState(() => _selectedNotification = null),
            borderRadius: BorderRadius.circular(8),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: const [
                  Icon(LucideIcons.arrowLeft, size: 18, color: Color(0xFF0D9488)),
                  SizedBox(width: 6),
                  Text(
                    'Notifications',
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF0D9488),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const Spacer(),
          IconButton(
            icon: const Icon(LucideIcons.x, size: 20, color: Color(0xFF64748B)),
            onPressed: () => Navigator.of(context).pop(),
            tooltip: 'Close',
            padding: const EdgeInsets.all(8),
            constraints: const BoxConstraints(),
          ),
        ],
      ),
    );
  }

  Widget _buildDetailRow({
    required String label,
    String? value,
    Widget? trailing,
    bool isBold = false,
  }) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Text(
          label,
          style: const TextStyle(
            fontSize: 13,
            color: Color(0xFF64748B),
            fontWeight: FontWeight.w500,
          ),
        ),
        if (trailing != null)
          trailing
        else if (value != null)
          Text(
            value,
            style: TextStyle(
              fontSize: 13,
              color: const Color(0xFF0F172A),
              fontWeight: isBold ? FontWeight.bold : FontWeight.w600,
            ),
          ),
      ],
    );
  }

  Widget _buildDetailView(Map<String, dynamic> n) {
    final title = n['title']?.toString().trim() ?? 'Notification';
    final body = n['body']?.toString().trim() ?? '';
    final type = (n['type']?.toString() ?? 'system').toLowerCase();
    final createdAt = n['created_at']?.toString() ?? '';

    final (status, statusColor, statusIcon) = _extractStatus(title, body, type);
    final heroHeadline = _extractHeroHeadline(title, body);
    final location = _extractLocation(body, title);
    final service = _extractService(body, title);
    final points = _extractPoints(body, title);
    final fullTime = _fmtFullDateTime(createdAt);
    final sentTime = _fmtSentDateTime(createdAt);
    final relativeTime = _fmtRelativeTime(createdAt);
    final actionLabel = _getActionLabel(n);

    IconData icon;
    Color iconColor;
    Color iconBg;

    if (status == 'Completed') {
      icon = LucideIcons.checkCircle2;
      iconColor = const Color(0xFF16A34A);
      iconBg = const Color(0xFFF0FDF4);
    } else if (status == 'In Service') {
      icon = LucideIcons.wrench;
      iconColor = const Color(0xFFEA580C);
      iconBg = const Color(0xFFFFF7ED);
    } else if (status == 'In Queue') {
      icon = LucideIcons.users;
      iconColor = const Color(0xFF2563EB);
      iconBg = const Color(0xFFEFF6FF);
    } else if (status == 'Confirmed' || status == 'Rescheduled') {
      icon = LucideIcons.calendar;
      iconColor = const Color(0xFF0D9488);
      iconBg = const Color(0xFFF0FDFA);
    } else if (status == 'Rewarded' || type.contains('loyalty') || points != null) {
      icon = LucideIcons.award;
      iconColor = const Color(0xFFD97706);
      iconBg = const Color(0xFFFFFBEB);
    } else if (type.contains('announcement')) {
      icon = LucideIcons.megaphone;
      iconColor = const Color(0xFF9333EA);
      iconBg = const Color(0xFFFAF5FF);
    } else if (status == 'Cancelled') {
      icon = LucideIcons.alertCircle;
      iconColor = const Color(0xFFDC2626);
      iconBg = const Color(0xFFFEF2F2);
    } else {
      icon = LucideIcons.bell;
      iconColor = const Color(0xFF0D9488);
      iconBg = const Color(0xFFF0FDFA);
    }

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        _buildTopDragHandle(),
        _buildDetailHeader(),
        const Divider(height: 1, thickness: 1, color: Color(0xFFE2E8F0)),
        Flexible(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Top Icon + Title Block
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: iconBg,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(
                          color: iconColor.withOpacity(0.25),
                          width: 1.5,
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: iconColor.withOpacity(0.12),
                            blurRadius: 10,
                            offset: const Offset(0, 3),
                          ),
                        ],
                      ),
                      child: Center(
                        child: Icon(icon, color: iconColor, size: 26),
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF0F172A),
                              letterSpacing: -0.3,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            heroHeadline,
                            style: const TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFF475569),
                            ),
                          ),
                          const SizedBox(height: 5),
                          Wrap(
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 6,
                            children: [
                              const Icon(LucideIcons.clock, size: 12, color: Color(0xFF94A3B8)),
                              Text(
                                sentTime.isNotEmpty
                                    ? (relativeTime.isNotEmpty ? '$sentTime • $relativeTime' : sentTime)
                                    : relativeTime,
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: Color(0xFF94A3B8),
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),

                // Full Notification Message (Un-truncated, full wrapping)
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: Text(
                    body.isNotEmpty ? body : title,
                    style: const TextStyle(
                      fontSize: 14,
                      color: Color(0xFF334155),
                      height: 1.5,
                    ),
                  ),
                ),
                const SizedBox(height: 16),

                // Structured Service Information Card
                Container(
                  width: double.infinity,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                    boxShadow: const [
                      BoxShadow(
                        color: Color(0x06000000),
                        blurRadius: 8,
                        offset: Offset(0, 2),
                      ),
                    ],
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
                        child: Row(
                          children: const [
                            Icon(LucideIcons.fileText, size: 14, color: Color(0xFF64748B)),
                            SizedBox(width: 6),
                            Text(
                              'SERVICE INFORMATION',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.bold,
                                letterSpacing: 0.6,
                                color: Color(0xFF64748B),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const Divider(height: 1, thickness: 1, color: Color(0xFFF1F5F9)),
                      Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          children: [
                            _buildDetailRow(
                              label: 'Status',
                              trailing: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(
                                  color: statusColor.withOpacity(0.12),
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(color: statusColor.withOpacity(0.25)),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(statusIcon, size: 12, color: statusColor),
                                    const SizedBox(width: 5),
                                    Text(
                                      status,
                                      style: TextStyle(
                                        color: statusColor,
                                        fontWeight: FontWeight.bold,
                                        fontSize: 12,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            if (location != null && location.isNotEmpty) ...[
                              const SizedBox(height: 12),
                              _buildDetailRow(
                                label: 'Location',
                                value: location,
                                isBold: true,
                              ),
                            ],
                            if (service != null && service.isNotEmpty) ...[
                              const SizedBox(height: 12),
                              _buildDetailRow(
                                label: 'Service',
                                value: service,
                              ),
                            ],
                            const SizedBox(height: 12),
                            _buildDetailRow(
                              label: status == 'Completed' ? 'Completed' : 'Recorded',
                              value: fullTime,
                            ),
                            if (points != null && points.isNotEmpty) ...[
                              const SizedBox(height: 12),
                              _buildDetailRow(
                                label: 'Points earned',
                                trailing: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFFEF3C7),
                                    borderRadius: BorderRadius.circular(8),
                                    border: Border.all(color: const Color(0xFFF59E0B).withOpacity(0.3)),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(LucideIcons.award, size: 13, color: Color(0xFFD97706)),
                                      const SizedBox(width: 4),
                                      Text(
                                        points,
                                        style: const TextStyle(
                                          color: Color(0xFFB45309),
                                          fontWeight: FontWeight.bold,
                                          fontSize: 12,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 22),

                // Primary Action Button
                ElevatedButton.icon(
                  onPressed: () => _handleDetailAction(n),
                  icon: const Icon(LucideIcons.externalLink, size: 16),
                  label: Text(actionLabel),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    minimumSize: const Size(double.infinity, 48),
                    elevation: 0,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                  ),
                ),
                const SizedBox(height: 10),

                // Back Button
                OutlinedButton.icon(
                  onPressed: () => setState(() => _selectedNotification = null),
                  icon: const Icon(LucideIcons.arrowLeft, size: 16),
                  label: const Text('Back to Notifications'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFF475569),
                    minimumSize: const Size(double.infinity, 46),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    side: const BorderSide(color: Color(0xFFCBD5E1)),
                    textStyle: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildTopDragHandle() {
    return Center(
      child: Container(
        margin: const EdgeInsets.only(top: 10, bottom: 6),
        width: 38,
        height: 4,
        decoration: BoxDecoration(
          color: const Color(0xFFCBD5E1),
          borderRadius: BorderRadius.circular(4),
        ),
      ),
    );
  }

  Widget _buildHeader() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 6, 12, 12),
      child: Row(
        children: [
          const Icon(LucideIcons.bell, size: 20, color: Color(0xFF0D9488)),
          const SizedBox(width: 8),
          const Text(
            'Notifications',
            style: TextStyle(
              fontSize: 18,
              fontWeight: FontWeight.bold,
              color: Color(0xFF0F172A),
              letterSpacing: -0.3,
            ),
          ),
          if (_unreadCount > 0) ...[
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(
                color: const Color(0xFF0D9488),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Text(
                '$_unreadCount',
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ],
          const Spacer(),
          if (_unreadCount > 0)
            TextButton(
              onPressed: _markAllRead,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                minimumSize: Size.zero,
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: const Text(
                'Mark all as read',
                style: TextStyle(
                  color: Color(0xFF0D9488),
                  fontSize: 12.5,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          IconButton(
            icon: const Icon(LucideIcons.x, size: 20, color: Color(0xFF64748B)),
            onPressed: () => Navigator.of(context).pop(),
            tooltip: 'Close',
            padding: const EdgeInsets.all(8),
            constraints: const BoxConstraints(),
          ),
        ],
      ),
    );
  }

  Widget _buildEmptyState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: const Color(0xFFF1F5F9),
                shape: BoxShape.circle,
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: const Icon(LucideIcons.bellOff, size: 38, color: Color(0xFF94A3B8)),
            ),
            const SizedBox(height: 16),
            const Text(
              'No notifications yet',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: Color(0xFF334155),
              ),
            ),
            const SizedBox(height: 6),
            const Text(
              "You're all caught up! Booking updates and announcements will appear here.",
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13, color: Color(0xFF94A3B8), height: 1.4),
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
      iconColor = const Color(0xFF2563EB); // Blue
      iconBg = const Color(0xFFEFF6FF);
    } else if (type.contains('queue') ||
        title.toLowerCase().contains('queue') ||
        title.toLowerCase().contains('up next') ||
        title.toLowerCase().contains('checked in')) {
      icon = LucideIcons.users;
      iconColor = const Color(0xFFEA580C); // Orange
      iconBg = const Color(0xFFFFF7ED);
    } else if (type.contains('announcement') ||
        title.toLowerCase().contains('announcement')) {
      icon = LucideIcons.megaphone;
      iconColor = const Color(0xFF9333EA); // Purple
      iconBg = const Color(0xFFFAF5FF);
    } else if (type.contains('loyalty') ||
        type.contains('reward') ||
        title.toLowerCase().contains('stamp') ||
        title.toLowerCase().contains('reward')) {
      icon = LucideIcons.award;
      iconColor = const Color(0xFFD97706); // Amber
      iconBg = const Color(0xFFFFFBEB);
    } else {
      icon = LucideIcons.bell;
      iconColor = const Color(0xFF0D9488); // Teal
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
              // Icon Chip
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
              // Content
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
