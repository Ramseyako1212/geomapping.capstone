import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/booking_service.dart';
import 'customer_feedback_screen.dart';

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
        // Double filter for safety: Ensure completed items don't leak into active
        final List<dynamic> allActive = res['active'] as List<dynamic>;
        _active = allActive.where((a) => !['completed', 'cancelled', 'no_show'].contains(a['status'])).toList();
        
        final List<dynamic> allHistory = res['history'] as List<dynamic>;
        _history = allHistory;
        
        _isLoading = false;
      });
    } else {
      setState(() { _error = res['message']; _isLoading = false; });
    }
  }

  Future<void> _cancelBooking(String appointmentId) async {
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

  String? _shopId(dynamic appt) {
    final sp = appt['shop_profiles'];
    if (sp is List && sp.isNotEmpty) return sp[0]['shop_id']?.toString();
    if (sp is Map) return sp['shop_id']?.toString();
    return appt['shop_id']?.toString();
  }

  String _serviceName(dynamic appt) {
    final svc = appt['services'];
    if (svc is List && svc.isNotEmpty) return svc[0]['service_name'] ?? 'Service';
    if (svc is Map) return svc['service_name'] ?? 'Service';
    return 'Service';
  }

  String _price(dynamic appt) {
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
    
    final queueData = appt['queue'];
    Map<String, dynamic>? currentQueue;
    if (queueData is List && queueData.isNotEmpty) {
      currentQueue = queueData.first as Map<String, dynamic>;
    } else if (queueData is Map) {
      currentQueue = queueData as Map<String, dynamic>;
    }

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
        if (currentQueue != null && currentQueue['queue_position'] != null) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFFF0FDF4),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFBBF7D0)),
            ),
            child: Row(
              children: [
                const Icon(LucideIcons.users, size: 16, color: Color(0xFF16A34A)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'You are #${currentQueue['queue_position']} in line',
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF16A34A),
                    ),
                  ),
                ),
                if (currentQueue['queue_status'] == 'called')
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(color: const Color(0xFF16A34A), borderRadius: BorderRadius.circular(8)),
                    child: const Text('YOUR TURN!', style: TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.bold)),
                  ),
              ],
            ),
          ),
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
    
    // Backend provides these flat fields for completed appointments
    final serviceRecordId = appt['service_record_id']?.toString();
    final hasReview = appt['has_feedback'] == true;
    final shopId = _shopId(appt);
    final isCompleted = ['completed', 'done'].contains(appt['status']);
    final canReview = isCompleted && appt['appointment_id'] != null && !hasReview;
    final finalAmount = appt['final_amount_paid'];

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
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(color: style['bg'], borderRadius: BorderRadius.circular(10)),
              child: Text(style['label'], style: TextStyle(color: style['text'], fontSize: 10, fontWeight: FontWeight.w900)),
            ),
            if (finalAmount != null) ...[
              const SizedBox(height: 4),
              Text(
                '₱${finalAmount.toString()}',
                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: Color(0xFF0D9488)),
              ),
            ],
          ]),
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
        // ── Leave Review / Review Submitted ──────────────────────
        if (isCompleted) ...[
          const SizedBox(height: 16),
          if (hasReview)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.symmetric(vertical: 12),
              decoration: BoxDecoration(
                color: const Color(0xFFF0FDF4),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFBBF7D0)),
              ),
              child: const Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(LucideIcons.checkCircle2, size: 16, color: Color(0xFF16A34A)),
                  SizedBox(width: 8),
                  Text('Review Submitted', style: TextStyle(color: Color(0xFF16A34A), fontWeight: FontWeight.bold, fontSize: 13)),
                ],
              ),
            )
          else
            SizedBox(
              width: double.infinity,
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
                      ),
                    ),
                  );
                  if (result == true) {
                    _loadBookings(); 
                  }
                },
                icon: const Icon(LucideIcons.star, size: 16),
                label: const Text('Leave a Review'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  elevation: 0,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                ),
              ),
            ),
        ],
      ]),
    );
  }
}
