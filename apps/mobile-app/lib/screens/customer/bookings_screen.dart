import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/booking_service.dart';

class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  final BookingService _bookingService = BookingService();
  bool _isLoading = true;
  String? _error;
  List<dynamic> _active = [];
  List<dynamic> _history = [];

  @override
  void initState() {
    super.initState();
    _loadBookings();
  }

  Future<void> _loadBookings() async {
    setState(() { _isLoading = true; _error = null; });
    final res = await _bookingService.getMyBookings();
    if (!mounted) return;
    if (res['status'] == 'success') {
      setState(() {
        _active = res['active'] as List<dynamic>;
        _history = res['history'] as List<dynamic>;
        _isLoading = false;
      });
    } else {
      setState(() { _error = res['message']; _isLoading = false; });
    }
  }

  Future<void> _cancelBooking(String appointmentId) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text('Cancel Booking', style: TextStyle(fontWeight: FontWeight.bold)),
        content: const Text('Are you sure you want to cancel this appointment?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('No')),
          ElevatedButton(
            onPressed: () => Navigator.pop(context, true),
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFFEF4444), foregroundColor: Colors.white),
            child: const Text('Cancel Booking'),
          ),
        ],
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

  String _shopName(dynamic appt) => (appt['shop_profiles'] ?? {})['shop_name'] ?? 'Shop';
  String _serviceName(dynamic appt) => (appt['services'] ?? {})['service_name'] ?? 'Service';
  String _price(dynamic appt) {
    final p = (appt['services'] ?? {})['price'];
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

  Map<String, dynamic> _statusStyle(String status) {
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
        return {'label': 'NO SHOW', 'bg': const Color(0xFFFFF3CD), 'text': const Color(0xFFD97706), 'icon': LucideIcons.alertCircle};
      default:
        return {'label': status.toUpperCase(), 'bg': const Color(0xFFF1F5F9), 'text': const Color(0xFF64748B), 'icon': LucideIcons.info};
    }
  }

  // ── Build ────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Timeline',
            style: TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF0F172A), fontSize: 32)),
        backgroundColor: Colors.transparent, elevation: 0, centerTitle: false,
        toolbarHeight: 80,
        actions: [
          IconButton(
            icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B)),
            onPressed: _loadBookings,
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : _error != null
              ? _buildError()
              : RefreshIndicator(
                  color: const Color(0xFF0D9488),
                  onRefresh: _loadBookings,
                  child: SingleChildScrollView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(24.0),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      // Active bookings
                      if (_active.isEmpty)
                        _buildNoActiveBooking()
                      else
                        ..._active.map((a) => Padding(
                          padding: const EdgeInsets.only(bottom: 16),
                          child: _buildActiveCard(a),
                        )),

                      const SizedBox(height: 32),
                      // History
                      const Text('HISTORY LOGS', style: TextStyle(
                          fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 2.0, color: Color(0xFF94A3B8))),
                      const SizedBox(height: 16),
                      if (_history.isEmpty)
                        Container(
                          padding: const EdgeInsets.all(24),
                          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: const Color(0xFFE2E8F0))),
                          child: const Center(child: Text('No booking history yet.', style: TextStyle(color: Color(0xFF94A3B8)))),
                        )
                      else
                        ..._history.map((a) => Padding(
                          padding: const EdgeInsets.only(bottom: 16),
                          child: _buildHistoryCard(a),
                        )),
                    ]),
                  ),
                ),
    );
  }

  Widget _buildError() => Center(
    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
      const Icon(LucideIcons.wifiOff, size: 48, color: Color(0xFF94A3B8)),
      const SizedBox(height: 16),
      Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF64748B))),
      const SizedBox(height: 16),
      ElevatedButton.icon(onPressed: _loadBookings, icon: const Icon(LucideIcons.refreshCw), label: const Text('Retry'),
          style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), foregroundColor: Colors.white)),
    ]),
  );

  Widget _buildNoActiveBooking() => Container(
    padding: const EdgeInsets.all(28),
    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(32),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 20, offset: const Offset(0, 10))]),
    child: Column(children: [
      Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(color: const Color(0xFFF0FDF9), shape: BoxShape.circle),
        child: const Icon(LucideIcons.calendarOff, size: 40, color: Color(0xFF94A3B8)),
      ),
      const SizedBox(height: 16),
      const Text('No Active Booking', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
      const SizedBox(height: 8),
      const Text('Find a shop on the map and book your appointment.',
          textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF94A3B8), fontSize: 13)),
    ]),
  );

  Widget _buildActiveCard(dynamic appt) {
    final style = _statusStyle(appt['status'] ?? '');
    final canCancel = ['booked', 'confirmed'].contains(appt['status']);
    final plate = appt['plate_number'];
    final vehicle = appt['vehicle_type'];

    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.white, borderRadius: BorderRadius.circular(32),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 20, offset: const Offset(0, 10))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_shopName(appt), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
            Text(_serviceName(appt).toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF94A3B8))),
          ])),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(color: style['bg'], borderRadius: BorderRadius.circular(12)),
            child: Text(style['label'], style: TextStyle(color: style['text'], fontSize: 10, fontWeight: FontWeight.w900)),
          ),
        ]),
        const SizedBox(height: 16),
        const Divider(color: Color(0xFFF1F5F9)),
        const SizedBox(height: 12),
        Row(children: [
          const Icon(LucideIcons.calendar, size: 14, color: Color(0xFF94A3B8)),
          const SizedBox(width: 6),
          Expanded(child: Text(_fmtDatetime(appt['scheduled_datetime']?.toString()),
              style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.bold))),
          if (_price(appt).isNotEmpty)
            Text(_price(appt), style: const TextStyle(fontSize: 13, color: Color(0xFF0D9488), fontWeight: FontWeight.bold)),
        ]),
        if (vehicle != null || plate != null) ...[
          const SizedBox(height: 8),
          Row(children: [
            const Icon(LucideIcons.car, size: 14, color: Color(0xFF94A3B8)),
            const SizedBox(width: 6),
            Text('${vehicle ?? ''} ${plate != null ? '• $plate' : ''}'.trim(),
                style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
          ]),
        ],
        if (canCancel) ...[
          const SizedBox(height: 16),
          SizedBox(width: double.infinity,
            child: OutlinedButton.icon(
              onPressed: () => _cancelBooking(appt['appointment_id']),
              icon: const Icon(LucideIcons.xCircle, size: 14),
              label: const Text('Cancel Booking'),
              style: OutlinedButton.styleFrom(
                foregroundColor: const Color(0xFFEF4444),
                side: const BorderSide(color: Color(0xFFEF4444)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
            ),
          ),
        ],
      ]),
    );
  }

  Widget _buildHistoryCard(dynamic appt) {
    final style = _statusStyle(appt['status'] ?? '');
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24),
          border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Column(children: [
        Row(children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: (style['bg'] as Color).withOpacity(0.5), shape: BoxShape.circle),
            child: Icon(style['icon'] as IconData, color: style['text'] as Color, size: 20),
          ),
          const SizedBox(width: 16),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_shopName(appt), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
            Text(_serviceName(appt).toUpperCase(), style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Color(0xFF94A3B8))),
          ])),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(color: style['bg'], borderRadius: BorderRadius.circular(10)),
            child: Text(style['label'], style: TextStyle(color: style['text'], fontSize: 10, fontWeight: FontWeight.w900)),
          ),
        ]),
        const SizedBox(height: 16),
        const Divider(color: Color(0xFFF1F5F9)),
        const SizedBox(height: 10),
        Row(children: [
          const Icon(LucideIcons.calendar, size: 14, color: Color(0xFF94A3B8)),
          const SizedBox(width: 6),
          Text(_fmtDatetime(appt['scheduled_datetime']?.toString()),
              style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.bold)),
        ]),
      ]),
    );
  }
}
