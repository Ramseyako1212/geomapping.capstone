import 'package:flutter/material.dart';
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

import 'services/notification_service.dart';
import 'services/owner_dashboard_service.dart';
import 'package:intl/intl.dart';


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
      Navigator.pushReplacementNamed(context, '/owner-shop-registration');
      return;
    }

    // Fallback for any unknown status.
    Navigator.pushReplacementNamed(context, '/owner-shop-registration');
  }

  Widget _buildPage() {
    switch (_selectedIndex) {
      case 0:
        return _OwnerDashboardHome(
          onNavigate: (index) => setState(() => _selectedIndex = index),
          initialStats: _stats,
        );
      case 1:
        return const QueueManagementScreen();
      case 2:
        return const BookingsManagementScreen();
      case 3:
        return const StaffManagementScreen();
      case 4:
        return const ShopProfileScreen();
      case 5:
        return const SettingsScreen();
      default:
        return _OwnerDashboardHome(
          onNavigate: (index) => setState(() => _selectedIndex = index),
          initialStats: _stats,
        );
    }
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

    return Scaffold(
      body: _buildPage(),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _selectedIndex,
        onDestinationSelected: (index) {
          setState(() => _selectedIndex = index);
          if (index == 0) _fetchStats();
        },
        height: 74,
        backgroundColor: Colors.white,
        indicatorColor: const Color(0xFFE2F7F5),
        destinations: [
          const NavigationDestination(icon: Icon(LucideIcons.layoutGrid), label: 'Dashboard'),
          const NavigationDestination(icon: Icon(LucideIcons.users), label: 'Queue'),
          NavigationDestination(
            icon: Badge(
              label: Text('${_stats['pending_bookings_count'] ?? '0'}'),
              isLabelVisible: (_stats['pending_bookings_count'] ?? 0) > 0,
              child: const Icon(LucideIcons.calendarCheck),
            ),
            label: 'Bookings',
          ),
          NavigationDestination(icon: Icon(LucideIcons.userCog), label: 'Staff'),
          NavigationDestination(icon: Icon(LucideIcons.store), label: 'Shop'),
          NavigationDestination(icon: Icon(LucideIcons.settings), label: 'Settings'),
        ],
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

class _OwnerDashboardHomeState extends State<_OwnerDashboardHome> {
  String _userName = 'Owner';
  Map<String, dynamic> _stats = {};
  Map<String, dynamic> _queueStats = {};
  int _unreadNotifications = 0;
  bool _isLoadingStats = true;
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
    if (widget.initialStats != null) {
      _stats = widget.initialStats!;
    }
    _loadData();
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
    final result = await _notificationService.getNotifications();
    if (mounted && result['status'] == 'success') {
      final list = result['data'] as List;
      setState(() {
        _unreadNotifications = list.where((n) => n['is_read'] == false).length;
      });
    }
  }

  Future<void> _loadUserName() async {
    final name = await AuthService().getUserName();
    if (mounted) {
      setState(() {
        _userName = name;
      });
    }
  }

  Widget _buildStaffSummaryItem(Map<String, dynamic> staff) {
    final score = (staff['productivity_score'] ?? 0.0).toDouble();
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(
        color: Colors.white, borderRadius: BorderRadius.circular(16),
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
                Text(staff['position'] ?? 'Staff', style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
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
    final weeklyActivity = _stats['weekly_activity'] as List? ?? [0, 0, 0, 0, 0, 0, 0];

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        titleSpacing: 12,
        title: Row(
          children: [
            CircleAvatar(
              radius: 18,
              backgroundColor: const Color(0xFF0D9488).withOpacity(0.1),
              child: Text(
                _userName.trim().isNotEmpty ? _userName.trim()[0].toUpperCase() : 'O',
                style: const TextStyle(
                  color: Color(0xFF0D9488),
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Welcome back,',
                    style: TextStyle(
                      fontSize: 11,
                      height: 1.1,
                      color: Color(0xFF64748B),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    _userName.trim().isEmpty ? 'Owner' : _userName.trim(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Color(0xFF0F172A),
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                      height: 1.15,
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
                icon: const Icon(LucideIcons.bell, color: Color(0xFF64748B)),
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const NotificationScreen()),
                ).then((_) => _fetchNotificationCount()),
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
                  const Icon(LucideIcons.calendar, size: 14, color: Color(0xFF64748B)),
                  const SizedBox(width: 6),
                  Text(
                    DateFormat('EEEE, MMMM d, y').format(DateTime.now()),
                    style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              // Stats Grid
              GridView.count(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                crossAxisCount: 2,
                crossAxisSpacing: 12,
                mainAxisSpacing: 12,
                childAspectRatio: 1.3,
                children: [
                  StatCard(
                    title: 'Active Queue',
                    value: '${(_queueStats['active']?['total'] ?? 0)}',
                    subtitle: 'customers waiting',
                    icon: LucideIcons.users,
                    color: Colors.blue,
                  ),
                  StatCard(
                    title: '30d Revenue',
                    value: '₱${_stats['revenue_30d'] ?? '0'}',
                    subtitle: 'completed services',
                    icon: LucideIcons.wallet,
                    color: Colors.green,
                  ),
                  StatCard(
                    title: 'Points Earned',
                    value: '${points['granted_30d'] ?? '0'}',
                    subtitle: 'granted this month',
                    icon: LucideIcons.sparkles,
                    color: Colors.purple,
                  ),
                  StatCard(
                    title: 'Pending Requests',
                    value: '${_stats['pending_bookings_count'] ?? '0'}',
                    subtitle: 'new bookings to accept',
                    icon: LucideIcons.calendarClock,
                    color: Colors.red,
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
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        "This Week's Activity",
                        style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold),
                      ),
                      TextButton(
                        onPressed: () {},
                        child: const Text('View All', style: TextStyle(color: Color(0xFF0D9488), fontSize: 12)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    height: 150,
                    child: LineChart(
                      LineChartData(
                        gridData: FlGridData(show: false),
                        titlesData: FlTitlesData(
                          rightTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                          topTitles: AxisTitles(sideTitles: SideTitles(showTitles: false)),
                          leftTitles: AxisTitles(
                            sideTitles: SideTitles(
                              showTitles: true,
                              reservedSize: 22,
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
                                final days = List.generate(7, (index) => DateFormat('E').format(now.subtract(Duration(days: 6 - index))).substring(0, 1));
                                if (value >= 0 && value < days.length) {
                                  return Text(days[value.toInt()], style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8)));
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
                              (i) => FlSpot(i.toDouble(), (weeklyActivity[i] as num).toDouble()),
                            ),
                            isCurved: true,
                            color: const Color(0xFF0D9488),
                            barWidth: 3,
                            dotData: FlDotData(show: false),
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
              childAspectRatio: 1.0,
              children: [
                _QuickActionButton(
                  label: 'Queue',
                  icon: LucideIcons.users,
                  color: const Color(0xFF0D9488),
                  onTap: () => widget.onNavigate(1),
                ),
                _QuickActionButton(
                  label: 'Bookings',
                  icon: LucideIcons.calendarCheck,
                  color: const Color(0xFF2563EB),
                  onTap: () => widget.onNavigate(2),
                  badgeCount: _stats['pending_bookings_count'] ?? 0,
                ),
                _QuickActionButton(
                  label: 'Staff',
                  icon: LucideIcons.userCog,
                  color: const Color(0xFF8B5CF6),
                  onTap: () => widget.onNavigate(3),
                ),
                _QuickActionButton(
                  label: 'Shop',
                  icon: LucideIcons.store,
                  color: const Color(0xFF3B82F6),
                  onTap: () => widget.onNavigate(4),
                ),
                _QuickActionButton(
                  label: 'Loyalty',
                  icon: LucideIcons.sparkles,
                  color: const Color(0xFFF59E0B),
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const LoyaltyRecordsScreen()),
                  ),
                ),
                _QuickActionButton(
                  label: 'Feedback',
                  icon: LucideIcons.messageSquare,
                  color: const Color(0xFFEC4899),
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

class StatCard extends StatelessWidget {
  final String title;
  final String value;
  final String subtitle;
  final IconData icon;
  final Color color;
  final String? trend;

  const StatCard({
    super.key,
    required this.title,
    required this.value,
    required this.subtitle,
    required this.icon,
    required this.color,
    this.trend,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: color.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, color: color, size: 20),
              ),
              if (trend != null)
                Text(
                  trend!,
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.bold,
                    color: trend!.startsWith('+') ? Colors.green : Colors.red,
                  ),
                ),
            ],
          ),
          const Spacer(),
          Text(
            value,
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
          ),
          Text(
            title,
            style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
          ),
          const SizedBox(height: 2),
          Text(
            subtitle,
            style: const TextStyle(fontSize: 9, color: Color(0xFF94A3B8)),
          ),
        ],
      ),
    );
  }
}

class _QuickActionButton extends StatelessWidget {
  final String label;
  final IconData icon;
  final Color color;
  final VoidCallback onTap;
  final int badgeCount;

  const _QuickActionButton({
    required this.label,
    required this.icon,
    required this.color,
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
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.02),
              blurRadius: 8,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Badge(
              label: Text('$badgeCount'),
              isLabelVisible: badgeCount > 0,
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: color.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: color, size: 24),
              ),
            ),
            const SizedBox(height: 10),
            Text(
              label,
              style: const TextStyle(
                color: Color(0xFF0F172A),
                fontWeight: FontWeight.bold,
                fontSize: 12,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
