import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/booking_service.dart';

class BookingFormScreen extends StatefulWidget {
  final String shopId;
  final String shopName;
  final List<Map<String, dynamic>> services;

  const BookingFormScreen({
    super.key,
    required this.shopId,
    required this.shopName,
    required this.services,
  });

  @override
  State<BookingFormScreen> createState() => _BookingFormScreenState();
}

class _BookingFormScreenState extends State<BookingFormScreen> {
  DateTime _selectedDate = DateTime.now().add(const Duration(days: 1));
  TimeOfDay? _selectedTime; 
  Map<String, dynamic>? _selectedService;
  final _vehicleTypeController = TextEditingController();
  final _plateController = TextEditingController();
  bool _isLoading = false;
  bool _isFetchingServices = false;
  bool _isFetchingSlots = false;
  List<Map<String, dynamic>> _localServices = [];
  List<dynamic> _availableSlots = [];
  final BookingService _bookingService = BookingService();

  @override
  void initState() {
    super.initState();
    if (widget.services.isNotEmpty) {
      _localServices = widget.services;
      _selectedService = _localServices.first;
    } else {
      _fetchServices();
    }
    _fetchSlots();
  }

  Future<void> _fetchSlots() async {
    setState(() {
      _isFetchingSlots = true;
      _selectedTime = null; // Reset selection when date changes
    });
    
    final res = await _bookingService.getAvailability(widget.shopId, _selectedDate);
    
    if (!mounted) return;
    setState(() {
      _isFetchingSlots = false;
      if (res['status'] == 'success') {
        _availableSlots = res['slots'];
      }
    });
  }

  Future<void> _fetchServices() async {
    setState(() => _isFetchingServices = true);
    final res = await _bookingService.getShopServices(widget.shopId);
    if (!mounted) return;
    setState(() {
      _isFetchingServices = false;
      if (res['status'] == 'success') {
        _localServices = List<Map<String, dynamic>>.from(res['services']);
        if (_localServices.isNotEmpty) _selectedService = _localServices.first;
      }
    });
  }


  @override
  void dispose() {
    _vehicleTypeController.dispose();
    _plateController.dispose();
    super.dispose();
  }

  String _fmtDate(DateTime d) {
    const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${m[d.month]} ${d.day}, ${d.year}';
  }

  Future<void> _pickDate() async {
    final d = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime.now().add(const Duration(hours: 1)),
      lastDate: DateTime.now().add(const Duration(days: 30)),
      builder: (c, child) => Theme(
        data: Theme.of(c).copyWith(colorScheme: const ColorScheme.light(primary: Color(0xFF0D9488))),
        child: child!,
      ),
    );
    if (d != null) {
      setState(() => _selectedDate = d);
      _fetchSlots();
    }
  }

  DateTime? get _scheduled {
    if (_selectedTime == null) return null;
    return DateTime(
        _selectedDate.year, _selectedDate.month, _selectedDate.day,
        _selectedTime!.hour, _selectedTime!.minute);
  }

  Future<void> _confirm() async {
    if (_selectedService == null) { _err('Please select a service'); return; }
    if (_scheduled == null) { _err('Please select a time slot'); return; }
    if (_scheduled!.isBefore(DateTime.now())) { _err('Please select a future time'); return; }
    setState(() => _isLoading = true);
    final res = await _bookingService.createBooking(
      shopId: widget.shopId,
      serviceId: _selectedService!['service_id'].toString(),
      scheduledDatetime: _scheduled!,
      vehicleType: _vehicleTypeController.text.trim(),
      plateNumber: _plateController.text.trim(),
    );
    if (!mounted) return;
    setState(() => _isLoading = false);
    if (res['status'] == 'success') {
      _showSuccess();
    } else {
      _err(res['message'] ?? 'Failed to create booking');
    }
  }

  void _err(String msg) => ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(content: Text(msg), backgroundColor: const Color(0xFFEF4444),
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))));

  void _showSuccess() {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (_) => Dialog(
        backgroundColor: Colors.transparent,
        child: Container(
          padding: const EdgeInsets.all(24),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(32),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 80,
                height: 80,
                decoration: const BoxDecoration(
                  color: Color(0xFFD1FAE5),
                  shape: BoxShape.circle,
                ),
                child: Center(
                  child: Container(
                    width: 54,
                    height: 54,
                    decoration: const BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      boxShadow: [
                        BoxShadow(
                          color: Color(0x330D9488),
                          blurRadius: 10,
                          offset: Offset(0, 4),
                        )
                      ],
                    ),
                    child: const Icon(
                      LucideIcons.check,
                      color: Color(0xFF0D9488),
                      size: 32,
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 24),
              const Text(
                'Booking Submitted!',
                style: TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF0F172A),
                  letterSpacing: -0.5,
                ),
              ),
              const SizedBox(height: 12),
              Text(
                'Your appointment for ${_selectedService!['service_name']} at ${widget.shopName} is pending confirmation.',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 14,
                  color: Color(0xFF64748B),
                  height: 1.5,
                ),
              ),
              const SizedBox(height: 32),
              SizedBox(
                width: double.infinity,
                height: 56,
                child: ElevatedButton(
                  onPressed: () {
                    Navigator.pop(context); // Close dialog
                    Navigator.pop(context); // Go back to shop/map
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                  ),
                  child: const Text(
                    'Done',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 0.5,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: Text('Book at ${widget.shopName}',
            style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 18, color: Color(0xFF0F172A))),
        backgroundColor: Colors.white, foregroundColor: const Color(0xFF0F172A), elevation: 0,
        bottom: const PreferredSize(preferredSize: Size.fromHeight(1),
            child: Divider(height: 1, color: Color(0xFFE2E8F0))),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          // Service
          _label('Select Service'),
          const SizedBox(height: 12),
          if (_isFetchingServices)
            const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          else if (_localServices.isEmpty)
            _card(child: const Center(child: Text('No services available', style: TextStyle(color: Color(0xFF94A3B8)))))
          else
            _card(child: DropdownButtonHideUnderline(
              child: DropdownButton<Map<String, dynamic>>(
                value: _selectedService, isExpanded: true,
                dropdownColor: Colors.white,
                icon: const Icon(LucideIcons.chevronDown, color: Color(0xFF94A3B8)),
                style: const TextStyle(color: Color(0xFF1E293B)),
                items: _localServices.map((s) => DropdownMenuItem(
                  value: s,
                  child: Row(children: [
                    Expanded(child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(s['service_name'] ?? '', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13, color: Color(0xFF1E293B))),
                        const SizedBox(height: 2),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0D9488).withOpacity(0.1),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text('+${s['reward_points'] ?? 10} points', style: const TextStyle(color: Color(0xFF0D9488), fontSize: 10, fontWeight: FontWeight.bold)),
                        ),
                      ],
                    )),
                    Text('₱${s['price']}', style: const TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold, fontSize: 13)),
                  ]),
                )).toList(),
                onChanged: (v) => setState(() => _selectedService = v),
              ),
            )),


          const SizedBox(height: 24),
          // Date & Time
          _label('Select Date'),
          const SizedBox(height: 12),
          _picker(icon: LucideIcons.calendar, label: _fmtDate(_selectedDate), sub: 'Tap to change date', onTap: _pickDate),

          const SizedBox(height: 24),
          _label('Available Slots'),
          const SizedBox(height: 4),
          const Text('Choose a time that works for you', style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
          const SizedBox(height: 16),
          if (_isFetchingSlots)
            const Center(child: Padding(
              padding: EdgeInsets.all(20.0),
              child: CircularProgressIndicator(color: Color(0xFF0D9488)),
            ))
          else if (_availableSlots.isEmpty)
            _card(child: const Center(child: Text('No slots available for this day', style: TextStyle(color: Color(0xFF94A3B8)))))
          else
            _buildSlotGrid(),

          const SizedBox(height: 24),
          // Vehicle Info
          _label('Vehicle Info (Optional)'),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: _field(ctrl: _vehicleTypeController, hint: 'e.g. Sedan', label: 'Vehicle Type', icon: LucideIcons.car)),
            const SizedBox(width: 12),
            Expanded(child: _field(ctrl: _plateController, hint: 'e.g. ABC 123', label: 'Plate No.', icon: LucideIcons.hash)),
          ]),

          const SizedBox(height: 24),
          // Notes box
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFFF0FDF9), borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFF99F6E4)),
            ),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Important Notes', style: TextStyle(fontSize: 13, fontWeight: FontWeight.bold)),
              const SizedBox(height: 10),
              ...[
                'Arrive 5 minutes before your schedule.',
                'The shop must confirm before booking is final.',
                'You can cancel anytime from the Timeline screen.',
              ].map((t) => Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Padding(padding: EdgeInsets.only(top: 2), child: Icon(LucideIcons.checkCircle, size: 14, color: Color(0xFF0D9488))),
                  const SizedBox(width: 8),
                  Expanded(child: Text(t, style: const TextStyle(color: Color(0xFF64748B), fontSize: 12))),
                ]),
              )),
            ]),
          ),

          const SizedBox(height: 32),
          SizedBox(
            width: double.infinity, height: 56,
            child: ElevatedButton(
              onPressed: _isLoading || _selectedService == null ? null : _confirm,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF0D9488),
                disabledBackgroundColor: const Color(0xFF94A3B8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)), elevation: 0,
              ),
              child: _isLoading
                ? const SizedBox(width: 24, height: 24,
                    child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5))
                : const Text('Confirm Appointment',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
            ),
          ),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }

  Widget _label(String t) => Text(t, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w900, letterSpacing: 0.5, color: Color(0xFF0F172A)));
  Widget _card({required Widget child}) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
    child: child,
  );
  Widget _picker({required IconData icon, required String label, required String sub, required VoidCallback onTap}) =>
    GestureDetector(onTap: onTap, child: Container(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Column(children: [
        Icon(icon, color: const Color(0xFF0D9488), size: 20),
        const SizedBox(height: 6),
        Text(label, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
        Text(sub, style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8))),
      ]),
    ));
  Widget _field({required TextEditingController ctrl, required String hint, required String label, required IconData icon}) =>
    TextField(
      controller: ctrl,
      style: const TextStyle(color: Color(0xFF0F172A)),
      decoration: InputDecoration(
        labelText: label, hintText: hint,
        labelStyle: const TextStyle(color: Color(0xFF64748B)),
        hintStyle: const TextStyle(color: Color(0xFF94A3B8)),
        prefixIcon: Icon(icon, size: 18, color: const Color(0xFF94A3B8)),
        filled: true, fillColor: Colors.white,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFF0D9488), width: 2)),
      ),
    );

  Widget _buildSlotGrid() {
    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3,
        childAspectRatio: 2.2,
        crossAxisSpacing: 10,
        mainAxisSpacing: 10,
      ),
      itemCount: _availableSlots.length,
      itemBuilder: (ctx, idx) {
        final slot = _availableSlots[idx];
        final timeStr = slot['time'];
        final isAvailable = slot['isAvailable'] == true;
        final currentBookings = slot['currentBookings'] ?? 0;
        final capacity = slot['capacity'] ?? 1;
        
        final parts = timeStr.split(':');
        final slotTime = TimeOfDay(hour: int.parse(parts[0]), minute: int.parse(parts[1]));
        final isSelected = _selectedTime?.hour == slotTime.hour && _selectedTime?.minute == slotTime.minute;

        return GestureDetector(
          onTap: isAvailable ? () {
            setState(() => _selectedTime = slotTime);
          } : null,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                decoration: BoxDecoration(
                  color: isSelected 
                      ? const Color(0xFF0D9488) 
                      : (isAvailable ? Colors.white : const Color(0xFFF1F5F9)),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: isSelected 
                        ? const Color(0xFF0D9488) 
                        : (isAvailable ? const Color(0xFFE2E8F0) : const Color(0xFFCBD5E1)),
                  ),
                ),
                child: Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        timeStr,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.bold,
                          color: isSelected 
                              ? Colors.white 
                              : (isAvailable ? const Color(0xFF1E293B) : const Color(0xFF94A3B8)),
                          decoration: isAvailable ? null : TextDecoration.lineThrough,
                        ),
                      ),
                      if (!isAvailable)
                        const Text(
                          'TAKEN',
                          style: TextStyle(
                            fontSize: 8,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFFEF4444),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              if (isAvailable && currentBookings > 0)
                Positioned(
                  right: -4,
                  top: -4,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF59E0B), // Amber for partially taken
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: Colors.white, width: 1),
                    ),
                    child: Text(
                      '$currentBookings/$capacity',
                      style: const TextStyle(
                        fontSize: 8,
                        fontWeight: FontWeight.bold,
                        color: Colors.white,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}
