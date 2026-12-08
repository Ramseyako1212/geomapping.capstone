import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/booking_service.dart';
import '../../services/owner_dashboard_service.dart';
import '../../utils/plate_number_formatter.dart';

/// Owner screen to view and manage all incoming appointments.
class BookingsManagementScreen extends StatefulWidget {
  const BookingsManagementScreen({super.key});

  @override
  State<BookingsManagementScreen> createState() => _BookingsManagementScreenState();
}

class _BookingsManagementScreenState extends State<BookingsManagementScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  final BookingService _bookingService = BookingService();

  bool _isLoading = true;
  String? _error;
  List<dynamic> _today = [];
  List<dynamic> _upcoming = [];
  List<dynamic> _history = [];
  Map<String, dynamic> _counts = {};
  Timer? _refreshTimer;
  String _ownerName = '';
  String _ownerPhone = '';

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _load();
    _refreshTimer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (!mounted) return;
      _load(quiet: true);
    });
  }

  @override
  void dispose() {
    _refreshTimer?.cancel();
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _load({bool quiet = false}) async {
    final firstLoad = !quiet && _today.isEmpty && _upcoming.isEmpty && _history.isEmpty;
    if (firstLoad) setState(() { _isLoading = true; _error = null; });
    if (_ownerName.isEmpty && _ownerPhone.isEmpty) {
      try {
        final profileRes = await OwnerDashboardService().getShopProfile();
        if (profileRes['status'] == 'success') {
          final data = profileRes['data'] as Map<String, dynamic>;
          final owner = (data['owner'] ?? {}) as Map<String, dynamic>;
          final shop = (data['shop'] ?? {}) as Map<String, dynamic>;
          _ownerName = owner['full_name']?.toString().trim() ?? '';
          _ownerPhone = (owner['contact_number'] ?? shop['contact_number'])?.toString().trim() ?? '';
        }
      } catch (_) {}
    }
    final res = await _bookingService.getShopBookings();
    if (!mounted) return;
    if (res['status'] == 'success') {
      final all = (res['appointments'] ?? []) as List<dynamic>;
      final historyList = (res['history'] ?? []) as List<dynamic>;
      
      final now = DateTime.now();
      final todayStart = DateTime(now.year, now.month, now.day);
      final todayEnd = todayStart.add(const Duration(days: 1));

      final active = all.where((a) =>
          ['confirmed', 'in_progress', 'booked'].contains(a['status'])).toList();

      setState(() {
        _today = active.where((a) {
          final dt = DateTime.tryParse(a['scheduled_datetime']?.toString() ?? '');
          return dt != null && (dt.isAtSameMomentAs(todayStart) || dt.isAfter(todayStart)) && dt.isBefore(todayEnd);
        }).toList();

        _upcoming = active.where((a) {
          final dt = DateTime.tryParse(a['scheduled_datetime']?.toString() ?? '');
          return dt != null && (dt.isAtSameMomentAs(todayEnd) || dt.isAfter(todayEnd));
        }).toList();

        _history = historyList;
        _counts = {
          'today': _today.length,
          'upcoming': _upcoming.length,
          'history': _history.length,
        };
        _isLoading = false;
      });
    } else {
      setState(() { _error = res['message'] ?? 'Failed to load bookings'; _isLoading = false; });
    }
  }

  Future<void> _updateStatus(String appointmentId, String newStatus, String label) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => Dialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: newStatus == 'cancelled' || newStatus == 'no_show'
                    ? const Color(0xFFFFEEEE)
                    : const Color(0xFFDDF4E6),
                shape: BoxShape.circle,
              ),
              child: Icon(
                newStatus == 'cancelled' || newStatus == 'no_show'
                    ? LucideIcons.alertCircle
                    : LucideIcons.checkCircle2,
                size: 32,
                color: newStatus == 'cancelled' || newStatus == 'no_show'
                    ? const Color(0xFFEF4444)
                    : const Color(0xFF0D9488),
              ),
            ),
            const SizedBox(height: 16),
            Text('$label Booking',
                style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
            const SizedBox(height: 8),
            Text('Are you sure you want to mark this as "$label"?',
                textAlign: TextAlign.center,
                style: const TextStyle(color: Color(0xFF64748B), fontSize: 13)),
            const SizedBox(height: 24),
            Row(children: [
              Expanded(
                child: OutlinedButton(
                  onPressed: () => Navigator.pop(context, false),
                  style: OutlinedButton.styleFrom(
                    side: const BorderSide(color: Color(0xFFE2E8F0)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                  child: const Text('Cancel', style: TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.bold)),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: ElevatedButton(
                  onPressed: () => Navigator.pop(context, true),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: newStatus == 'cancelled' || newStatus == 'no_show'
                        ? const Color(0xFFEF4444)
                        : const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    elevation: 0,
                    padding: const EdgeInsets.symmetric(vertical: 14),
                  ),
                  child: Text(label, style: const TextStyle(fontWeight: FontWeight.bold)),
                ),
              ),
            ]),
          ]),
        ),
      ),
    );

    if (ok != true || !mounted) return;

    final res = await _bookingService.updateBookingStatus(
        appointmentId: appointmentId, newStatus: newStatus);
    if (!mounted) return;

    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(res['status'] == 'success' ? 'Booking marked as $label ✓' : (res['message'] ?? 'Failed')),
      backgroundColor: res['status'] == 'success' ? const Color(0xFF0D9488) : const Color(0xFFEF4444),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ));
    if (res['status'] == 'success') _load();
  }

  final Set<String> _checkingInIds = {};

  Future<void> _checkIn(String appointmentId) async {
    if (_checkingInIds.contains(appointmentId)) return;
    setState(() => _checkingInIds.add(appointmentId));
    try {
      final res = await OwnerDashboardService().checkInAppointment(appointmentId);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(res['status'] == 'success'
            ? '✓ Customer added to queue!'
            : (res['message'] ?? 'Failed to check in')),
        backgroundColor: res['status'] == 'success' ? const Color(0xFF10B981) : const Color(0xFFEF4444),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ));
      if (res['status'] == 'success') _load();
    } finally {
      if (mounted) setState(() => _checkingInIds.remove(appointmentId));
    }
  }

  Future<void> _approveLatenessException(dynamic appt) async {
    final appointmentId = appt['appointment_id']?.toString() ?? '';
    final lateReport = _getLateReport(appt);
    int additionalMinutes = 10;
    final reasonCtrl = TextEditingController(text: 'Customer notified delay');

    final approved = await showDialog<bool>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setDialogState) {
            return AlertDialog(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
              title: const Row(
                children: [
                  Icon(LucideIcons.alarmClock, color: Color(0xFF0D9488)),
                  SizedBox(width: 8),
                  Text('Approve Grace Exception', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                ],
              ),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (lateReport != null) ...[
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
                                const Icon(LucideIcons.user, size: 14, color: Color(0xFF92400E)),
                                const SizedBox(width: 6),
                                Text(
                                  _customerName(appt),
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: Color(0xFF0F172A)),
                                ),
                                if (_customerPhone(appt).isNotEmpty) ...[
                                  const SizedBox(width: 8),
                                  const Icon(LucideIcons.phone, size: 12, color: Color(0xFF0D9488)),
                                  const SizedBox(width: 4),
                                  Text(
                                    _customerPhone(appt),
                                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF0D9488)),
                                  ),
                                ],
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text('Reported Delay: ${lateReport['reason'] ?? 'Not specified'}',
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF92400E))),
                            if (lateReport['person_contacted'] != null && lateReport['person_contacted'].toString().isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text('Person Contacted: ${lateReport['person_contacted']}',
                                    style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 11, color: Color(0xFF92400E))),
                              ),
                            if (lateReport['comments'] != null && lateReport['comments'].toString().isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text('Customer Comments: "${lateReport['comments']}"',
                                    style: const TextStyle(fontSize: 11, fontStyle: FontStyle.italic, color: Color(0xFF78350F))),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                    ],
                    const Text('Additional Grace Minutes:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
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
                          onSelected: (_) => setDialogState(() => additionalMinutes = mins),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 14),
                    const Text('Reason / Operator Note:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                    const SizedBox(height: 6),
                    TextField(
                      controller: reasonCtrl,
                      decoration: InputDecoration(
                        hintText: 'e.g. Approved customer delay',
                        hintStyle: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                        contentPadding: const EdgeInsets.all(10),
                      ),
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(ctx, false),
                  child: const Text('Cancel', style: TextStyle(color: Color(0xFF64748B))),
                ),
                ElevatedButton(
                  onPressed: () => Navigator.pop(ctx, true),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  child: const Text('Grant Extension', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                ),
              ],
            );
          },
        );
      },
    );

    if (approved != true || !mounted) return;

    final res = await _bookingService.approveLatenessException(
      appointmentId: appointmentId,
      additionalMinutes: additionalMinutes,
      reason: reasonCtrl.text.trim(),
    );

    if (!mounted) return;
    if (res['status'] == 'success') {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('✓ Grace period extended by +$additionalMinutes mins! Customer notified.'),
          backgroundColor: const Color(0xFF0D9488),
        ),
      );
      _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(res['message'] ?? 'Failed to approve lateness exception'),
          backgroundColor: Colors.red,
        ),
      );
    }
  }

  Map<String, dynamic>? _getLateReport(dynamic appt) {
    if (appt is! Map) return null;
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

  String _getArrivalStatus(dynamic appt) {
    if (appt is! Map) return 'pending';
    final raw = appt['arrival_status']?.toString();
    if (raw != null && raw.isNotEmpty && raw != 'null') {
      return raw.toLowerCase();
    }
    final notes = appt['notes']?.toString() ?? '';
    final match = RegExp(r'\[ArrivalStatus:\s*([^\]]+)\]', caseSensitive: false).firstMatch(notes);
    if (match != null) {
      return match.group(1)!.trim().toLowerCase();
    }
    return 'pending';
  }

  Map<String, dynamic>? _getGraceException(dynamic appt) {
    if (appt is! Map) return null;
    if (appt['grace_exception'] is Map) {
      return Map<String, dynamic>.from(appt['grace_exception'] as Map);
    }
    final notes = appt['notes']?.toString() ?? '';
    final match = RegExp(r'\[GraceException:\s*(\{.*?\})\]').firstMatch(notes);
    if (match != null) {
      try {
        final decoded = jsonDecode(match.group(1)!);
        if (decoded is Map) return Map<String, dynamic>.from(decoded);
      } catch (_) {}
    }
    return null;
  }

  String _formatEstArrival(dynamic raw) {
    if (raw == null || raw.toString().isEmpty) return '';
    try {
      final dt = DateTime.parse(raw.toString()).toLocal();
      final hr = dt.hour == 0 ? 12 : (dt.hour > 12 ? dt.hour - 12 : dt.hour);
      final mm = dt.minute.toString().padLeft(2, '0');
      final ampm = dt.hour >= 12 ? 'PM' : 'AM';
      return '$hr:$mm $ampm';
    } catch (_) {
      return raw.toString();
    }
  }

  String _cleanUserNotes(dynamic rawNotes) {
    if (rawNotes == null) return '';
    String text = rawNotes.toString();
    // Strip internal system tags like [Group: ...], [Vehicle: ...], [Services: ...], [PolicyAccepted: ...], etc.
    text = text.replaceAll(RegExp(r'\[[^\]]*\]'), '');
    // Strip auto-generated booking timestamp note
    text = text.replaceAll(RegExp(r'\(Booked for [^)]*\)'), '');
    return text.trim();
  }

  Widget _buildOwnerArrivalStatusCard(dynamic appt) {
    final arrival = _getArrivalStatus(appt);
    final lateReport = _getLateReport(appt);
    final graceEx = _getGraceException(appt);
    final status = (appt['status']?.toString() ?? '').toLowerCase();
    final isActionable = ['booked', 'confirmed'].contains(status);

    if (arrival == 'arrived') {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: const Color(0xFFDCFCE7),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: const Color(0xFF86EFAC)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: const [
            Icon(LucideIcons.checkCircle2, size: 14, color: Color(0xFF16A34A)),
            SizedBox(width: 6),
            Text('Customer Checked In (Arrived)', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.bold, color: Color(0xFF166534))),
          ],
        ),
      );
    }

    if (arrival == 'on_the_way') {
      return Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(
          color: const Color(0xFFEFF6FF),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: const Color(0xFFBFDBFE)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: const [
            Icon(LucideIcons.navigation, size: 14, color: Color(0xFF2563EB)),
            SizedBox(width: 6),
            Text('Customer En Route (On the Way)', style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.bold, color: Color(0xFF1E40AF))),
          ],
        ),
      );
    }

    if (arrival == 'running_late' || lateReport != null) {
      return Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: const Color(0xFFFFFBEB),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFFDE68A)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Icon(LucideIcons.alertTriangle, size: 16, color: Color(0xFFD97706)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Customer Reported Running Late: ${lateReport?['reason'] ?? 'Delay'}',
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF92400E)),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: const Color(0xFFFDE68A)),
              ),
              child: Row(
                children: [
                  const Icon(LucideIcons.user, size: 13, color: Color(0xFF92400E)),
                  const SizedBox(width: 6),
                  Text(
                    _customerName(appt),
                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                  ),
                  if (_customerPhone(appt).isNotEmpty) ...[
                    const SizedBox(width: 10),
                    const Icon(LucideIcons.phone, size: 11, color: Color(0xFF0D9488)),
                    const SizedBox(width: 4),
                    Text(
                      _customerPhone(appt),
                      style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: Color(0xFF0D9488)),
                    ),
                  ],
                ],
              ),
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
            const SizedBox(height: 8),
            if (graceEx != null) ...[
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
                        'Exception Approved: +${graceEx['additional_minutes'] ?? graceEx['approved_minutes'] ?? 0}m extension granted',
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF15803D)),
                      ),
                    ),
                  ],
                ),
              ),
            ] else if (isActionable) ...[
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: () => _approveLatenessException(appt),
                  icon: const Icon(LucideIcons.alarmClock, size: 14),
                  label: const Text('Approve Grace Exception', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFD97706),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    elevation: 0,
                  ),
                ),
              ),
            ],
          ],
        ),
      );
    }

    return const SizedBox.shrink();
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  String _customerName(dynamic a) {
    if (a is! Map) return 'Customer';
    final direct = a['customer_name'] ?? a['full_name'] ?? a['name'];
    if (direct != null && direct.toString().trim().isNotEmpty) return direct.toString().trim();
    final cp = a['customer_profile'];
    if (cp is List && cp.isNotEmpty && cp[0] is Map) {
      final n = cp[0]['full_name'] ?? cp[0]['name'];
      if (n != null && n.toString().trim().isNotEmpty) return n.toString().trim();
    }
    if (cp is Map) {
      final n = cp['full_name'] ?? cp['name'];
      if (n != null && n.toString().trim().isNotEmpty) return n.toString().trim();
    }
    final user = a['users'] ?? a['user'];
    if (user is Map) {
      final n = user['full_name'] ?? user['name'] ?? user['raw_user_meta_data']?['full_name'];
      if (n != null && n.toString().trim().isNotEmpty) return n.toString().trim();
    }
    return 'Customer';
  }

  String _customerPhone(dynamic a) {
    if (a is! Map) return '';
    final direct = a['customer_contact'] ?? a['contact_number'] ?? a['phone'] ?? a['phone_number'];
    if (direct != null && direct.toString().trim().isNotEmpty) return direct.toString().trim();
    final cp = a['customer_profile'];
    if (cp is List && cp.isNotEmpty && cp[0] is Map) {
      final p = cp[0]['contact_number'] ?? cp[0]['phone'];
      if (p != null && p.toString().trim().isNotEmpty) return p.toString().trim();
    }
    if (cp is Map) {
      final p = cp['contact_number'] ?? cp['phone'];
      if (p != null && p.toString().trim().isNotEmpty) return p.toString().trim();
    }
    final user = a['users'] ?? a['user'];
    if (user is Map) {
      final p = user['phone'] ?? user['contact_number'] ?? user['raw_user_meta_data']?['contact_number'];
      if (p != null && p.toString().trim().isNotEmpty) return p.toString().trim();
    }
    return '';
  }

  List<Map<String, dynamic>> _assignedStaff(dynamic a) {
    final raw = a['assigned_staff'];
    if (raw is! List) return [];
    return raw
        .whereType<Map>()
        .map((m) => Map<String, dynamic>.from(m))
        .toList();
  }

  String _assignedStaffLabel(dynamic a) {
    final staff = _assignedStaff(a);
    if (staff.isEmpty) return '';
    return staff
        .map((s) {
          final name = s['full_name']?.toString().trim() ?? '';
          final pos = s['position']?.toString().trim() ?? '';
          if (name.isEmpty) return 'Staff';
          if (pos.isEmpty) return name;
          return '$name ($pos)';
        })
        .join(', ');
  }

  String _serviceName(dynamic a) {
    final servicesList = a['services_list'];
    if (servicesList is List && servicesList.isNotEmpty) {
      final names = servicesList
          .whereType<Map>()
          .map((s) => (s['service_name'] ?? '').toString().trim())
          .where((n) => n.isNotEmpty)
          .toList();
      if (names.isNotEmpty) return names.join(' + ');
    }
    final svc = a['services'];
    if (svc is List && svc.isNotEmpty) return svc[0]['service_name'] ?? 'Service';
    if (svc is Map) return svc['service_name'] ?? 'Service';
    return 'Service';
  }

  /// Returns the (possibly null) services row attached to an appointment or
  /// transformed walk-in. Centralizes the array-vs-map handling Supabase
  /// returns so callers can read fields like `price` and `reward_points`
  /// without re-implementing the unwrap each time.
  Map<String, dynamic>? _serviceMap(dynamic a) {
    final svc = a['services'];
    if (svc is List && svc.isNotEmpty) {
      final first = svc[0];
      return first is Map ? Map<String, dynamic>.from(first) : null;
    }
    if (svc is Map) return Map<String, dynamic>.from(svc);
    return null;
  }

  double? _totalServicePrice(dynamic a) {
    final multiTotal = a['multi_service_total_price'];
    if (multiTotal is num && multiTotal > 0) return multiTotal.toDouble();
    final servicesList = a['services_list'];
    if (servicesList is List && servicesList.isNotEmpty) {
      final sum = servicesList.whereType<Map>().fold<double>(
        0,
        (acc, item) => acc + ((item['price'] as num?)?.toDouble() ?? 0),
      );
      if (sum > 0) return sum;
    }
    final svc = a['services'];
    if (svc is List && svc.isNotEmpty && svc[0]['price'] is num) {
      return (svc[0]['price'] as num).toDouble();
    }
    if (svc is Map && svc['price'] is num) {
      return (svc['price'] as num).toDouble();
    }
    return null;
  }

  String _price(dynamic a) {
    final total = _totalServicePrice(a);
    if (total != null) {
      final display = total == total.truncateToDouble() ? total.toInt() : total;
      return '₱$display';
    }
    return '';
  }

  String _fmtDatetime(String? raw) {
    if (raw == null) return '-';
    final d = DateTime.tryParse(raw);
    if (d == null) return '-';
    final l = d.toLocal();
    const mo = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final h = l.hour > 12 ? l.hour - 12 : (l.hour == 0 ? 12 : l.hour);
    final min = l.minute.toString().padLeft(2, '0');
    final ampm = l.hour >= 12 ? 'PM' : 'AM';
    return '${mo[l.month]} ${l.day}, ${l.year}  •  $h:$min $ampm';
  }

  Color _statusColor(String status, {String? queueStatus}) {
    if (queueStatus == 'called') return const Color(0xFF7C3AED);
    switch (status) {
      case 'booked': return const Color(0xFFF59E0B); // Amber for legacy pending
      case 'confirmed': return const Color(0xFF0D9488); // Teal for auto-accepted
      case 'in_progress': return const Color(0xFF8B5CF6); // Purple for washing
      case 'completed': return const Color(0xFF10B981); // Emerald for done
      case 'cancelled': return const Color(0xFFEF4444); // Red
      case 'no_show': return const Color(0xFF64748B); // Slate
      case 'voided': return const Color(0xFFDC2626); // Crimson Red
      default: return const Color(0xFF94A3B8);
    }
  }

  String _statusLabel(String status, {String? queueStatus}) {
    if (queueStatus == 'called') return 'Arrived';
    switch (status) {
      case 'booked': return 'New Request'; 
      case 'confirmed': return 'Confirmed';
      case 'in_progress': return 'In Progress';
      case 'completed': return 'Successful';
      case 'cancelled': return 'Cancelled';
      case 'no_show': return 'Missed / No-show';
      case 'voided': return 'Voided (Late)';
      default: return status.toUpperCase();
    }
  }

  // ── Build ─────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9),
      body: NestedScrollView(
        headerSliverBuilder: (_, __) => [
          SliverAppBar(
            expandedHeight: 120,
            pinned: true,
            elevation: 0,
            backgroundColor: Colors.white,
            flexibleSpace: FlexibleSpaceBar(
              titlePadding: const EdgeInsets.fromLTRB(20, 0, 20, 56),
              title: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Bookings',
                      style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w900,
                          color: Color(0xFF0F172A),
                          letterSpacing: -0.5)),
                  if (_ownerName.isNotEmpty || _ownerPhone.isNotEmpty)
                    Text(
                      '${_ownerName.isNotEmpty ? _ownerName : "Owner"}${_ownerPhone.isNotEmpty ? " • $_ownerPhone" : ""}',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF0D9488),
                      ),
                    ),
                ],
              ),
            ),
            actions: [
              IconButton(
                icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B), size: 20),
                onPressed: () => _load(),
              ),
              const SizedBox(width: 8),
            ],
            bottom: PreferredSize(
              preferredSize: const Size.fromHeight(48),
              child: Container(
                decoration: const BoxDecoration(
                  color: Colors.white,
                  border: Border(bottom: BorderSide(color: Color(0xFFF1F5F9), width: 1)),
                ),
                child: TabBar(
                  controller: _tabController,
                  indicatorColor: const Color(0xFF0D9488),
                  indicatorWeight: 3,
                  labelColor: const Color(0xFF0D9488),
                  unselectedLabelColor: const Color(0xFF94A3B8),
                  labelStyle: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
                  tabs: [
                    Tab(text: 'Today  ${(_counts['today'] ?? 0) > 0 ? "(${_counts['today']})" : ""}'),
                    Tab(text: 'Upcoming  ${(_counts['upcoming'] ?? 0) > 0 ? "(${_counts['upcoming']})" : ""}'),
                    const Tab(text: 'History'),
                  ],
                ),
              ),
            ),
          ),
        ],
        body: _isLoading
            ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
            : _error != null
                ? _buildError()
                : TabBarView(
                    controller: _tabController,
                    children: [
                      _buildList(_today, label: 'today', showPendingActions: true, showConfirmedActions: true),
                      _buildList(_upcoming, label: 'upcoming', showPendingActions: true, showConfirmedActions: true),
                      _buildList(_history),
                    ],
                  ),
      ),
    );
  }

  Widget _buildError() => Center(
    child: Padding(
      padding: const EdgeInsets.all(32),
      child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: BoxDecoration(
            color: const Color(0xFFF1F5F9),
            shape: BoxShape.circle,
          ),
          child: const Icon(LucideIcons.wifiOff, size: 40, color: Color(0xFF94A3B8)),
        ),
        const SizedBox(height: 16),
        const Text('Connection Error',
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
        const SizedBox(height: 8),
        Text(_error!,
            textAlign: TextAlign.center,
            style: const TextStyle(color: Color(0xFF64748B), fontSize: 13)),
        const SizedBox(height: 24),
        ElevatedButton.icon(
          onPressed: () => _load(),
          icon: const Icon(LucideIcons.refreshCw, size: 16),
          label: const Text('Try Again'),
          style: ElevatedButton.styleFrom(
            backgroundColor: const Color(0xFF0D9488),
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 12),
            elevation: 0,
          ),
        ),
      ]),
    ),
  );

  Widget _buildList(List<dynamic> items,
      {bool showPendingActions = false,
       bool showConfirmedActions = false,
       String label = ''}) {
    if (items.isEmpty) {
      return Center(
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
              boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.05), blurRadius: 20)],
            ),
            child: const Icon(LucideIcons.calendarOff, size: 40, color: Color(0xFF94A3B8)),
          ),
          const SizedBox(height: 16),
          const Text('No bookings here',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Color(0xFF64748B))),
          const SizedBox(height: 4),
          const Text('New appointments will appear here',
              style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
        ]),
      );
    }

    return RefreshIndicator(
      color: const Color(0xFF0D9488),
      onRefresh: () => _load(),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        itemCount: items.length,
        itemBuilder: (_, i) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: _buildCard(items[i],
              showPendingActions: showPendingActions,
              showConfirmedActions: showConfirmedActions),
        ),
      ),
    );
  }

  Widget _buildCard(dynamic appt,
      {bool showPendingActions = false, bool showConfirmedActions = false}) {
    final status = appt['status'] ?? '';
    final queueStatus = appt['queue_status']?.toString();
    final id = appt['appointment_id'] as String;
    final plate = appt['plate_number'];
    final vehicle = appt['vehicle_type'];
    final model = appt['vehicle_model'];
    final color = appt['vehicle_color'];
    final carParts = [
      if (color != null && color.toString().trim().isNotEmpty) color.toString().trim(),
      if (vehicle != null && vehicle.toString().trim().isNotEmpty) vehicle.toString().trim(),
      if (model != null && model.toString().trim().isNotEmpty) '(${model.toString().trim()})',
      if (plate != null && plate.toString().trim().isNotEmpty) '• ${plate.toString().trim()}',
    ];
    final notes = appt['notes'];
    final phone = _customerPhone(appt);
    final name = _customerName(appt);
    final initial = name.isNotEmpty ? name[0].toUpperCase() : 'C';
    final statusColor = _statusColor(status, queueStatus: queueStatus);
    final isWalkin = appt['is_walkin'] == true;
    final isHistoryRow = ['completed', 'done', 'cancelled', 'no_show'].contains(status);
    final isCompletedRow = ['completed', 'done'].contains(status);

    // ── Service Summary fields ────────────────────────────────────────────
    // Preferred source: service_records (persisted on completion). For
    // bookings that were marked completed via the legacy direct PATCH path
    // — before service_record creation was added there — these fields can
    // be null. We then fall back to the customer-locked redemption choice
    // saved on the appointment (`points_to_redeem`) so the receipt still
    // reflects the discount the customer agreed to at booking time.
    final svcMap     = _serviceMap(appt);
    final basePrice  = _totalServicePrice(appt)
                     ?? (appt['original_price'] is num ? (appt['original_price'] as num).toDouble() : null);
    final fallbackRedeem = (appt['points_to_redeem'] is num)
        ? (appt['points_to_redeem'] as num).toInt()
        : 0;
    final fallbackDiscount = (basePrice != null && fallbackRedeem > 0)
        ? basePrice * (fallbackRedeem / 1000.0)
        : 0.0;
    final fallbackFinal = (basePrice != null)
        ? (basePrice - fallbackDiscount).clamp(0, double.infinity)
        : null;
    final fallbackGrantedRaw = svcMap?['reward_points'];
    final fallbackGranted = (fallbackGrantedRaw is num && fallbackGrantedRaw > 0)
        ? fallbackGrantedRaw.toInt()
        : 1;

    final originalPrice  = appt['original_price'] ?? basePrice ?? svcMap?['price'];
    final finalAmount    = appt['final_amount_paid']
        ?? (isCompletedRow ? fallbackFinal : null);
    final discountAmount = appt['discount_amount']
        ?? (isCompletedRow && fallbackRedeem > 0 ? fallbackDiscount : null);
    final pointsRedeemed = appt['points_redeemed']
        ?? (isCompletedRow ? fallbackRedeem : null);
    final pointsGranted  = appt['points_granted']
        ?? (isCompletedRow && !isWalkin ? fallbackGranted : null);
    final hasDiscount    = discountAmount != null && (discountAmount as num) > 0;
    final priceDisplay   = finalAmount != null ? '₱$finalAmount' : _price(appt);
    // History rows (completed / cancelled / no_show) get the full receipt block
    // instead of the inline strikethrough; everything else keeps the compact view.
    final showReceipt  = isHistoryRow && finalAmount != null;
    final staffLabel   = isCompletedRow ? _assignedStaffLabel(appt) : '';

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.04),
            blurRadius: 16,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [

        // ── Card Header ───────────────────────────────────────────────────
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: statusColor.withOpacity(0.04),
            borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
          ),
          child: Row(children: [
            // Avatar
            Container(
              width: 48,
              height: 48,
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  colors: [statusColor.withOpacity(0.8), statusColor],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(14),
              ),
              alignment: Alignment.center,
              child: Text(initial,
                  style: const TextStyle(
                      color: Colors.white, fontWeight: FontWeight.w900, fontSize: 20)),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(name,
                    style: const TextStyle(
                        fontSize: 15, fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
                if (phone.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Row(
                      children: [
                        const Icon(LucideIcons.phone, size: 12, color: Color(0xFF0D9488)),
                        const SizedBox(width: 4),
                        Text(
                          phone,
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF0D9488),
                          ),
                        ),
                      ],
                    ),
                  )
                else
                  const Padding(
                    padding: EdgeInsets.only(top: 2),
                    child: Text('No contact number',
                        style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
                  ),
              ]),
            ),
            // Status pill
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              decoration: BoxDecoration(
                color: statusColor.withOpacity(0.12),
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(
                _statusLabel(status, queueStatus: queueStatus),
                style: TextStyle(
                    color: statusColor,
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.2),
              ),
            ),
          ]),
        ),

        // ── Body ──────────────────────────────────────────────────────────
        Padding(
          padding: const EdgeInsets.all(16),
          child: Column(children: [
            _infoRow(LucideIcons.scissors, _serviceName(appt),
                trailing: (showReceipt || hasDiscount) ? null : priceDisplay,
                trailingColor: const Color(0xFF0D9488)),

            // ── Full Service Summary (history rows only) ────────────────
            if (showReceipt) ...[
              const SizedBox(height: 12),
              _serviceSummaryCard(
                originalPrice:  originalPrice,
                discountAmount: hasDiscount ? discountAmount : null,
                pointsRedeemed: hasDiscount ? pointsRedeemed : null,
                finalAmount:    finalAmount,
                pointsGranted:  (pointsGranted is num && pointsGranted > 0) ? pointsGranted : null,
              ),
            ]
            // ── Active row with discount applied (rare) ─────────────────
            else if (hasDiscount) ...[
              const SizedBox(height: 4),
              Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                Text(
                  _price(appt),
                  style: const TextStyle(
                    fontSize: 11,
                    color: Color(0xFF94A3B8),
                    decoration: TextDecoration.lineThrough,
                    decorationColor: Color(0xFF94A3B8),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  priceDisplay,
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: Color(0xFF0D9488)),
                ),
              ]),
              const SizedBox(height: 4),
              _infoRow(LucideIcons.tag, 'Loyalty discount (${pointsRedeemed} pts used)',
                  trailing: '-₱$discountAmount',
                  trailingColor: const Color(0xFF16A34A)),
            ],
            const SizedBox(height: 10),
            _infoRow(LucideIcons.clock, _fmtDatetime(appt['scheduled_datetime']?.toString())),
            if (carParts.isNotEmpty) ...[
              const SizedBox(height: 10),
              _infoRow(LucideIcons.car, carParts.join(' ')),
            ],
            if (_cleanUserNotes(notes).isNotEmpty) ...[
              const SizedBox(height: 10),
              _infoRow(LucideIcons.messageSquare, _cleanUserNotes(notes),
                  color: const Color(0xFF64748B)),
            ],
            if (staffLabel.isNotEmpty) ...[
              const SizedBox(height: 10),
              _infoRow(
                LucideIcons.users,
                'Staff: $staffLabel',
                color: const Color(0xFF64748B),
              ),
            ],
            if (_getArrivalStatus(appt) != 'pending' || _getLateReport(appt) != null || _getGraceException(appt) != null) ...[
              const SizedBox(height: 12),
              _buildOwnerArrivalStatusCard(appt),
            ],
          ]),
        ),

        // ── Actions ───────────────────────────────────────────────────────
        if (showPendingActions || showConfirmedActions) ...[
          const Divider(color: Color(0xFFF1F5F9), height: 1, indent: 16, endIndent: 16),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            child: _buildActions(id, status, showPendingActions, showConfirmedActions,
              inQueue: appt['in_queue'] == true,
              queuePosition: appt['queue_position'] as int?,
            ),
          ),
        ],

        // ── History rows: View Details sheet (mirrors queue's design) ─────
        if (isHistoryRow) ...[
          const Divider(color: Color(0xFFF1F5F9), height: 1, indent: 16, endIndent: 16),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
            child: SizedBox(
              width: double.infinity,
              height: 44,
              child: OutlinedButton.icon(
                onPressed: () => _showHistoryDetailsSheet(appt),
                icon: const Icon(LucideIcons.fileText, size: 16),
                label: const Text('View Details'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: const Color(0xFF0D9488),
                  side: const BorderSide(color: Color(0xFF0D9488)),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  textStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800),
                ),
              ),
            ),
          ),
        ],
      ]),
    );
  }

  Widget _infoRow(IconData icon, String text,
      {String? trailing, Color? trailingColor, Color? color}) {
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Icon(icon, size: 15, color: const Color(0xFFCBD5E1)),
      const SizedBox(width: 10),
      Expanded(
        child: Text(text,
            style: TextStyle(
                fontSize: 13,
                color: color ?? const Color(0xFF475569),
                fontWeight: FontWeight.w500)),
      ),
      if (trailing != null && trailing.isNotEmpty)
        Text(trailing,
            style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w800,
                color: trailingColor ?? const Color(0xFF0F172A))),
    ]);
  }

  // ── History Details Sheet ───────────────────────────────────────────────
  // Mirrors the design of the queue's customer details sheet but is anchored
  // on a finished booking: full Service Summary breakdown (with fallback when
  // service_records was not persisted), customer + vehicle info, and any
  // loyalty / payment context. Read-only — completed bookings are terminal.
  Future<void> _showHistoryDetailsSheet(Map<String, dynamic> appt) async {
    final isWalkin   = appt['is_walkin'] == true;
    final status     = (appt['status'] ?? 'completed').toString();
    final svcMap     = _serviceMap(appt);
    final name       = _customerName(appt);
    final phone      = _customerPhone(appt);
    final scheduled  = appt['scheduled_datetime']?.toString();
    final plate      = (appt['plate_number'] ?? 'No plate').toString();
    final vehicleType = (appt['vehicle_type'] ?? '—').toString();
    final vehicleModel = appt['vehicle_model']?.toString();
    final vehicleColor = appt['vehicle_color']?.toString();
    final notes      = (appt['notes'] ?? '').toString();
    final lateReport = _getLateReport(appt);
    final arrival    = _getArrivalStatus(appt);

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
    final rawReward  = svcMap?['reward_points'];
    final servicePoints = (rawReward is num && rawReward > 0)
        ? rawReward.toInt()
        : (rawReward is String ? (int.tryParse(rawReward) ?? 1) : 1);

    final paymentMethod = (appt['payment_method'] ?? 'cash').toString();
    final pointsSpent   = (appt['points_spent'] is num)
        ? (appt['points_spent'] as num).toInt()
        : 0;
    final paidWithPoints = paymentMethod == 'points' && pointsSpent > 0;

    // Resolve the financial breakdown — prefer persisted, fall back to lock.
    final lockedRedeem = (appt['points_to_redeem'] is num)
        ? (appt['points_to_redeem'] as num).toInt()
        : 0;
    final fallbackDiscount = (lockedRedeem > 0) ? basePrice * (lockedRedeem / 1000.0) : 0.0;
    final fallbackFinal    = (basePrice - fallbackDiscount).clamp(0, double.infinity);

    final originalPrice   = (appt['original_price'] is num)
        ? (appt['original_price'] as num).toDouble()
        : basePrice;
    final discountAmount  = (appt['discount_amount'] is num)
        ? (appt['discount_amount'] as num).toDouble()
        : fallbackDiscount;
    final pointsRedeemed  = (appt['points_redeemed'] is num)
        ? (appt['points_redeemed'] as num).toInt()
        : lockedRedeem;
    final finalAmount     = (appt['final_amount_paid'] is num)
        ? (appt['final_amount_paid'] as num).toDouble()
        : fallbackFinal.toDouble();
    final pointsGranted   = (appt['points_granted'] is num)
        ? (appt['points_granted'] as num).toInt()
        : (status == 'completed' && !isWalkin ? servicePoints : 0);

    String fmtScheduled() {
      if (scheduled == null) return '—';
      final dt = DateTime.tryParse(scheduled);
      if (dt == null) return scheduled;
      final l = dt.toLocal();
      const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      final h = l.hour == 0 ? 12 : (l.hour > 12 ? l.hour - 12 : l.hour);
      final mm = l.minute.toString().padLeft(2, '0');
      final ampm = l.hour >= 12 ? 'PM' : 'AM';
      return '${months[l.month - 1]} ${l.day}, ${l.year} • $h:$mm $ampm';
    }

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
              _detailsHeader(
                name: name,
                phone: phone,
                isWalkin: isWalkin,
                status: status,
              ),
              const SizedBox(height: 16),

              // Receipt-style Service Summary at the very top — this is the
              // primary thing owners come here to see.
              _detailsSection(
                title: 'SERVICE SUMMARY',
                icon: LucideIcons.receipt,
                rows: [
                  _detailKv('Base Price', '₱${originalPrice.toStringAsFixed(2)}'),
                  if (discountAmount > 0) ...[
                    _detailKv(
                      'Loyalty Discount${pointsRedeemed > 0 ? ' ($pointsRedeemed pts)' : ''}',
                      '-₱${discountAmount.toStringAsFixed(2)}',
                      valueColor: const Color(0xFF16A34A),
                    ),
                  ],
                  _detailKv(
                    paidWithPoints ? 'Paid With' : 'Total Collected',
                    paidWithPoints ? '$pointsSpent pts' : '₱${finalAmount.toStringAsFixed(2)}',
                    valueColor: const Color(0xFF0D9488),
                    weight: FontWeight.w900,
                  ),
                  if (pointsGranted > 0)
                    _detailKv(
                      'Points Awarded',
                      '+$pointsGranted ${pointsGranted == 1 ? 'pt' : 'pts'}',
                      valueColor: const Color(0xFFF59E0B),
                    ),
                ],
              ),

              _detailsSection(
                title: 'CUSTOMER',
                icon: LucideIcons.user,
                rows: [
                  _detailKv('Name', name),
                  _detailKv('Contact', phone.isEmpty ? 'No contact' : phone),
                  _detailKv('Source', isWalkin ? 'Walk-in' : 'Appointment'),
                ],
              ),

              _detailsSection(
                title: 'VEHICLE',
                icon: LucideIcons.car,
                rows: [
                  _detailKv('Plate Number', formatPhilippinePlate(plate)),
                  if (vehicleColor != null && vehicleColor.trim().isNotEmpty)
                    _detailKv('Car Color', vehicleColor.trim()),
                  _detailKv('Type', vehicleType),
                  if (vehicleModel != null && vehicleModel.trim().isNotEmpty)
                    _detailKv('Model', vehicleModel.trim()),
                ],
              ),

              if (!isWalkin)
                _detailsSection(
                  title: 'BOOKING',
                  icon: LucideIcons.calendar,
                  rows: [
                    _detailKv('Scheduled', fmtScheduled()),
                    _detailKv('Final Status', _statusLabel(status).toUpperCase()),
                    if (_cleanUserNotes(notes).isNotEmpty) _detailKv('Notes', _cleanUserNotes(notes)),
                  ],
                ),

              if (arrival == 'running_late' || lateReport != null)
                _detailsSection(
                  title: 'CUSTOMER RUNNING LATE',
                  icon: LucideIcons.alertTriangle,
                  rows: [
                    _detailKv('Reported Delay', lateReport?['reason'] ?? 'Running Late', valueColor: const Color(0xFFD97706)),
                    if (lateReport?['comments'] != null && lateReport!['comments'].toString().trim().isNotEmpty)
                      _detailKv('Customer Comments', '"${lateReport['comments'].toString().trim()}"', valueColor: const Color(0xFF92400E)),
                    if (lateReport?['person_contacted'] != null && lateReport!['person_contacted'].toString().trim().isNotEmpty)
                      _detailKv('Person Contacted', lateReport['person_contacted'].toString().trim()),
                    if (lateReport?['estimated_arrival_time'] != null && lateReport!['estimated_arrival_time'].toString().trim().isNotEmpty)
                      _detailKv('Estimated Arrival', _formatEstArrival(lateReport['estimated_arrival_time'])),
                  ],
                ),

              if (_assignedStaff(appt).isNotEmpty)
                _detailsSection(
                  title: 'STAFF ASSIGNED',
                  icon: LucideIcons.users,
                  rows: _assignedStaff(appt).map<Widget>((s) {
                    final name = s['full_name']?.toString() ?? 'Staff';
                    final pos = s['position']?.toString();
                    return _detailKv(
                      name,
                      (pos == null || pos.isEmpty) ? 'Team member' : pos,
                    );
                  }).toList(),
                )
              else if (['completed', 'done'].contains(status))
                _detailsSection(
                  title: 'STAFF ASSIGNED',
                  icon: LucideIcons.users,
                  rows: [
                    _detailKv('Assigned team', 'Not recorded for this booking'),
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
                    _detailKv('Cash Collected', '₱0.00', valueColor: const Color(0xFF0D9488)),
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
                      _detailKv('Loyalty Discount', '-₱${discountAmount.toStringAsFixed(2)}',
                          valueColor: const Color(0xFF0D9488)),
                    _detailKv('Total Collected', '₱${finalAmount.toStringAsFixed(2)}',
                        valueColor: const Color(0xFF0D9488), weight: FontWeight.w900),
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

  Widget _detailsHeader({
    required String name,
    String phone = '',
    required bool isWalkin,
    required String status,
  }) {
    final color = _statusColor(status);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Row(
        children: [
          CircleAvatar(
            radius: 26,
            backgroundColor: color.withOpacity(0.12),
            child: Icon(
              isWalkin ? LucideIcons.userPlus : LucideIcons.user,
              size: 24,
              color: color,
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  name,
                  style: const TextStyle(
                    fontSize: 17,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF0F172A),
                    letterSpacing: -0.4,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                if (phone.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Row(
                    children: [
                      const Icon(LucideIcons.phone, size: 12, color: Color(0xFF0D9488)),
                      const SizedBox(width: 4),
                      Text(
                        phone,
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFF0D9488),
                        ),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: color,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Text(
                    _statusLabel(status).toUpperCase(),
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
        ],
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
          Row(
            children: [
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
            ],
          ),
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

  /// Compact "Service Summary" receipt block for the owner-side history card.
  /// Mirrors what the customer sees and what was persisted to service_records
  /// when the wash ended (base price, loyalty discount, total collected,
  /// and points granted to the customer).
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
          'Total Collected',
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
              '+$pointsGranted pts awarded',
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
      children: [
        Expanded(
          child: Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: labelBold ? FontWeight.w900 : FontWeight.w600,
              color: const Color(0xFF475569),
            ),
          ),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerRight,
            child: Text(
              value,
              maxLines: 1,
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: valueSize,
                fontWeight: FontWeight.w900,
                color: valueColor ?? const Color(0xFF0F172A),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildActions(
      String id, String status, bool showPendingActions, bool showConfirmedActions,
      {bool inQueue = false, int? queuePosition}) {
    // Status-driven action buttons — matches the backend manual transitions map:
    //   booked       → confirmed, cancelled
    //   confirmed    → in_progress, cancelled
    //   in_progress  → completed, cancelled
    //   completed / cancelled / no_show → (terminal, no actions)
    //
    // NOTE: `no_show` is NOT a manual transition. It is set automatically by the
    // backend QueueWorker 5 minutes after the scheduled time. See queue-worker.ts.

    if (status == 'in_progress') {
      // Car is being serviced → Complete or Cancel only
      return Row(children: [
        Expanded(
          child: _actionBtn(
            label: 'Cancel',
            icon: LucideIcons.xCircle,
            color: const Color(0xFFEF4444),
            outlined: true,
            onTap: () => _updateStatus(id, 'cancelled', 'Cancel'),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          flex: 2,
          child: _actionBtn(
            label: 'Complete',
            icon: LucideIcons.checkCircle2,
            color: const Color(0xFF16A34A),
            onTap: () => _updateStatus(id, 'completed', 'Complete'),
          ),
        ),
      ]);
    }

    if (status == 'confirmed') {
      if (inQueue) {
        // Already in the live queue — show queue position badge (full width).
        // No-shows are auto-detected by the backend; no manual button here.
        return Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(vertical: 12),
          decoration: BoxDecoration(
            color: const Color(0xFFF0FDF4),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: const Color(0xFFBBF7D0)),
          ),
          child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            const Icon(LucideIcons.users, size: 15, color: Color(0xFF16A34A)),
            const SizedBox(width: 6),
            Text(
              queuePosition != null ? 'In Queue · #$queuePosition' : 'In Queue',
              style: const TextStyle(color: Color(0xFF16A34A), fontWeight: FontWeight.w900, fontSize: 13),
            ),
          ]),
        );
      }

      // Not yet in queue — full-width Check In button.
      // No-show is auto-detected by the backend after the 5-minute grace period.
      return SizedBox(
        width: double.infinity,
        child: _actionBtn(
          label: 'Check In',
          icon: LucideIcons.userPlus,
          color: const Color(0xFF0D9488),
          onTap: () => _checkIn(id),
        ),
      );
    }

    if (status == 'booked' && showPendingActions) {
      // Legacy pending state (booked but not yet confirmed)
      return Row(children: [
        Expanded(
          child: _actionBtn(
            label: 'Decline',
            icon: LucideIcons.xCircle,
            color: const Color(0xFFEF4444),
            outlined: true,
            onTap: () => _updateStatus(id, 'cancelled', 'Decline'),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          flex: 2,
          child: _actionBtn(
            label: 'Accept & Queue',
            icon: LucideIcons.checkCircle2,
            color: const Color(0xFF0D9488),
            onTap: () => _updateStatus(id, 'confirmed', 'Confirm'),
          ),
        ),
      ]);
    }

    return const SizedBox.shrink();
  }

  Widget _actionBtn({
    required String label,
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
    bool outlined = false,
    bool fullWidth = false,
  }) {
    final child = Row(
      mainAxisAlignment: MainAxisAlignment.center,
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 15, color: outlined ? color : Colors.white),
        const SizedBox(width: 6),
        Text(label,
            style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w700,
                color: outlined ? color : Colors.white)),
      ],
    );

    final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(12));

    if (outlined) {
      return SizedBox(
        width: fullWidth ? double.infinity : null,
        height: 44,
        child: OutlinedButton(
          onPressed: onTap,
          style: OutlinedButton.styleFrom(
            side: BorderSide(color: color),
            shape: shape,
            padding: const EdgeInsets.symmetric(horizontal: 12),
          ),
          child: child,
        ),
      );
    }

    return SizedBox(
      width: fullWidth ? double.infinity : null,
      height: 44,
      child: ElevatedButton(
        onPressed: onTap,
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          foregroundColor: Colors.white,
          shape: shape,
          elevation: 0,
          padding: const EdgeInsets.symmetric(horizontal: 12),
        ),
        child: child,
      ),
    );
  }
}
