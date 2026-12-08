import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../services/booking_service.dart';
import '../../utils/api_client.dart';
import 'customer_feedback_screen.dart';
import 'reschedule_booking_sheet.dart';
import 'booking_form_screen.dart';
import '../../utils/plate_number_formatter.dart';

class BookingsScreen extends StatefulWidget {
  /// Bumped by [CustomerMainNavigator] when the tab is opened (e.g. after sign-in).
  final int reloadNonce;

  const BookingsScreen({super.key, this.reloadNonce = 0});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  final BookingService _bookingService = BookingService();
  bool _isLoading = true;
  String? _error;
  String? _errorCode;
  List<dynamic> _active = [];
  List<dynamic> _history = [];
  // Tracks appointments reviewed this session so reload doesn't revert the button
  final Set<String> _reviewedThisSession = {};
  Timer? _countdownTimer;
  DateTime? _lastGracePoll;
  bool _gracePollInFlight = false;

  @override
  void initState() {
    super.initState();
    _loadIfAllowed();
    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final watching = _active.any(_isWatchingGrace) || _active.isNotEmpty;
      if (watching) setState(() {});
      if (_active.any(_isWatchingGrace)) {
        final now = DateTime.now();
        if (_lastGracePoll == null ||
            now.difference(_lastGracePoll!) >= const Duration(seconds: 10)) {
          _lastGracePoll = now;
          _pollBookingsQuietly();
        }
      }
    });
  }

  @override
  void dispose() {
    _countdownTimer?.cancel();
    super.dispose();
  }

  bool _isWatchingGrace(dynamic appt) =>
      _shouldShowArriveUI(appt) && _graceRemaining(appt) != null;

  Future<void> _pollBookingsQuietly() async {
    if (_gracePollInFlight) return;
    _gracePollInFlight = true;
    try {
      await _loadBookings(quiet: true);
    } finally {
      _gracePollInFlight = false;
    }
  }

  @override
  void didUpdateWidget(BookingsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.reloadNonce != oldWidget.reloadNonce) {
      _loadIfAllowed();
    }
  }

  Future<void> _loadIfAllowed() async {
    if (await AuthService().isGuestMode() || !await AuthService().isAuthenticated()) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _error = null;
        _errorCode = null;
      });
      return;
    }
    await _loadBookings();
  }

  Future<void> _loadBookings({bool quiet = false}) async {
    final firstLoad = !quiet && _active.isEmpty && _history.isEmpty;
    if (firstLoad) setState(() { _isLoading = true; _error = null; });
    final res = await _bookingService.getMyBookings();
    if (!mounted) return;
    if (res['status'] == 'success') {
      setState(() {
        // Double filter for safety: Ensure completed items don't leak into active
        final List<dynamic> allActive = res['active'] as List<dynamic>;
        _active = allActive.where((a) => !['completed', 'cancelled', 'no_show', 'voided'].contains(a['status'])).toList();
        
        final List<dynamic> allHistory = res['history'] as List<dynamic>;
        // Preserve has_feedback=true for appointments reviewed this session
        for (final appt in allHistory) {
          final id = appt['appointment_id']?.toString();
          if (id != null && _reviewedThisSession.contains(id)) {
            appt['has_feedback'] = true;
          }
        }
        _history = allHistory;
        
        _isLoading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _errorCode = res['code']?.toString();
        _isLoading = false;
      });
    }
  }

  Future<void> _cancelBooking(String appointmentId) async {
    final appt = _active.firstWhere(
      (a) => a['appointment_id']?.toString() == appointmentId,
      orElse: () => null,
    );
    if (appt != null && _isWithinOneHourOrPassed(appt)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Cannot cancel an appointment with 1 hour or less remaining.'),
          backgroundColor: Color(0xFFEF4444),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => Dialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Icon
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFFFFEEEE),
                  shape: BoxShape.circle,
                ),
                child: const Icon(LucideIcons.calendarOff, color: Color(0xFFEF4444), size: 32),
              ),
              const SizedBox(height: 20),
              // Title
              const Text(
                'Cancel Booking',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF0F172A),
                ),
              ),
              const SizedBox(height: 8),
              // Body
              const Text(
                'Are you sure you want to cancel this appointment?',
                textAlign: TextAlign.center,
                style: TextStyle(color: Color(0xFF64748B), fontSize: 14, height: 1.5),
              ),
              const SizedBox(height: 28),
              // Buttons
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () => Navigator.pop(_, true),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFEF4444),
                    foregroundColor: Colors.white,
                    minimumSize: const Size(double.infinity, 52),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                    elevation: 0,
                  ),
                  child: const Text('Yes, Cancel', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: () => Navigator.pop(_, false),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFF0D9488),
                    side: const BorderSide(color: Color(0xFF0D9488)),
                    minimumSize: const Size(double.infinity, 52),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  child: const Text('Keep Booking', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (confirmed != true || !mounted) return;

    final res = await _bookingService.cancelBooking(appointmentId);
    if (!mounted) return;
    if (res['status'] == 'success') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Booking cancelled'), backgroundColor: Color(0xFF0D9488),
            behavior: SnackBarBehavior.floating));
      _loadBookings();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res['message'] ?? 'Failed to cancel'), backgroundColor: const Color(0xFFEF4444),
            behavior: SnackBarBehavior.floating));
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────
  
  String _shopName(dynamic appt) {
    final sp = appt['shop_profiles'];
    if (sp is List && sp.isNotEmpty) return sp[0]['shop_name'] ?? 'Shop';
    if (sp is Map) return sp['shop_name'] ?? 'Shop';
    return 'Shop';
  }

  String _shopPhone(dynamic appt) {
    final sp = appt['shop_profiles'];
    if (sp is List && sp.isNotEmpty) return sp[0]['contact_number']?.toString() ?? '';
    if (sp is Map) return sp['contact_number']?.toString() ?? '';
    return '';
  }

  Map<String, dynamic>? _getLateReport(dynamic appt) {
    if (appt['late_report'] is Map) {
      return Map<String, dynamic>.from(appt['late_report'] as Map);
    }
    final notes = appt['notes']?.toString() ?? '';
    final match = RegExp(r'\[LateReport:\s*(\{.*?\})\]').firstMatch(notes);
    if (match != null) {
      try {
        final decoded = jsonDecode(match.group(1)!);
        if (decoded is Map) return Map<String, dynamic>.from(decoded);
      } catch (_) {}
    }
    return null;
  }

  String? _shopId(dynamic appt) {
    final sp = appt['shop_profiles'];
    if (sp is List && sp.isNotEmpty) return sp[0]['shop_id']?.toString();
    if (sp is Map) return sp['shop_id']?.toString();
    return appt['shop_id']?.toString();
  }

  String? _serviceId(dynamic appt) {
    final svc = _serviceMap(appt);
    return svc?['service_id']?.toString();
  }

  bool _canReschedule(dynamic appt) {
    if (!['booked', 'confirmed'].contains(appt['status'])) return false;
    final queueData = appt['queue'];
    String? queueStatus;
    if (queueData is List && queueData.isNotEmpty) {
      queueStatus = queueData.first['queue_status']?.toString();
    } else if (queueData is Map) {
      queueStatus = queueData['queue_status']?.toString();
    }
    if (queueStatus == 'called' ||
        queueStatus == 'in_service' ||
        queueStatus == 'drying' ||
        queueStatus == 'served') {
      return false;
    }
    return true;
  }

  String? _queueStatus(dynamic appt) {
    final queueData = appt['queue'];
    if (queueData is List && queueData.isNotEmpty) {
      return queueData.first['queue_status']?.toString();
    }
    if (queueData is Map) {
      return queueData['queue_status']?.toString();
    }
    return null;
  }

  DateTime? _scheduledTime(dynamic appt) {
    final raw = appt['scheduled_datetime']?.toString();
    return DateTime.tryParse(raw ?? '')?.toLocal();
  }

  bool _isWithinOneHourOrPassed(dynamic appt) {
    final scheduled = _scheduledTime(appt);
    if (scheduled == null) return false;
    final remaining = scheduled.difference(DateTime.now());
    return remaining.inSeconds <= 3600;
  }

  bool _graceHasStarted(dynamic appt) {
    final scheduled = _scheduledTime(appt);
    if (scheduled == null) return false;
    return !DateTime.now().isBefore(scheduled);
  }

  DateTime? _graceEndTime(dynamic appt) {
    final scheduled = _scheduledTime(appt);
    final fallbackEnd = scheduled?.add(const Duration(minutes: 5));

    final queueData = appt['queue'];
    Map<String, dynamic>? queueMap;
    if (queueData is List && queueData.isNotEmpty) {
      queueMap = queueData.first as Map<String, dynamic>?;
    } else if (queueData is Map) {
      queueMap = queueData as Map<String, dynamic>;
    }

    final graceRaw = queueMap?['grace_period_ends_at']?.toString()
        ?? appt['grace_period_ends_at']?.toString();
    if (graceRaw != null && graceRaw.isNotEmpty) {
      final parsed = DateTime.tryParse(graceRaw)?.toLocal();
      if (parsed != null) return parsed;
    }

    return fallbackEnd;
  }

  Duration? _graceRemaining(dynamic appt) {
    // TC-044: countdown starts only when the appointment time arrives.
    if (!_graceHasStarted(appt)) return null;
    final end = _graceEndTime(appt);
    if (end == null) return null;
    final remaining = end.difference(DateTime.now());
    if (remaining.isNegative) return Duration.zero;
    return remaining;
  }

  String _formatGraceCountdown(Duration remaining) {
    final totalSeconds = remaining.inSeconds;
    final minutes = (totalSeconds ~/ 60).toString().padLeft(2, '0');
    final seconds = (totalSeconds % 60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  bool _shouldShowArriveUI(dynamic appt) {
    final status = appt['status']?.toString();
    if (!['booked', 'confirmed'].contains(status)) return false;
    if (status == 'in_progress' || status == 'completed' || status == 'voided') return false;

    final queueStatus = _queueStatus(appt);
    if (queueStatus == 'called' ||
        queueStatus == 'in_service' ||
        queueStatus == 'drying' ||
        queueStatus == 'served') {
      return false;
    }
    final arrival = _arrivalStatus(appt);
    if (arrival == 'arrived') return false;
    // Hide the 5-minute UI until the slot time so testers see it start then.
    if (!_graceHasStarted(appt)) return false;
    return true;
  }

  String _arrivalStatus(dynamic appt) {
    return (appt['arrival_status']?.toString() ?? 'pending').toLowerCase();
  }

  final Set<String> _updatingArrivalIds = {};

  Future<void> _updateArrivalStatus(String appointmentId, String status, {Map<String, dynamic>? extra}) async {
    if (_updatingArrivalIds.contains(appointmentId)) return;
    setState(() => _updatingArrivalIds.add(appointmentId));
    try {
      final res = await _bookingService.updateArrivalStatus(
        appointmentId: appointmentId,
        arrivalStatus: status,
        reason: extra?['reason'],
        comments: extra?['comments'],
        estimatedArrival: extra?['estimated_arrival'],
        personContacted: extra?['person_contacted'],
      );
      if (!mounted) return;
      if (res['status'] == 'success') {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(status == 'arrived'
                ? 'Arrival confirmed! The shop has been notified.'
                : (status == 'on_the_way'
                    ? 'Status updated: You are on the way!'
                    : 'Late notification sent to car wash.')),
            backgroundColor: const Color(0xFF0D9488),
            behavior: SnackBarBehavior.floating,
          ),
        );
        _loadBookings();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(res['message'] ?? 'Failed to update arrival status'),
            backgroundColor: const Color(0xFFEF4444),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _updatingArrivalIds.remove(appointmentId));
      }
    }
  }

  void _showRunningLateModal(dynamic appt) {
    final apptId = appt['appointment_id']?.toString() ?? '';
    final shopName = _shopName(appt);
    final shopPhone = _shopPhone(appt);
    String selectedReason = 'Traffic Congestion';
    int additionalMinutes = 10;
    final commentsCtrl = TextEditingController();
    final personContactedCtrl = TextEditingController(text: 'Front Desk / Staff');

    final reasons = [
      'Traffic Congestion',
      'Vehicle Trouble / Flat Tire',
      'Severe Weather / Rain',
      'Work / Personal Delay',
      'Family Emergency',
      'Other Delay',
    ];

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            final now = DateTime.now();
            final estTime = now.add(Duration(minutes: additionalMinutes));
            final estTimeStr = '${estTime.hour.toString().padLeft(2, '0')}:${estTime.minute.toString().padLeft(2, '0')}';

            return Container(
              padding: EdgeInsets.only(
                left: 20,
                right: 20,
                top: 20,
                bottom: MediaQuery.of(context).viewInsets.bottom + 24,
              ),
              decoration: const BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Row(
                          children: const [
                            Icon(LucideIcons.alarmClock, color: Color(0xFFD97706), size: 22),
                            SizedBox(width: 8),
                            Text(
                              "I'm Running Late",
                              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0F172A)),
                            ),
                          ],
                        ),
                        IconButton(
                          onPressed: () => Navigator.pop(ctx),
                          icon: const Icon(LucideIcons.x, size: 20, color: Color(0xFF64748B)),
                        ),
                      ],
                    ),
                    Text(
                      'Notify $shopName about your delay',
                      style: const TextStyle(fontSize: 13, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                    ),
                    if (shopPhone.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          const Icon(LucideIcons.phone, size: 12, color: Color(0xFF0D9488)),
                          const SizedBox(width: 4),
                          Text(
                            'Shop Contact: $shopPhone',
                            style: const TextStyle(fontSize: 12, color: Color(0xFF0D9488), fontWeight: FontWeight.w700),
                          ),
                        ],
                      ),
                    ],
                    const SizedBox(height: 16),

                    // Important Notice Banner
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFFBEB),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: const Color(0xFFFDE68A)),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: const [
                          Icon(LucideIcons.alertTriangle, size: 18, color: Color(0xFFD97706)),
                          SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              'Submitting this notice alerts shop staff of your delay, but does NOT automatically extend the 5-minute grace period. Only shop staff may approve an exception.',
                              style: TextStyle(fontSize: 11.5, height: 1.35, color: Color(0xFF92400E), fontWeight: FontWeight.w600),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),

                    const Text('Reason for Delay', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      decoration: BoxDecoration(
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: DropdownButtonHideUnderline(
                        child: DropdownButton<String>(
                          value: selectedReason,
                          isExpanded: true,
                          items: reasons.map((r) => DropdownMenuItem(value: r, child: Text(r, style: const TextStyle(fontSize: 13)))).toList(),
                          onChanged: (val) {
                            if (val != null) setModalState(() => selectedReason = val);
                          },
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),

                    const Text('Estimated Additional Delay', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      children: [5, 10, 15, 20, 30].map((mins) {
                        final isSel = additionalMinutes == mins;
                        return ChoiceChip(
                          label: Text('+$mins mins'),
                          selected: isSel,
                          selectedColor: const Color(0xFF0D9488),
                          labelStyle: TextStyle(
                            color: isSel ? Colors.white : const Color(0xFF0F172A),
                            fontWeight: FontWeight.bold,
                            fontSize: 12,
                          ),
                          onSelected: (_) => setModalState(() => additionalMinutes = mins),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Estimated Arrival: $estTimeStr (${additionalMinutes}m from now)',
                      style: const TextStyle(fontSize: 12, color: Color(0xFF0D9488), fontWeight: FontWeight.bold),
                    ),
                    const SizedBox(height: 16),

                    const Text('Person Contacted', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
                    const SizedBox(height: 8),
                    TextField(
                      controller: personContactedCtrl,
                      decoration: InputDecoration(
                        hintText: 'e.g., Staff Maria, Front Desk, or Shop Hotline',
                        hintStyle: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      ),
                    ),
                    const SizedBox(height: 16),

                    const Text('Comments / Why are you late?', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
                    const SizedBox(height: 8),
                    TextField(
                      controller: commentsCtrl,
                      maxLines: 2,
                      decoration: InputDecoration(
                        hintText: 'e.g., Heavy traffic along highway, emergency tire change, etc.',
                        hintStyle: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                        contentPadding: const EdgeInsets.all(12),
                      ),
                    ),
                    const SizedBox(height: 20),

                    SizedBox(
                      width: double.infinity,
                      height: 48,
                      child: ElevatedButton(
                        onPressed: () {
                          Navigator.pop(ctx);
                          _updateArrivalStatus(apptId, 'running_late', extra: {
                            'reason': selectedReason,
                            'comments': commentsCtrl.text.trim(),
                            'estimated_arrival': estTime.toIso8601String(),
                            'person_contacted': personContactedCtrl.text.trim(),
                          });
                        },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFFD97706),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                        child: const Text('Send Late Notification', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14)),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  Future<void> _arriveAtShop(String appointmentId) async {
    if (_updatingArrivalIds.contains(appointmentId)) return;
    setState(() => _updatingArrivalIds.add(appointmentId));
    try {
      var res = await _bookingService.arriveAtShop(appointmentId);
      if (res['status'] != 'success') {
        res = await _bookingService.updateArrivalStatus(
          appointmentId: appointmentId,
          arrivalStatus: 'arrived',
        );
      }
      if (!mounted) return;
      if (res['status'] == 'success') {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Arrival recorded — the shop has been notified'),
            backgroundColor: Color(0xFF0D9488),
            behavior: SnackBarBehavior.floating,
          ),
        );
        _loadBookings();
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(res['message'] ?? 'Failed to record arrival'),
            backgroundColor: const Color(0xFFEF4444),
            behavior: SnackBarBehavior.floating,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _updatingArrivalIds.remove(appointmentId));
      }
    }
  }

  Future<void> _openReschedule(dynamic appt) async {
    if (_isWithinOneHourOrPassed(appt)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Cannot reschedule an appointment with 1 hour or less remaining.'),
          backgroundColor: Color(0xFFEF4444),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }

    final shopId = _shopId(appt);
    final appointmentId = appt['appointment_id']?.toString();
    final rawScheduled = appt['scheduled_datetime']?.toString();
    if (shopId == null || appointmentId == null || rawScheduled == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Cannot reschedule this booking'),
          backgroundColor: Color(0xFFEF4444),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }

    final currentScheduled = DateTime.tryParse(rawScheduled);
    if (currentScheduled == null) return;

    final bookedDuration = (appt['services_list'] as List? ?? [])
        .whereType<Map>()
        .fold<int>(0, (sum, service) =>
            sum + ((service['duration_minutes'] as num?)?.toInt() ?? 0));

    final message = await RescheduleBookingSheet.show(
      context,
      appointmentId: appointmentId,
      shopId: shopId,
      shopName: _shopName(appt),
      serviceId: _serviceId(appt),
      durationMinutes: bookedDuration > 0 ? bookedDuration : null,
      currentScheduled: currentScheduled,
    );

    if (message != null && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(message),
          backgroundColor: const Color(0xFF0D9488),
          behavior: SnackBarBehavior.floating,
        ),
      );
      _loadBookings();
    }
  }

  String _serviceName(dynamic appt) {
    if (appt['services_list'] is List && (appt['services_list'] as List).isNotEmpty) {
      final list = appt['services_list'] as List;
      final names = list.map((s) => s['service_name']?.toString() ?? 'Service').toList();
      return names.join(', ');
    }
    final svc = appt['services'];
    if (svc is List && svc.isNotEmpty) return svc[0]['service_name'] ?? 'Service';
    if (svc is Map) return svc['service_name'] ?? 'Service';
    return 'Service';
  }

  /// Returns the (possibly null) services row attached to an appointment.
  /// Centralizes the array-vs-map handling Supabase returns so callers can
  /// read fields like `price` and `reward_points` directly.
  Map<String, dynamic>? _serviceMap(dynamic appt) {
    final svc = appt['services'];
    if (svc is List && svc.isNotEmpty) {
      final first = svc[0];
      return first is Map ? Map<String, dynamic>.from(first) : null;
    }
    if (svc is Map) return Map<String, dynamic>.from(svc);
    return null;
  }

  String _price(dynamic appt) {
    if (appt['multi_service_total_price'] != null) {
      final mPrice = appt['multi_service_total_price'];
      return '₱$mPrice';
    }
    final svc = appt['services'];
    dynamic p;
    if (svc is List && svc.isNotEmpty) p = svc[0]['price'];
    else if (svc is Map) p = svc['price'];
    return p != null ? '₱$p' : '';
  }

  String _fmtDatetime(String? raw) {
    if (raw == null) return '-';
    final d = DateTime.tryParse(raw);
    if (d == null) return '-';
    final local = d.toLocal();
    const months = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final h = local.hour > 12 ? local.hour - 12 : (local.hour == 0 ? 12 : local.hour);
    final min = local.minute.toString().padLeft(2, '0');
    final ampm = local.hour >= 12 ? 'PM' : 'AM';
    return '${months[local.month]} ${local.day}, ${local.year}  $h:$min $ampm';
  }

  Map<String, dynamic> _statusStyle(String status, {String? queueStatus}) {
    if (queueStatus == 'drying') {
      return {'label': 'IN SERVICE', 'bg': const Color(0xFFFFF7ED), 'text': const Color(0xFFF97316), 'icon': LucideIcons.zap};
    }
    if (queueStatus == 'called') {
      return {'label': 'ARRIVED', 'bg': const Color(0xFFF3E8FF), 'text': const Color(0xFF7C3AED), 'icon': LucideIcons.mapPin};
    }
    switch (status) {
      case 'booked':
        return {'label': 'PENDING', 'bg': const Color(0xFFDCEBFF), 'text': const Color(0xFF2563EB), 'icon': LucideIcons.clock};
      case 'confirmed':
        return {'label': 'CONFIRMED', 'bg': const Color(0xFFDDF4E6), 'text': const Color(0xFF0D9488), 'icon': LucideIcons.checkCircle2};
      case 'in_progress':
        return {'label': 'IN SERVICE', 'bg': const Color(0xFFFFF7ED), 'text': const Color(0xFFF97316), 'icon': LucideIcons.zap};
      case 'completed':
        return {'label': 'DONE', 'bg': const Color(0xFFDDF4E6), 'text': const Color(0xFF0D9488), 'icon': LucideIcons.checkCircle2};
      case 'cancelled':
        return {'label': 'CANCELLED', 'bg': const Color(0xFFFFEEEE), 'text': const Color(0xFFEF4444), 'icon': LucideIcons.xCircle};
      case 'no_show':
        return {'label': 'MISSED / NO-SHOW', 'bg': const Color(0xFFFFF3CD), 'text': const Color(0xFFD97706), 'icon': LucideIcons.alertCircle};
      case 'voided':
        return {'label': 'VOIDED (LATE)', 'bg': const Color(0xFFFEE2E2), 'text': const Color(0xFFDC2626), 'icon': LucideIcons.ban};
      default:
        return {'label': status.toUpperCase(), 'bg': const Color(0xFFF1F5F9), 'text': const Color(0xFF64748B), 'icon': LucideIcons.info};
    }
  }

  // ── Build ────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final bottomSafe = MediaQuery.of(context).padding.bottom;
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        titleSpacing: 16,
        title: const Text(
          'Timeline',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontWeight: FontWeight.w800,
            color: Color(0xFF0F172A),
            fontSize: 22,
            letterSpacing: -0.3,
          ),
        ),
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        centerTitle: false,
        toolbarHeight: 60,
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Container(height: 1, color: const Color(0xFFE2E8F0)),
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: ElevatedButton.icon(
              onPressed: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => const BookingFormScreen(),
                  ),
                ).then((_) => _loadBookings());
              },
              icon: const Icon(LucideIcons.plus, size: 15, color: Colors.white),
              label: const Text('Book', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF0D9488),
                foregroundColor: Colors.white,
                elevation: 0,
                minimumSize: const Size(0, 40),
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ),
          const SizedBox(width: 4),
          IconButton(
            tooltip: 'Refresh bookings',
            constraints: const BoxConstraints(minWidth: 44, minHeight: 44),
            icon: const Icon(LucideIcons.refreshCw, size: 19, color: Color(0xFF475569)),
            onPressed: () => _loadBookings(),
          ),
          const SizedBox(width: 6),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : _error != null
              ? _buildError()
              : RefreshIndicator(
                  color: const Color(0xFF0D9488),
                  onRefresh: () => _loadBookings(),
                  child: SingleChildScrollView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: EdgeInsets.fromLTRB(16, 14, 16, bottomSafe + 96),
                    child: Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 680),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            // Active bookings
                            if (_active.isEmpty)
                              _buildNoActiveBooking()
                            else
                              ..._active.map((a) => Padding(
                                    padding: const EdgeInsets.only(bottom: 12),
                                    child: _buildActiveCard(a),
                                  )),

                            const SizedBox(height: 20),
                            // History
                            const Text(
                              'HISTORY LOGS',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                letterSpacing: 1.4,
                                color: Color(0xFF64748B),
                              ),
                            ),
                            const SizedBox(height: 10),
                            if (_history.isEmpty)
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(20),
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(16),
                                  border: Border.all(color: const Color(0xFFE2E8F0)),
                                ),
                                child: const Center(
                                  child: Text(
                                    'No booking history yet.',
                                    style: TextStyle(fontSize: 13, color: Color(0xFF94A3B8)),
                                  ),
                                ),
                              )
                            else
                              ..._history.map((a) => Padding(
                                    padding: const EdgeInsets.only(bottom: 12),
                                    child: _buildHistoryCard(a),
                                  )),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
    );
  }

  Widget _buildError() {
    final sessionExpired = isSessionExpiredResult({
      if (_errorCode != null) 'code': _errorCode,
      'message': _error ?? '',
    });
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              sessionExpired ? LucideIcons.logOut : LucideIcons.wifiOff,
              size: 48,
              color: const Color(0xFF94A3B8),
            ),
            const SizedBox(height: 16),
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: const TextStyle(color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 16),
            if (sessionExpired)
              ElevatedButton.icon(
                onPressed: () => Navigator.pushNamed(context, '/login'),
                icon: const Icon(LucideIcons.logIn),
                label: const Text('Sign in'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  foregroundColor: Colors.white,
                ),
              )
            else
              ElevatedButton.icon(
                onPressed: _loadIfAllowed,
                icon: const Icon(LucideIcons.refreshCw),
                label: const Text('Retry'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  foregroundColor: Colors.white,
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildNoActiveBooking() => Container(
    width: double.infinity,
    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(18),
      border: Border.all(color: const Color(0xFFE2E8F0)),
      boxShadow: [
        BoxShadow(
          color: Colors.black.withValues(alpha: 0.03),
          blurRadius: 10,
          offset: const Offset(0, 3),
        ),
      ],
    ),
    child: Column(children: [
      Container(
        padding: const EdgeInsets.all(14),
        decoration: const BoxDecoration(color: Color(0xFFF0FDF9), shape: BoxShape.circle),
        child: const Icon(LucideIcons.calendarOff, size: 28, color: Color(0xFF0D9488)),
      ),
      const SizedBox(height: 12),
      const Text(
        'No Active Booking',
        style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
      ),
      const SizedBox(height: 4),
      const Text(
        'Find a shop on the map and book your appointment.',
        textAlign: TextAlign.center,
        style: TextStyle(color: Color(0xFF64748B), fontSize: 12.5),
      ),
    ]),
  );

  Widget _buildActiveCard(dynamic appt) {
    final queueStatus = _queueStatus(appt);
    final style = _statusStyle(appt['status'] ?? '', queueStatus: queueStatus);
    final isActionableStatus = ['booked', 'confirmed'].contains(appt['status']);
    final isWithinOneHour = _isWithinOneHourOrPassed(appt);
    final canCancel = isActionableStatus && !isWithinOneHour;
    final canReschedule = _canReschedule(appt) && !isWithinOneHour;
    final showArriveUi = _shouldShowArriveUI(appt);
    final graceRemaining = showArriveUi ? _graceRemaining(appt) : null;
    final plate = appt['plate_number']?.toString().trim();
    final vehicle = appt['vehicle_type']?.toString().trim();
    final vehicleModel = appt['vehicle_model']?.toString().trim();
    final vehicleColor = appt['vehicle_color']?.toString().trim();
    final priceText = _price(appt);

    final queueData = appt['queue'];
    Map<String, dynamic>? currentQueue;
    if (queueData is List && queueData.isNotEmpty) {
      currentQueue = queueData.first as Map<String, dynamic>;
    } else if (queueData is Map) {
      currentQueue = queueData as Map<String, dynamic>;
    }

    final bayLabel = appt['shop_bays'] is Map ? appt['shop_bays']['label']?.toString().trim() : null;
    final vehicleDetails = [
      if (vehicleModel != null && vehicleModel.isNotEmpty) vehicleModel,
      if (vehicleColor != null && vehicleColor.isNotEmpty) vehicleColor,
      if (vehicle != null && vehicle.isNotEmpty) vehicle,
    ].join(' • ');

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.03),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // 1. Car wash business name + booking status
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  _shopName(appt),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF0F172A),
                    height: 1.25,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: style['bg'],
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  style['label'],
                  style: TextStyle(
                    color: style['text'],
                    fontSize: 10,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.3,
                  ),
                ),
              ),
            ],
          ),

          // 2. Selected service name
          const SizedBox(height: 3),
          Text(
            _serviceName(appt),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: Color(0xFF0D9488),
            ),
          ),

          const SizedBox(height: 10),
          const Divider(height: 1, color: Color(0xFFF1F5F9)),
          const SizedBox(height: 10),

          // 3. Booking date and time
          Row(
            children: [
              const Icon(LucideIcons.calendar, size: 14, color: Color(0xFF64748B)),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  _fmtDatetime(appt['scheduled_datetime']?.toString()),
                  style: const TextStyle(
                    fontSize: 12.5,
                    color: Color(0xFF334155),
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ],
          ),

          // 4. Total booking price
          if (priceText.isNotEmpty) ...[
            const SizedBox(height: 6),
            Row(
              children: [
                const Icon(LucideIcons.banknote, size: 14, color: Color(0xFF0D9488)),
                const SizedBox(width: 8),
                const Text(
                  'Total:',
                  style: TextStyle(fontSize: 12.5, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                ),
                const SizedBox(width: 6),
                Text(
                  priceText,
                  style: const TextStyle(
                    fontSize: 13.5,
                    color: Color(0xFF0D9488),
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ],
            ),
          ],

          // 5. Vehicle information and plate number
          if (vehicleDetails.isNotEmpty || (plate != null && plate.isNotEmpty)) ...[
            const SizedBox(height: 6),
            Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                const Icon(LucideIcons.car, size: 14, color: Color(0xFF64748B)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    vehicleDetails.isNotEmpty ? vehicleDetails : 'Vehicle',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12.5, color: Color(0xFF475569)),
                  ),
                ),
                if (plate != null && plate.isNotEmpty) ...[
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF1F5F9),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Text(
                      plate.toUpperCase(),
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFF0F172A),
                        letterSpacing: 0.4,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],

          // 6. Queue position and assigned bay
          if ((currentQueue != null && currentQueue['queue_position'] != null) ||
              (bayLabel != null && bayLabel.isNotEmpty)) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: const Color(0xFFF0FDF4),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFFBBF7D0)),
              ),
              child: Row(
                children: [
                  const Icon(LucideIcons.users, size: 15, color: Color(0xFF16A34A)),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      currentQueue != null && currentQueue['queue_position'] != null
                          ? 'Queue #${currentQueue['queue_position']}${bayLabel != null && bayLabel.isNotEmpty ? ' • $bayLabel' : ''}'
                          : 'Assigned Bay: $bayLabel',
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFF15803D),
                      ),
                    ),
                  ),
                  if (currentQueue?['queue_status'] == 'called')
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                      decoration: BoxDecoration(
                        color: const Color(0xFF16A34A),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: const Text(
                        'YOUR TURN',
                        style: TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w800),
                      ),
                    ),
                ],
              ),
            ),
          ],

          // Grace period countdown (when active)
          if (showArriveUi && graceRemaining != null) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: graceRemaining == Duration.zero
                    ? const Color(0xFFFEF2F2)
                    : const Color(0xFFFFFBEB),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(
                  color: graceRemaining == Duration.zero
                      ? const Color(0xFFFECACA)
                      : const Color(0xFFFDE68A),
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    graceRemaining == Duration.zero ? LucideIcons.alertCircle : LucideIcons.timer,
                    size: 15,
                    color: graceRemaining == Duration.zero
                        ? const Color(0xFFDC2626)
                        : const Color(0xFFD97706),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      graceRemaining == Duration.zero
                          ? 'Grace period ended — marking as Missed / No-show'
                          : 'Grace period: ${_formatGraceCountdown(graceRemaining)} remaining',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: graceRemaining == Duration.zero
                            ? const Color(0xFFB91C1C)
                            : const Color(0xFF92400E),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],

          // 7. Booking Action Buttons
          if (isActionableStatus) ...[
            const SizedBox(height: 12),
            _buildArrivalStatusSection(appt),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: SizedBox(
                    height: 44,
                    child: OutlinedButton(
                      onPressed: canReschedule ? () => _openReschedule(appt) : null,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: canReschedule ? const Color(0xFF0D9488) : const Color(0xFF94A3B8),
                        disabledForegroundColor: const Color(0xFF94A3B8),
                        side: BorderSide(
                          color: canReschedule ? const Color(0xFF0D9488) : const Color(0xFFE2E8F0),
                        ),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Icon(LucideIcons.calendarClock, size: 14),
                            SizedBox(width: 6),
                            Text('Reschedule', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: SizedBox(
                    height: 44,
                    child: OutlinedButton(
                      onPressed: canCancel ? () => _cancelBooking(appt['appointment_id']) : null,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: canCancel ? const Color(0xFFDC2626) : const Color(0xFF94A3B8),
                        disabledForegroundColor: const Color(0xFF94A3B8),
                        side: BorderSide(
                          color: canCancel ? const Color(0xFFFCA5A5) : const Color(0xFFE2E8F0),
                        ),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        padding: const EdgeInsets.symmetric(horizontal: 10),
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Icon(LucideIcons.xCircle, size: 14),
                            SizedBox(width: 6),
                            Text('Cancel', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
            if (isWithinOneHour) ...[
              const SizedBox(height: 8),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: const [
                  Icon(LucideIcons.lock, size: 12, color: Color(0xFF94A3B8)),
                  SizedBox(width: 4),
                  Flexible(
                    child: Text(
                      'Reschedule and cancel are locked within 1 hour of appointment',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF94A3B8),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ],
      ),
    );
  }

  Widget _buildArrivalStatusSection(dynamic appt) {
    final arrival = _arrivalStatus(appt);
    final apptId = appt['appointment_id']?.toString() ?? '';
    final lateReport = _getLateReport(appt);
    final graceEx = appt['grace_exception'] as Map<String, dynamic>?;
    final isUpdating = _updatingArrivalIds.contains(apptId);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Status Banner
        if (arrival == 'arrived')
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFFF0FDF4),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFFBBF7D0)),
            ),
            child: Row(
              children: const [
                Icon(LucideIcons.checkCircle2, size: 15, color: Color(0xFF16A34A)),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Arrived & Checked In. Your spot is confirmed and bay is queued!',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF166534)),
                  ),
                ),
              ],
            ),
          )
        else if (arrival == 'running_late' || lateReport != null)
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: const Color(0xFFFFFBEB),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFFFDE68A)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(LucideIcons.alertTriangle, size: 15, color: Color(0xFFD97706)),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Reported Running Late: ${lateReport?['reason'] ?? 'Delay'}',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF92400E)),
                      ),
                    ),
                  ],
                ),
                if (lateReport?['person_contacted'] != null && lateReport!['person_contacted'].toString().isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Row(
                    children: [
                      const Icon(LucideIcons.userCheck, size: 13, color: Color(0xFF92400E)),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          'Person Contacted: ${lateReport['person_contacted']}',
                          style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF92400E)),
                        ),
                      ),
                    ],
                  ),
                ],
                if (lateReport?['comments'] != null && lateReport!['comments'].toString().isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Padding(
                        padding: EdgeInsets.only(top: 2),
                        child: Icon(LucideIcons.messageSquare, size: 13, color: Color(0xFF78350F)),
                      ),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          'Reason / Comments: "${lateReport['comments']}"',
                          style: const TextStyle(fontSize: 11, fontStyle: FontStyle.italic, color: Color(0xFF78350F)),
                        ),
                      ),
                    ],
                  ),
                ],
                if (graceEx != null) ...[
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: const Color(0xFFDCFCE7),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      children: [
                        const Icon(LucideIcons.checkCheck, size: 14, color: Color(0xFF15803D)),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            'Shop approved +${graceEx['additional_minutes'] ?? graceEx['approved_minutes'] ?? 0}m extension! Reason: ${graceEx['reason'] ?? 'Approved'}',
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF15803D)),
                          ),
                        ),
                      ],
                    ),
                  ),
                ] else ...[
                  const SizedBox(height: 4),
                  const Text(
                    'Waiting for shop staff to review grace period extension.',
                    style: TextStyle(fontSize: 11, color: Color(0xFFB45309)),
                  ),
                ],
              ],
            ),
          )
        else if (arrival == 'on_the_way')
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFFEFF6FF),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0xFFBFDBFE)),
            ),
            child: Row(
              children: const [
                Icon(LucideIcons.navigation, size: 15, color: Color(0xFF2563EB)),
                SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'On the Way — Please tap "I\'ve Arrived" once you reach the shop.',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF1E40AF)),
                  ),
                ),
              ],
            ),
          ),

        // Action Buttons (if not yet arrived) — single responsive row, consistent 44px height
        if (arrival != 'arrived') ...[
          if (arrival == 'on_the_way' || arrival == 'running_late' || lateReport != null)
            const SizedBox(height: 8),
          Row(
            children: [
              if (arrival != 'on_the_way') ...[
                Expanded(
                  child: SizedBox(
                    height: 44,
                    child: OutlinedButton(
                      onPressed: isUpdating ? null : () => _updateArrivalStatus(apptId, 'on_the_way'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF2563EB),
                        side: const BorderSide(color: Color(0xFF93C5FD)),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        padding: const EdgeInsets.symmetric(horizontal: 6),
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: const [
                            Icon(LucideIcons.navigation, size: 13),
                            SizedBox(width: 4),
                            Text('On My Way', maxLines: 1, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 6),
              ],
              Expanded(
                child: SizedBox(
                  height: 44,
                  child: ElevatedButton(
                    onPressed: isUpdating ? null : () => _arriveAtShop(apptId),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                      elevation: 0,
                    ),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: const [
                          Icon(LucideIcons.mapPin, size: 13),
                          SizedBox(width: 4),
                          Text("I've Arrived", maxLines: 1, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: SizedBox(
                  height: 44,
                  child: OutlinedButton(
                    onPressed: isUpdating ? null : () => _showRunningLateModal(appt),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: const Color(0xFFB45309),
                      side: const BorderSide(color: Color(0xFFFCD34D)),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                    ),
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: const [
                          Icon(LucideIcons.alarmClock, size: 13),
                          SizedBox(width: 4),
                          Text('Running Late', maxLines: 1, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700)),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _buildHistoryCard(dynamic appt) {
    final style = _statusStyle(appt['status'] ?? '');
    
    // Backend provides these flat fields for completed appointments
    final serviceRecordId = appt['service_record_id']?.toString();
    final hasReview = appt['has_feedback'] == true;
    final shopId = _shopId(appt);
    final isCompleted = ['completed', 'done'].contains(appt['status']);
    // ── Financial breakdown ──────────────────────────────────────────────
    // Preferred source: persisted service_records (mirrors what the owner saw
    // on the "Service Complete" confirmation). For appointments that were
    // marked completed via the legacy direct PATCH path — before service_record
    // creation was added there — we fall back to the customer-locked
    // redemption choice on the appointment so the discount still appears.
    final svcMap = _serviceMap(appt);
    final bookedList = (appt['services_list'] as List? ?? []).whereType<Map>().toList();
    final multiPrice = (appt['multi_service_total_price'] is num && (appt['multi_service_total_price'] as num) > 0)
        ? (appt['multi_service_total_price'] as num).toDouble()
        : (bookedList.isNotEmpty
            ? bookedList.fold<double>(0, (sum, s) => sum + ((s['price'] as num?)?.toDouble() ?? 0))
            : null);
    final basePrice = (multiPrice != null && multiPrice > 0 ? multiPrice : null)
        ?? (svcMap?['price'] as num?)?.toDouble()
        ?? (appt['original_price'] is num ? (appt['original_price'] as num).toDouble() : null);
    final lockedRedeem = (appt['points_to_redeem'] is num)
        ? (appt['points_to_redeem'] as num).toInt()
        : 0;
    final fallbackDiscount = (basePrice != null && lockedRedeem > 0)
        ? basePrice * (lockedRedeem / 1000.0)
        : 0.0;
    final fallbackFinal = (basePrice != null)
        ? (basePrice - fallbackDiscount).clamp(0, double.infinity)
        : null;
    final svcRewardRaw = svcMap?['reward_points'];
    final fallbackGranted = (svcRewardRaw is num && svcRewardRaw > 0)
        ? svcRewardRaw.toInt()
        : 1;

    final originalPrice  = appt['original_price'] ?? basePrice ?? svcMap?['price'];
    final finalAmount    = appt['final_amount_paid']
        ?? (isCompleted ? fallbackFinal : null);
    final discountAmount = appt['discount_amount']
        ?? (isCompleted && lockedRedeem > 0 ? fallbackDiscount : null);
    final pointsRedeemed = appt['points_redeemed']
        ?? (isCompleted ? lockedRedeem : null);
    final pointsGranted  = appt['points_granted']
        ?? (isCompleted ? fallbackGranted : null);
    final hasDiscount    = discountAmount != null && (discountAmount as num) > 0;
    final hasReceipt     = isCompleted && finalAmount != null;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.025),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(9),
                decoration: BoxDecoration(
                  color: (style['bg'] as Color).withValues(alpha: 0.6),
                  shape: BoxShape.circle,
                ),
                child: Icon(style['icon'] as IconData, color: style['text'] as Color, size: 17),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      _shopName(appt),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFF0F172A),
                        height: 1.25,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _serviceName(appt),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF0D9488),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  color: style['bg'],
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  style['label'],
                  style: TextStyle(color: style['text'], fontSize: 10, fontWeight: FontWeight.w800),
                ),
              ),
            ],
          ),

          // ── Service Summary receipt (only for completed services) ────────
          if (hasReceipt) ...[
            const SizedBox(height: 10),
            _serviceSummaryCard(
              originalPrice:  originalPrice,
              discountAmount: hasDiscount ? discountAmount : null,
              pointsRedeemed: hasDiscount ? pointsRedeemed : null,
              finalAmount:    finalAmount,
              pointsGranted:  (pointsGranted is num && pointsGranted > 0) ? pointsGranted : null,
            ),
          ] else if (finalAmount != null) ...[
            // Fallback for non-completed records that still have a price (rare)
            const SizedBox(height: 8),
            Align(
              alignment: Alignment.centerRight,
              child: Text(
                '₱${finalAmount.toString()}',
                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Color(0xFF0D9488)),
              ),
            ),
          ],

          const SizedBox(height: 10),
          const Divider(height: 1, color: Color(0xFFF1F5F9)),
          const SizedBox(height: 8),
          Row(children: [
            const Icon(LucideIcons.calendar, size: 13.5, color: Color(0xFF64748B)),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                _fmtDatetime(appt['scheduled_datetime']?.toString()),
                style: const TextStyle(fontSize: 12, color: Color(0xFF475569), fontWeight: FontWeight.w600),
              ),
            ),
          ]),

          // ── View Details (full booking + receipt summary) ───────────────
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            height: 44,
            child: OutlinedButton.icon(
              onPressed: () => _showHistoryDetailsSheet(appt),
              icon: const Icon(LucideIcons.fileText, size: 14),
              label: const Text('View Details'),
              style: OutlinedButton.styleFrom(
                foregroundColor: const Color(0xFF0D9488),
                side: const BorderSide(color: Color(0xFF0D9488)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                textStyle: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700),
              ),
            ),
          ),
          // ── Leave Review / Review Submitted ──────────────────────
          if (isCompleted) ...[
            const SizedBox(height: 8),
            if (hasReview)
              Container(
                width: double.infinity,
                height: 44,
                decoration: BoxDecoration(
                  color: const Color(0xFFF0FDF4),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFBBF7D0)),
                ),
                child: const Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(LucideIcons.checkCircle2, size: 15, color: Color(0xFF16A34A)),
                    SizedBox(width: 6),
                    Text('Review Submitted', style: TextStyle(color: Color(0xFF16A34A), fontWeight: FontWeight.w700, fontSize: 12.5)),
                  ],
                ),
              )
            else
              SizedBox(
                width: double.infinity,
                height: 44,
                child: ElevatedButton.icon(
                  onPressed: () async {
                    // Pass pending_ prefix so backend recovery logic triggers correctly.
                    // If no service_record_id yet, construct one from the appointment_id.
                    final String feedbackSvcId;
                    if (serviceRecordId == null || serviceRecordId.startsWith('pending_')) {
                      feedbackSvcId = 'pending_${appt['appointment_id']}';
                    } else {
                      feedbackSvcId = serviceRecordId;
                    }

                    final result = await Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => CustomerFeedbackScreen(
                          serviceRecordId: feedbackSvcId,
                          shopId: shopId,
                          appointmentId: appt['appointment_id']?.toString(),
                        ),
                      ),
                    );
                    if (result == true) {
                      final apptId = appt['appointment_id']?.toString();
                      if (apptId != null) _reviewedThisSession.add(apptId);
                      // Optimistic update: mark immediately so UI doesn't flicker back
                      setState(() => appt['has_feedback'] = true);
                      _loadBookings();
                    }
                  },
                  icon: const Icon(LucideIcons.star, size: 15),
                  label: const Text('Leave a Review', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700)),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    elevation: 0,
                  ),
                ),
              ),
          ],
        if (appt['status'] == 'voided') ...[
          const SizedBox(height: 14),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: const Color(0xFFFEF2F2),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFFFECACA)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: const [
                    Icon(LucideIcons.alertOctagon, size: 16, color: Color(0xFFDC2626)),
                    SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'Appointment Voided (5-Minute Lateness Policy)',
                        style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12.5, color: Color(0xFF991B1B)),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'This appointment was automatically voided because arrival was not confirmed within 5 minutes of your scheduled slot. The bay reservation has been freed for other customers.',
                  style: TextStyle(fontSize: 11.5, height: 1.35, color: Color(0xFF7F1D1D)),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  height: 42,
                  child: ElevatedButton.icon(
                    onPressed: () {
                      Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const BookingFormScreen()),
                      ).then((_) => _loadBookings());
                    },
                    icon: const Icon(LucideIcons.plusCircle, size: 15),
                    label: const Text('Book Another Time Slot', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      elevation: 0,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ]),
    );
  }

  // ── History Details Sheet ───────────────────────────────────────────────
  // Customer-facing read-only details for a finished booking. Mirrors the
  // owner's queue/details design but shows information the customer cares
  // about: their receipt, vehicle, points earned, and feedback status.
  Future<void> _showHistoryDetailsSheet(dynamic appt) async {
    final status      = (appt['status'] ?? 'completed').toString();
    final isCompleted = ['completed', 'done'].contains(status);
    final svcMap      = _serviceMap(appt);
    final shopName    = _shopName(appt);
    final scheduled   = appt['scheduled_datetime']?.toString();
    final plate       = (appt['plate_number'] ?? 'No plate').toString();
    final vehicleType = (appt['vehicle_type'] ?? '—').toString();

    final bookedServices = (appt['services_list'] as List? ?? [])
        .whereType<Map>().toList();
    final hasMultipleServices = bookedServices.length > 1;
    final hasAddons = bookedServices.skip(1)
        .every((service) => service['service_kind'] == 'addon');
    final basePrice = bookedServices.isNotEmpty
        ? bookedServices.fold<double>(0, (sum, service) =>
            sum + ((service['price'] as num?)?.toDouble() ?? 0))
        : (svcMap?['price'] as num?)?.toDouble() ?? 0.0;
    final duration = bookedServices.isNotEmpty
        ? bookedServices.fold<int>(0, (sum, service) =>
            sum + ((service['duration_minutes'] as num?)?.toInt() ?? 0))
        : svcMap?['estimated_duration_minutes'] ?? 60;
    final rawReward    = svcMap?['reward_points'];
    final servicePoints = (rawReward is num && rawReward > 0)
        ? rawReward.toInt()
        : (rawReward is String ? (int.tryParse(rawReward) ?? 1) : 1);

    final paymentMethod = (appt['payment_method'] ?? 'cash').toString();
    final pointsSpent   = (appt['points_spent'] is num) ? (appt['points_spent'] as num).toInt() : 0;
    final paidWithPoints = paymentMethod == 'points' && pointsSpent > 0;

    final lockedRedeem = (appt['points_to_redeem'] is num)
        ? (appt['points_to_redeem'] as num).toInt()
        : 0;
    final fallbackDiscount = (lockedRedeem > 0) ? basePrice * (lockedRedeem / 1000.0) : 0.0;
    final fallbackFinal    = (basePrice - fallbackDiscount).clamp(0, double.infinity);

    final originalPrice  = (appt['original_price'] is num)
        ? (appt['original_price'] as num).toDouble()
        : basePrice;
    final discountAmount = (appt['discount_amount'] is num)
        ? (appt['discount_amount'] as num).toDouble()
        : fallbackDiscount;
    final pointsRedeemed = (appt['points_redeemed'] is num)
        ? (appt['points_redeemed'] as num).toInt()
        : lockedRedeem;
    final finalAmount    = (appt['final_amount_paid'] is num)
        ? (appt['final_amount_paid'] as num).toDouble()
        : fallbackFinal.toDouble();
    final pointsGranted  = (appt['points_granted'] is num)
        ? (appt['points_granted'] as num).toInt()
        : (isCompleted ? servicePoints : 0);

    String fmtWhen(String? raw) {
      if (raw == null || raw.isEmpty) return '—';
      final dt = DateTime.tryParse(raw);
      if (dt == null) return raw;
      final l = dt.toLocal();
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      final h = l.hour == 0 ? 12 : (l.hour > 12 ? l.hour - 12 : l.hour);
      final mm = l.minute.toString().padLeft(2, '0');
      final ampm = l.hour >= 12 ? 'PM' : 'AM';
      return '${months[l.month - 1]} ${l.day}, ${l.year} • $h:$mm $ampm';
    }

    String? queueJoinedAt() {
      final q = appt['queue'];
      if (q is List && q.isNotEmpty && q.first is Map) {
        return q.first['joined_at']?.toString();
      }
      if (q is Map) return q['joined_at']?.toString();
      return null;
    }

    final startedRaw = appt['service_start_time']?.toString();
    final endedRaw = appt['service_end_time']?.toString();

    final style = _statusStyle(status);

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) => DraggableScrollableSheet(
        initialChildSize: 0.85,
        minChildSize: 0.5,
        maxChildSize: 0.95,
        expand: false,
        builder: (_, scrollCtl) => Container(
          decoration: const BoxDecoration(
            color: Color(0xFFF8FAFC),
            borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
          ),
          child: ListView(
            controller: scrollCtl,
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
            children: [
              Center(
                child: Container(
                  width: 40, height: 4,
                  margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(
                    color: const Color(0xFFCBD5E1),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),

              // Header — shop name + status pill
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: Row(children: [
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: (style['bg'] as Color).withOpacity(0.5),
                      shape: BoxShape.circle,
                    ),
                    child: Icon(style['icon'] as IconData,
                        color: style['text'] as Color, size: 22),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(shopName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w900,
                              color: Color(0xFF0F172A),
                              letterSpacing: -0.4,
                            )),
                        const SizedBox(height: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: style['text'] as Color,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            (style['label'] as String),
                            style: const TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w900,
                              color: Colors.white,
                              letterSpacing: 0.6,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ]),
              ),

              // Receipt — primary information for the customer
              _detailsSection(
                title: 'SERVICE SUMMARY',
                icon: LucideIcons.receipt,
                rows: [
                  _detailKv('Base Price', '₱${originalPrice.toStringAsFixed(2)}'),
                  if (discountAmount > 0)
                    _detailKv(
                      'Loyalty Discount${pointsRedeemed > 0 ? ' ($pointsRedeemed pts)' : ''}',
                      '-₱${discountAmount.toStringAsFixed(2)}',
                      valueColor: const Color(0xFF16A34A),
                    ),
                  _detailKv(
                    paidWithPoints ? 'Paid With' : 'Total Paid',
                    paidWithPoints ? '$pointsSpent pts' : '₱${finalAmount.toStringAsFixed(2)}',
                    valueColor: const Color(0xFF0D9488),
                    weight: FontWeight.w900,
                  ),
                  if (isCompleted && pointsGranted > 0)
                    _detailKv(
                      'Points Earned',
                      '+$pointsGranted ${pointsGranted == 1 ? 'pt' : 'pts'}',
                      valueColor: const Color(0xFFF59E0B),
                    ),
                ],
              ),

              _detailsSection(
                title: 'BOOKING',
                icon: LucideIcons.calendar,
                rows: [
                  _detailKv('Shop', shopName),
                  _detailKv('Scheduled', fmtWhen(scheduled)),
                  _detailKv('Final Status', (style['label'] as String)),
                  _detailKv('Time Started', fmtWhen(
                    (startedRaw != null && startedRaw.isNotEmpty) ? startedRaw : queueJoinedAt(),
                  )),
                  _detailKv('Time Ended', fmtWhen(endedRaw)),
                ],
              ),

              // STAFF section — only shown if backend resolved the team.
              if (() {
                final raw = appt['assigned_staff'];
                return raw is List && raw.isNotEmpty;
              }())
                _detailsSection(
                  title: 'STAFF ASSIGNED',
                  icon: LucideIcons.users,
                  rows: ((appt['assigned_staff'] as List)).map<Widget>((s) {
                    final name = (s is Map ? s['full_name'] : null)?.toString() ?? 'Staff';
                    final pos = (s is Map ? s['position'] : null)?.toString();
                    return _detailKv(
                      name,
                      (pos == null || pos.isEmpty) ? 'Team member' : pos,
                    );
                  }).toList(),
                ),

              _detailsSection(
                title: 'VEHICLE',
                icon: LucideIcons.car,
                rows: [
                  _detailKv('Type', vehicleType),
                  _detailKv('Plate Number', formatPhilippinePlate(plate)),
                ],
              ),

              _detailsSection(
                title: 'SERVICE',
                icon: LucideIcons.settings,
                rows: [
                  _detailKv('Service', hasMultipleServices
                      ? bookedServices.first['service_name']?.toString() ?? 'Service'
                      : svcMap?['service_name']?.toString() ?? 'Service'),
                  if (hasMultipleServices)
                    _detailKv(hasAddons ? 'Add-ons' : 'Additional services', bookedServices.skip(1)
                        .map((service) => service['service_name'] ?? 'Service').join(', ')),
                  _detailKv('Base Price', '₱${basePrice.toStringAsFixed(2)}'),
                  _detailKv('Duration', '$duration min'),
                  _detailKv(
                    'Earns on Completion',
                    '+$servicePoints ${servicePoints == 1 ? 'pt' : 'pts'}',
                    valueColor: const Color(0xFF0D9488),
                  ),
                ],
              ),

              if (paidWithPoints)
                _detailsSection(
                  title: 'PAYMENT',
                  icon: LucideIcons.creditCard,
                  rows: [
                    _detailKv('Method', 'Pay with Points', valueColor: const Color(0xFF0D9488)),
                    _detailKv('Points Spent', '$pointsSpent pts'),
                    _detailKv('Cash Paid', '₱0.00', valueColor: const Color(0xFF0D9488)),
                  ],
                )
              else
                _detailsSection(
                  title: 'PAYMENT',
                  icon: LucideIcons.creditCard,
                  rows: [
                    _detailKv('Method', 'Cash'),
                    _detailKv('Base Price', '₱${basePrice.toStringAsFixed(2)}'),
                    if (discountAmount > 0)
                      _detailKv(
                        'Loyalty Discount',
                        '-₱${discountAmount.toStringAsFixed(2)}',
                        valueColor: const Color(0xFF0D9488),
                      ),
                    _detailKv(
                      'Total Paid',
                      '₱${finalAmount.toStringAsFixed(2)}',
                      valueColor: const Color(0xFF0D9488),
                      weight: FontWeight.w900,
                    ),
                  ],
                ),

              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  onPressed: () => Navigator.pop(sheetCtx),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0F172A),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    elevation: 0,
                  ),
                  child: const Text(
                    'Close',
                    style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900, letterSpacing: 0.5),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _detailsSection({
    required String title,
    required IconData icon,
    required List<Widget> rows,
  }) {
    return Container(
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Icon(icon, size: 14, color: const Color(0xFF0D9488)),
            const SizedBox(width: 6),
            Text(
              title,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w900,
                letterSpacing: 0.8,
                color: Color(0xFF0D9488),
              ),
            ),
          ]),
          const SizedBox(height: 8),
          ...rows,
          const SizedBox(height: 4),
        ],
      ),
    );
  }

  Widget _detailKv(String label, String value,
      {Color? valueColor, FontWeight? weight}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            flex: 4,
            child: Text(
              label,
              style: const TextStyle(
                  fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
            ),
          ),
          Expanded(
            flex: 6,
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 13,
                fontWeight: weight ?? (label.contains('Plate') ? FontWeight.w800 : FontWeight.w700),
                letterSpacing: label.contains('Plate') ? 1.2 : null,
                color: valueColor ?? const Color(0xFF0F172A),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Compact "Service Summary" receipt block for completed history cards.
  /// Mirrors the breakdown the owner saw on the Service Complete dialog and
  /// displays the persisted figures from `service_records`.
  Widget _serviceSummaryCard({
    required dynamic originalPrice,
    required dynamic discountAmount,
    required dynamic pointsRedeemed,
    required dynamic finalAmount,
    required dynamic pointsGranted,
  }) {
    String peso(dynamic v) {
      if (v == null) return '—';
      final n = v is num ? v : num.tryParse(v.toString());
      if (n == null) return '—';
      return '₱${n.toStringAsFixed(n.truncateToDouble() == n ? 0 : 2)}';
    }

    final hasDiscount = discountAmount != null;

    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        const Text(
          'SERVICE SUMMARY',
          style: TextStyle(
            fontSize: 9.5,
            fontWeight: FontWeight.w900,
            color: Color(0xFF0D9488),
            letterSpacing: 1.2,
          ),
        ),
        const SizedBox(height: 8),
        _summaryLine('Base Price', peso(originalPrice)),
        if (hasDiscount) ...[
          const SizedBox(height: 4),
          _summaryLine(
            'Loyalty Discount${pointsRedeemed != null ? ' ($pointsRedeemed pts)' : ''}',
            '-${peso(discountAmount)}',
            valueColor: const Color(0xFF16A34A),
          ),
        ],
        const SizedBox(height: 8),
        const Divider(height: 1, color: Color(0xFFE2E8F0)),
        const SizedBox(height: 8),
        _summaryLine(
          'Total Paid',
          peso(finalAmount),
          labelBold: true,
          valueColor: const Color(0xFF0D9488),
          valueSize: 15,
        ),
        if (pointsGranted != null) ...[
          const SizedBox(height: 6),
          Row(mainAxisAlignment: MainAxisAlignment.end, children: [
            const Icon(LucideIcons.award, size: 12, color: Color(0xFFF59E0B)),
            const SizedBox(width: 4),
            Text(
              '+$pointsGranted pts earned',
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w800,
                color: Color(0xFFF59E0B),
              ),
            ),
          ]),
        ],
      ]),
    );
  }

  Widget _summaryLine(
    String label,
    String value, {
    bool labelBold = false,
    Color? valueColor,
    double valueSize = 12,
  }) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: labelBold ? FontWeight.w900 : FontWeight.w600,
            color: const Color(0xFF475569),
          ),
        ),
        Text(
          value,
          style: TextStyle(
            fontSize: valueSize,
            fontWeight: FontWeight.w900,
            color: valueColor ?? const Color(0xFF0F172A),
          ),
        ),
      ],
    );
  }
}
