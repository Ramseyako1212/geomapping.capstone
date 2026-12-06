import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/booking_service.dart';

/// Date/time picker sheet for rescheduling an existing booking (TC-036).
/// Only changes schedule — service, vehicle, and loyalty stay locked.
class RescheduleBookingSheet extends StatefulWidget {
  final String appointmentId;
  final String shopId;
  final String shopName;
  final String? serviceId;
  final int? durationMinutes;
  final DateTime currentScheduled;

  const RescheduleBookingSheet({
    super.key,
    required this.appointmentId,
    required this.shopId,
    required this.shopName,
    required this.serviceId,
    this.durationMinutes,
    required this.currentScheduled,
  });

  static Future<String?> show(
    BuildContext context, {
    required String appointmentId,
    required String shopId,
    required String shopName,
    required String? serviceId,
    int? durationMinutes,
    required DateTime currentScheduled,
  }) {
    return showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => RescheduleBookingSheet(
        appointmentId: appointmentId,
        shopId: shopId,
        shopName: shopName,
        serviceId: serviceId,
        durationMinutes: durationMinutes,
        currentScheduled: currentScheduled,
      ),
    );
  }

  @override
  State<RescheduleBookingSheet> createState() => _RescheduleBookingSheetState();
}

class _RescheduleBookingSheetState extends State<RescheduleBookingSheet> {
  final BookingService _bookingService = BookingService();

  late DateTime _selectedDate;
  TimeOfDay? _selectedTime;
  String? _selectedBayId;
  List<dynamic> _availableSlots = [];
  bool _isFetchingSlots = false;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    final local = widget.currentScheduled.toLocal();
    _selectedDate = DateTime(local.year, local.month, local.day);
    _selectedTime = TimeOfDay(hour: local.hour, minute: local.minute);
    _fetchSlots(preserveSelection: true);
  }

  String _fmtDate(DateTime d) {
    const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${m[d.month]} ${d.day}, ${d.year}';
  }

  DateTime? get _scheduled {
    if (_selectedTime == null) return null;
    return DateTime(
      _selectedDate.year,
      _selectedDate.month,
      _selectedDate.day,
      _selectedTime!.hour,
      _selectedTime!.minute,
    );
  }

  Future<void> _fetchSlots({bool preserveSelection = false}) async {
    final prevTime = preserveSelection ? _selectedTime : null;
    setState(() {
      _isFetchingSlots = true;
      if (!preserveSelection) {
        _selectedTime = null;
        _selectedBayId = null;
      }
    });

    final res = await _bookingService.getAvailability(
      widget.shopId,
      _selectedDate,
      serviceId: widget.serviceId,
      durationMinutes: widget.durationMinutes,
      excludeAppointmentId: widget.appointmentId,
    );

    if (!mounted) return;
    setState(() {
      _isFetchingSlots = false;
      if (res['status'] == 'success') {
        _availableSlots = res['slots'] as List<dynamic>? ?? [];
        if (prevTime != null) {
          for (final slot in _availableSlots) {
            if (slot['isAvailable'] != true) continue;
            final timeStr = (slot['time'] ?? '').toString();
            final parts = timeStr.split(':');
            if (parts.length < 2) continue;
            final hour = int.tryParse(parts[0]);
            final minute = int.tryParse(parts[1]);
            if (hour != prevTime.hour || minute != prevTime.minute) continue;
            String? firstFree;
            final rawBays = slot['bays'];
            if (rawBays is List) {
              for (final b in rawBays) {
                if (b is Map && b['is_available'] == true) {
                  firstFree = b['bay_id']?.toString();
                  break;
                }
              }
            }
            _selectedTime = prevTime;
            _selectedBayId = firstFree;
            break;
          }
        }
      }
    });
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
        return bays.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
      }
    }
    return [];
  }

  void _toast(String msg, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: error ? const Color(0xFFEF4444) : const Color(0xFF0D9488),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  Future<void> _save() async {
    final remaining = widget.currentScheduled.difference(DateTime.now());
    if (remaining.inSeconds <= 3600) {
      _toast('Cannot reschedule an appointment with 1 hour or less remaining', error: true);
      return;
    }

    final scheduled = _scheduled;
    if (scheduled == null) {
      _toast('Please select a time slot', error: true);
      return;
    }
    if (scheduled.isBefore(DateTime.now())) {
      _toast('Please select a future time', error: true);
      return;
    }

    final slotBays = _baysForSelectedSlot();
    if (slotBays.isNotEmpty &&
        (_selectedBayId == null ||
            !slotBays.any((b) => b['bay_id'] == _selectedBayId && b['is_available'] == true))) {
      _toast('Please pick an available washing bay', error: true);
      return;
    }

    final when = '${scheduled.year}-'
        '${scheduled.month.toString().padLeft(2, '0')}-'
        '${scheduled.day.toString().padLeft(2, '0')} '
        '${scheduled.hour.toString().padLeft(2, '0')}:'
        '${scheduled.minute.toString().padLeft(2, '0')}';
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reschedule Booking'),
        content: Text(
          'Reschedule this appointment at ${widget.shopName} to $when?',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488)),
            child: const Text('Reschedule', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (proceed != true || !mounted) return;

    setState(() => _isSaving = true);
    final res = await _bookingService.rescheduleBooking(
      appointmentId: widget.appointmentId,
      scheduledDatetime: scheduled,
      bayId: _selectedBayId,
    );
    if (!mounted) return;
    setState(() => _isSaving = false);

    if (res['status'] == 'success') {
      Navigator.pop(context, res['message']?.toString() ?? 'Booking rescheduled');
    } else {
      _toast(res['message']?.toString() ?? 'Failed to reschedule', error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: DraggableScrollableSheet(
        initialChildSize: 0.82,
        minChildSize: 0.45,
        maxChildSize: 0.95,
        expand: false,
        builder: (context, scrollController) => Container(
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
          ),
          child: ListView(
            controller: scrollController,
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 16),
                  decoration: BoxDecoration(
                    color: const Color(0xFFCBD5E1),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Reschedule',
                          style: TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF0F172A),
                          ),
                        ),
                        Text(
                          widget.shopName,
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF64748B),
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(LucideIcons.x, color: Color(0xFF64748B)),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFF0FDF9),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF99F6E4)),
                ),
                child: const Text(
                  'Only the date and time change. Your service, vehicle info, and loyalty points stay the same.',
                  style: TextStyle(fontSize: 12, color: Color(0xFF0F766E), height: 1.4),
                ),
              ),
              const SizedBox(height: 20),
              const Text(
                'SELECT DATE',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 1.2,
                  color: Color(0xFF94A3B8),
                ),
              ),
              const SizedBox(height: 10),
              InkWell(
                onTap: _pickDate,
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                  decoration: BoxDecoration(
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Row(
                    children: [
                      const Icon(LucideIcons.calendar, size: 18, color: Color(0xFF0D9488)),
                      const SizedBox(width: 10),
                      Text(
                        _fmtDate(_selectedDate),
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF0F172A),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
              const Text(
                'AVAILABLE SLOTS',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 1.2,
                  color: Color(0xFF94A3B8),
                ),
              ),
              const SizedBox(height: 10),
              if (_isFetchingSlots)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(child: CircularProgressIndicator(color: Color(0xFF0D9488))),
                )
              else if (_availableSlots.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(16),
                  child: Text(
                    'No slots available for this day',
                    style: TextStyle(color: Color(0xFF94A3B8)),
                  ),
                )
              else
                GridView.builder(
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
                    final timeStr = slot['time'].toString();
                    final isAvailable = slot['isAvailable'] == true;
                    final parts = timeStr.split(':');
                    final slotTime = TimeOfDay(
                      hour: int.parse(parts[0]),
                      minute: int.parse(parts[1]),
                    );
                    final isSelected = _selectedTime?.hour == slotTime.hour &&
                        _selectedTime?.minute == slotTime.minute;

                    return GestureDetector(
                      onTap: isAvailable
                          ? () {
                              String? firstFree;
                              final rawBays = slot['bays'];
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
                            }
                          : null,
                      child: Container(
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: isSelected
                              ? const Color(0xFF0D9488)
                              : (isAvailable ? Colors.white : const Color(0xFFF8FAFC)),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: isSelected
                                ? const Color(0xFF0D9488)
                                : const Color(0xFFE2E8F0),
                          ),
                        ),
                        child: Text(
                          timeStr,
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 13,
                            color: isSelected
                                ? Colors.white
                                : (isAvailable
                                    ? const Color(0xFF0F172A)
                                    : const Color(0xFFCBD5E1)),
                          ),
                        ),
                      ),
                    );
                  },
                ),
              if (_selectedTime != null && _baysForSelectedSlot().isNotEmpty) ...[
                const SizedBox(height: 20),
                const Text(
                  'CHOOSE BAY',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.2,
                    color: Color(0xFF94A3B8),
                  ),
                ),
                const SizedBox(height: 10),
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
                      onSelected: !available ? null : (_) => setState(() => _selectedBayId = bayId),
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
              const SizedBox(height: 28),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: ElevatedButton(
                  onPressed: (_isSaving || _selectedTime == null) ? null : _save,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    disabledBackgroundColor: const Color(0xFF94A3B8),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    elevation: 0,
                  ),
                  child: _isSaving
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5),
                        )
                      : const Text(
                          'Save New Time',
                          style: TextStyle(fontWeight: FontWeight.w900, fontSize: 15),
                        ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
