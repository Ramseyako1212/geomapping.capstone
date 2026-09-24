import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/booking_service.dart';
import '../../services/rewards_service.dart';

class BookingFormScreen extends StatefulWidget {
  final String shopId;
  final String shopName;
  final List<Map<String, dynamic>> services;
  final bool acceptingBookings;

  const BookingFormScreen({
    super.key,
    required this.shopId,
    required this.shopName,
    required this.services,
    this.acceptingBookings = true,
  });

  @override
  State<BookingFormScreen> createState() => _BookingFormScreenState();
}

class _BookingFormScreenState extends State<BookingFormScreen> {
  DateTime _selectedDate = DateTime.now().add(const Duration(days: 1));
  TimeOfDay? _selectedTime; 
  String? _selectedBayId;
  Map<String, dynamic>? _selectedService;
  final _vehicleTypeController = TextEditingController();
  final _vehicleModelController = TextEditingController();
  final _vehicleColorController = TextEditingController();
  final _plateController = TextEditingController();
  bool _isLoading = false;
  bool _isFetchingServices = false;
  bool _isFetchingSlots = false;
  List<Map<String, dynamic>> _localServices = [];
  List<dynamic> _availableSlots = [];
  final BookingService _bookingService = BookingService();
  final RewardsService _rewardsService = RewardsService();

  // ── Loyalty redemption (customer-locked at booking submission) ──
  // Off by default — the user must explicitly opt in (toggle ON) before
  // the slider becomes interactive. Points are per-shop only.
  int _pointsBalance = 0;
  bool _redeemEnabled = false;
  int _pointsToRedeem = 0;
  int _pointsPerPercent = 10;
  int _maxRedeemPoints = 100;
  int _minRedeemPoints = 0;
  bool _shopAcceptsRedeem = true;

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
    _fetchPointsBalance();
    // Re-render when vehicle fields change so the Confirm button enables
    // as soon as both required fields have content.
    _vehicleTypeController.addListener(_onVehicleFieldChanged);
    _vehicleModelController.addListener(_onVehicleFieldChanged);
    _vehicleColorController.addListener(_onVehicleFieldChanged);
    _plateController.addListener(_onVehicleFieldChanged);
  }

  void _onVehicleFieldChanged() {
    if (mounted) setState(() {});
  }

  bool get _vehicleInfoComplete =>
      _vehicleTypeController.text.trim().length >= 2 &&
      _vehicleModelController.text.trim().length >= 2 &&
      _vehicleColorController.text.trim().length >= 2 &&
      _plateController.text.trim().length >= 3;

  Future<void> _fetchPointsBalance() async {
    final res = await _rewardsService.getMyRewards(shopId: widget.shopId);
    if (!mounted) return;
    if (res['status'] == 'success') {
      final shopWallet = res['shop_wallet'] as Map<String, dynamic>? ?? {};
      final rules = res['shop_rules'] as Map<String, dynamic>? ?? {};
      final balance = (shopWallet['current_balance'] ?? 0);
      final perPct = (rules['points_per_percent'] as num?)?.toInt() ?? 10;
      final maxPts = (rules['max_redeem_points'] as num?)?.toInt() ?? (perPct * 10);
      final minPts = (rules['min_points_for_redemption'] as num?)?.toInt() ?? 0;
      final accepts = rules['accepts_point_redemption'] != false;
      setState(() {
        _pointsBalance = (balance is num) ? balance.toInt() : 0;
        _pointsPerPercent = perPct > 0 ? perPct : 10;
        _maxRedeemPoints = maxPts > 0 ? maxPts : 100;
        _minRedeemPoints = minPts < 0 ? 0 : minPts;
        _shopAcceptsRedeem = accepts;
        if (!_shopAcceptsRedeem) {
          _redeemEnabled = false;
          _pointsToRedeem = 0;
        }
      });
    }
  }

  /// Maximum redeemable points for the current shop wallet.
  int get _maxRedeemable {
    final capByRule = _maxRedeemPoints;
    final capByBalance = _pointsBalance > capByRule ? capByRule : _pointsBalance;
    final stepped = (capByBalance ~/ _pointsPerPercent) * _pointsPerPercent;
    return stepped;
  }

  Future<void> _fetchSlots() async {
    setState(() {
      _isFetchingSlots = true;
      _selectedTime = null;
      _selectedBayId = null;
    });
    
    final res = await _bookingService.getAvailability(
      widget.shopId,
      _selectedDate,
      serviceId: _selectedService?['service_id']?.toString(),
    );
    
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
        _fetchSlots();
      }
    });
  }


  @override
  void dispose() {
    _vehicleTypeController.removeListener(_onVehicleFieldChanged);
    _vehicleModelController.removeListener(_onVehicleFieldChanged);
    _vehicleColorController.removeListener(_onVehicleFieldChanged);
    _plateController.removeListener(_onVehicleFieldChanged);
    _vehicleTypeController.dispose();
    _vehicleModelController.dispose();
    _vehicleColorController.dispose();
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

  List<Map<String, dynamic>> _baysForSelectedSlot() {
    if (_selectedTime == null) return [];
    for (final raw in _availableSlots) {
      final timeStr = (raw['time'] ?? '').toString();
      final parts = timeStr.split(':');
      if (parts.length < 2) continue;
      final hour = int.tryParse(parts[0]);
      final minute = int.tryParse(parts[1]);
      if (hour != _selectedTime!.hour || minute != _selectedTime!.minute) continue;
      final bays = raw['bays'];
      if (bays is List) {
        return bays
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList();
      }
    }
    return [];
  }

  Future<void> _confirm() async {
    if (!widget.acceptingBookings) {
      _err('This shop is closed or not accepting bookings right now.');
      return;
    }
    if (_selectedService == null) { _err('Please select a service'); return; }
    if (_scheduled == null) { _err('Please select a time slot'); return; }
    if (_scheduled!.isBefore(DateTime.now())) { _err('Please select a future time'); return; }
    final slotBays = _baysForSelectedSlot();
    if (slotBays.isNotEmpty && (_selectedBayId == null || !slotBays.any((b) => b['bay_id'] == _selectedBayId && b['is_available'] == true))) {
      _err('Please pick an available washing bay');
      return;
    }

    // Vehicle info is now required — the owner needs it to identify the
    // car at the wash bay. Validate before hitting the backend.
    final vehicleType = _vehicleTypeController.text.trim();
    final vehicleModel = _vehicleModelController.text.trim();
    final vehicleColor = _vehicleColorController.text.trim();
    final plateNumber = _plateController.text.trim();
    if (vehicleType.isEmpty) {
      _err('Vehicle type is required (e.g. Sedan, SUV, Pickup)');
      return;
    }
    if (vehicleType.length < 2) {
      _err('Vehicle type is too short');
      return;
    }
    if (vehicleModel.isEmpty) {
      _err('Vehicle model is required (e.g. Toyota Vios)');
      return;
    }
    if (vehicleModel.length < 2) {
      _err('Vehicle model is too short');
      return;
    }
    if (vehicleColor.isEmpty) {
      _err('Vehicle color is required');
      return;
    }
    if (vehicleColor.length < 2) {
      _err('Vehicle color is too short');
      return;
    }
    if (plateNumber.isEmpty) {
      _err('Plate number is required');
      return;
    }
    if (plateNumber.length < 3) {
      _err('Plate number looks too short');
      return;
    }

    final pointsToRedeem = _redeemEnabled ? _pointsToRedeem : 0;
    final serviceName = (_selectedService!['service_name'] ?? 'service').toString();
    final when = _scheduled!;
    final whenLabel = '${when.year}-'
        '${when.month.toString().padLeft(2, '0')}-'
        '${when.day.toString().padLeft(2, '0')} '
        '${when.hour.toString().padLeft(2, '0')}:'
        '${when.minute.toString().padLeft(2, '0')}';
    final redeemLine = pointsToRedeem > 0
        ? '\n\nRedeem $pointsToRedeem loyalty points for a discount.'
        : '';
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm Booking'),
        content: Text(
          'Book $serviceName at ${widget.shopName} for $whenLabel?'
          '\n\nVehicle: $vehicleModel ($vehicleColor) · $vehicleType · $plateNumber'
          '$redeemLine',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488)),
            child: const Text('Confirm', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (proceed != true || !mounted) return;

    setState(() => _isLoading = true);
    final res = await _bookingService.createBooking(
      shopId: widget.shopId,
      serviceId: _selectedService!['service_id'].toString(),
      scheduledDatetime: _scheduled!,
      vehicleType: vehicleType,
      vehicleModel: vehicleModel,
      vehicleColor: vehicleColor,
      plateNumber: plateNumber,
      pointsToRedeem: pointsToRedeem,
      bayId: _selectedBayId,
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
        insetPadding: const EdgeInsets.symmetric(horizontal: 28, vertical: 24),
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(32),
          ),
          clipBehavior: Clip.antiAlias,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.center,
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
                textAlign: TextAlign.center,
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
          if (!widget.acceptingBookings) ...[
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(14),
              margin: const EdgeInsets.only(bottom: 20),
              decoration: BoxDecoration(
                color: const Color(0xFFFEF2F2),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(color: const Color(0xFFFECACA)),
              ),
              child: const Row(
                children: [
                  Icon(LucideIcons.store, color: Color(0xFFDC2626), size: 18),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'This shop is closed or busy. Booking is unavailable until it opens again.',
                      style: TextStyle(
                        color: Color(0xFF991B1B),
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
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
                onChanged: (v) {
                  setState(() => _selectedService = v);
                  _fetchSlots();
                },
              ),
            )),


          if (_selectedService != null && _maxRedeemable >= 10) ...[
            const SizedBox(height: 24),
            _buildLoyaltyCard(),
          ],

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

          if (_selectedTime != null && _baysForSelectedSlot().isNotEmpty) ...[
            const SizedBox(height: 20),
            _label('Choose Bay'),
            const SizedBox(height: 4),
            const Text('Pick which wash bay you want', style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: _baysForSelectedSlot().map((bay) {
                final bayId = bay['bay_id']?.toString();
                final available = bay['is_available'] == true;
                final selected = bayId != null && bayId == _selectedBayId;
                final label = (bay['label'] ?? 'Bay ${bay['bay_number']}').toString();
                return ChoiceChip(
                  label: Text(available ? label : '$label (taken)'),
                  selected: selected,
                  onSelected: !available
                      ? null
                      : (_) => setState(() => _selectedBayId = bayId),
                  selectedColor: const Color(0xFF0D9488),
                  labelStyle: TextStyle(
                    color: selected
                        ? Colors.white
                        : (available ? const Color(0xFF0F172A) : const Color(0xFF94A3B8)),
                    fontWeight: FontWeight.w700,
                  ),
                );
              }).toList(),
            ),
          ],

          const SizedBox(height: 24),
          // Vehicle Info — both fields are required so the owner can
          // identify the vehicle at the wash bay.
          Row(
            children: [
              _label('Vehicle Info'),
              const SizedBox(width: 6),
              const Text(
                '*',
                style: TextStyle(
                  color: Color(0xFFEF4444),
                  fontSize: 14,
                  fontWeight: FontWeight.w900,
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEE2E2),
                  borderRadius: BorderRadius.circular(4),
                ),
                child: const Text(
                  'REQUIRED',
                  style: TextStyle(
                    color: Color(0xFFB91C1C),
                    fontSize: 9,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.6,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          const Text(
            'Helps the carwash identify your vehicle at the bay.',
            style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
          ),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: _field(ctrl: _vehicleModelController, hint: 'e.g. Toyota Vios', label: 'Model', icon: LucideIcons.car)),
            const SizedBox(width: 12),
            Expanded(child: _field(ctrl: _vehicleColorController, hint: 'e.g. White', label: 'Color', icon: LucideIcons.palette)),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: _field(ctrl: _vehicleTypeController, hint: 'e.g. Sedan', label: 'Type', icon: LucideIcons.tags)),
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
              onPressed: (!widget.acceptingBookings ||
                      _isLoading ||
                      _selectedService == null ||
                      !_vehicleInfoComplete)
                  ? null
                  : _confirm,
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF0D9488),
                disabledBackgroundColor: const Color(0xFF94A3B8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)), elevation: 0,
              ),
              child: _isLoading
                ? const SizedBox(width: 24, height: 24,
                    child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5))
                : Text(
                    !widget.acceptingBookings
                        ? 'Shop Closed — Booking Unavailable'
                        : (_vehicleInfoComplete ? 'Confirm Appointment' : 'Add Vehicle Info to Continue'),
                    style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white),
                  ),
            ),
          ),
          const SizedBox(height: 24),
        ]),
      ),
    );
  }

  Widget _buildLoyaltyCard() {
    if (!_shopAcceptsRedeem && _pointsBalance <= 0) {
      return const SizedBox.shrink();
    }

    final servicePrice = double.tryParse(_selectedService?['price']?.toString() ?? '0') ?? 0.0;
    final discountPercent = _redeemEnabled && _pointsPerPercent > 0
        ? (_pointsToRedeem / _pointsPerPercent)
        : 0.0;
    final discountAmount = servicePrice * (discountPercent / 100.0);
    final maxPts = _maxRedeemable;
    final step = _pointsPerPercent > 0 ? _pointsPerPercent : 10;
    final canRedeem = _shopAcceptsRedeem && maxPts >= (_minRedeemPoints > 0 ? _minRedeemPoints : step);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: const Color(0xFF0D9488).withOpacity(0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(LucideIcons.gift, size: 18, color: Color(0xFF0D9488)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: const [
                    Text(
                      'SHOP LOYALTY POINTS',
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 0.8,
                        color: Color(0xFF0D9488),
                      ),
                    ),
                    SizedBox(height: 2),
                    Text(
                      'Redeem points earned at this shop',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                    ),
                  ],
                ),
              ),
              Switch(
                value: _redeemEnabled && canRedeem,
                activeColor: const Color(0xFF0D9488),
                onChanged: !canRedeem
                    ? null
                    : (v) {
                        setState(() {
                          _redeemEnabled = v;
                          if (!v) {
                            _pointsToRedeem = 0;
                          } else if (_pointsToRedeem == 0) {
                            final start = _minRedeemPoints > 0 ? _minRedeemPoints : step;
                            _pointsToRedeem = start <= maxPts ? start : step;
                          }
                        });
                      },
              ),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              const Icon(LucideIcons.wallet, size: 12, color: Color(0xFF94A3B8)),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'You have $_pointsBalance pts at ${widget.shopName}',
                  style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
          if (!_shopAcceptsRedeem)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text(
                'This shop is not accepting point redemptions right now.',
                style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
              ),
            )
          else if (!canRedeem)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text(
                'Not enough points at this shop to redeem a discount yet.',
                style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
              ),
            ),
          if (_redeemEnabled && canRedeem) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: const Color(0xFFF8FAFC),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: SliderTheme(
                      data: SliderTheme.of(context).copyWith(
                        trackHeight: 4,
                        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 8),
                      ),
                      child: Slider(
                        value: _pointsToRedeem.clamp(0, maxPts).toDouble(),
                        min: 0,
                        max: maxPts.toDouble(),
                        divisions: (maxPts ~/ step) == 0 ? 1 : (maxPts ~/ step),
                        activeColor: const Color(0xFF0D9488),
                        inactiveColor: const Color(0xFFE2E8F0),
                        onChanged: (val) {
                          setState(() => _pointsToRedeem = val.toInt());
                        },
                      ),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0D9488).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      '$_pointsToRedeem pts',
                      style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12, color: Color(0xFF0D9488)),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            if (_pointsToRedeem > 0)
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    'Discount: ${discountPercent.toStringAsFixed(1)}%',
                    style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                  ),
                  Text(
                    'You save -₱${discountAmount.toStringAsFixed(2)}',
                    style: const TextStyle(fontSize: 12, color: Color(0xFF0D9488), fontWeight: FontWeight.w900),
                  ),
                ],
              )
            else
              const Text(
                'Slide to choose how many points to redeem.',
                style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8), fontStyle: FontStyle.italic),
              ),
            const SizedBox(height: 4),
            Text(
              '$_pointsPerPercent pts = 1% off, up to $_maxRedeemPoints pts (10%). '
              'Only points from this shop can be used. Deducted when the wash is completed.',
              style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8)),
            ),
          ],
        ],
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
        final availableBays = slot['availableBays'] ?? (capacity - currentBookings);
        
        final parts = timeStr.split(':');
        final slotTime = TimeOfDay(hour: int.parse(parts[0]), minute: int.parse(parts[1]));
        final isSelected = _selectedTime?.hour == slotTime.hour && _selectedTime?.minute == slotTime.minute;

        return GestureDetector(
          onTap: isAvailable ? () {
            final rawBays = slot['bays'];
            String? firstFree;
            if (rawBays is List) {
              for (final b in rawBays) {
                if (b is Map && b['is_available'] == true) {
                  firstFree = b['bay_id']?.toString();
                  break;
                }
              }
            }
            setState(() {
              _selectedTime = slotTime;
              _selectedBayId = firstFree;
            });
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
                        )
                      else if (availableBays > 0)
                        Text(
                          '$availableBays bay${availableBays == 1 ? '' : 's'} free',
                          style: const TextStyle(
                            fontSize: 8,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF059669),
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
