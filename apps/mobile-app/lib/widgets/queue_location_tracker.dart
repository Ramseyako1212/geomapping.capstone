import 'dart:async';
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../config/live_location_config.dart';
import '../services/auth_service.dart';
import '../services/booking_service.dart';
import '../services/location_broadcast_service.dart';
import '../utils/queue_helpers.dart';

/// Manages customer consent and live GPS broadcast whenever the customer is in
/// an active queue, asking the customer first to Accept or Reject location sharing.
class QueueLocationTracker extends StatefulWidget {
  final Widget child;

  const QueueLocationTracker({super.key, required this.child});

  @override
  State<QueueLocationTracker> createState() => _QueueLocationTrackerState();
}

class _QueueLocationTrackerState extends State<QueueLocationTracker>
    with WidgetsBindingObserver {
  final LocationBroadcastService _location = LocationBroadcastService();
  final BookingService _bookings = BookingService();
  final AuthService _auth = AuthService();

  Timer? _pollTimer;
  String? _customerId;
  String? _activeBookingKey;
  String? _activeShopName;
  bool _isDialogShowing = false;
  final Map<String, String> _consentByBooking = {};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _bootstrap();
    _pollTimer = Timer.periodic(
      LiveLocationConfig.queueTrackerSyncInterval,
      (_) => _syncIfForeground(),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pollTimer?.cancel();
    _location.stop();
    super.dispose();
  }

  bool _appInForeground = true;

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _appInForeground = state == AppLifecycleState.resumed;
    if (_appInForeground) {
      _sync();
    }
  }

  void _syncIfForeground() {
    if (_appInForeground) _sync();
  }

  Future<void> _bootstrap() async {
    final profile = await _auth.getUserProfile();
    _customerId = profile['customer_id']?.toString();
    await _sync();
  }

  String _extractShopName(Map<String, dynamic> appt) {
    final sp = appt['shop_profiles'];
    if (sp is Map && sp['shop_name'] != null) {
      return sp['shop_name'].toString();
    }
    if (appt['shop_name'] != null) {
      return appt['shop_name'].toString();
    }
    return 'Car Wash Shop';
  }

  String _extractBookingKey(Map<String, dynamic> appt, String fallbackCustomerId) {
    final q = QueueHelpers.queueMap(appt['queue']);
    final qId = q?['queue_id']?.toString();
    if (qId != null && qId.isNotEmpty) return qId;
    final aId = appt['appointment_id']?.toString();
    if (aId != null && aId.isNotEmpty) return aId;
    return fallbackCustomerId;
  }

  Future<String?> _getSavedDecision(String bookingKey) async {
    if (_consentByBooking.containsKey(bookingKey)) {
      return _consentByBooking[bookingKey];
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString('loc_consent_$bookingKey');
      if (saved != null) {
        _consentByBooking[bookingKey] = saved;
      }
      return saved;
    } catch (_) {
      return null;
    }
  }

  Future<void> _saveDecision(String bookingKey, String decision) async {
    _consentByBooking[bookingKey] = decision;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('loc_consent_$bookingKey', decision);
    } catch (_) {}
  }

  Future<void> _promptCustomerPermission({
    required String customerId,
    required String bookingKey,
    required String shopName,
  }) async {
    if (!mounted || _isDialogShowing) return;
    _isDialogShowing = true;

    try {
      final accepted = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (ctx) {
          return AlertDialog(
            backgroundColor: Colors.white,
            surfaceTintColor: Colors.white,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(20),
            ),
            titlePadding: const EdgeInsets.fromLTRB(24, 24, 24, 8),
            contentPadding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
            actionsPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            title: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0D9488).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(
                    LucideIcons.locateFixed,
                    color: Color(0xFF0D9488),
                    size: 22,
                  ),
                ),
                const SizedBox(width: 12),
                const Expanded(
                  child: Text(
                    'Location Permission Request',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                ),
              ],
            ),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '$shopName is asking for permission to locate your live position while your booking is in the active queue.',
                  style: const TextStyle(
                    fontSize: 13.5,
                    height: 1.45,
                    color: Color(0xFF334155),
                    fontWeight: FontWeight.w500,
                  ),
                ),
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF8FAFC),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: const Row(
                    children: [
                      Icon(
                        LucideIcons.shieldCheck,
                        size: 16,
                        color: Color(0xFF0D9488),
                      ),
                      SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'You can accept to share your live arrival route or reject to keep your location private.',
                          style: TextStyle(
                            fontSize: 11.5,
                            color: Color(0xFF64748B),
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            actions: [
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => Navigator.of(ctx).pop(false),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFFEF4444),
                        side: const BorderSide(color: Color(0xFFFECACA), width: 1.5),
                        backgroundColor: const Color(0xFFFEF2F2),
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: const Text(
                        'Reject',
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 13,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: ElevatedButton(
                      onPressed: () => Navigator.of(ctx).pop(true),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0D9488),
                        foregroundColor: Colors.white,
                        elevation: 0,
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: const Text(
                        'Accept',
                        style: TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 13,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          );
        },
      );

      if (accepted == true) {
        await _saveDecision(bookingKey, 'accepted');
        _location.setCustomerConsent(true);
        await _location.start(customerId);
        await _location.sendPermissionResponse('accepted');
        if (mounted) {
          ScaffoldMessenger.maybeOf(context)?.showSnackBar(
            const SnackBar(
              content: Text('Live location sharing accepted.'),
              backgroundColor: Color(0xFF0D9488),
              duration: Duration(seconds: 2),
            ),
          );
        }
      } else {
        await _saveDecision(bookingKey, 'rejected');
        _location.setCustomerConsent(false);
        await _location.sendPermissionResponse('rejected');
        await _location.stop(keepChannelForRequests: true);
        if (mounted) {
          ScaffoldMessenger.maybeOf(context)?.showSnackBar(
            const SnackBar(
              content: Text('Location sharing rejected. Your location remains private.'),
              backgroundColor: Color(0xFF475569),
              duration: Duration(seconds: 2),
            ),
          );
        }
      }
    } finally {
      _isDialogShowing = false;
    }
  }

  Future<void> _sync() async {
    if (await _auth.isGuestMode()) {
      if (_location.isActive) await _location.stop();
      return;
    }

    if (!await _auth.isAuthenticated()) {
      if (_location.isActive) await _location.stop();
      return;
    }

    if (_customerId == null || _customerId!.isEmpty) {
      final profile = await _auth.getUserProfile();
      _customerId = profile['customer_id']?.toString();
    }

    final res = await _bookings.getMyBookings(filter: 'active');
    if (res['status'] != 'success') return;

    final active = res['active'] as List<dynamic>? ?? [];
    Map<String, dynamic>? liveAppt;
    for (final a in active) {
      if (QueueHelpers.appointmentInLiveQueue(a)) {
        liveAppt = Map<String, dynamic>.from(a as Map);
        break;
      }
    }

    final customerId =
        _customerId ?? liveAppt?['customer_id']?.toString();

    if (liveAppt != null &&
        customerId != null &&
        customerId.isNotEmpty) {
      final bookingKey = _extractBookingKey(liveAppt, customerId);
      final shopName = _extractShopName(liveAppt);
      _activeBookingKey = bookingKey;
      _activeShopName = shopName;

      // Always listen for live permission requests from the shop owner
      await _location.listenForPermissionRequests(customerId, (payload) {
        final reqShop = payload['shop_name']?.toString();
        _promptCustomerPermission(
          customerId: customerId,
          bookingKey: _activeBookingKey ?? bookingKey,
          shopName: (reqShop != null && reqShop.isNotEmpty)
              ? reqShop
              : (_activeShopName ?? shopName),
        );
      });

      final decision = await _getSavedDecision(bookingKey);
      if (decision == null) {
        await _promptCustomerPermission(
          customerId: customerId,
          bookingKey: bookingKey,
          shopName: shopName,
        );
      } else if (decision == 'accepted') {
        _location.setCustomerConsent(true);
        await _location.start(customerId);
      } else {
        _location.setCustomerConsent(false);
        if (_location.isActive) {
          await _location.stop(keepChannelForRequests: true);
        }
      }
    } else {
      _activeBookingKey = null;
      _activeShopName = null;
      _location.setCustomerConsent(false);
      if (_location.isActive) {
        await _location.stop();
      }
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
