import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/booking_service.dart';
import '../../services/owner_dashboard_service.dart';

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

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _load();
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() { _isLoading = true; _error = null; });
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

  Future<void> _checkIn(String appointmentId) async {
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
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  String _customerName(dynamic a) {
    final cp = a['customer_profile'];
    if (cp is List && cp.isNotEmpty) return cp[0]['full_name'] ?? 'Customer';
    if (cp is Map) return cp['full_name'] ?? 'Customer';
    return 'Customer';
  }

  String _customerPhone(dynamic a) {
    final cp = a['customer_profile'];
    if (cp is List && cp.isNotEmpty) return cp[0]['contact_number'] ?? '';
    if (cp is Map) return cp['contact_number'] ?? '';
    return '';
  }

  String _serviceName(dynamic a) {
    final svc = a['services'];
    if (svc is List && svc.isNotEmpty) return svc[0]['service_name'] ?? 'Service';
    if (svc is Map) return svc['service_name'] ?? 'Service';
    return 'Service';
  }

  String _price(dynamic a) {
    final svc = a['services'];
    dynamic p;
    if (svc is List && svc.isNotEmpty) p = svc[0]['price'];
    else if (svc is Map) p = svc['price'];
    return p != null ? '₱$p' : '';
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

  Color _statusColor(String status) {
    switch (status) {
      case 'booked': return const Color(0xFFF59E0B); // Amber for legacy pending
      case 'confirmed': return const Color(0xFF0D9488); // Teal for auto-accepted
      case 'in_progress': return const Color(0xFF8B5CF6); // Purple for washing
      case 'completed': return const Color(0xFF10B981); // Emerald for done
      case 'cancelled': return const Color(0xFFEF4444); // Red
      case 'no_show': return const Color(0xFF64748B); // Slate
      default: return const Color(0xFF94A3B8);
    }
  }

  String _statusLabel(String status) {
    switch (status) {
      case 'booked': return 'New Request'; 
      case 'confirmed': return 'Confirmed';
      case 'in_progress': return 'In Progress';
      case 'completed': return 'Successful';
      case 'cancelled': return 'Cancelled';
      case 'no_show': return 'No Show';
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
              titlePadding: const EdgeInsets.fromLTRB(20, 0, 20, 60),
              title: const Text('Bookings',
                  style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF0F172A),
                      letterSpacing: -0.5)),
            ),
            actions: [
              IconButton(
                icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B), size: 20),
                onPressed: _load,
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
                      _buildList(_today, label: 'today', showPendingActions: false, showConfirmedActions: true),
                      _buildList(_upcoming, label: 'upcoming', showPendingActions: false, showConfirmedActions: true),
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
          onPressed: _load,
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
      onRefresh: _load,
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
    final id = appt['appointment_id'] as String;
    final plate = appt['plate_number'];
    final vehicle = appt['vehicle_type'];
    final notes = appt['notes'];
    final phone = _customerPhone(appt);
    final name = _customerName(appt);
    final initial = name.isNotEmpty ? name[0].toUpperCase() : 'C';
    final statusColor = _statusColor(status);
    final finalAmount = appt['final_amount_paid'];
    final discountAmount = appt['discount_amount'];
    final pointsRedeemed = appt['points_redeemed'];
    final hasDiscount = discountAmount != null && (discountAmount as num) > 0;
    final priceDisplay = finalAmount != null ? '₱$finalAmount' : _price(appt);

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
                  Text(phone,
                      style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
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
                _statusLabel(status),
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
                trailing: hasDiscount ? null : priceDisplay,
                trailingColor: const Color(0xFF0D9488)),
            if (hasDiscount) ...[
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
            if (vehicle != null || plate != null) ...[
              const SizedBox(height: 10),
              _infoRow(LucideIcons.car,
                  '${vehicle ?? ''} ${plate != null ? '• $plate' : ''}'.trim()),
            ],
            if (notes != null && notes.toString().isNotEmpty) ...[
              const SizedBox(height: 10),
              _infoRow(LucideIcons.messageSquare, notes.toString(),
                  color: const Color(0xFF64748B)),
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
    // backend QueueWorker 5 minutes after the scheduled time, or by the queue's
    // grace-period expiry after a customer is "called". See queue-worker.ts.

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
