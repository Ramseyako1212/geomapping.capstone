import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:geolocator/geolocator.dart';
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
  List<dynamic> _pending = [];
  List<dynamic> _confirmed = [];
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

  Map<String, dynamic>? _shopProfile;

  Future<void> _load() async {
    setState(() { _isLoading = true; _error = null; });
    final results = await Future.wait([
      _bookingService.getShopBookings(),
      OwnerDashboardService().getShopProfile(),
    ]);

    if (!mounted) return;
    
    final res = results[0];
    final shopRes = results[1];

    if (shopRes['status'] == 'success') {
      _shopProfile = shopRes['data']['shop'];
    }

    if (res['status'] == 'success') {
      setState(() {
        _pending = res['pending'] as List<dynamic>;
        _confirmed = res['confirmed'] as List<dynamic>;
        _history = res['history'] as List<dynamic>;
        _counts = res['counts'] as Map<String, dynamic>;
        _isLoading = false;
      });
    } else {
      setState(() { _error = res['message']; _isLoading = false; });
    }
  }

  Widget _buildDistanceBadge(Map<String, dynamic>? customer) {
    if (_shopProfile == null || customer == null || customer['current_latitude'] == null) return const SizedBox.shrink();
    
    final dist = Geolocator.distanceBetween(
      (_shopProfile!['latitude'] as num).toDouble(),
      (_shopProfile!['longitude'] as num).toDouble(),
      (customer['current_latitude'] as num).toDouble(),
      (customer['current_longitude'] as num).toDouble(),
    );

    String distStr = dist >= 1000 ? '${(dist / 1000).toStringAsFixed(1)} KM' : '${dist.toStringAsFixed(0)}m';

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      margin: const EdgeInsets.only(left: 8),
      decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(6)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        const Icon(LucideIcons.navigation, size: 10, color: Color(0xFF0D9488)),
        const SizedBox(width: 4),
        Text(distStr, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
      ]),
    );
  }


  Future<void> _updateStatus(String appointmentId, String newStatus, String label) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Text('$label Booking', style: const TextStyle(fontWeight: FontWeight.bold)),
        content: Text('Are you sure you want to mark this booking as "$label"?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), foregroundColor: Colors.white),
            child: const Text('Confirm'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final res = await _bookingService.updateBookingStatus(
        appointmentId: appointmentId, newStatus: newStatus);
    if (!mounted) return;
    if (res['status'] == 'success') {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Booking marked as $label'), backgroundColor: const Color(0xFF0D9488),
            behavior: SnackBarBehavior.floating));
      _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res['message'] ?? 'Failed'), backgroundColor: const Color(0xFFEF4444),
            behavior: SnackBarBehavior.floating));
    }
  }

  Future<Map<String, dynamic>> _checkIn(String appointmentId) async {
    final OwnerDashboardService queueService = OwnerDashboardService();
    final res = await queueService.checkInAppointment(appointmentId);
    if (!mounted) return res;
    
    if (res['status'] == 'success') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Customer checked in and added to queue!'), backgroundColor: Color(0xFF10B981),
            behavior: SnackBarBehavior.floating));
      _load();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res['message'] ?? 'Failed to check in'), backgroundColor: const Color(0xFFEF4444),
            behavior: SnackBarBehavior.floating));
    }
    return res;
  }

  // ── Helpers ──────────────────────────────────────────────────────────────


  String _customerName(dynamic a) => (a['customer_profile'] ?? {})['full_name'] ?? 'Customer';
  String _customerPhone(dynamic a) => (a['customer_profile'] ?? {})['contact_number'] ?? '';
  String _serviceName(dynamic a) => (a['services'] ?? {})['service_name'] ?? 'Service';
  String _price(dynamic a) {
    final p = (a['services'] ?? {})['price'];
    return p != null ? '₱$p' : '';
  }

  String _fmtDatetime(String? raw) {
    if (raw == null) return '-';
    final d = DateTime.tryParse(raw);
    if (d == null) return '-';
    final local = d.toLocal();
    const mo = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    final h = local.hour > 12 ? local.hour - 12 : (local.hour == 0 ? 12 : local.hour);
    final min = local.minute.toString().padLeft(2, '0');
    final ampm = local.hour >= 12 ? 'PM' : 'AM';
    return '${mo[local.month]} ${local.day}, ${local.year} at $h:$min $ampm';
  }

  Map<String, dynamic> _statusStyle(String status) {
    switch (status) {
      case 'booked':
        return {'label': 'PENDING', 'bg': const Color(0xFFDCEBFF), 'text': const Color(0xFF2563EB)};
      case 'confirmed':
        return {'label': 'CONFIRMED', 'bg': const Color(0xFFDDF4E6), 'text': const Color(0xFF0D9488)};
      case 'in_progress':
        return {'label': 'IN SERVICE', 'bg': const Color(0xFFFFF7ED), 'text': const Color(0xFFF97316)};
      case 'completed':
        return {'label': 'DONE', 'bg': const Color(0xFFDDF4E6), 'text': const Color(0xFF0D9488)};
      case 'cancelled':
        return {'label': 'CANCELLED', 'bg': const Color(0xFFFFEEEE), 'text': const Color(0xFFEF4444)};
      case 'no_show':
        return {'label': 'NO SHOW', 'bg': const Color(0xFFFFF3CD), 'text': const Color(0xFFD97706)};
      default:
        return {'label': status.toUpperCase(), 'bg': const Color(0xFFF1F5F9), 'text': const Color(0xFF64748B)};
    }
  }

  // ── Build ────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Bookings',
            style: TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF0F172A), fontSize: 24)),
        backgroundColor: Colors.white, elevation: 0,
        actions: [
          IconButton(icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B)), onPressed: _load),
          const SizedBox(width: 8),
        ],
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: const Color(0xFF0D9488),
          labelColor: const Color(0xFF0D9488),
          unselectedLabelColor: const Color(0xFF94A3B8),
          labelStyle: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12),
          tabs: [
            Tab(text: 'PENDING (${_counts['pending'] ?? 0})'),
            Tab(text: 'CONFIRMED (${_counts['confirmed'] ?? 0})'),
            Tab(text: 'HISTORY'),
          ],
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : _error != null
              ? Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  const Icon(LucideIcons.wifiOff, size: 48, color: Color(0xFF94A3B8)),
                  const SizedBox(height: 12),
                  Text(_error!, style: const TextStyle(color: Color(0xFF64748B))),
                  const SizedBox(height: 12),
                  ElevatedButton(onPressed: _load, child: const Text('Retry'),
                    style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), foregroundColor: Colors.white)),
                ]))
              : TabBarView(
                  controller: _tabController,
                  children: [
                    _buildList(_pending, showPendingActions: true),
                    _buildList(_confirmed, showConfirmedActions: true),
                    _buildList(_history),
                  ],
                ),
    );
  }

  Widget _buildList(
    List<dynamic> items, {
    bool showPendingActions = false,
    bool showConfirmedActions = false,
  }) {
    if (items.isEmpty) {
      return Center(
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          const Icon(LucideIcons.calendarOff, size: 48, color: Color(0xFF94A3B8)),
          const SizedBox(height: 12),
          const Text('No bookings here.', style: TextStyle(color: Color(0xFF94A3B8))),
        ]),
      );
    }

    return RefreshIndicator(
      color: const Color(0xFF0D9488),
      onRefresh: _load,
      child: ListView.builder(
        padding: const EdgeInsets.all(20),
        itemCount: items.length,
        itemBuilder: (_, i) => Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: _buildCard(items[i],
              showPendingActions: showPendingActions,
              showConfirmedActions: showConfirmedActions),
        ),
      ),
    );
  }

  Widget _buildCard(dynamic appt, {bool showPendingActions = false, bool showConfirmedActions = false}) {
    final style = _statusStyle(appt['status'] ?? '');
    final id = appt['appointment_id'] as String;
    final plate = appt['plate_number'];
    final vehicle = appt['vehicle_type'];
    final phone = _customerPhone(appt);

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.03), blurRadius: 12, offset: const Offset(0, 4))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        // Header
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
          child: Row(children: [
            CircleAvatar(
              backgroundColor: const Color(0xFF0D9488).withOpacity(0.1),
              child: Text(
                _customerName(appt).isNotEmpty ? _customerName(appt)[0].toUpperCase() : 'C',
                style: const TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Text(_customerName(appt),
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
                _buildDistanceBadge(appt['customer_profile']),
              ]),
              if (phone.isNotEmpty)
                Text(phone, style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
            ])),

            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(color: style['bg'], borderRadius: BorderRadius.circular(10)),
              child: Text(style['label'], style: TextStyle(color: style['text'], fontSize: 10, fontWeight: FontWeight.w900)),
            ),
          ]),
        ),

        const SizedBox(height: 16),
        const Divider(color: Color(0xFFF1F5F9), height: 1),

        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            // Service & price
            Row(children: [
              const Icon(LucideIcons.scissors, size: 14, color: Color(0xFF94A3B8)),
              const SizedBox(width: 8),
              Text(_serviceName(appt), style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
              const Spacer(),
              Text(_price(appt), style: const TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold)),
            ]),
            const SizedBox(height: 8),
            // Datetime
            Row(children: [
              const Icon(LucideIcons.calendar, size: 14, color: Color(0xFF94A3B8)),
              const SizedBox(width: 8),
              Text(_fmtDatetime(appt['scheduled_datetime']?.toString()),
                  style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
            ]),
            // Vehicle
            if (vehicle != null || plate != null) ...[
              const SizedBox(height: 8),
              Row(children: [
                const Icon(LucideIcons.car, size: 14, color: Color(0xFF94A3B8)),
                const SizedBox(width: 8),
                Text('${vehicle ?? ''} ${plate != null ? '• $plate' : ''}'.trim(),
                    style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
              ]),
            ],
          ]),
        ),

        // Action buttons — Pending tab
        if (showPendingActions) ...[
          const Divider(color: Color(0xFFF1F5F9), height: 1),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Row(children: [
              Expanded(child: OutlinedButton.icon(
                onPressed: () => _updateStatus(id, 'cancelled', 'Cancelled'),
                icon: const Icon(LucideIcons.xCircle, size: 14),
                label: const Text('Decline'),
                style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFEF4444),
                    side: const BorderSide(color: Color(0xFFEF4444)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
              )),
              const SizedBox(width: 12),
              Expanded(child: ElevatedButton.icon(
                onPressed: () => _updateStatus(id, 'confirmed', 'Confirmed'),
                icon: const Icon(LucideIcons.checkCircle2, size: 14),
                label: const Text('Confirm'),
                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)), elevation: 0),
              )),
            ]),
          ),
        ],

        // Action buttons — Confirmed tab
        if (showConfirmedActions) ...[
          const Divider(color: Color(0xFFF1F5F9), height: 1),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                Row(children: [
                  Expanded(child: ElevatedButton.icon(
                    onPressed: () => _checkIn(id),
                    icon: const Icon(LucideIcons.userCheck, size: 14),
                    label: const Text('Check In (Join Queue)'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      elevation: 0,
                    ),
                  )),
                ]),
                const SizedBox(height: 8),
                Row(children: [
                  Expanded(child: OutlinedButton.icon(
                    onPressed: () => _updateStatus(id, 'no_show', 'No Show'),
                    icon: const Icon(LucideIcons.alertCircle, size: 14),
                    label: const Text('No Show'),
                    style: OutlinedButton.styleFrom(foregroundColor: const Color(0xFFD97706),
                        side: const BorderSide(color: Color(0xFFD97706)),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                  )),
                  const SizedBox(width: 12),
                  Expanded(child: ElevatedButton.icon(
                    onPressed: () => _updateStatus(id, 'completed', 'Completed'),
                    icon: const Icon(LucideIcons.checkCheck, size: 14),
                    label: const Text('Complete'),
                    style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF64748B), foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)), elevation: 0),
                  )),
                ]),
              ],
            ),
          ),
        ],

      ]),
    );
  }
}
