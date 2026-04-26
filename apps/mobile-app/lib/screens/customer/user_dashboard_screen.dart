import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../services/rewards_service.dart';
import '../../services/booking_service.dart';

class UserDashboardScreen extends StatefulWidget {
  const UserDashboardScreen({super.key});

  @override
  State<UserDashboardScreen> createState() => _UserDashboardScreenState();
}

class _UserDashboardScreenState extends State<UserDashboardScreen> {
  final AuthService _authService = AuthService();
  final RewardsService _rewardsService = RewardsService();
  final BookingService _bookingService = BookingService();
  
  String _userName = 'Loading...';
  int _points = 0;
  int _washes = 0;
  Map<String, dynamic>? _activeQueueEntry;
  bool _isQueueLoading = true;

  @override
  void initState() {
    super.initState();
    _loadUserName();
    _loadStats();
    _loadQueueStatus();
  }

  Future<void> _loadUserName() async {
    final name = await _authService.getUserName();
    if (mounted) setState(() => _userName = name);
  }

  Future<void> _loadStats() async {
    final res = await _rewardsService.getMyRewards();
    if (!mounted) return;
    if (res['status'] == 'success') {
      final rewards = res['rewards'] as Map<String, dynamic>?;
      setState(() {
        _points = int.tryParse(rewards?['current_balance']?.toString() ?? '0') ?? 0;
        _washes = int.tryParse(res['total_services']?.toString() ?? '0') ?? 0;
      });
    }
  }

  Future<void> _loadQueueStatus() async {
    setState(() => _isQueueLoading = true);
    final res = await _bookingService.getMyBookings(filter: 'active');
    if (!mounted) return;
    
    setState(() {
      _isQueueLoading = false;
      if (res['status'] == 'success' && res['active'] is List) {
        final List<dynamic> active = res['active'];
        if (active.isNotEmpty) {
          // Find the first booking that is actually in the live queue
          _activeQueueEntry = active.firstWhere(
            (a) => a is Map && a['queue'] != null && ['waiting', 'called', 'in_service'].contains(a['queue']['queue_status']),
            orElse: () => null,
          );
        }
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: RefreshIndicator(
        onRefresh: () async {
          await Future.wait([_loadStats(), _loadQueueStatus()]);
        },
        color: const Color(0xFF0D9488),
        child: CustomScrollView(
          slivers: [
            _buildSliverAppBar(),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.all(24.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (_activeQueueEntry != null) ...[
                      _buildLiveQueueCard(),
                      const SizedBox(height: 32),
                    ],
                    _buildStatsGrid(),
                    const SizedBox(height: 32),
                    _buildGarageSection(),
                    const SizedBox(height: 32),
                    _buildPreferencesSection(),
                    const SizedBox(height: 32),
                    _buildLogoutButton(),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildSliverAppBar() {
    return SliverAppBar(
      expandedHeight: 280,
      floating: false,
      pinned: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(56)),
      ),
      flexibleSpace: FlexibleSpaceBar(
        background: Stack(
          alignment: Alignment.center,
          children: [
            // Decorative Blur Background
            Positioned(
              top: 50,
              child: Container(
                width: 250,
                height: 250,
                decoration: BoxDecoration(
                  color: const Color(0xFFDCEBFF).withOpacity(0.3),
                  shape: BoxShape.circle,
                ),
              ),
            ),
            Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const SizedBox(height: 40),
                // Avatar
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(32),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(26),
                    child: Container(
                      width: 100,
                      height: 100,
                      color: const Color(0xFF0D9488),
                      child: const Icon(LucideIcons.user, color: Colors.white, size: 50),
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                Text(
                  _userName,
                  style: const TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF0F172A),
                    letterSpacing: -0.5,
                  ),
                ),
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xFFDDF4E6),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: const Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(LucideIcons.sparkles, color: Color(0xFF0D9488), size: 10),
                      SizedBox(width: 6),
                      Text(
                        'ELITE CLUB MEMBER',
                        style: TextStyle(
                          color: Color(0xFF0D9488),
                          fontSize: 10,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 0.5,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStatsGrid() {
    return Row(
      children: [
        _StatItem(title: 'WASHES', value: '$_washes', color: const Color(0xFFDDF4E6)),
        const SizedBox(width: 12),
        _StatItem(title: 'POINTS', value: '$_points', color: const Color(0xFFDCEBFF)),
        const SizedBox(width: 12),
        _StatItem(title: 'SCORE', value: '4.8', color: const Color(0xFFF1E4FF)),
      ],
    );
  }

  Widget _buildGarageSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Row(
          children: [
            Text(
              'YOUR GARAGE',
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w900,
                letterSpacing: 1.5,
                color: Color(0xFF94A3B8),
              ),
            ),
            Spacer(),
            Icon(LucideIcons.plus, size: 16, color: Color(0xFF0D9488)),
          ],
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(24),
            border: Border.all(color: const Color(0xFFE2E8F0)),
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFF1F5F9),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: const Icon(LucideIcons.car, color: Color(0xFF64748B), size: 24),
              ),
              const SizedBox(width: 20),
              const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Toyota Vios',
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                  Text(
                    'ABC 1234 • 2020',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF94A3B8),
                    ),
                  ),
                ],
              ),
              const Spacer(),
              const Icon(LucideIcons.settings, color: Color(0xFFE2E8F0), size: 20),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildPreferencesSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'PREFERENCES',
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w900,
            letterSpacing: 1.5,
            color: Color(0xFF94A3B8),
          ),
        ),
        const SizedBox(height: 16),
        _PreferenceTile(icon: LucideIcons.user, title: 'Account Details', color: const Color(0xFFDCEBFF)),
        _PreferenceTile(icon: LucideIcons.mapPin, title: 'Saved Locations', color: const Color(0xFFDDF4E6)),
        _PreferenceTile(icon: LucideIcons.bell, title: 'Push Notifications', color: const Color(0xFFF1E4FF)),
        _PreferenceTile(icon: LucideIcons.helpCircle, title: 'Support & Help', color: const Color(0xFFF8ECD9)),
      ],
    );
  }

  Widget _buildLogoutButton() {
    return TextButton(
      onPressed: () async {
        await _authService.signOut();
        if (mounted) {
          Navigator.pushReplacementNamed(context, '/login');
        }
      },
      style: TextButton.styleFrom(
        minimumSize: const Size(double.infinity, 50),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
        ),
      ),
      child: const Text(
        'END SESSION',
        style: TextStyle(
          color: Color(0xFFEF4444),
          fontWeight: FontWeight.w900,
          letterSpacing: 1,
          fontSize: 12,
        ),
      ),
    );
  }

  Widget _buildLiveQueueCard() {
    final queue = _activeQueueEntry!['queue'];
    final shop = _activeQueueEntry!['shop_profiles'];
    final service = _activeQueueEntry!['services'];
    final status = queue['queue_status'];
    final pos = queue['queue_position'] ?? '?';

    Color statusColor;
    String statusText;
    IconData icon;

    switch (status) {
      case 'waiting':
        statusColor = const Color(0xFFF59E0B);
        statusText = 'WAITING IN LINE';
        icon = LucideIcons.clock;
        break;
      case 'called':
        statusColor = const Color(0xFF3B82F6);
        statusText = 'YOU ARE CALLED';
        icon = LucideIcons.megaphone;
        break;
      case 'in_service':
        statusColor = const Color(0xFF8B5CF6);
        statusText = 'SERVICE IN PROGRESS';
        icon = LucideIcons.wrench;
        break;
      default:
        statusColor = const Color(0xFF94A3B8);
        statusText = 'QUEUED';
        icon = LucideIcons.info;
    }

    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: const Color(0xFF0F172A),
        borderRadius: BorderRadius.circular(32),
        boxShadow: [
          BoxShadow(color: statusColor.withOpacity(0.3), blurRadius: 20, offset: const Offset(0, 10)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: statusColor.withOpacity(0.2), borderRadius: BorderRadius.circular(12)),
                child: Row(
                  children: [
                    Icon(icon, size: 10, color: statusColor),
                    const SizedBox(width: 6),
                    Text(statusText, style: TextStyle(color: statusColor, fontSize: 9, fontWeight: FontWeight.w900, letterSpacing: 0.5)),
                  ],
                ),
              ),
              const Icon(LucideIcons.radio, color: Color(0xFFEF4444), size: 16), // Live indicator
            ],
          ),
          const SizedBox(height: 20),
          Text(
            shop?['shop_name'] ?? 'Car Wash',
            style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w900),
          ),
          Text(
            service?['service_name']?.toUpperCase() ?? 'WASH SERVICE',
            style: TextStyle(color: Colors.white.withOpacity(0.5), fontSize: 11, fontWeight: FontWeight.bold, letterSpacing: 1),
          ),
          const SizedBox(height: 24),
          Row(
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('POSITION', style: TextStyle(color: Colors.white.withOpacity(0.4), fontSize: 10, fontWeight: FontWeight.bold)),
                  Text('#$pos', style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900)),
                ],
              ),
              const SizedBox(width: 40),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('EST. WAIT', style: TextStyle(color: Colors.white.withOpacity(0.4), fontSize: 10, fontWeight: FontWeight.bold)),
                  Text('${pos * 15} MIN', style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900)),
                ],
              ),
              const Spacer(),
              GestureDetector(
                onTap: () => Navigator.pushNamed(context, '/bookings'),
                child: Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(color: Colors.white.withOpacity(0.1), borderRadius: BorderRadius.circular(16)),
                  child: const Icon(LucideIcons.arrowRight, color: Colors.white, size: 20),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

}

class _StatItem extends StatelessWidget {
  final String title;
  final String value;
  final Color color;

  const _StatItem({required this.title, required this.value, required this.color});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 20),
        decoration: BoxDecoration(
          color: color.withOpacity(0.3),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: color),
        ),
        child: Column(
          children: [
            Text(
              value,
              style: const TextStyle(
                fontSize: 24,
                fontWeight: FontWeight.w900,
                color: Color(0xFF0F172A),
              ),
            ),
            const SizedBox(height: 4),
            Text(
              title,
              style: const TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w900,
                color: Color(0xFF64748B),
                letterSpacing: 0.5,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PreferenceTile extends StatelessWidget {
  final IconData icon;
  final String title;
  final Color color;

  const _PreferenceTile({required this.icon, required this.title, required this.color});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: color.withOpacity(0.2),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, color: const Color(0xFF0D9488), size: 20),
            ),
            const SizedBox(width: 16),
            Text(
              title,
              style: const TextStyle(
                fontWeight: FontWeight.w900,
                fontSize: 14,
                color: Color(0xFF0F172A),
              ),
            ),
            const Spacer(),
            const Icon(LucideIcons.chevronRight, size: 20, color: Color(0xFFCBD5E1)),
          ],
        ),
      ),
    );
  }
}
