import 'dart:async';
import 'package:flutter/material.dart';
import '../config/live_location_config.dart';
import '../services/auth_service.dart';
import '../services/booking_service.dart';
import '../services/location_broadcast_service.dart';
import '../utils/queue_helpers.dart';

/// Keeps live GPS broadcast running whenever the customer is in the queue,
/// regardless of which bottom tab they are on (Explore, Bookings, etc.).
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
      await _location.start(customerId);
    } else if (_location.isActive) {
      await _location.stop();
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
