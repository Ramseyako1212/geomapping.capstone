import 'dart:async';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:fl_chart/fl_chart.dart';
import 'services/owner_registration_service.dart';
import 'services/auth_service.dart';
import 'screens/owner/queue_management_screen.dart';
import 'screens/owner/staff_management_screen.dart';
import 'screens/owner/shop_profile_screen.dart';
import 'screens/owner/settings_screen.dart';
import 'screens/owner/bookings_management_screen.dart';
import 'screens/owner/feedback_insights_screen.dart';
import 'screens/owner/loyalty_records_screen.dart';
import 'screens/common/notification_screen.dart';
import 'screens/common/notification_panel.dart';

import 'services/notification_service.dart';
import 'services/notification_alert_helper.dart';
import 'services/owner_dashboard_service.dart';
import 'config/live_location_config.dart';
import 'utils/shop_open_status.dart';
import 'package:intl/intl.dart';
import 'widgets/owner_descriptive_analytics_card.dart';

class OwnerDashboardScreen extends StatefulWidget {
  const OwnerDashboardScreen({super.key});

  @override
  State<OwnerDashboardScreen> createState() => _OwnerDashboardScreenState();
}

class _OwnerDashboardScreenState extends State<OwnerDashboardScreen> {
  int _selectedIndex = 0;
  bool _isGateChecking = true;
  final OwnerRegistrationService _ownerRegistrationService = OwnerRegistrationService();
  final AuthService _authService = AuthService();
  Map<String, dynamic> _stats = {};
  final OwnerDashboardService _dashboardService = OwnerDashboardService();

  @override
  void initState() {
    super.initState();
    _checkOwnerRegistrationGate();
    _fetchStats();
  }

  Future<void> _fetchStats() async {
    final result = await _dashboardService.getDashboardStats();
    if (mounted && result['status'] == 'success') {
      setState(() {
        _stats = result['data'];
      });
    }
  }

  Future<void> _checkOwnerRegistrationGate() async {
    final result = await _ownerRegistrationService.getRegistrationStatus();
    if (!mounted) return;

    if (result['status'] != 'success') {
      final code = result['code'];
      if (code == 401 || code == 403) {
        await _authService.signOut();
        if (!mounted) return;
        Future.microtask(() {
          if (mounted) {
            Navigator.of(context, rootNavigator: true).pushNamedAndRemoveUntil('/', (route) => false);
          }
        });
        return;
      }
      // If status check fails, keep owner inside dashboard to avoid dead-end.
      setState(() => _isGateChecking = false);
      return;
    }

    final data = (result['data'] ?? {}) as Map<String, dynamic>;
    final ownerStatus = (data['owner_registration_status'] ?? '').toString().toLowerCase();
    final latest = data['latest_shop_registration'] as Map<String, dynamic>?;
    final latestStatus = (latest?['status'] ?? '').toString().toLowerCase();

    if (ownerStatus == 'approved' || latestStatus == 'approved') {
      setState(() => _isGateChecking = false);
      return;
    }

    if (latest == null || latestStatus.isEmpty) {
      Navigator.pushReplacementNamed(context, '/owner-shop-registration');
      return;
    }

    if (latestStatus == 'pending' || latestStatus == 'under_review') {
      Navigator.pushReplacementNamed(context, '/owner-pending-approval');
      return;
    }

    if (latestStatus == 'rejected' || ownerStatus == 'rejected') {
      Navigator.pushReplacementNamed(context, '/owner-pending-approval');
      return;
    }

    // Fallback for any unknown status.
    Navigator.pushReplacementNamed(context, '/owner-shop-registration');
  }

  @override
  Widget build(BuildContext context) {
    if (_isGateChecking) {
      return const Scaffold(
        backgroundColor: Color(0xFFF8FAFC),
        body: Center(
          child: CircularProgressIndicator(color: Color(0xFF0D9488)),
        ),
      );
    }

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        if (_selectedIndex != 0) {
          setState(() => _selectedIndex = 0);
          return;
        }
        SystemNavigator.pop();
      },
      child: Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: IndexedStack(
        index: _selectedIndex,
        children: [
          _OwnerDashboardHome(
            onNavigate: (index) => setState(() => _selectedIndex = index),
            initialStats: _stats,
          ),
          const QueueManagementScreen(),
          const BookingsManagementScreen(),
          const StaffManagementScreen(),
          const ShopProfileScreen(),
          const SettingsScreen(),
        ],
      ),
      bottomNavigationBar: _OwnerBottomNavigationBar(
        selectedIndex: _selectedIndex,
        pendingBookingsCount: (_stats['pending_bookings_count'] ?? 0) as int,
        onSelected: (index) {
          setState(() => _selectedIndex = index);
          if (index == 0) _fetchStats();
        },
      ),
    ),
    );
  }
}

class _OwnerBottomNavigationBar extends StatelessWidget {
  final int selectedIndex;
  final int pendingBookingsCount;
  final ValueChanged<int> onSelected;

  const _OwnerBottomNavigationBar({
    required this.selectedIndex,
    required this.pendingBookingsCount,
    required this.onSelected,
  });

  @override
  Widget build(BuildContext context) {
    final screenWidth = MediaQuery.sizeOf(context).width;
    final compact = screenWidth < 380;
    final iconSize = compact ? 20.0 : 22.0;
    final textSize = compact ? 9.0 : 10.0;

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.05),
            blurRadius: 16,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: compact ? 4 : 6, vertical: 6),
          child: Row(
            children: [
              _OwnerBottomNavItem(
                icon: LucideIcons.layoutGrid,
                label: 'Dashboard',
                isActive: selectedIndex == 0,
                iconSize: iconSize,
                textSize: textSize,
                onTap: () => onSelected(0),
              ),
              _OwnerBottomNavItem(
                icon: LucideIcons.users,
                label: 'Queue',
                isActive: selectedIndex == 1,
                iconSize: iconSize,
                textSize: textSize,
                onTap: () => onSelected(1),
              ),
              _OwnerBottomNavItem(
                icon: LucideIcons.calendarCheck,
                label: 'Bookings',
                badgeCount: pendingBookingsCount,
                isActive: selectedIndex == 2,
                iconSize: iconSize,
                textSize: textSize,
                onTap: () => onSelected(2),
              ),
              _OwnerBottomNavItem(
                icon: LucideIcons.userCog,
                label: 'Staff',
                isActive: selectedIndex == 3,
                iconSize: iconSize,
                textSize: textSize,
                onTap: () => onSelected(3),
              ),
              _OwnerBottomNavItem(
                icon: LucideIcons.store,
                label: 'Shop',
                isActive: selectedIndex == 4,
                iconSize: iconSize,
                textSize: textSize,
                onTap: () => onSelected(4),
              ),
              _OwnerBottomNavItem(
                icon: LucideIcons.settings,
                label: 'Settings',
                isActive: selectedIndex == 5,
                iconSize: iconSize,
                textSize: textSize,
                onTap: () => onSelected(5),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _OwnerBottomNavItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isActive;
  final int badgeCount;
  final double iconSize;
  final double textSize;
  final VoidCallback onTap;

  const _OwnerBottomNavItem({
    required this.icon,
    required this.label,
    required this.isActive,
    required this.iconSize,
    required this.textSize,
    required this.onTap,
    this.badgeCount = 0,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Stack(
                clipBehavior: Clip.none,
                children: [
                  Container(
                    padding: const EdgeInsets.all(6),
                    decoration: BoxDecoration(
                      color: isActive ? const Color(0xFFE2F7F5) : Colors.transparent,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(
                      icon,
                      size: iconSize,
                      color: isActive ? const Color(0xFF0D9488) : const Color(0xFF64748B),
                    ),
                  ),
                  if (badgeCount > 0)
                    Positioned(
                      top: -4,
                      right: -6,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0D9488),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        constraints: const BoxConstraints(minWidth: 14, minHeight: 14),
                        child: Text(
                          '$badgeCount',
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 8,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 2),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: textSize,
                  height: 1.1,
                  fontWeight: isActive ? FontWeight.w700 : FontWeight.w600,
                  color: isActive ? const Color(0xFF0D9488) : const Color(0xFF64748B),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _OwnerDashboardHome extends StatefulWidget {
  final void Function(int index) onNavigate;
  final Map<String, dynamic>? initialStats;
  const _OwnerDashboardHome({required this.onNavigate, this.initialStats});

  @override
  State<_OwnerDashboardHome> createState() => _OwnerDashboardHomeState();
}

class _OwnerDashboardHomeState extends State<_OwnerDashboardHome>
    with WidgetsBindingObserver {
  String _userName = 'Owner';
  String _userPhone = '';
  Map<String, dynamic> _stats = {};
  Map<String, dynamic> _queueStats = {};
  int _unreadNotifications = 0;
  bool _isLoadingStats = true;
  bool? _shopIsOpen;
  List<dynamic> _operatingHours = const [];
  String _manualStatus = 'open';
  bool _acceptingBookings = true;
  bool _isUpdatingManualStatus = false;
  String _shopHoursLabel = '';
  String _shopDayLabel = '';
  Timer? _notificationPollTimer;
  bool _appInForeground = true;
  final OwnerDashboardService _dashboardService = OwnerDashboardService();
  final NotificationService _notificationService = NotificationService();

  @override
  void didUpdateWidget(_OwnerDashboardHome oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialStats != null && widget.initialStats != oldWidget.initialStats) {
      setState(() {
        _stats = widget.initialStats!;
      });
    }
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (widget.initialStats != null) {
      _stats = widget.initialStats!;
    }
    _loadData();
    _notificationPollTimer = Timer.periodic(
      LiveLocationConfig.ownerNotificationPollInterval,
      (_) {
        if (!_appInForeground || !mounted) return;
        _fetchNotificationCount();
      },
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final wasForeground = _appInForeground;
    _appInForeground = state == AppLifecycleState.resumed;
    if (!wasForeground && _appInForeground && mounted) {
      _fetchNotificationCount();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _notificationPollTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadData() async {
    setState(() => _isLoadingStats = true);
    await Future.wait([
      _loadUserName(),
      _fetchStats(),
      _fetchQueueStats(),
      _fetchNotificationCount(),
    ]);
    if (mounted) setState(() => _isLoadingStats = false);
  }

  Future<void> _fetchStats() async {
    final result = await _dashboardService.getDashboardStats();
    if (mounted && result['status'] == 'success') {
      setState(() {
        _stats = result['data'];
      });
    }
  }

  Future<void> _fetchQueueStats() async {
    final result = await _dashboardService.getQueueStats();
    if (mounted && result['status'] == 'success') {
      setState(() {
        _queueStats = result['data'];
      });
    }
  }

  Future<void> _fetchNotificationCount() async {
    final unread =
        await NotificationAlertHelper.pollUnreadAndAlert(_notificationService, role: 'owner');
    if (mounted) {
      setState(() => _unreadNotifications = unread);
    }
  }

  Future<void> _loadUserName() async {
    // Prefer owner_profile.full_name (e.g. "Arman Uy") over Google/local cache
    // (e.g. "Ramz Insoma") so the header matches Owner Information in shop profile.
    String name = 'Owner';
    String phone = '';
    final profileResult = await _dashboardService.getShopProfile();
    if (profileResult['status'] == 'success') {
      final data = profileResult['data'] as Map<String, dynamic>;
      final owner = (data['owner'] ?? {}) as Map<String, dynamic>;
      final shop = (data['shop'] ?? {}) as Map<String, dynamic>;
      final profileName = owner['full_name']?.toString().trim() ?? '';
      final profilePhone = (owner['contact_number'] ?? shop['contact_number'])?.toString().trim() ?? '';
      if (profileName.isNotEmpty) {
        name = profileName;
      }
      if (profilePhone.isNotEmpty) {
        phone = profilePhone;
      }

      final hours = (data['operating_hours'] as List?) ?? const [];
      final apiOpen = data['is_open'] is bool ? data['is_open'] as bool : null;
      final manualStatus = (data['manual_status'] ?? 'open').toString().toLowerCase();
      final acceptingBookings = data['accepting_bookings'] is bool
          ? data['accepting_bookings'] as bool
          : manualStatus != 'busy';
      final today = data['today_hours'] is Map
          ? Map<String, dynamic>.from(data['today_hours'] as Map)
          : ShopOpenStatus.todayHours(hours);
      if (mounted) {
        setState(() {
          _operatingHours = hours;
          _shopIsOpen = ShopOpenStatus.isOpen(hours, apiIsOpen: apiOpen);
          _manualStatus = ['open', 'busy', 'closed'].contains(manualStatus)
              ? manualStatus
              : 'open';
          _acceptingBookings = acceptingBookings;
          _shopDayLabel = ShopOpenStatus.todayLabel();
          _shopHoursLabel = ShopOpenStatus.hoursLabel(today);
        });
      }
    }
    if (name == 'Owner') {
      final fallback = await AuthService().getUserName();
      if (fallback.trim().isNotEmpty && fallback != 'Guest User') {
        name = fallback.trim();
      }
    }
    if (phone.isEmpty) {
      final phoneFallback = await AuthService().getUserPhone();
      if (phoneFallback != null && phoneFallback.trim().isNotEmpty) {
        phone = phoneFallback.trim();
      }
    }
    if (mounted) {
      setState(() {
        _userName = name;
        _userPhone = phone;
      });
    }
  }

  Future<void> _setManualStatus(String status) async {
    if (_isUpdatingManualStatus || status == _manualStatus) return;
    setState(() => _isUpdatingManualStatus = true);
    final result = await _dashboardService.updateSettings({'manual_status': status});
    if (!mounted) return;
    setState(() => _isUpdatingManualStatus = false);
    if (result['status'] == 'success') {
      final data = result['data'] as Map<String, dynamic>? ?? {};
      final updated = (data['manual_status'] ?? status).toString().toLowerCase();
      setState(() {
        _manualStatus = ['open', 'busy', 'closed'].contains(updated) ? updated : status;
        _acceptingBookings = _manualStatus != 'busy';
        _shopIsOpen = _manualStatus != 'closed' && ShopOpenStatus.isOpen(_operatingHours);
      });
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(result['message']?.toString() ?? 'Failed to update shop status'),
          backgroundColor: const Color(0xFFEF4444),
        ),
      );
    }
  }

  ({Color bg, Color border, Color title, Color subtitle, String label, IconData icon}) _manualStatusStyle() {
    if (_shopIsOpen == false) {
      return (
        bg: const Color(0xFFFEF2F2),
        border: const Color(0xFFFECACA),
        title: const Color(0xFF991B1B),
        subtitle: const Color(0xFFB91C1C),
        label: 'Shop is CLOSED',
        icon: LucideIcons.store,
      );
    }
    switch (_manualStatus) {
      case 'busy':
        return (
          bg: const Color(0xFFFFFBEB),
          border: const Color(0xFFFDE68A),
          title: const Color(0xFF92400E),
          subtitle: const Color(0xFFB45309),
          label: 'Shop is BUSY',
          icon: LucideIcons.clock,
        );
      case 'closed':
        return (
          bg: const Color(0xFFFEF2F2),
          border: const Color(0xFFFECACA),
          title: const Color(0xFF991B1B),
          subtitle: const Color(0xFFB91C1C),
          label: 'Shop is CLOSED',
          icon: LucideIcons.store,
        );
      default:
        return (
          bg: const Color(0xFFECFDF5),
          border: const Color(0xFFA7F3D0),
          title: const Color(0xFF065F46),
          subtitle: const Color(0xFF047857),
          label: 'Shop is OPEN',
          icon: LucideIcons.store,
        );
    }
  }

  Widget _buildManualStatusChip(String value, String label, Color activeColor) {
    final selected = _manualStatus == value;
    return Expanded(
      child: Material(
        color: selected ? activeColor.withValues(alpha: 0.15) : Colors.white,
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          onTap: _isUpdatingManualStatus ? null : () => _setManualStatus(value),
          borderRadius: BorderRadius.circular(10),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 8),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: selected ? activeColor : const Color(0xFFE2E8F0),
                width: selected ? 1.5 : 1,
              ),
            ),
            child: Text(
              label,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                color: selected ? activeColor : const Color(0xFF64748B),
                letterSpacing: 0.3,
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildStaffSummaryItem(Map<String, dynamic> staff) {
    final score = (staff['productivity_score'] ?? 0.0).toDouble();
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 16,
            backgroundColor: const Color(0xFF0D9488).withOpacity(0.1),
            child: Text(
              (staff['full_name'] ?? '?')[0].toUpperCase(),
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0D9488)),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(staff['full_name'] ?? 'Unknown', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
                Text(staff['position'] ?? 'Staff', style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
              ],
            ),
          ),
          // Efficiency column removed
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {

    final points = _stats['points_tracking'] ?? {};
    final topStaff = _stats['productivity_summary'] as List? ?? [];
    final weeklyRaw = _stats['weekly_activity'] as List? ?? [0, 0, 0, 0, 0, 0, 0];
    final weeklyActivity = List<double>.generate(
      7,
      (i) => i < weeklyRaw.length ? (weeklyRaw[i] as num).toDouble() : 0,
    );
    final weeklyMax = weeklyActivity.fold<double>(0, math.max);
    final chartMaxY = weeklyMax <= 0 ? 4.0 : (weeklyMax * 1.25).ceilToDouble();

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: Colors.white,
        elevation: 0,
        scrolledUnderElevation: 0,
        titleSpacing: 16,
        centerTitle: false,
        title: Row(
          children: [
            CircleAvatar(
              radius: 20,
              backgroundColor: const Color(0xFFE8F5F3),
              child: Text(
                _userName.trim().isNotEmpty ? _userName.trim()[0].toUpperCase() : 'O',
                style: const TextStyle(
                  color: Color(0xFF0D9488),
                  fontWeight: FontWeight.bold,
                  fontSize: 16,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    _userName.trim().isEmpty ? 'Owner' : _userName.trim(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Color(0xFF0F172A),
                      fontWeight: FontWeight.w700,
                      fontSize: 16,
                    ),
                  ),
                  if (_userPhone.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Row(
                        children: [
                          const Icon(LucideIcons.phone, size: 11, color: Color(0xFF0D9488)),
                          const SizedBox(width: 4),
                          Text(
                            _userPhone,
                            style: const TextStyle(
                              color: Color(0xFF64748B),
                              fontSize: 12,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          Stack(
            children: [
              IconButton(
                icon: const Icon(LucideIcons.bell, color: Color(0xFF94A3B8)),
                onPressed: () async {
                  await NotificationPanel.show(
                    context,
                    role: 'owner',
                    onCountChanged: (count) {
                      if (mounted) {
                        setState(() => _unreadNotifications = count);
                      }
                    },
                  );
                  _fetchNotificationCount();
                },
              ),
              if (_unreadNotifications > 0)
                Positioned(
                  right: 8, top: 8,
                  child: Container(
                    padding: const EdgeInsets.all(2),
                    decoration: const BoxDecoration(color: Colors.red, shape: BoxShape.circle),
                    constraints: const BoxConstraints(minWidth: 14, minHeight: 14),
                    child: Text(
                      '$_unreadNotifications',
                      style: const TextStyle(color: Colors.white, fontSize: 8, fontWeight: FontWeight.bold),
                      textAlign: TextAlign.center,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _loadData,
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                "Today's Overview",
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
              ),
              const SizedBox(height: 4),
              Row(
                children: [
                  const Icon(LucideIcons.calendar, size: 14, color: Color(0xFF94A3B8)),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      DateFormat('EEEE, MMMM d, y').format(DateTime.now()),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                    ),
                  ),
                ],
              ),
              if (_shopIsOpen != null) ...[
                const SizedBox(height: 10),
                Builder(builder: (context) {
                  final style = _manualStatusStyle();
                  return Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                    decoration: BoxDecoration(
                      color: style.bg,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: style.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Icon(style.icon, size: 16, color: style.title),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    style.label,
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                      color: style.title,
                                    ),
                                  ),
                                  Text(
                                    '$_shopDayLabel · $_shopHoursLabel',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(fontSize: 11, color: style.subtitle),
                                  ),
                                  if (!_acceptingBookings) ...[
                                    const SizedBox(height: 4),
                                    Text(
                                      'New bookings are off',
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w700,
                                        color: style.subtitle,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            if (_isUpdatingManualStatus)
                              const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF0D9488)),
                              )
                            else
                              TextButton(
                                onPressed: () => widget.onNavigate(4),
                                style: TextButton.styleFrom(
                                  foregroundColor: const Color(0xFF0D9488),
                                  padding: const EdgeInsets.symmetric(horizontal: 8),
                                  minimumSize: Size.zero,
                                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                                ),
                                child: const Text(
                                  'Hours',
                                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
                                ),
                              ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            _buildManualStatusChip('open', 'Open', const Color(0xFF059669)),
                            const SizedBox(width: 6),
                            _buildManualStatusChip('busy', 'Busy', const Color(0xFFD97706)),
                            const SizedBox(width: 6),
                            _buildManualStatusChip('closed', 'Closed', const Color(0xFFDC2626)),
                          ],
                        ),
                      ],
                    ),
                  );
                }),
              ],
              const SizedBox(height: 16),

              // Stats Grid
              GridView.count(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisCount: 2,
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
                childAspectRatio: 1.05,
                children: [
                  StatCard(
                    title: 'Active Queue',
                    value: '${(_queueStats['active']?['total'] ?? 0)}',
                    subtitle: 'customers waiting',
                    icon: LucideIcons.users,
                  ),
                  StatCard(
                    title: '30d Revenue',
                    value: '₱${NumberFormat('#,##0').format((_stats['revenue_30d'] as num?) ?? 0)}',
                    subtitle: 'completed services',
                    icon: LucideIcons.wallet,
                  ),
                  StatCard(
                    title: 'Points Earned',
                    value: '${points['granted_30d'] ?? '0'}',
                    subtitle: 'granted this month',
                    icon: LucideIcons.sparkles,
                  ),
                  StatCard(
                    title: 'Pending Requests',
                    value: '${_stats['pending_bookings_count'] ?? '0'}',
                    subtitle: 'new bookings to accept',
                    icon: LucideIcons.calendarClock,
                  ),
                ],
              ),

              const SizedBox(height: 24),

              // Workforce Section removed


            // Workforce Action Card
            GestureDetector(
              onTap: () => Navigator.pushNamed(context, '/employee-management'),
              child: Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [Color(0xFF0D9488), Color(0xFF0F172A)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(
                  children: [
                    const Icon(LucideIcons.users, color: Colors.white, size: 32),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: const [
                          Text(
                            'Manage Workforce',
                            style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 18),
                          ),
                          Text(
                            'Manage staff and assignments',
                            style: TextStyle(color: Colors.white70, fontSize: 13),
                          ),
                        ],
                      ),
                    ),
                    const Icon(LucideIcons.chevronRight, color: Colors.white),
                  ],
                ),
              ),
            ),

            const SizedBox(height: 24),

            const OwnerDescriptiveAnalyticsCard(),

            const SizedBox(height: 24),

            // Weekly Chart Card
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              "This Week's Activity",
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                            ),
                            Text(
                              'Completed washes (last 7 days)',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
                            ),
                          ],
                        ),
                      ),
                      TextButton(
                        onPressed: () {},
                        child: const Text('View All', style: TextStyle(color: Color(0xFF0D9488), fontSize: 12)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  if (weeklyMax <= 0)
                    SizedBox(
                      height: 150,
                      child: Center(
                        child: Text(
                          _isLoadingStats
                              ? 'Loading activity...'
                              : 'No completed washes in the last 7 days.\nMark queue entries as Served to track activity.',
                          textAlign: TextAlign.center,
                          style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8), height: 1.4),
                        ),
                      ),
                    )
                  else
                    SizedBox(
                      height: 150,
                      child: LineChart(
                        LineChartData(
                          minY: 0,
                          maxY: chartMaxY,
                          gridData: FlGridData(show: false),
                          titlesData: FlTitlesData(
                            rightTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                            topTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                            leftTitles: AxisTitles(
                              sideTitles: SideTitles(
                                showTitles: true,
                                reservedSize: 22,
                                interval: chartMaxY <= 4 ? 1 : (chartMaxY / 4).ceilToDouble(),
                                getTitlesWidget: (value, meta) => Text(
                                  value.toInt().toString(),
                                  style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8)),
                                ),
                              ),
                            ),
                            bottomTitles: AxisTitles(
                              sideTitles: SideTitles(
                                showTitles: true,
                                getTitlesWidget: (value, meta) {
                                  final now = DateTime.now();
                                  final days = List.generate(
                                    7,
                                    (index) => DateFormat('E')
                                        .format(now.subtract(Duration(days: 6 - index)))
                                        .substring(0, 1),
                                  );
                                  if (value >= 0 && value < days.length) {
                                    return Text(
                                      days[value.toInt()],
                                      style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8)),
                                    );
                                  }
                                  return const Text('');
                                },
                              ),
                            ),
                          ),
                          borderData: FlBorderData(show: false),
                          lineBarsData: [
                            LineChartBarData(
                              spots: List.generate(
                                7,
                                (i) => FlSpot(i.toDouble(), weeklyActivity[i]),
                              ),
                              // Straight segments — curved splines dip below 0 when
                              // the week is flat then spikes (e.g. 0,0,0,0,0,0,3).
                              isCurved: false,
                              color: const Color(0xFF0D9488),
                              barWidth: 3,
                              dotData: FlDotData(show: weeklyMax <= 6),
                              belowBarData: BarAreaData(
                                show: true,
                                color: const Color(0xFF0D9488).withOpacity(0.1),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),

            const SizedBox(height: 24),

            // Quick Actions
            const Text(
              "Quick Actions",
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
            ),
            const SizedBox(height: 16),
            GridView.count(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisCount: 3,
              crossAxisSpacing: 8,
              mainAxisSpacing: 8,
              childAspectRatio: 0.9,
              children: [
                _QuickActionButton(
                  label: 'Queue',
                  icon: LucideIcons.users,
                  onTap: () => widget.onNavigate(1),
                ),
                _QuickActionButton(
                  label: 'Bookings',
                  icon: LucideIcons.calendarCheck,
                  onTap: () => widget.onNavigate(2),
                  badgeCount: _stats['pending_bookings_count'] ?? 0,
                ),
                _QuickActionButton(
                  label: 'Staff',
                  icon: LucideIcons.userCog,
                  onTap: () => widget.onNavigate(3),
                ),
                _QuickActionButton(
                  label: 'Shop',
                  icon: LucideIcons.store,
                  onTap: () => widget.onNavigate(4),
                ),
                _QuickActionButton(
                  label: 'Loyalty',
                  icon: LucideIcons.sparkles,
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const LoyaltyRecordsScreen()),
                  ),
                ),
                _QuickActionButton(
                  label: 'Feedback',
                  icon: LucideIcons.messageSquare,
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const FeedbackInsightsScreen()),
                  ),
                ),
              ],
            ),

          ],
        ),
      ),
    ),
  );
}
}

// Placeholder page removed — replaced by real screens

/// Shared owner dashboard accent (Today's Overview + Quick Actions).
abstract final class _OwnerDashTheme {
  static const accent = Color(0xFF0D9488);
  static const accentSurface = Color(0xFFE8F5F3);
}

class StatCard extends StatelessWidget {
  final String title;
  final String value;
  final String subtitle;
  final IconData icon;
  final String? trend;

  const StatCard({
    super.key,
    required this.title,
    required this.value,
    required this.subtitle,
    required this.icon,
    this.trend,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(
                  color: _OwnerDashTheme.accentSurface,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, color: _OwnerDashTheme.accent, size: 18),
              ),
              if (trend != null) ...[
                const Spacer(),
                Text(
                  trend!,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.bold,
                    color: trend!.startsWith('+') ? const Color(0xFF0D9488) : const Color(0xFF94A3B8),
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: 8),
          Expanded(
            child: Align(
              alignment: Alignment.bottomLeft,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(
                      value,
                      maxLines: 1,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: Color(0xFF0F172A),
                        height: 1.1,
                      ),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFF64748B),
                      fontWeight: FontWeight.w500,
                      height: 1.2,
                    ),
                  ),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 9, color: Color(0xFF94A3B8), height: 1.2),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _QuickActionButton extends StatelessWidget {

  final String label;
  final IconData icon;
  final VoidCallback onTap;
  final int badgeCount;

  const _QuickActionButton({
    required this.label,
    required this.icon,
    required this.onTap,
    this.badgeCount = 0,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Badge(
              label: Text('$badgeCount'),
              isLabelVisible: badgeCount > 0,
              backgroundColor: _OwnerDashTheme.accent,
              child: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: _OwnerDashTheme.accentSurface,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: _OwnerDashTheme.accent, size: 20),
              ),
            ),
            const SizedBox(height: 8),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: Color(0xFF334155),
                  fontWeight: FontWeight.w600,
                  fontSize: 12,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
