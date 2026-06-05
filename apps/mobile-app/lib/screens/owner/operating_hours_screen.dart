import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';

class OperatingHoursScreen extends StatefulWidget {
  const OperatingHoursScreen({super.key});

  @override
  State<OperatingHoursScreen> createState() => _OperatingHoursScreenState();
}

class _DayConfig {
  final int dayOfWeek;
  final String label;
  TimeOfDay openingTime;
  TimeOfDay closingTime;
  bool isClosed;

  _DayConfig({
    required this.dayOfWeek,
    required this.label,
    this.openingTime = const TimeOfDay(hour: 8, minute: 0),
    this.closingTime = const TimeOfDay(hour: 17, minute: 0),
    this.isClosed = false,
  });

  Map<String, dynamic> toJson() => {
    'day_of_week': dayOfWeek,
    'opening_time': '${openingTime.hour.toString().padLeft(2, '0')}:${openingTime.minute.toString().padLeft(2, '0')}:00',
    'closing_time': '${closingTime.hour.toString().padLeft(2, '0')}:${closingTime.minute.toString().padLeft(2, '0')}:00',
    'is_closed': isClosed,
  };
}

class _OperatingHoursScreenState extends State<OperatingHoursScreen> {
  final OwnerDashboardService _service = OwnerDashboardService();
  bool _isLoading = true;
  bool _isSaving = false;
  
  final List<_DayConfig> _days = [
    _DayConfig(dayOfWeek: 1, label: 'Monday'),
    _DayConfig(dayOfWeek: 2, label: 'Tuesday'),
    _DayConfig(dayOfWeek: 3, label: 'Wednesday'),
    _DayConfig(dayOfWeek: 4, label: 'Thursday'),
    _DayConfig(dayOfWeek: 5, label: 'Friday'),
    _DayConfig(dayOfWeek: 6, label: 'Saturday'),
    _DayConfig(dayOfWeek: 0, label: 'Sunday'),
  ];

  @override
  void initState() {
    super.initState();
    _loadHours();
  }

  Future<void> _loadHours() async {
    setState(() => _isLoading = true);
    final result = await _service.getOperatingHours();
    if (!mounted) return;

    if (result['status'] == 'success') {
      final List rawHours = result['data']['operating_hours'] ?? [];
      for (var raw in rawHours) {
        final dayIdx = _days.indexWhere((d) => d.dayOfWeek == raw['day_of_week']);
        if (dayIdx != -1) {
          final d = _days[dayIdx];
          d.isClosed = raw['is_closed'] ?? false;
          
          if (raw['opening_time'] != null) {
            final parts = raw['opening_time'].split(':');
            d.openingTime = TimeOfDay(hour: int.parse(parts[0]), minute: int.parse(parts[1]));
          }
          if (raw['closing_time'] != null) {
            final parts = raw['closing_time'].split(':');
            d.closingTime = TimeOfDay(hour: int.parse(parts[0]), minute: int.parse(parts[1]));
          }
        }
      }
    }
    setState(() => _isLoading = false);
  }

  Future<bool> _persistHours({bool popOnSuccess = false, bool quiet = false}) async {
    if (_isSaving) return false;
    setState(() => _isSaving = true);
    final hoursJson = _days.map((d) => d.toJson()).toList();
    final result = await _service.setOperatingHours(hoursJson);

    if (!mounted) return false;
    setState(() => _isSaving = false);

    if (result['status'] == 'success') {
      if (!quiet) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Schedule saved — customers see this on the map.'),
            backgroundColor: Color(0xFF10B981),
          ),
        );
      }
      if (popOnSuccess) Navigator.pop(context);
      return true;
    }

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(result['message'] ?? 'Failed to save'), backgroundColor: Colors.red),
    );
    return false;
  }

  Future<void> _saveHours() async {
    await _persistHours(popOnSuccess: true);
  }

  void _onDayOpenChanged(_DayConfig day, bool open) {
    setState(() => day.isClosed = !open);
    _persistHours(quiet: true);
  }

  void _copyToAll(_DayConfig source) {
    setState(() {
      for (var d in _days) {
        if (d != source) {
          d.openingTime = source.openingTime;
          d.closingTime = source.closingTime;
          d.isClosed = source.isClosed;
        }
      }
    });
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Settings copied to all days'), duration: const Duration(seconds: 1)),
    );
  }

  Future<void> _pickTime(BuildContext context, _DayConfig day, bool isOpening) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: isOpening ? day.openingTime : day.closingTime,
      builder: (context, child) {
        return Theme(
          data: Theme.of(context).copyWith(
            colorScheme: const ColorScheme.light(
              primary: Color(0xFF0D9488),
              onPrimary: Colors.white,
              onSurface: Color(0xFF0F172A),
            ),
          ),
          child: child!,
        );
      },
    );
    if (picked != null) {
      setState(() {
        if (isOpening) {
          day.openingTime = picked;
        } else {
          day.closingTime = picked;
        }
      });
      if (!day.isClosed) {
        await _persistHours(quiet: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        title: const Text('Operating Hours', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
        leading: IconButton(
          icon: const Icon(LucideIcons.chevronLeft, color: Color(0xFF0F172A)),
          onPressed: () => Navigator.pop(context),
        ),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                  child: Text(
                    'Turn a day off/on to update the map immediately. Tap Save when you change open/close times.',
                    style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
                  ),
                ),
                const SizedBox(height: 16),
                ..._days.map((day) => _buildDayCard(day)),
                const SizedBox(height: 100),
              ],
            ),
      bottomNavigationBar: Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: Colors.white,
          boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.05), blurRadius: 10, offset: const Offset(0, -4))],
        ),
        child: SizedBox(
          height: 52,
          child: ElevatedButton(
            onPressed: _isSaving ? null : _saveHours,
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0D9488),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              elevation: 0,
            ),
            child: _isSaving
                ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                : const Text('Save Schedule', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
          ),
        ),
      ),
    );
  }

  Widget _buildDayCard(_DayConfig day) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: day.isClosed ? Colors.red.withOpacity(0.1) : const Color(0xFFE2E8F0)),
      ),
      child: Column(
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(day.label, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0F172A))),
                    if (day.isClosed)
                      const Text('Shop is closed on this day', style: TextStyle(color: Colors.red, fontSize: 12))
                    else
                      Text('${day.openingTime.format(context)} - ${day.closingTime.format(context)}', 
                        style: const TextStyle(color: Color(0xFF0D9488), fontSize: 12, fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
              Switch(
                value: !day.isClosed,
                activeColor: Colors.white,
                activeTrackColor: const Color(0xFF0D9488),
                inactiveThumbColor: Colors.white,
                inactiveTrackColor: const Color(0xFFE2E8F0),
                onChanged: _isSaving ? null : (v) => _onDayOpenChanged(day, v),
              ),
              IconButton(
                icon: const Icon(LucideIcons.copy, size: 18, color: Color(0xFF64748B)),
                onPressed: () => _copyToAll(day),
                tooltip: 'Copy to all days',
              ),
            ],
          ),
          if (!day.isClosed) ...[
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 12),
              child: Divider(height: 1),
            ),
            Row(
              children: [
                Expanded(
                  child: _timeButton(
                    label: 'Opens at',
                    time: day.openingTime,
                    onTap: () => _pickTime(context, day, true),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: _timeButton(
                    label: 'Closes at',
                    time: day.closingTime,
                    onTap: () => _pickTime(context, day, false),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _timeButton({required String label, required TimeOfDay time, required VoidCallback onTap}) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        decoration: BoxDecoration(
          color: const Color(0xFFF1F5F9),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(fontSize: 10, color: Color(0xFF64748B))),
            const SizedBox(height: 2),
            Row(
              children: [
                const Icon(LucideIcons.clock, size: 14, color: Color(0xFF0D9488)),
                const SizedBox(width: 6),
                Text(time.format(context), 
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
