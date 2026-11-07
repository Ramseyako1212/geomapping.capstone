import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../customer/user_dashboard_screen.dart';
import '../customer/bookings_screen.dart';
import '../customer/loyalty_screen.dart';
import '../../map_screen_osm.dart';
import '../../services/auth_service.dart';
import '../../widgets/auth_required_sheet.dart';
import '../../widgets/queue_location_tracker.dart';
import '../../utils/responsive.dart';

class CustomerMainNavigator extends StatefulWidget {
  const CustomerMainNavigator({super.key});

  @override
  State<CustomerMainNavigator> createState() => _CustomerMainNavigatorState();
}

class _CustomerMainNavigatorState extends State<CustomerMainNavigator> {
  int _selectedIndex = 0;
  bool _bookingsMounted = false;
  bool _loyaltyMounted = false;
  int _bookingsReload = 0;
  int _loyaltyReload = 0;

  Future<void> _onItemTapped(int index) async {
    if (index > 0 && await AuthService().isGuestMode()) {
      const titles = ['', 'Bookings', 'Loyalty points', 'Profile'];
      const messages = [
        '',
        'Sign in to view and manage your car wash appointments.',
        'Sign in to earn and redeem loyalty points at participating shops.',
        'Sign in to manage your profile, saved shops, and account settings.',
      ];
      if (!mounted) return;
      await AuthRequiredSheet.show(
        context,
        title: 'Sign in for ${titles[index]}',
        message: messages[index],
      );
      return;
    }

    setState(() {
      _selectedIndex = index;
      // Mount once; bump nonce only on re-select so we soft-refresh
      // without destroying state (ValueKey remount = full loading spinner).
      if (index == 1) {
        if (_bookingsMounted) {
          _bookingsReload++;
        } else {
          _bookingsMounted = true;
        }
      } else if (index == 2) {
        if (_loyaltyMounted) {
          _loyaltyReload++;
        } else {
          _loyaltyMounted = true;
        }
      }
    });
  }

  List<Widget> get _screens => [
        ExploreMapScreen(onOpenProfile: () => _onItemTapped(3)),
        _bookingsMounted
            ? BookingsScreen(reloadNonce: _bookingsReload)
            : const SizedBox.shrink(),
        _loyaltyMounted
            ? LoyaltyScreen(reloadNonce: _loyaltyReload)
            : const SizedBox.shrink(),
        const UserDashboardScreen(),
      ];

  @override
  Widget build(BuildContext context) {
    final wide = Responsive.isTablet(context) || Responsive.isDesktop(context);

    final compact = MediaQuery.sizeOf(context).width < 380;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        // Prefer returning to Explore tab before leaving the app.
        if (_selectedIndex != 0) {
          setState(() => _selectedIndex = 0);
          return;
        }
        SystemNavigator.pop();
      },
      child: QueueLocationTracker(
      child: Scaffold(
        backgroundColor: const Color(0xFFF8FAFC),
        body: Row(
          children: [
            if (wide)
              NavigationRail(
                selectedIndex: _selectedIndex,
                onDestinationSelected: _onItemTapped,
                labelType: NavigationRailLabelType.all,
                backgroundColor: Colors.white,
                indicatorColor: const Color(0xFFDDF4E6),
                selectedIconTheme: const IconThemeData(color: Color(0xFF0D9488)),
                unselectedIconTheme: const IconThemeData(color: Color(0xFF94A3B8)),
                selectedLabelTextStyle: const TextStyle(
                  color: Color(0xFF0D9488),
                  fontWeight: FontWeight.w800,
                  fontSize: 11,
                ),
                unselectedLabelTextStyle: const TextStyle(
                  color: Color(0xFF94A3B8),
                  fontSize: 10,
                ),
                destinations: const [
                  NavigationRailDestination(
                    icon: Icon(LucideIcons.compass),
                    label: Text('Explore'),
                  ),
                  NavigationRailDestination(
                    icon: Icon(LucideIcons.calendar),
                    label: Text('Bookings'),
                  ),
                  NavigationRailDestination(
                    icon: Icon(LucideIcons.award),
                    label: Text('Points'),
                  ),
                  NavigationRailDestination(
                    icon: Icon(LucideIcons.user),
                    label: Text('Profile'),
                  ),
                ],
              ),
            Expanded(
              child: IndexedStack(
                index: _selectedIndex,
                children: _screens,
              ),
            ),
          ],
        ),
        bottomNavigationBar: wide
            ? null
            : Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.05),
                      blurRadius: 20,
                      offset: const Offset(0, -5),
                    ),
                  ],
                ),
                child: SafeArea(
                  child: Padding(
                    padding: EdgeInsets.symmetric(
                      horizontal: compact ? 6.0 : 12.0,
                      vertical: compact ? 6.0 : 8.0,
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: _NavBarItem(
                          icon: LucideIcons.compass,
                          label: 'Explore',
                          isActive: _selectedIndex == 0,
                          compact: compact,
                          onTap: () => _onItemTapped(0),
                        ),
                        ),
                        Expanded(
                          child: _NavBarItem(
                          icon: LucideIcons.calendar,
                          label: 'Bookings',
                          isActive: _selectedIndex == 1,
                          compact: compact,
                          onTap: () => _onItemTapped(1),
                        ),
                        ),
                        Expanded(
                          child: _NavBarItem(
                          icon: LucideIcons.award,
                          label: 'Points',
                          isActive: _selectedIndex == 2,
                          compact: compact,
                          onTap: () => _onItemTapped(2),
                        ),
                        ),
                        Expanded(
                          child: _NavBarItem(
                          icon: LucideIcons.user,
                          label: 'Profile',
                          isActive: _selectedIndex == 3,
                          compact: compact,
                          onTap: () => _onItemTapped(3),
                        ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
      ),
    ),
    );
  }
}

class _NavBarItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final bool isActive;
  final bool compact;
  final VoidCallback onTap;

  const _NavBarItem({
    required this.icon,
    required this.label,
    required this.isActive,
    required this.compact,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: EdgeInsets.symmetric(
              horizontal: compact ? 10 : 14,
              vertical: compact ? 6 : 8,
            ),
            decoration: BoxDecoration(
              color: isActive ? const Color(0xFFDDF4E6) : Colors.transparent,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              icon,
              color: isActive ? const Color(0xFF0D9488) : const Color(0xFF94A3B8),
              size: compact ? 20 : 24,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: compact ? 9 : 10,
              fontWeight: isActive ? FontWeight.w900 : FontWeight.bold,
              color: isActive ? const Color(0xFF0D9488) : const Color(0xFF94A3B8),
            ),
          ),
        ],
      ),
    );
  }
}
