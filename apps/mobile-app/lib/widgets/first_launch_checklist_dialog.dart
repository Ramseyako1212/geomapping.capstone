import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../services/auth_service.dart';
import '../services/booking_service.dart';

/// First-launch checklist dialog guiding new users through app onboarding.
class FirstLaunchChecklistDialog extends StatefulWidget {
  final bool currentLocationGranted;
  final VoidCallback? onAccountTap;
  final VoidCallback? onLocationTap;
  final VoidCallback? onVehicleTap;
  final VoidCallback? onPrefVehicleTap;
  final VoidCallback? onExploreTap;
  final VoidCallback? onServicesTap;
  final VoidCallback? onBookingTap;

  const FirstLaunchChecklistDialog({
    super.key,
    this.currentLocationGranted = false,
    this.onAccountTap,
    this.onLocationTap,
    this.onVehicleTap,
    this.onPrefVehicleTap,
    this.onExploreTap,
    this.onServicesTap,
    this.onBookingTap,
  });

  static const String keyDismissed = 'pref_first_launch_checklist_dismissed_v1';
  static const String keyItemAccount = 'pref_checklist_account_done';
  static const String keyItemLocation = 'pref_checklist_location_done';
  static const String keyItemVehicle = 'pref_checklist_vehicle_done';
  static const String keyItemPrefVehicle = 'pref_checklist_pref_vehicle_done';
  static const String keyItemExplore = 'pref_checklist_explore_done';
  static const String keyItemServices = 'pref_checklist_services_done';
  static const String keyItemBooking = 'pref_checklist_booking_done';

  static Future<bool> shouldShowChecklist() async {
    final prefs = await SharedPreferences.getInstance();
    return !(prefs.getBool(keyDismissed) ?? false);
  }

  static Future<void> markDismissed() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(keyDismissed, true);
  }

  @override
  State<FirstLaunchChecklistDialog> createState() => _FirstLaunchChecklistDialogState();
}

class _FirstLaunchChecklistDialogState extends State<FirstLaunchChecklistDialog> {
  final AuthService _auth = AuthService();
  final BookingService _booking = BookingService();

  bool _isLoggedIn = false;
  bool _isLocationGranted = false;
  bool _hasVehicle = false;
  bool _hasPrefVehicle = false;
  bool _hasExplored = false;
  bool _hasCheckedServices = false;
  bool _hasMadeBooking = false;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _loadProgress();
  }

  Future<void> _loadProgress() async {
    final prefs = await SharedPreferences.getInstance();
    final authOk = await _auth.isAuthenticated();
    final isGuest = await _auth.isGuestMode();

    bool hasSavedVehicles = false;
    bool hasBookings = false;
    if (authOk && !isGuest) {
      try {
        final vList = await _booking.getSavedVehicles();
        hasSavedVehicles = vList.isNotEmpty;
        final bRes = await _booking.getMyBookings();
        final bList = (bRes['bookings'] ?? bRes['appointments'] ?? []) as List;
        hasBookings = bList.isNotEmpty;
      } catch (_) {}
    }

    final locOk = widget.currentLocationGranted || (prefs.getBool(FirstLaunchChecklistDialog.keyItemLocation) ?? false);
    final vehicleOk = hasSavedVehicles || (prefs.getBool(FirstLaunchChecklistDialog.keyItemVehicle) ?? false);
    final prefVehOk = (prefs.getString('pref_filter_vehicle_type') != null && prefs.getString('pref_filter_vehicle_type') != 'All') ||
        (prefs.getBool(FirstLaunchChecklistDialog.keyItemPrefVehicle) ?? false);
    final exploreOk = prefs.getBool(FirstLaunchChecklistDialog.keyItemExplore) ?? false;
    final servicesOk = prefs.getBool(FirstLaunchChecklistDialog.keyItemServices) ?? false;
    final bookingOk = hasBookings || (prefs.getBool(FirstLaunchChecklistDialog.keyItemBooking) ?? false);

    if (mounted) {
      setState(() {
        _isLoggedIn = authOk && !isGuest;
        _isLocationGranted = locOk;
        _hasVehicle = vehicleOk;
        _hasPrefVehicle = prefVehOk;
        _hasExplored = exploreOk;
        _hasCheckedServices = servicesOk;
        _hasMadeBooking = bookingOk;
        _loading = false;
      });
    }
  }

  int get _completedCount {
    int c = 0;
    if (_isLoggedIn) c++;
    if (_isLocationGranted) c++;
    if (_hasVehicle) c++;
    if (_hasPrefVehicle) c++;
    if (_hasExplored) c++;
    if (_hasCheckedServices) c++;
    if (_hasMadeBooking) c++;
    return c;
  }

  Future<void> _setItemDone(String key, bool val) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(key, val);
  }

  @override
  Widget build(BuildContext context) {
    final completed = _completedCount;
    final total = 7;
    final progressFraction = completed / total;

    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      elevation: 16,
      backgroundColor: Colors.white,
      insetPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440, maxHeight: 680),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Header
              Row(
                children: [
                  Container(
                    width: 42,
                    height: 42,
                    decoration: BoxDecoration(
                      color: const Color(0xFFCCFBF1),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: const Icon(LucideIcons.checkSquare, color: Color(0xFF0D9488), size: 22),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: const [
                        Text(
                          "Welcome!",
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF0F172A),
                          ),
                        ),
                        SizedBox(height: 2),
                        Text(
                          "Let's get your app ready for bookings.",
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: Color(0xFF64748B),
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(LucideIcons.x, size: 20, color: Color(0xFF94A3B8)),
                    onPressed: () async {
                      await FirstLaunchChecklistDialog.markDismissed();
                      if (context.mounted) Navigator.pop(context);
                    },
                  ),
                ],
              ),
              const SizedBox(height: 14),

              // Progress Card
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Onboarding Progress',
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF334155)),
                        ),
                        Text(
                          '$completed of $total completed',
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF0D9488)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(6),
                      child: LinearProgressIndicator(
                        value: progressFraction,
                        minHeight: 8,
                        backgroundColor: const Color(0xFFE2E8F0),
                        valueColor: const AlwaysStoppedAnimation<Color>(Color(0xFF0D9488)),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              const Divider(height: 1, color: Color(0xFFE2E8F0)),
              const SizedBox(height: 8),

              // Checklist Items
              Flexible(
                child: _loading
                    ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
                    : ListView(
                        shrinkWrap: true,
                        physics: const BouncingScrollPhysics(),
                        children: [
                          _buildItem(
                            title: 'Create or log in to your account',
                            subtitle: _isLoggedIn ? 'Signed in & ready' : 'Tap to sign in or register',
                            isDone: _isLoggedIn,
                            icon: LucideIcons.user,
                            onTap: () {
                              widget.onAccountTap?.call();
                              Navigator.pop(context);
                            },
                          ),
                          _buildItem(
                            title: 'Allow location access',
                            subtitle: _isLocationGranted ? 'GPS active for nearest shops' : 'Tap to enable GPS tracking',
                            isDone: _isLocationGranted,
                            icon: LucideIcons.mapPin,
                            onTap: () async {
                              await _setItemDone(FirstLaunchChecklistDialog.keyItemLocation, true);
                              setState(() => _isLocationGranted = true);
                              widget.onLocationTap?.call();
                            },
                          ),
                          _buildItem(
                            title: 'Set your vehicle information',
                            subtitle: _hasVehicle ? 'Vehicle saved to profile' : 'Add your car plate & model',
                            isDone: _hasVehicle,
                            icon: LucideIcons.car,
                            onTap: () async {
                              await _setItemDone(FirstLaunchChecklistDialog.keyItemVehicle, true);
                              setState(() => _hasVehicle = true);
                              Navigator.pop(context);
                              widget.onVehicleTap?.call();
                            },
                          ),
                          _buildItem(
                            title: 'Choose your preferred vehicle type',
                            subtitle: _hasPrefVehicle ? 'Vehicle type filter set' : 'Select Sedan, SUV, etc.',
                            isDone: _hasPrefVehicle,
                            icon: LucideIcons.tags,
                            onTap: () async {
                              await _setItemDone(FirstLaunchChecklistDialog.keyItemPrefVehicle, true);
                              setState(() => _hasPrefVehicle = true);
                              Navigator.pop(context);
                              widget.onPrefVehicleTap?.call();
                            },
                          ),
                          _buildItem(
                            title: 'Explore nearby car washes',
                            subtitle: _hasExplored ? 'Browsed map facilities' : 'Discover shops around your area',
                            isDone: _hasExplored,
                            icon: LucideIcons.compass,
                            onTap: () async {
                              await _setItemDone(FirstLaunchChecklistDialog.keyItemExplore, true);
                              setState(() => _hasExplored = true);
                              Navigator.pop(context);
                              widget.onExploreTap?.call();
                            },
                          ),
                          _buildItem(
                            title: 'Check available services',
                            subtitle: _hasCheckedServices ? 'Inspected shop wash menus' : 'Review foam, wax, and detailing',
                            isDone: _hasCheckedServices,
                            icon: LucideIcons.sparkles,
                            onTap: () async {
                              await _setItemDone(FirstLaunchChecklistDialog.keyItemServices, true);
                              setState(() => _hasCheckedServices = true);
                              Navigator.pop(context);
                              widget.onServicesTap?.call();
                            },
                          ),
                          _buildItem(
                            title: 'Make your first booking',
                            subtitle: _hasMadeBooking ? 'First booking completed!' : 'Schedule your car wash appointment',
                            isDone: _hasMadeBooking,
                            icon: LucideIcons.calendarCheck,
                            onTap: () async {
                              await _setItemDone(FirstLaunchChecklistDialog.keyItemBooking, true);
                              setState(() => _hasMadeBooking = true);
                              Navigator.pop(context);
                              widget.onBookingTap?.call();
                            },
                          ),
                        ],
                      ),
              ),

              const SizedBox(height: 12),
              const Divider(height: 1, color: Color(0xFFE2E8F0)),
              const SizedBox(height: 12),

              // Bottom Actions
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () async {
                        await FirstLaunchChecklistDialog.markDismissed();
                        if (context.mounted) Navigator.pop(context);
                      },
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF64748B),
                        side: const BorderSide(color: Color(0xFFCBD5E1)),
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: const Text('Skip for now', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 2,
                    child: ElevatedButton.icon(
                      onPressed: () async {
                        await FirstLaunchChecklistDialog.markDismissed();
                        await _setItemDone(FirstLaunchChecklistDialog.keyItemExplore, true);
                        if (context.mounted) Navigator.pop(context);
                        widget.onExploreTap?.call();
                      },
                      icon: const Icon(LucideIcons.arrowRight, size: 16, color: Colors.white),
                      label: const Text('Continue to Map', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.bold, color: Colors.white)),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0D9488),
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        elevation: 0,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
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

  Widget _buildItem({
    required String title,
    required String subtitle,
    required bool isDone,
    required IconData icon,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
        child: Row(
          children: [
            Container(
              width: 26,
              height: 26,
              decoration: BoxDecoration(
                color: isDone ? const Color(0xFF0D9488) : const Color(0xFFF1F5F9),
                shape: BoxShape.circle,
                border: Border.all(
                  color: isDone ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1),
                  width: 1.5,
                ),
              ),
              child: isDone
                  ? const Icon(LucideIcons.check, size: 15, color: Colors.white)
                  : null,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: isDone ? const Color(0xFF0F172A) : const Color(0xFF334155),
                      decoration: isDone ? TextDecoration.lineThrough : null,
                      decorationColor: const Color(0xFF0D9488),
                    ),
                  ),
                  Text(
                    subtitle,
                    style: TextStyle(
                      fontSize: 11,
                      color: isDone ? const Color(0xFF0D9488) : const Color(0xFF64748B),
                    ),
                  ),
                ],
              ),
            ),
            const Icon(LucideIcons.chevronRight, size: 16, color: Color(0xFF94A3B8)),
          ],
        ),
      ),
    );
  }
}
