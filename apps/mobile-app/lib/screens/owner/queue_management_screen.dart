import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';
import '../../utils/phone_util.dart';
import '../../utils/shop_open_status.dart';
import '../../widgets/philippine_phone_field.dart';
import 'customer_location_map_screen.dart';

class QueueManagementScreen extends StatefulWidget {
  const QueueManagementScreen({super.key});

  @override
  State<QueueManagementScreen> createState() => _QueueManagementScreenState();
}

class _QueueManagementScreenState extends State<QueueManagementScreen> {
  final OwnerDashboardService _service = OwnerDashboardService();
  List<dynamic> _queue = [];
  List<dynamic> _services = [];
  List<dynamic> _bayStatus = [];
  List<dynamic> _operatingHours = [];
  bool? _shopIsOpen;
  String _manualStatus = 'open';
  bool _isLoading = true;
  Map<String, dynamic> _stats = {};
  Map<String, dynamic>? _shopProfile;
  Timer? _countdownTimer;

  @override
  void initState() {
    super.initState();
    _loadData();
    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _countdownTimer?.cancel();
    super.dispose();
  }

  Future<void> _loadData() async {
    final firstLoad = _queue.isEmpty && _shopProfile == null;
    if (firstLoad) setState(() => _isLoading = true);
    final results = await Future.wait([
      _service.getQueue(),
      _service.getQueueStats(),
      _service.getServices(),
      _service.getShopProfile(),
    ]);


    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (results[0]['status'] == 'success') {
        final queueData = results[0]['data'] as Map;
        _queue = queueData['queue'] ?? [];
        _bayStatus = queueData['bay_status'] ?? [];
      }
      if (results[1]['status'] == 'success') {
        _stats = (results[1]['data'] as Map<String, dynamic>?) ?? {};
      }
      if (results[2]['status'] == 'success') {
        _services = ((results[2]['data'] as Map)['services'] ?? [])
            .where((s) => s['is_active'] == true && s['service_kind'] != 'addon')
            .toList();
      }
      if (results[3]['status'] == 'success') {
        _shopProfile = results[3]['data']['shop'];
        final data = results[3]['data'] as Map;
        _operatingHours = (data['operating_hours'] as List?) ?? const [];
        final apiOpen = data['is_open'] is bool ? data['is_open'] as bool : null;
        _shopIsOpen = ShopOpenStatus.isOpen(_operatingHours, apiIsOpen: apiOpen);
        final manualStatus = (data['manual_status'] ?? 'open').toString().toLowerCase();
        _manualStatus = ['open', 'busy', 'closed'].contains(manualStatus) ? manualStatus : 'open';
      }
    });

  }

  Color _statusColor(String status) {
    switch (status) {
      case 'waiting': return const Color(0xFFF59E0B);
      case 'called': return const Color(0xFF3B82F6);
      case 'in_service': return const Color(0xFF8B5CF6);
      case 'drying': return const Color(0xFF0EA5E9);
      case 'served': return const Color(0xFF10B981);
      case 'abandoned': return const Color(0xFFEF4444);
      default: return const Color(0xFF94A3B8);
    }
  }

  IconData _statusIcon(String status) {
    switch (status) {
      case 'waiting': return LucideIcons.clock;
      case 'called': return LucideIcons.mapPin;
      case 'in_service': return LucideIcons.wrench;
      case 'drying': return LucideIcons.wind;
      case 'served': return LucideIcons.checkCircle;
      case 'abandoned': return LucideIcons.xCircle;
      default: return LucideIcons.helpCircle;
    }
  }

  String _nextAction(String status) {
    switch (status) {
      case 'waiting': return 'On Site';
      case 'called': return 'In Service';
      case 'in_service': return 'Drying & Detailing';
      case 'drying': return 'Service Complete';
      default: return '';
    }
  }

  String _nextStatus(String status) {
    switch (status) {
      case 'waiting': return 'called';
      case 'called': return 'in_service';
      case 'in_service': return 'drying';
      case 'drying': return 'served';
      default: return '';
    }
  }

  Future<void> _reorderEntry(Map<String, dynamic> entry, int direction) async {
    final currentPos = (entry['queue_position'] as num?)?.toInt();
    if (currentPos == null || currentPos < 1) return;
    final newPos = currentPos + direction;
    if (newPos < 1) return;

    final result = await _service.reorderQueue(entry['queue_id'].toString(), newPos);
    if (result['status'] == 'success') {
      _loadData();
    } else if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(result['message']?.toString() ?? 'Failed to reorder'),
          backgroundColor: Colors.red,
        ),
      );
    }
  }

  Future<void> _advanceStatus(Map<String, dynamic> entry) async {
    final status = entry['queue_status'] ?? 'waiting';
    final target = _nextStatus(status);
    if (target.isNotEmpty) {
      await _updateStatus(entry, target);
    }
  }

  List<String> _staffIdsFromEntry(Map<String, dynamic> entry) {
    final raw = entry['assigned_staff_ids'];
    if (raw is List) {
      return raw.map((e) => e.toString()).where((s) => s.isNotEmpty).toList();
    }
    final staff = entry['assigned_staff'];
    if (staff is List) {
      return staff
          .map((m) => (m as Map)['employee_id']?.toString())
          .whereType<String>()
          .toList();
    }
    return [];
  }

  Future<void> _updateStatus(Map<String, dynamic> entry, String targetStatus) async {
    if (targetStatus.isEmpty) return;

    String? employeeId;

    // On Site (called): just mark the customer present. Staff is assigned
    // separately via the dedicated "ASSIGN STAFF" button that appears once
    // the entry is in `called` state — no popup here.

    // In Service: use first on-site assignee as primary when available; otherwise pick one.
    if (targetStatus == 'in_service') {
      final pre = _staffIdsFromEntry(entry);
      if (pre.isNotEmpty) {
        employeeId = pre.first;
      } else {
        final selected = await _showStaffSelectionDialog();
        if (selected == null) return;
        employeeId = selected['employee_id'];
      }
    }

    // Service Complete: read-only review of the customer-locked redemption
    // (set on the booking form). Owner cannot change `points_to_redeem` —
    // the backend reads it from `appointments.points_to_redeem` regardless
    // of what the client sends.
    if (targetStatus == 'served') {
      final confirmed = await _showCompletionSummaryDialog(entry);
      if (confirmed == null) return;
    }

    final result = await _service.updateQueueStatus(
      entry['queue_id'],
      targetStatus,
      employeeId: employeeId,
    );
    if (result['status'] == 'success') {
      _loadData();
    } else {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(result['message'] ?? 'Failed'), backgroundColor: Colors.red),
      );
    }
  }

  Future<Map<String, dynamic>?> _showStaffSelectionDialog() async {
    final staffRes = await _service.getStaff(activeOnly: true);
    if (!mounted) return null;

    if (staffRes['status'] != 'success') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not load staff list')),
      );
      return null;
    }

    final List<dynamic> staffList = staffRes['data']['employees'] ?? [];
    if (staffList.isEmpty) {
      if (!mounted) return null;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No active staff members found. Please add staff first.')),
      );
      return null;
    }

    return showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        title: const Text('Assign Staff', 
          style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: Color(0xFF0F172A))),
        content: SizedBox(
          width: double.maxFinite,
          child: ListView.builder(
            shrinkWrap: true,
            itemCount: staffList.length,
            itemBuilder: (context, index) {
              final s = staffList[index];
              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                decoration: BoxDecoration(
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
                  leading: const CircleAvatar(
                    backgroundColor: Color(0xFF0D9488),
                    child: Icon(LucideIcons.user, color: Colors.white, size: 20),
                  ),
                  title: Text(s['full_name'] ?? 'Unknown', 
                    style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF1E293B))),
                  subtitle: Text(s['position']?.toString().toUpperCase() ?? 'STAFF', 
                    style: const TextStyle(fontSize: 10, color: Color(0xFF64748B), fontWeight: FontWeight.bold, letterSpacing: 0.5)),
                  onTap: () => Navigator.pop(ctx, s),
                ),
              );
            },
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx), 
            child: const Text('Cancel', style: TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.bold))
          ),
        ],
      ),
    );
  }

  Future<void> _changeEmployeeStatus(
    Map<String, dynamic> staffMember,
    void Function(void Function()) setLocal,
  ) async {
    final empId = staffMember['employee_id']?.toString() ?? '';
    final empName = staffMember['full_name']?.toString() ?? 'Staff';
    if (empId.isEmpty) return;

    final newStatus = await showDialog<String>(
      context: context,
      builder: (dlgCtx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        backgroundColor: Colors.white,
        title: Text(
          'Set Status: $empName',
          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0F172A)),
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(LucideIcons.checkCircle, color: Color(0xFF10B981)),
              title: const Text('Available', style: TextStyle(fontWeight: FontWeight.w600)),
              subtitle: const Text('Ready to take wash/detail assignments', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
              onTap: () => Navigator.pop(dlgCtx, 'available'),
            ),
            const Divider(),
            ListTile(
              leading: const Icon(LucideIcons.coffee, color: Color(0xFFD97706)),
              title: const Text('On Break', style: TextStyle(fontWeight: FontWeight.w600)),
              subtitle: const Text('Currently on lunch or break', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
              onTap: () => Navigator.pop(dlgCtx, 'on_break'),
            ),
            const Divider(),
            ListTile(
              leading: const Icon(LucideIcons.moon, color: Color(0xFF64748B)),
              title: const Text('Off Duty', style: TextStyle(fontWeight: FontWeight.w600)),
              subtitle: const Text('Not working or shift ended', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
              onTap: () => Navigator.pop(dlgCtx, 'off_duty'),
            ),
          ],
        ),
      ),
    );

    if (newStatus == null || !mounted) return;

    final res = await _service.updateStaffStatus(empId, newStatus);
    if (!mounted) return;

    if (res['status'] == 'success') {
      setLocal(() {
        staffMember['availability_status'] = newStatus;
        if (newStatus == 'on_break') {
          staffMember['assigned_task'] = 'On Break';
        } else if (newStatus == 'off_duty') {
          staffMember['assigned_task'] = 'Off Duty';
        } else {
          staffMember['assigned_task'] = null;
        }
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('$empName status set to ${newStatus.replaceAll('_', ' ').toUpperCase()}'),
          backgroundColor: const Color(0xFF10B981),
          behavior: SnackBarBehavior.floating,
        ),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(res['message'] ?? 'Failed to update status'),
          backgroundColor: Colors.red,
          behavior: SnackBarBehavior.floating,
        ),
      );
    }
  }

  static const int _maxStaffPerService = 5;

  /// Multi-select up to [_maxStaffPerService] active employees. Returns `null` if cancelled.
  Future<List<String>?> _showMultiStaffAssignmentDialog({
    List<String>? initialIds,
    String? currentQueueId,
  }) async {
    final staffRes = await _service.getStaff(activeOnly: true);
    if (!mounted) return null;

    if (staffRes['status'] != 'success') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not load staff list')),
      );
      return null;
    }

    final List<dynamic> staffList = staffRes['data']['employees'] ?? [];
    if (staffList.isEmpty) {
      if (!mounted) return null;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No active staff members found. Please add staff first.')),
      );
      return null;
    }

    final initial = <String>{...(initialIds ?? [])};

    return showDialog<List<String>>(
      context: context,
      builder: (ctx) {
        final selected = <String>{...initial};
        return StatefulBuilder(
          builder: (ctx, setLocal) {
            return AlertDialog(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
              backgroundColor: Colors.white,
              surfaceTintColor: Colors.white,
              title: const Text(
                'Assign Staff',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: Color(0xFF0F172A)),
              ),
              content: SizedBox(
                width: double.maxFinite,
                height: 400,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Select up to $_maxStaffPerService team members for this service (${selected.length}/$_maxStaffPerService)',
                      style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                    ),
                    const SizedBox(height: 12),
                    Expanded(
                      child: ListView.builder(
                        itemCount: staffList.length,
                        itemBuilder: (context, index) {
                          final s = staffList[index] as Map<String, dynamic>;
                          final id = s['employee_id']?.toString() ?? '';
                          if (id.isEmpty) return const SizedBox.shrink();
                          final on = selected.contains(id);

                          final availStatus = (s['availability_status'] ?? 'available').toString().toLowerCase();
                          final activeAssignment = s['active_assignment'] is Map
                              ? Map<String, dynamic>.from(s['active_assignment'] as Map)
                              : null;
                          final upcomingAssignment = s['upcoming_assignment'] is Map
                              ? Map<String, dynamic>.from(s['upcoming_assignment'] as Map)
                              : null;

                          // Conflict detection: Is this staff member busy with ANOTHER car?
                          final isBusyOnOther = (availStatus == 'busy' || availStatus == 'overdue') &&
                              activeAssignment != null &&
                              (currentQueueId == null || activeAssignment['queue_id']?.toString() != currentQueueId);

                          final isUpcomingOnOther = availStatus == 'assigned' &&
                              upcomingAssignment != null &&
                              (currentQueueId == null || upcomingAssignment['queue_id']?.toString() != currentQueueId);

                          final isOnBreakOrOff = (availStatus == 'on_break' || availStatus == 'break' || availStatus == 'off_duty');

                          final conflictingPlate = activeAssignment?['vehicle_plate']?.toString() ??
                              upcomingAssignment?['vehicle_plate']?.toString() ??
                              'another vehicle';

                          return Container(
                            margin: const EdgeInsets.only(bottom: 6),
                            decoration: BoxDecoration(
                              color: isBusyOnOther ? const Color(0xFFFEF2F2) : Colors.transparent,
                              borderRadius: BorderRadius.circular(10),
                              border: isBusyOnOther ? Border.all(color: const Color(0xFFFECACA)) : null,
                            ),
                            child: CheckboxListTile(
                              value: on,
                              enabled: !isBusyOnOther && !isOnBreakOrOff,
                              contentPadding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              activeColor: const Color(0xFF0D9488),
                              title: Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      s['full_name']?.toString() ?? 'Unknown',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w700,
                                        color: isBusyOnOther ? const Color(0xFF991B1B) : const Color(0xFF1E293B),
                                      ),
                                    ),
                                  ),
                                  InkWell(
                                    onTap: () => _changeEmployeeStatus(s, setLocal),
                                    borderRadius: BorderRadius.circular(6),
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 2),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          if (on)
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
                                              decoration: BoxDecoration(
                                                color: const Color(0xFF0D9488).withOpacity(0.12),
                                                borderRadius: BorderRadius.circular(6),
                                                border: Border.all(color: const Color(0xFF0D9488), width: 1.2),
                                              ),
                                              child: const Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  Icon(LucideIcons.check, size: 10, color: Color(0xFF0D9488)),
                                                  SizedBox(width: 3),
                                                  Text(
                                                    'ASSIGNED',
                                                    style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Color(0xFF0D9488)),
                                                  ),
                                                ],
                                              ),
                                            )
                                          else if (isBusyOnOther)
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                              decoration: BoxDecoration(
                                                color: const Color(0xFFEF4444),
                                                borderRadius: BorderRadius.circular(6),
                                              ),
                                              child: Text(
                                                availStatus == 'overdue' ? 'OVERDUE' : 'BUSY',
                                                style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Colors.white),
                                              ),
                                            )
                                          else if (isUpcomingOnOther)
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                              decoration: BoxDecoration(
                                                color: const Color(0xFF6366F1).withOpacity(0.12),
                                                borderRadius: BorderRadius.circular(6),
                                              ),
                                              child: Text(
                                                'IN QUEUE (${upcomingAssignment?['vehicle_plate'] ?? 'CAR'})',
                                                style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Color(0xFF4338CA)),
                                              ),
                                            )
                                          else if (availStatus == 'on_break' || availStatus == 'break')
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                              decoration: BoxDecoration(
                                                color: const Color(0xFFFEF3C7),
                                                borderRadius: BorderRadius.circular(6),
                                              ),
                                              child: const Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  Icon(LucideIcons.coffee, size: 9, color: Color(0xFFB45309)),
                                                  SizedBox(width: 3),
                                                  Text(
                                                    'ON BREAK',
                                                    style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Color(0xFFB45309)),
                                                  ),
                                                ],
                                              ),
                                            )
                                          else if (availStatus == 'off_duty')
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                              decoration: BoxDecoration(
                                                color: const Color(0xFFF1F5F9),
                                                borderRadius: BorderRadius.circular(6),
                                              ),
                                              child: const Row(
                                                mainAxisSize: MainAxisSize.min,
                                                children: [
                                                  Icon(LucideIcons.moon, size: 9, color: Color(0xFF64748B)),
                                                  SizedBox(width: 3),
                                                  Text(
                                                    'OFF DUTY',
                                                    style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Color(0xFF64748B)),
                                                  ),
                                                ],
                                              ),
                                            )
                                          else
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                              decoration: BoxDecoration(
                                                color: const Color(0xFF10B981).withOpacity(0.12),
                                                borderRadius: BorderRadius.circular(6),
                                              ),
                                              child: const Text(
                                                'AVAILABLE',
                                                style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Color(0xFF10B981)),
                                              ),
                                            ),
                                          const SizedBox(width: 4),
                                          const Icon(LucideIcons.chevronDown, size: 10, color: Color(0xFF94A3B8)),
                                        ],
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              subtitle: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    (s['position']?.toString() ?? 'STAFF').toUpperCase(),
                                    style: TextStyle(
                                      fontSize: 10,
                                      color: isBusyOnOther ? const Color(0xFFB91C1C) : const Color(0xFF64748B),
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                  if (isBusyOnOther)
                                    Padding(
                                      padding: const EdgeInsets.only(top: 2),
                                      child: Text(
                                        '⚠️ Busy on vehicle $conflictingPlate (cannot assign)',
                                        style: const TextStyle(fontSize: 10, color: Color(0xFFDC2626), fontWeight: FontWeight.w600),
                                      ),
                                    )
                                  else if (isOnBreakOrOff)
                                    Padding(
                                      padding: const EdgeInsets.only(top: 2),
                                      child: Text(
                                        '☕ Currently ${availStatus.replaceAll('_', ' ')} (tap badge to change)',
                                        style: const TextStyle(fontSize: 10, color: Color(0xFFD97706), fontWeight: FontWeight.w600),
                                      ),
                                    ),
                                ],
                              ),
                              onChanged: isBusyOnOther
                                  ? (v) {
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        SnackBar(
                                          content: Text('Cannot assign ${s['full_name']}: Currently busy on vehicle $conflictingPlate. Finish that service first.'),
                                          backgroundColor: Colors.red,
                                          behavior: SnackBarBehavior.floating,
                                        ),
                                      );
                                    }
                                  : isOnBreakOrOff
                                      ? (v) {
                                          ScaffoldMessenger.of(context).showSnackBar(
                                            SnackBar(
                                              content: Text('${s['full_name']} is currently ${availStatus.replaceAll('_', ' ')}. Tap their status badge to set them to Available first.'),
                                              backgroundColor: Colors.orange,
                                              behavior: SnackBarBehavior.floating,
                                            ),
                                          );
                                        }
                                      : (v) {
                                      setLocal(() {
                                        if (v == true) {
                                          if (selected.length >= _maxStaffPerService) {
                                            ScaffoldMessenger.of(context).showSnackBar(
                                              SnackBar(
                                                content: Text('You can assign at most $_maxStaffPerService staff per service.'),
                                                behavior: SnackBarBehavior.floating,
                                              ),
                                            );
                                            return;
                                          }
                                          selected.add(id);
                                        } else {
                                          selected.remove(id);
                                        }
                                      });
                                    },
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Cancel', style: TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.bold)),
                ),
                ElevatedButton(
                  onPressed: () => Navigator.pop(ctx, selected.toList()),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: const Text('Save', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Future<void> _openAssignStaffForEntry(Map<String, dynamic> entry) async {
    final chosen = await _showMultiStaffAssignmentDialog(
      initialIds: _staffIdsFromEntry(entry),
      currentQueueId: entry['queue_id']?.toString(),
    );
    if (chosen == null || !mounted) return;
    final result = await _service.updateAssignedStaff(entry['queue_id'].toString(), chosen);
    if (!mounted) return;
    if (result['status'] == 'success') {
      await _loadData();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Staff assignments updated successfully!'),
          backgroundColor: Color(0xFF10B981),
        ),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(result['message'] ?? result['error'] ?? 'Failed to update staff'),
          backgroundColor: Colors.red,
          duration: const Duration(seconds: 4),
        ),
      );
    }
  }

  Future<void> _removeEntry(String queueId) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Remove from Queue'),
        content: const Text('This will mark the entry as abandoned. Continue?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Remove', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    final result = await _service.removeFromQueue(queueId);
    if (!mounted) return;
    if (result['status'] == 'success') {
      _loadData();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Entry removed from queue'), backgroundColor: Color(0xFF0D9488)),
      );
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(result['message'] ?? 'Failed to remove entry'), backgroundColor: Colors.red),
      );
    }
  }

  String? _bayLabelFromEntry(Map<String, dynamic> entry) {
    final apptBay = entry['appointments']?['shop_bays'];
    final walkBay = entry['walk_ins']?['shop_bays'];
    final bay = apptBay ?? walkBay;
    if (bay is Map) {
      return (bay['label'] ?? 'Bay ${bay['bay_number']}').toString();
    }
    return null;
  }

  Widget _buildBayStatusStrip() {
    if (_bayStatus.isEmpty) return const SizedBox.shrink();

    final freeCount = _bayStatus.where((b) => (b as Map)['is_used'] != true).length;
    final usedCount = _bayStatus.length - freeCount;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Expanded(
              child: Text(
                'WASHING BAYS',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF94A3B8),
                  letterSpacing: 1.5,
                ),
              ),
            ),
            Text(
              '$freeCount free · $usedCount busy',
              style: const TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w700,
                color: Color(0xFF94A3B8),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        LayoutBuilder(
          builder: (context, constraints) {
            const gap = 8.0;
            final tileWidth = (constraints.maxWidth - gap) / 2;
            return Wrap(
              spacing: gap,
              runSpacing: gap,
              children: _bayStatus.map<Widget>((raw) {
                final bay = raw as Map<String, dynamic>;
                final used = bay['is_used'] == true;
                final label = (bay['label'] ?? 'Bay ${bay['bay_number']}').toString();
                final customer = bay['customer_label']?.toString();
                final source = bay['source']?.toString();
                final until = _fmtBayUntil(bay['occupied_until']?.toString());
                final subtitle = used
                    ? [
                        if (customer != null && customer.isNotEmpty) customer,
                        if (until != null) 'until $until',
                        if (source == 'appointment') 'booking',
                        if (source == 'walkin') 'walk-in',
                      ].join(' · ')
                    : 'Available';

                return SizedBox(
                  width: tileWidth,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: used ? const Color(0xFFFFF7ED) : const Color(0xFFECFDF5),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: used ? const Color(0xFFFDBA74) : const Color(0xFFA7F3D0),
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          used ? LucideIcons.circleDot : LucideIcons.checkCircle2,
                          size: 14,
                          color: used ? const Color(0xFFEA580C) : const Color(0xFF059669),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                label,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  fontSize: 12,
                                  height: 1.15,
                                  color: used ? const Color(0xFF9A3412) : const Color(0xFF065F46),
                                ),
                              ),
                              Text(
                                subtitle.isEmpty ? (used ? 'In use' : 'Available') : subtitle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 10,
                                  height: 1.2,
                                  color: used ? const Color(0xFFC2410C) : const Color(0xFF047857),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              }).toList(),
            );
          },
        ),
        const SizedBox(height: 16),
      ],
    );
  }

  String? _fmtBayUntil(String? iso) {
    if (iso == null || iso.isEmpty) return null;
    final dt = DateTime.tryParse(iso)?.toLocal();
    if (dt == null) return null;
    final h = dt.hour % 12 == 0 ? 12 : dt.hour % 12;
    final m = dt.minute.toString().padLeft(2, '0');
    final ampm = dt.hour >= 12 ? 'PM' : 'AM';
    return '$h:$m $ampm';
  }

  void _showAddWalkinDialog() {
    final nameCtrl = TextEditingController();
    final contactCtrl = TextEditingController();
    final plateCtrl = TextEditingController();
    final colorCtrl = TextEditingController();
    final vehicleCtrl = TextEditingController();
    final modelCtrl = TextEditingController();
    final notesCtrl = TextEditingController();
    String selectedVehicleSize = 'Medium';
    String? selectedServiceId;
    String? selectedBayId;
    List<dynamic> availableBays = [];
    bool loadingBays = false;

    Future<void> refreshBayOptions(StateSetter setSheetState) async {
      if (selectedServiceId == null) {
        setSheetState(() {
          availableBays = [];
          selectedBayId = null;
        });
        return;
      }
      setSheetState(() => loadingBays = true);
      final res = await _service.getBayAvailability(
        startIso: DateTime.now().toUtc().toIso8601String(),
        serviceId: selectedServiceId,
      );
      if (!context.mounted) return;
      setSheetState(() {
        loadingBays = false;
        if (res['status'] == 'success') {
          availableBays = (res['data'] as Map)['bays'] ?? [];
          if (selectedBayId != null &&
              !availableBays.any((b) => b['bay_id'] == selectedBayId && b['is_available'] == true)) {
            selectedBayId = null;
          }
        }
      });
    }

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Container(
          padding: EdgeInsets.only(
            left: 24, right: 24, top: 24,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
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
                Center(
                  child: Container(
                    width: 40, height: 4,
                    decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(2)),
                  ),
                ),
                const SizedBox(height: 16),
                const Text('Add Walk-in Customer', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                const SizedBox(height: 20),
                TextField(controller: nameCtrl, decoration: _inputDecor('Customer Name *')),
                const SizedBox(height: 12),
                PhilippinePhoneField(
                  controller: contactCtrl,
                  label: 'Contact Number (9XXXXXXXXX)',
                  dense: true,
                  decoration: _inputDecor('Contact Number (9XXXXXXXXX)', isPhone: true),
                  validator: (v) => validatePhilippinePhone(v, required: false),
                ),
                const SizedBox(height: 12),
                ButtonTheme(
                  alignedDropdown: true,
                  child: DropdownButtonFormField<String>(
                    value: selectedServiceId,
                    decoration: _inputDecor('Service *'),
                    icon: const Icon(LucideIcons.chevronDown, size: 20, color: Color(0xFF0D9488)),
                    borderRadius: BorderRadius.circular(16),
                    dropdownColor: Colors.white,
                    style: const TextStyle(fontSize: 14, color: Color(0xFF1E293B), fontWeight: FontWeight.w600),
                    isExpanded: true,
                    hint: const Text('Select Service', style: TextStyle(color: Color(0xFF94A3B8), fontSize: 14, fontWeight: FontWeight.normal)),
                    items: _services.map<DropdownMenuItem<String>>((s) => DropdownMenuItem(
                      value: s['service_id'],
                      child: Text(
                        '${s['service_name']} — ₱${s['price']}',
                        style: const TextStyle(fontSize: 14, color: Color(0xFF1E293B), fontWeight: FontWeight.w600),
                      ),
                    )).toList(),
                    onChanged: (v) {
                      setSheetState(() => selectedServiceId = v);
                      refreshBayOptions(setSheetState);
                    },
                  ),
                ),
                const SizedBox(height: 12),

                // Vehicle Size Category
                const Text('Vehicle Size Category', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF475569))),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: ChoiceChip(
                        label: const Center(child: Text('Small', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold))),
                        selected: selectedVehicleSize == 'Small',
                        selectedColor: const Color(0xFF0284C7).withOpacity(0.18),
                        side: BorderSide(color: selectedVehicleSize == 'Small' ? const Color(0xFF0284C7) : const Color(0xFFCBD5E1)),
                        labelStyle: TextStyle(color: selectedVehicleSize == 'Small' ? const Color(0xFF0284C7) : const Color(0xFF475569)),
                        onSelected: (val) {
                          if (val) setSheetState(() => selectedVehicleSize = 'Small');
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: ChoiceChip(
                        label: const Center(child: Text('Medium', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold))),
                        selected: selectedVehicleSize == 'Medium',
                        selectedColor: const Color(0xFF0D9488).withOpacity(0.18),
                        side: BorderSide(color: selectedVehicleSize == 'Medium' ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1)),
                        labelStyle: TextStyle(color: selectedVehicleSize == 'Medium' ? const Color(0xFF0D9488) : const Color(0xFF475569)),
                        onSelected: (val) {
                          if (val) setSheetState(() => selectedVehicleSize = 'Medium');
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: ChoiceChip(
                        label: const Center(child: Text('Big', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold))),
                        selected: selectedVehicleSize == 'Big',
                        selectedColor: const Color(0xFF8B5CF6).withOpacity(0.18),
                        side: BorderSide(color: selectedVehicleSize == 'Big' ? const Color(0xFF8B5CF6) : const Color(0xFFCBD5E1)),
                        labelStyle: TextStyle(color: selectedVehicleSize == 'Big' ? const Color(0xFF8B5CF6) : const Color(0xFF475569)),
                        onSelected: (val) {
                          if (val) setSheetState(() => selectedVehicleSize = 'Big');
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                if (selectedServiceId != null) ...[
                  const Text('Assign Bay', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF475569))),
                  const SizedBox(height: 8),
                  if (loadingBays)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 8),
                      child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))),
                    )
                  else if (availableBays.isEmpty)
                    const Text('No bay data — save washing bays in Settings first.', style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8)))
                  else
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: availableBays.map<Widget>((raw) {
                        final bay = raw as Map<String, dynamic>;
                        final bayId = bay['bay_id']?.toString();
                        final available = bay['is_available'] == true;
                        final label = (bay['label'] ?? 'Bay ${bay['bay_number']}').toString();
                        final selected = selectedBayId == bayId;
                        return FilterChip(
                          label: Text(available ? label : '$label (used)'),
                          selected: selected,
                          onSelected: available
                              ? (v) => setSheetState(() => selectedBayId = v ? bayId : null)
                              : null,
                          selectedColor: const Color(0xFFD1FAE5),
                          checkmarkColor: const Color(0xFF0D9488),
                          backgroundColor: available ? Colors.white : const Color(0xFFF1F5F9),
                          labelStyle: TextStyle(
                            color: available ? const Color(0xFF0F172A) : const Color(0xFF94A3B8),
                            fontWeight: FontWeight.w600,
                            fontSize: 12,
                          ),
                        );
                      }).toList(),
                    ),
                  const SizedBox(height: 12),
                ],
                Row(children: [
                  Expanded(child: TextField(controller: plateCtrl, decoration: _inputDecor('Plate Number (e.g. ABC 1234)'))),
                  const SizedBox(width: 12),
                  Expanded(child: TextField(controller: colorCtrl, decoration: _inputDecor('Car Color (e.g. White, Black)'))),
                ]),
                const SizedBox(height: 12),
                Row(children: [
                  Expanded(child: TextField(controller: vehicleCtrl, decoration: _inputDecor('Vehicle Type (e.g. SUV, Sedan)'))),
                  const SizedBox(width: 12),
                  Expanded(child: TextField(controller: modelCtrl, decoration: _inputDecor('Vehicle Model (e.g. Fortuner, Vios)'))),
                ]),
                const SizedBox(height: 12),
                TextField(controller: notesCtrl, decoration: _inputDecor('Notes'), maxLines: 2),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    onPressed: () async {
                      if (nameCtrl.text.trim().isEmpty || selectedServiceId == null) {
                        ScaffoldMessenger.of(ctx).showSnackBar(
                          const SnackBar(content: Text('Name and service are required')),
                        );
                        return;
                      }

                      final contactRaw = contactCtrl.text.trim();
                      final formattedContact = contactRaw.isNotEmpty
                          ? normalizePhilippinePhone(contactRaw)
                          : null;

                      final payload = <String, dynamic>{
                        'customer_name': nameCtrl.text.trim(),
                        'service_id': selectedServiceId,
                        'scheduled_start': DateTime.now().toUtc().toIso8601String(),
                        if (selectedBayId != null) 'bay_id': selectedBayId,
                        if (formattedContact != null) 'customer_contact': formattedContact,
                        'vehicle_size': selectedVehicleSize,
                        if (plateCtrl.text.trim().isNotEmpty) 'plate_number': plateCtrl.text.trim(),
                        if (colorCtrl.text.trim().isNotEmpty) 'vehicle_color': colorCtrl.text.trim(),
                        if (vehicleCtrl.text.trim().isNotEmpty) 'vehicle_type': vehicleCtrl.text.trim(),
                        if (modelCtrl.text.trim().isNotEmpty) 'vehicle_model': modelCtrl.text.trim(),
                        if (notesCtrl.text.trim().isNotEmpty) 'notes': notesCtrl.text.trim(),
                      };

                      if (contactRaw.isNotEmpty && formattedContact == null) {
                        ScaffoldMessenger.of(ctx).showSnackBar(
                          const SnackBar(
                            content: Text('Contact must be a Philippine mobile (9XXXXXXXXX)'),
                            backgroundColor: Color(0xFFEF4444),
                          ),
                        );
                        return;
                      }

                      final result = await _service.addWalkin(payload);

                      if (!mounted) return;

                      // ── Conflict detected: ask owner if they want to proceed anyway ──
                      if (result['status'] == 'conflict') {
                        final conflictMsg = result['message'] ?? 'Scheduling conflict detected.';
                        final proceed = await showDialog<bool>(
                          context: context,
                          builder: (dCtx) => AlertDialog(
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
                            title: Row(children: [
                              Container(
                                padding: const EdgeInsets.all(8),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFFFF3CD),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Icon(Icons.warning_amber_rounded, color: Color(0xFFF59E0B), size: 24),
                              ),
                              const SizedBox(width: 12),
                              const Expanded(
                                child: Text(
                                  'Scheduling Conflict',
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
                                ),
                              ),
                            ]),
                            content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(conflictMsg, style: const TextStyle(fontSize: 13, color: Color(0xFF475569))),
                              const SizedBox(height: 12),
                              Container(
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFF1F5F9),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                                child: const Text(
                                  '⚠️ Proceeding may delay a confirmed customer appointment.',
                                  style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                                ),
                              ),
                            ]),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(dCtx, false),
                                child: const Text('Cancel', style: TextStyle(color: Color(0xFF64748B))),
                              ),
                              ElevatedButton(
                                onPressed: () => Navigator.pop(dCtx, true),
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: const Color(0xFFF59E0B),
                                  foregroundColor: Colors.white,
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                  elevation: 0,
                                ),
                                child: const Text('Proceed Anyway', style: TextStyle(fontWeight: FontWeight.bold)),
                              ),
                            ],
                          ),
                        );

                        if (proceed != true || !mounted) return;

                        // Owner confirmed — force-add the walk-in
                        final forceResult = await _service.addWalkinForce(payload);
                        if (!mounted) return;
                        Navigator.pop(ctx);
                        if (forceResult['status'] == 'success') {
                          _loadData();
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Walk-in added (conflict override) ⚠️'), backgroundColor: Color(0xFFF59E0B)),
                          );
                        } else {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(content: Text(forceResult['message'] ?? 'Failed'), backgroundColor: Colors.red),
                          );
                        }
                        return;
                      }

                      // ── Success ──
                      Navigator.pop(ctx);
                      if (result['status'] == 'success') {
                        _loadData();
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Walk-in added to queue! ✓'), backgroundColor: Color(0xFF10B981)),
                        );
                      } else {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text(result['message'] ?? 'Failed'), backgroundColor: Colors.red),
                        );
                      }
                    },
                    child: const Text('Add to Queue', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                  ),
                ),

              ],
            ),
          ),
        ),
      ),
    );
  }

  InputDecoration _inputDecor(String label, {bool isPhone = false}) => InputDecoration(
    labelText: label,
    labelStyle: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
    floatingLabelStyle: const TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold),
    prefixIcon: isPhone
        ? Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(LucideIcons.phone, color: Color(0xFF0D9488), size: 16),
                const SizedBox(width: 8),
                const Text('+63', style: TextStyle(color: Color(0xFF1E293B), fontWeight: FontWeight.bold, fontSize: 14)),
                const SizedBox(width: 8),
                Container(width: 1, height: 18, color: const Color(0xFFE2E8F0)),
              ],
            ),
          )
        : null,
    filled: true,
    fillColor: Colors.white,
    isDense: true,
    border: OutlineInputBorder(
      borderRadius: BorderRadius.circular(12),
      borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
    ),
    enabledBorder: OutlineInputBorder(
      borderRadius: BorderRadius.circular(12),
      borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
    ),
    focusedBorder: OutlineInputBorder(
      borderRadius: BorderRadius.circular(12),
      borderSide: const BorderSide(color: Color(0xFF0D9488), width: 1.5),
    ),
    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
  );

  @override
  Widget build(BuildContext context) {
    final active = _stats['active'] as Map<String, dynamic>? ?? {};
    final activeQueue = _queue
        .where((e) => ['waiting', 'called', 'in_service', 'drying'].contains(e['queue_status']))
        .toList()
      ..sort((a, b) {
        final posA = (a['queue_position'] as num?)?.toInt() ?? 9999;
        final posB = (b['queue_position'] as num?)?.toInt() ?? 9999;
        if (posA != posB) return posA.compareTo(posB);
        String? rawA = a['appointments']?['scheduled_datetime']?.toString()
            ?? a['walk_ins']?['entry_datetime']?.toString()
            ?? a['joined_at']?.toString();
        String? rawB = b['appointments']?['scheduled_datetime']?.toString()
            ?? b['walk_ins']?['entry_datetime']?.toString()
            ?? b['joined_at']?.toString();
        final tA = DateTime.tryParse(rawA ?? '')?.millisecondsSinceEpoch ?? 0;
        final tB = DateTime.tryParse(rawB ?? '')?.millisecondsSinceEpoch ?? 0;
        return tA.compareTo(tB);
      });
    final dryingCount = activeQueue.where((e) => e['queue_status'] == 'drying').length;
    final listQueue = activeQueue;

    return Scaffold(
      backgroundColor: const Color(0xFFF1F5F9), // Subtle grey-blue background for professionalism
      appBar: AppBar(
        toolbarHeight: 70,
        backgroundColor: Colors.white,
        elevation: 0,
        centerTitle: false,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Dashboard', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w900, fontSize: 24, letterSpacing: -1)),
            if (_shopProfile != null)
              Row(
                children: [
                  const Icon(LucideIcons.store, size: 12, color: Color(0xFF0D9488)),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      (_shopProfile!['shop_name']?.toString() ?? 'CAR WASH').toUpperCase(),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Color(0xFF0D9488),
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 1,
                      ),
                    ),
                  ),
                  if (_shopIsOpen != null) ...[
                    const SizedBox(width: 6),
                    Builder(builder: (context) {
                      final isBusy = _manualStatus == 'busy' && _shopIsOpen == true;
                      final isClosed = _manualStatus == 'closed' || _shopIsOpen == false;
                      final badgeBg = isBusy
                          ? const Color(0xFFFFFBEB)
                          : (isClosed ? const Color(0xFFFEF2F2) : const Color(0xFFECFDF5));
                      final badgeBorder = isBusy
                          ? const Color(0xFFFDE68A)
                          : (isClosed ? const Color(0xFFFECACA) : const Color(0xFFA7F3D0));
                      final badgeText = isBusy
                          ? const Color(0xFFB45309)
                          : (isClosed ? const Color(0xFFB91C1C) : const Color(0xFF047857));
                      final label = isBusy ? 'BUSY' : (isClosed ? 'CLOSED' : 'OPEN');
                      return Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(
                          color: badgeBg,
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(color: badgeBorder),
                        ),
                        child: Text(
                          label,
                          style: TextStyle(
                            fontSize: 9,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 0.6,
                            color: badgeText,
                          ),
                        ),
                      );
                    }),
                  ],
                ],
              ),
          ],
        ),
        actions: [
          Container(
            margin: const EdgeInsets.only(right: 16),
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              shape: BoxShape.circle,
              border: Border.all(color: const Color(0xFFE2E8F0)),
            ),
            child: InkWell(
              onTap: _loadData,
              child: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B), size: 20),
            ),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showAddWalkinDialog,
        backgroundColor: const Color(0xFF0D9488),
        elevation: 4,
        highlightElevation: 8,
        icon: const Icon(LucideIcons.plus, color: Colors.white, size: 20),
        label: const Text('WALK-IN', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 13, letterSpacing: 1)),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : RefreshIndicator(
              onRefresh: _loadData,
              color: const Color(0xFF0D9488),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
                children: [
                  // ── DASHBOARD STATS ──
                  const Text('QUICK STATS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF94A3B8), letterSpacing: 1.5)),
                  const SizedBox(height: 12),
                  _buildStatsGrid(active, dryingCount),
                  const SizedBox(height: 24),
                  _buildBayStatusStrip(),

                  // ── FULL QUEUE LIST ──
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('LIVE QUEUE', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF94A3B8), letterSpacing: 1.5)),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(color: const Color(0xFF0D9488).withOpacity(0.1), borderRadius: BorderRadius.circular(20)),
                        child: Text('${activeQueue.length} ON QUEUE', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: Color(0xFF0D9488), letterSpacing: 0.5)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  if (listQueue.isEmpty)
                    _buildEmptyState()
                  else
                    ...listQueue.asMap().entries.map(
                      (e) => _buildQueueCard(
                        e.value,
                        listIndex: e.key,
                        listLength: listQueue.length,
                      ),
                    ),
                  
                  const SizedBox(height: 180), // Clear the + WALK-IN FAB comfortably
                ],
              ),
            ),
    );
  }

  Widget _buildStatsGrid(Map<String, dynamic> active, int dryingCount) {
    final inService = (active['in_service'] as num?)?.toInt() ?? 0;
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 20, offset: const Offset(0, 8)),
        ],
      ),
      child: Row(
        children: [
          Expanded(child: _statItem('Waiting', '${active['waiting'] ?? 0}', const Color(0xFFF59E0B), LucideIcons.clock)),
          _divider(),
          Expanded(child: _statItem('Called', '${active['called'] ?? 0}', const Color(0xFF3B82F6), LucideIcons.megaphone)),
          _divider(),
          Expanded(child: _statItem('In Wash', '$inService', const Color(0xFF8B5CF6), LucideIcons.wrench)),
          _divider(),
          Expanded(child: _statItem('Drying', '$dryingCount', const Color(0xFF0EA5E9), LucideIcons.wind)),
        ],
      ),
    );
  }

  Widget _divider() => Container(width: 1, height: 30, color: const Color(0xFFF1F5F9));

  Widget _statItem(String label, String value, Color color, IconData icon) {
    return Column(
      children: [
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            value,
            maxLines: 1,
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w900,
              color: color,
              letterSpacing: -1,
            ),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          label.toUpperCase(),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.center,
          style: const TextStyle(
            fontSize: 9,
            color: Color(0xFF94A3B8),
            fontWeight: FontWeight.w800,
            letterSpacing: 0.5,
          ),
        ),
      ],
    );
  }

  Widget _buildFeaturedSection(List<dynamic> inService, List<dynamic> nextUp) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Current Service
        Expanded(
          child: _buildFeaturedCard(
            'Currently Serving',
            inService.isNotEmpty ? inService.first : null,
            const Color(0xFF8B5CF6),
            'No active service',
          ),
        ),
        const SizedBox(width: 12),
        // Next in Line
        Expanded(
          child: _buildFeaturedCard(
            'Next in Line',
            nextUp.isNotEmpty ? nextUp.first : null,
            const Color(0xFF3B82F6),
            'No one waiting',
          ),
        ),
      ],
    );
  }

  Widget _buildFeaturedCard(String title, Map<String, dynamic>? entry, Color color, String emptyMsg) {
    String name = '---';
    String service = '';
    if (entry != null) {
      final isWalkin = entry['entry_type'] == 'walkin';
      if (isWalkin) {
        name = entry['walk_ins']?['customer_name'] ?? 'Walk-in';
        service = entry['walk_ins']?['services']?['service_name'] ?? '';
      } else {
        final profile = entry['appointments']?['customer_profile'];
        name = profile != null ? profile['full_name'] ?? 'Appointment' : 'Appointment';
        service = entry['appointments']?['services']?['service_name'] ?? '';
      }
    }

    return Container(
      padding: const EdgeInsets.all(16),
      height: 140,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(color: color.withOpacity(0.3), blurRadius: 12, offset: const Offset(0, 6)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(LucideIcons.user, size: 14, color: Colors.white.withOpacity(0.8)),
              const SizedBox(width: 6),
              Text(title, style: TextStyle(color: Colors.white.withOpacity(0.8), fontSize: 11, fontWeight: FontWeight.bold)),
            ],
          ),
          const Spacer(),
          if (entry == null)
            Text(emptyMsg, style: TextStyle(color: Colors.white.withOpacity(0.6), fontSize: 13, fontStyle: FontStyle.italic))
          else ...[
            Text(
              name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 4),
            Text(
              service.toUpperCase(),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(color: Colors.white.withOpacity(0.9), fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: 0.5),
            ),
          ],
          const Spacer(),
          if (entry != null)
            Align(
              alignment: Alignment.bottomRight,
              child: GestureDetector(
                onTap: () => _advanceStatus(entry),
                child: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withOpacity(0.1),
                        blurRadius: 4,
                        offset: const Offset(0, 2),
                      ),
                    ],
                  ),
                  child: Icon(
                    _statusIcon(_nextStatus(entry['queue_status'] ?? 'waiting')),
                    color: color,
                    size: 18,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildEmptyState() {
    return Container(
      padding: const EdgeInsets.all(48),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: const Color(0xFFF1F5F9)),
      ),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(color: const Color(0xFFF8FAFC), shape: BoxShape.circle),
            child: const Icon(LucideIcons.users, size: 40, color: Color(0xFFCBD5E1)),
          ),
          const SizedBox(height: 20),
          const Text('No customers in line', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF475569))),
          const SizedBox(height: 8),
          const Text(
            'New walk-ins or checked-in appointments will appear here.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
          ),
        ],
      ),
    );
  }

  Widget _buildQueueCard(
    Map<String, dynamic> entry, {
    required int listIndex,
    required int listLength,
  }) {
    final status = entry['queue_status'] ?? 'waiting';
    final color = _statusColor(status);
    final position = entry['queue_position'] ?? '?';
    final isWalkin = entry['entry_type'] == 'walkin';
    final appt = (!isWalkin && entry['appointments'] is Map)
        ? entry['appointments'] as Map<String, dynamic>
        : null;
    final lateReport = _getLateReport(appt);
    final arrival = _getArrivalStatus(appt);
    final canReorder = ['waiting', 'called', 'in_service', 'drying'].contains(status);
    final canMoveUp = canReorder && listIndex > 0;
    final canMoveDown = canReorder && listIndex < listLength - 1;

    String name = 'Unknown';
    String phone = 'No Contact';
    String serviceInfo = '';
    String vehicleInfo = '';
    
    if (isWalkin && entry['walk_ins'] != null) {
      name = entry['walk_ins']['customer_name'] ?? 'Walk-in';
      phone = entry['walk_ins']['customer_contact'] ?? 'No Contact';
      final svc = entry['walk_ins']['services'];
      if (svc != null) serviceInfo = '${svc['service_name']}';
      final plate = entry['walk_ins']['plate_number'] ?? 'No Plate';
      final type = entry['walk_ins']['vehicle_type'];
      final model = entry['walk_ins']['vehicle_model'];
      final color = entry['walk_ins']['vehicle_color'];
      final descList = [
        if (color != null && color.toString().trim().isNotEmpty) color.toString().trim(),
        if (model != null && model.toString().trim().isNotEmpty)
          model.toString().trim()
        else if (type != null && type.toString().trim().isNotEmpty)
          type.toString().trim(),
      ];
      final desc = descList.join(' ');
      vehicleInfo = 'Walk-in • $plate${desc.isNotEmpty ? ' ($desc)' : ''}';
    } else if (!isWalkin && entry['appointments'] != null) {
      final cp = entry['appointments']['customer_profile'];
      final Map? profile = (cp is List && cp.isNotEmpty && cp[0] is Map)
          ? cp[0] as Map
          : (cp is Map ? cp : null);
      name = profile != null ? profile['full_name'] ?? 'Appointment' : 'Appointment';
      final rawContact = profile?['contact_number']?.toString().trim();
      phone = (rawContact != null && rawContact.isNotEmpty)
          ? nationalFromStored(rawContact)
          : 'No Contact';
      final svc = entry['appointments']['services'];
      if (entry['appointments']['services_list'] is List && (entry['appointments']['services_list'] as List).isNotEmpty) {
        final list = entry['appointments']['services_list'] as List;
        final names = list.map((s) => s['service_name']?.toString() ?? 'Service').toList();
        serviceInfo = names.length == 1 ? names[0] : '${names[0]} (+${names.length - 1} more)';
      } else if (svc != null) {
        serviceInfo = '${svc['service_name']}';
      }
      final plate = entry['appointments']['plate_number'] ?? 'No Plate';
      final model = entry['appointments']['vehicle_model'];
      final type = entry['appointments']['vehicle_type'];
      final color = entry['appointments']['vehicle_color'];
      final sz = entry['appointments']['vehicle_size'];
      final descList = [
        if (color != null && color.toString().trim().isNotEmpty) color.toString().trim(),
        if (model != null && model.toString().trim().isNotEmpty)
          model.toString().trim()
        else if (type != null && type.toString().trim().isNotEmpty)
          type.toString().trim(),
      ];
      final desc = descList.join(' ');
      final vIdx = entry['appointments']['vehicle_index'];
      final totalV = entry['appointments']['total_vehicles'];
      final vBadge = (vIdx != null && totalV != null && totalV > 1) ? 'Vehicle $vIdx/$totalV · ' : '';
      vehicleInfo = 'Appointment • $vBadge$plate${desc.isNotEmpty ? ' ($desc)' : ''}${sz != null ? ' · $sz' : ''}';
    }

    final bayLabel = _bayLabelFromEntry(entry);

    return Container(
      margin: const EdgeInsets.only(bottom: 20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(24),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.04),
            blurRadius: 20,
            offset: const Offset(0, 8),
          ),
        ],
        border: Border.all(color: const Color(0xFFF1F5F9)),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(24),
        child: IntrinsicHeight(
          child: Row(
            children: [
              // 1. Vertical Status Indicator
              Container(
                width: 8,
                decoration: BoxDecoration(
                  color: color,
                  borderRadius: const BorderRadius.only(
                    topLeft: Radius.circular(24),
                    bottomLeft: Radius.circular(24),
                  ),
                ),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Header: Badge + Name
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          // 3. Position Badge (Ticket Style)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                            decoration: BoxDecoration(
                              color: color.withOpacity(0.12),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: color.withOpacity(0.2)),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(LucideIcons.ticket, size: 12, color: color),
                                const SizedBox(width: 4),
                                Text(
                                  'POS #$position',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w800,
                                    color: color,
                                    fontSize: 11,
                                    letterSpacing: 0.5,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Text(
                              name,
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 18,
                                color: Color(0xFF1E293B),
                                letterSpacing: -0.5,
                              ),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (canReorder) ...[
                            IconButton(
                              visualDensity: VisualDensity.compact,
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                              onPressed: canMoveUp ? () => _reorderEntry(entry, -1) : null,
                              icon: Icon(
                                LucideIcons.chevronUp,
                                size: 18,
                                color: canMoveUp ? const Color(0xFF64748B) : const Color(0xFFCBD5E1),
                              ),
                            ),
                            IconButton(
                              visualDensity: VisualDensity.compact,
                              padding: EdgeInsets.zero,
                              constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                              onPressed: canMoveDown ? () => _reorderEntry(entry, 1) : null,
                              icon: Icon(
                                LucideIcons.chevronDown,
                                size: 18,
                                color: canMoveDown ? const Color(0xFF64748B) : const Color(0xFFCBD5E1),
                              ),
                            ),
                          ],
                          const SizedBox(width: 8),
                          OutlinedButton.icon(
                            onPressed: () => _showCustomerDetailsSheet(entry),
                            icon: const Icon(LucideIcons.info, size: 14, color: Color(0xFF0D9488)),
                            label: const Text(
                              'Details',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: Color(0xFF0D9488),
                                letterSpacing: 0.3,
                              ),
                            ),
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                              minimumSize: Size.zero,
                              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                              side: const BorderSide(color: Color(0xFF99F6E4), width: 1.2),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                              backgroundColor: const Color(0xFFF0FDFA),
                            ),
                          ),
                        ],
                      ),
                      if (bayLabel != null) ...[
                        const SizedBox(height: 10),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                          decoration: BoxDecoration(
                            color: const Color(0xFFEFF6FF),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: const Color(0xFFBFDBFE)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(LucideIcons.layoutGrid, size: 12, color: Color(0xFF2563EB)),
                              const SizedBox(width: 6),
                              Text(
                                bayLabel,
                                style: const TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w800,
                                  color: Color(0xFF1D4ED8),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                      const SizedBox(height: 16),
                      
                      // 2. Row Info with Icons
                      Column(
                        children: [
                          _buildInfoRow(LucideIcons.phone, phone, const Color(0xFF64748B)),
                          const SizedBox(height: 8),
                          _buildInfoRow(LucideIcons.car, vehicleInfo, const Color(0xFF64748B)),
                          const SizedBox(height: 8),
                          _buildInfoRow(LucideIcons.settings, serviceInfo, color, isBold: true),
                        ],
                      ),

                      if (arrival == 'running_late' || lateReport != null) ...[
                        const SizedBox(height: 12),
                        Container(
                          width: double.infinity,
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
                                  const Icon(LucideIcons.alertTriangle, size: 14, color: Color(0xFFD97706)),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      'Customer Running Late: ${lateReport?['reason'] ?? 'Delay'}',
                                      style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF92400E)),
                                    ),
                                  ),
                                ],
                              ),
                              if (lateReport?['comments'] != null && lateReport!['comments'].toString().trim().isNotEmpty) ...[
                                const SizedBox(height: 4),
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Padding(
                                      padding: EdgeInsets.only(top: 2),
                                      child: Icon(LucideIcons.messageSquare, size: 12, color: Color(0xFF78350F)),
                                    ),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        'Comments: "${lateReport['comments'].toString().trim()}"',
                                        style: const TextStyle(fontSize: 11.5, fontStyle: FontStyle.italic, fontWeight: FontWeight.w600, color: Color(0xFF78350F)),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                              if (lateReport?['person_contacted'] != null && lateReport!['person_contacted'].toString().trim().isNotEmpty) ...[
                                const SizedBox(height: 4),
                                Text(
                                  'Person Contacted: ${lateReport['person_contacted']}',
                                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF92400E)),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ],
                      
                      // On Site / In Service / Drying: assign or reassign up to 5 staff from shop records
                      if (status == 'called' || status == 'in_service' || status == 'drying') ...[
                        const SizedBox(height: 16),
                        SizedBox(
                          width: double.infinity,
                          child: OutlinedButton.icon(
                            onPressed: () => _openAssignStaffForEntry(entry),
                            icon: const Icon(LucideIcons.users, size: 18, color: Color(0xFF0D9488)),
                            label: Text(
                              (entry['assigned_staff'] is List && (entry['assigned_staff'] as List).isNotEmpty)
                                  ? 'MANAGE / REASSIGN STAFF'
                                  : 'ASSIGN STAFF',
                              style: const TextStyle(
                                fontWeight: FontWeight.w900,
                                letterSpacing: 0.6,
                                color: Color(0xFF0D9488),
                              ),
                            ),
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 14),
                              side: const BorderSide(color: Color(0xFF0D9488), width: 1.5),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                            ),
                          ),
                        ),
                        if (entry['assigned_staff'] is List && (entry['assigned_staff'] as List).isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Align(
                            alignment: Alignment.centerLeft,
                            child: Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                for (final m in (entry['assigned_staff'] as List))
                                  Chip(
                                    avatar: const CircleAvatar(
                                      backgroundColor: Color(0xFF0D9488),
                                      radius: 12,
                                      child: Icon(LucideIcons.user, size: 14, color: Colors.white),
                                    ),
                                    label: Text(
                                      ((m as Map)['full_name'] ?? 'Staff').toString(),
                                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12),
                                    ),
                                    backgroundColor: const Color(0xFFF0FDFA),
                                    side: const BorderSide(color: Color(0xFF99F6E4)),
                                  ),
                              ],
                            ),
                          ),
                        ],
                      ],

                      // Live Service Timing & Countdown Tracker (ticks live every second)
                      if (status == 'in_service' || status == 'drying') ...[
                        const SizedBox(height: 14),
                        _buildLiveServiceTrackingCard(entry),
                      ],

                      // Show assigned worker if in_service (primary + optional team)
                      if (status == 'in_service' && entry['employees'] != null) ...[
                        const SizedBox(height: 16),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF8FAFC),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: const Color(0xFFE2E8F0)),
                          ),
                          child: Row(
                            children: [
                              Container(
                                padding: const EdgeInsets.all(4),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF0D9488).withOpacity(0.1),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(LucideIcons.user, size: 14, color: Color(0xFF0D9488)),
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  'ASSIGNED TO: ${entry['employees']['full_name'].toUpperCase()}',
                                  style: const TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF0D9488),
                                    letterSpacing: 0.5,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                      
                      // ── Track Live Location ──────────────────────────────────
                      // Available for booked customers (not walk-ins) up until
                      // they start service. Opens the live shop+customer map
                      // (CustomerLocationMapScreen) which subscribes to the
                      // customer's broadcast channel for real-time updates.
                      if (!isWalkin &&
                          (status == 'waiting' ||
                              status == 'called' ||
                              status == 'in_service' ||
                              status == 'drying')) ...[
                        const SizedBox(height: 12),
                        SizedBox(
                          width: double.infinity,
                          child: OutlinedButton.icon(
                            onPressed: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (context) => CustomerLocationMapScreen(
                                    queueId: entry['queue_id'].toString(),
                                    customerName: name,
                                  ),
                                ),
                              );
                            },
                            icon: const Icon(LucideIcons.locate, size: 16, color: Color(0xFF3B82F6)),
                            label: const Text(
                              'TRACK LIVE LOCATION',
                              style: TextStyle(
                                fontWeight: FontWeight.w900,
                                letterSpacing: 0.6,
                                fontSize: 12,
                                color: Color(0xFF3B82F6),
                              ),
                            ),
                            style: OutlinedButton.styleFrom(
                              padding: const EdgeInsets.symmetric(vertical: 12),
                              side: const BorderSide(color: Color(0xFF3B82F6), width: 1.5),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                            ),
                          ),
                        ),
                      ],

                      const SizedBox(height: 16),
                      
                      Row(
                        children: [
                          // 1. Compact Status Dropdown Menu (Direct popover, no bottom sheet)
                          Expanded(
                            child: Theme(
                              data: Theme.of(context).copyWith(
                                hoverColor: const Color(0xFFF1F5F9),
                                splashColor: const Color(0xFFE2E8F0),
                              ),
                              child: PopupMenuButton<String>(
                                tooltip: 'Update Status',
                                position: PopupMenuPosition.under,
                                offset: const Offset(0, 8),
                                elevation: 8,
                                shadowColor: Colors.black.withOpacity(0.2),
                                color: Colors.white,
                                surfaceTintColor: Colors.white,
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(16),
                                  side: const BorderSide(color: Color(0xFFE2E8F0)),
                                ),
                                onSelected: (val) {
                                  if (val == 'remove') {
                                    _removeEntry(entry['queue_id']);
                                  } else {
                                    _updateStatus(entry, val);
                                  }
                                },
                                itemBuilder: (context) => _buildStatusDropdownItems(status),
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                                  decoration: BoxDecoration(
                                    color: color.withOpacity(0.08),
                                    borderRadius: BorderRadius.circular(14),
                                    border: Border.all(color: color.withOpacity(0.35), width: 1.2),
                                  ),
                                  child: Row(
                                    mainAxisSize: MainAxisSize.min,
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      Icon(_statusIcon(status == 'drying' ? 'in_service' : status), color: color, size: 16),
                                      const SizedBox(width: 8),
                                      Flexible(
                                        child: Text(
                                          'Update Status',
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: TextStyle(
                                            color: color,
                                            fontWeight: FontWeight.w800,
                                            fontSize: 13,
                                            letterSpacing: 0.2,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      Icon(LucideIcons.chevronDown, color: color, size: 14),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),

                          const SizedBox(width: 10),

                          // 2. 3-Dots More Options Button (Guaranteed 44x44px touch target on Mobile, Tablet & Desktop)
                          SizedBox(
                            width: 44,
                            height: 44,
                            child: Material(
                              color: const Color(0xFFF8FAFC),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14),
                                side: const BorderSide(color: Color(0xFFE2E8F0)),
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: InkWell(
                                onTap: () => _showMoreOptionsSheet(
                                  entry: entry,
                                  name: name,
                                  phone: phone,
                                  status: status,
                                  isWalkin: isWalkin,
                                  canReorder: canReorder,
                                  canMoveUp: canMoveUp,
                                  canMoveDown: canMoveDown,
                                ),
                                child: const Center(
                                  child: Icon(
                                    LucideIcons.moreVertical,
                                    color: Color(0xFF64748B),
                                    size: 20,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              
              // Status Badge (Vertical)
              Container(
                width: 44,
                decoration: BoxDecoration(color: color.withOpacity(0.05)),
                child: RotatedBox(
                  quarterTurns: 1,
                  child: Center(
                    child: Text(
                      status.replaceAll('_', ' ').toUpperCase(),
                      style: TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w900,
                        color: color.withOpacity(0.6),
                        letterSpacing: 2,
                      ),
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

  Widget _buildLiveServiceTrackingCard(Map<String, dynamic> entry) {
    final status = entry['queue_status']?.toString() ?? 'in_service';
    final estDuration = (entry['estimated_duration_minutes'] as num?)?.toInt() ?? 30;
    final startedAtStr = entry['service_started_at']?.toString() ?? entry['joined_at']?.toString();

    DateTime? startedAt;
    DateTime? estFinish;
    int remainingSeconds = estDuration * 60;
    bool isOverdue = false;
    String startedTimeFmt = '—';
    String estFinishFmt = '—';

    if (startedAtStr != null) {
      try {
        startedAt = DateTime.parse(startedAtStr).toLocal();
        estFinish = startedAt.add(Duration(minutes: estDuration));
        final now = DateTime.now();
        remainingSeconds = estFinish.difference(now).inSeconds;
        isOverdue = remainingSeconds <= 0;

        final startHour = startedAt.hour > 12 ? startedAt.hour - 12 : (startedAt.hour == 0 ? 12 : startedAt.hour);
        final startAmPm = startedAt.hour >= 12 ? 'PM' : 'AM';
        startedTimeFmt = '$startHour:${startedAt.minute.toString().padLeft(2, '0')} $startAmPm';

        final finishHour = estFinish.hour > 12 ? estFinish.hour - 12 : (estFinish.hour == 0 ? 12 : estFinish.hour);
        final finishAmPm = estFinish.hour >= 12 ? 'PM' : 'AM';
        estFinishFmt = '$finishHour:${estFinish.minute.toString().padLeft(2, '0')} $finishAmPm';
      } catch (_) {}
    }

    final countdownMins = isOverdue ? (remainingSeconds.abs() ~/ 60) : (remainingSeconds ~/ 60);
    final countdownSecs = isOverdue ? (remainingSeconds.abs() % 60) : (remainingSeconds % 60);
    final countdownStr = isOverdue
        ? '⚠️ OVERDUE by ${countdownMins}m ${countdownSecs.toString().padLeft(2, '0')}s — Estimated time reached'
        : '⏱️ ${countdownMins}m ${countdownSecs.toString().padLeft(2, '0')}s remaining';

    final themeColor = status == 'drying' ? const Color(0xFF0EA5E9) : const Color(0xFF8B5CF6);

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isOverdue ? const Color(0xFFFEF2F2) : (status == 'drying' ? const Color(0xFFF0F9FF) : const Color(0xFFF5F3FF)),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: isOverdue ? const Color(0xFFF87171) : themeColor.withOpacity(0.3),
          width: 1.5,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                isOverdue ? LucideIcons.alertTriangle : LucideIcons.timer,
                size: 16,
                color: isOverdue ? const Color(0xFFDC2626) : themeColor,
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  isOverdue ? 'SERVICE OVERDUE' : (status == 'drying' ? 'DRYING & DETAILING' : 'SERVICE IN PROGRESS'),
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 0.6,
                    color: isOverdue ? const Color(0xFF991B1B) : themeColor,
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: isOverdue ? const Color(0xFFEF4444) : themeColor,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  isOverdue ? 'OVERDUE' : '$estDuration MIN EST',
                  style: const TextStyle(
                    color: Colors.white,
                    fontWeight: FontWeight.w900,
                    fontSize: 9,
                    letterSpacing: 0.4,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Started At', style: TextStyle(fontSize: 10, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(startedTimeFmt, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF1E293B)))),
                  ],
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    const Text('Est. Duration', style: TextStyle(fontSize: 10, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    FittedBox(fit: BoxFit.scaleDown, child: Text('$estDuration mins', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: Color(0xFF1E293B)))),
                  ],
                ),
              ),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    const Text('Est. Finish', style: TextStyle(fontSize: 10, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
                    const SizedBox(height: 2),
                    FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerRight, child: Text(estFinishFmt, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w800, color: isOverdue ? const Color(0xFFDC2626) : const Color(0xFF1E293B)))),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 12),
            decoration: BoxDecoration(
              color: isOverdue ? const Color(0xFFFEE2E2) : Colors.white,
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: isOverdue ? const Color(0xFFFCA5A5) : themeColor.withOpacity(0.2),
              ),
            ),
            child: Text(
              countdownStr,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w900,
                color: isOverdue ? const Color(0xFFB91C1C) : themeColor,
                letterSpacing: 0.3,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildInfoRow(IconData icon, String text, Color color, {bool isBold = false}) {
    return Row(
      children: [
        Icon(icon, size: 14, color: color.withOpacity(0.7)),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            text,
            style: TextStyle(
              fontSize: 13,
              color: isBold ? color : const Color(0xFF475569),
              fontWeight: isBold ? FontWeight.w700 : FontWeight.w500,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }

  Widget _buildDistanceBadge(Map<String, dynamic> profile) {
    if (profile['latitude'] == null || profile['longitude'] == null) return const SizedBox.shrink();
    
    return Container(
      margin: const EdgeInsets.only(left: 8),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: const Color(0xFF3B82F6).withOpacity(0.1),
        borderRadius: BorderRadius.circular(4),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(LucideIcons.navigation, size: 8, color: Color(0xFF3B82F6)),
          const SizedBox(width: 4),
          const Text('Approaching', style: TextStyle(color: Color(0xFF3B82F6), fontSize: 8, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }

  /// Read-only Service Complete summary.
  ///
  /// Redemption is decided by the customer on the booking form and stored on
  /// `appointments.points_to_redeem`. The owner cannot edit that value here —
  /// this dialog just shows the locked breakdown so they know what to collect,
  /// then asks them to confirm. The backend reads the same value at the
  /// `served` transition regardless of what the client sends.
  Future<Map<String, dynamic>?> _showCompletionSummaryDialog(Map<String, dynamic> entry) async {
    final appt = entry['appointments'];
    final walkin = entry['walk_ins'];
    final service = appt?['services'] ?? walkin?['services'];

    final multiPrice = appt?['multi_service_total_price'] ?? walkin?['multi_service_total_price'];
    final price = (multiPrice is num && multiPrice > 0)
        ? multiPrice.toDouble()
        : (double.tryParse(service?['price']?.toString() ?? '0.0') ?? 0.0);
    final customerName = appt?['customer_profile']?['full_name'] ?? walkin?['customer_name'] ?? 'Walk-in';

    final servicesList = appt?['services_list'] ?? walkin?['services_list'];
    final bool hasMultipleServices = servicesList is List && servicesList.length > 1;
    final serviceName = hasMultipleServices
        ? servicesList.map((s) => s['service_name']?.toString() ?? '').where((s) => s.isNotEmpty).join(', ')
        : (service?['service_name'] ?? 'Unknown');

    final lockedPtsRaw = appt?['points_to_redeem'];
    int lockedPts = 0;
    if (lockedPtsRaw is num) {
      lockedPts = lockedPtsRaw.toInt();
    } else if (lockedPtsRaw is String) {
      lockedPts = int.tryParse(lockedPtsRaw) ?? 0;
    }
    // Mirror the backend cap so the displayed math matches what will be deducted.
    if (lockedPts < 0) lockedPts = 0;
    if (lockedPts > 100) lockedPts = 100;

    final double discountPercent = lockedPts / 10.0;
    final double discountAmount = price * (discountPercent / 100.0);
    final double finalPrice = price - discountAmount;
    final bool isWalkin = appt == null;

    return showDialog<Map<String, dynamic>>(
      context: context,
      builder: (context) {
        return AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          backgroundColor: Colors.white,
          surfaceTintColor: Colors.white,
          title: const Text('Service Summary',
            style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _summaryRow('Customer', customerName),
                _summaryRow('Service', serviceName),
                if (hasMultipleServices) ...[
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Column(
                      children: [
                        for (final s in servicesList)
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 2),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Text(
                                    '• ${s['service_name'] ?? 'Service'}',
                                    style: const TextStyle(fontSize: 12, color: Color(0xFF475569)),
                                  ),
                                ),
                                Text(
                                  '₱${((s['price'] as num?) ?? 0).toStringAsFixed(2)}',
                                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 6),
                ],
                _summaryRow(hasMultipleServices ? 'Total Price' : 'Base Price', '₱${price.toStringAsFixed(2)}'),
                const Divider(height: 32),

                if (lockedPts > 0) ...[
                  const Text('LOYALTY REDEMPTION (CUSTOMER-LOCKED)',
                    style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFF0D9488), letterSpacing: 0.5)),
                  const SizedBox(height: 8),
                  _summaryRow('Points Redeemed', '$lockedPts pts'),
                  _summaryRow(
                    'Loyalty Discount (${discountPercent.toStringAsFixed(0)}%)',
                    '-₱${discountAmount.toStringAsFixed(2)}',
                    color: Colors.teal.shade700,
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'The customer chose this on the booking form.',
                    style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8), fontStyle: FontStyle.italic),
                  ),
                  const Divider(height: 32),
                ] else if (!isWalkin) ...[
                  const Text(
                    'Customer chose not to redeem points for this booking.',
                    style: TextStyle(fontSize: 11, color: Color(0xFF64748B), fontStyle: FontStyle.italic),
                  ),
                  const Divider(height: 32),
                ],

                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF1F5F9),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    children: [
                      const Expanded(
                        child: Text(
                          'Total to Collect',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF1E293B)),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Flexible(
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: Alignment.centerRight,
                          child: Text(
                            '₱${finalPrice.toStringAsFixed(2)}',
                            maxLines: 1,
                            textAlign: TextAlign.right,
                            style: const TextStyle(
                              fontWeight: FontWeight.w900,
                              fontSize: 20,
                              color: Color(0xFF0D9488),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          actionsAlignment: MainAxisAlignment.center,
          actionsPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          actions: [
            SizedBox(
              width: double.infinity,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      elevation: 0,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      padding: const EdgeInsets.symmetric(vertical: 14),
                    ),
                    onPressed: () => Navigator.pop(context, {'confirmed': true}),
                    child: const Text(
                      'Service Complete',
                      style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
                    ),
                  ),
                  TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text(
                      'Cancel',
                      style: TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.bold),
                    ),
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _summaryRow(String label, String value, {Color? color}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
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
                style: TextStyle(fontWeight: FontWeight.w500, fontSize: 13, color: color),
              ),
            ),
          ),
        ],
      ),
    );
  }

  List<PopupMenuEntry<String>> _buildStatusDropdownItems(String status) {
    final items = <PopupMenuEntry<String>>[];

    PopupMenuItem<String> createItem({
      required String value,
      required IconData icon,
      required String label,
      required Color color,
      bool isDestructive = false,
    }) {
      return PopupMenuItem<String>(
        value: value,
        height: 44,
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(6),
              decoration: BoxDecoration(
                color: color.withOpacity(0.12),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Icon(icon, size: 16, color: color),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                label,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: isDestructive ? Colors.red : const Color(0xFF1E293B),
                ),
              ),
            ),
            const SizedBox(width: 6),
            Icon(
              LucideIcons.chevronRight,
              size: 14,
              color: isDestructive ? const Color(0xFFFCA5A5) : const Color(0xFF94A3B8),
            ),
          ],
        ),
      );
    }

    if (status == 'waiting') {
      items.add(createItem(
        value: 'called',
        icon: LucideIcons.mapPin,
        label: 'Mark On Site',
        color: const Color(0xFF3B82F6),
      ));
      items.add(createItem(
        value: 'in_service',
        icon: LucideIcons.wrench,
        label: 'Start Service (In Service)',
        color: const Color(0xFF8B5CF6),
      ));
    } else if (status == 'called') {
      items.add(createItem(
        value: 'in_service',
        icon: LucideIcons.wrench,
        label: 'Start Service (In Service)',
        color: const Color(0xFF8B5CF6),
      ));
      items.add(createItem(
        value: 'waiting',
        icon: LucideIcons.clock,
        label: 'Back to Waiting',
        color: const Color(0xFFF59E0B),
      ));
    } else if (status == 'in_service' || status == 'drying') {
      items.add(createItem(
        value: 'served',
        icon: LucideIcons.checkCircle,
        label: 'Complete Service',
        color: const Color(0xFF10B981),
      ));
      if (status == 'drying') {
        items.add(createItem(
          value: 'in_service',
          icon: LucideIcons.droplets,
          label: 'Back to In Service',
          color: const Color(0xFF3B82F6),
        ));
      } else {
        items.add(createItem(
          value: 'called',
          icon: LucideIcons.mapPin,
          label: 'Back to On Site',
          color: const Color(0xFF3B82F6),
        ));
      }
    }

    items.add(const PopupMenuDivider(height: 8));
    items.add(createItem(
      value: 'remove',
      icon: LucideIcons.trash2,
      label: 'Remove from Queue',
      color: Colors.red,
      isDestructive: true,
    ));

    return items;
  }

  void _showMoreOptionsSheet({
    required Map<String, dynamic> entry,
    required String name,
    required String phone,
    required String status,
    required bool isWalkin,
    required bool canReorder,
    required bool canMoveUp,
    required bool canMoveDown,
  }) {
    final canTrack = !isWalkin &&
        (status == 'waiting' ||
            status == 'called' ||
            status == 'in_service' ||
            status == 'drying');
    final assignedStaffList = entry['assigned_staff'];
    final hasStaff = assignedStaffList is List && assignedStaffList.isNotEmpty;

    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (ctx) {
        return Container(
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
          child: SafeArea(
            top: false,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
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
                Text(
                  name.isNotEmpty && name != 'Unknown' ? name : 'Queue Options',
                  style: const TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF0F172A),
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 16),
                _sheetActionTile(
                  icon: LucideIcons.fileText,
                  label: 'View Details',
                  color: const Color(0xFF475569),
                  onTap: () {
                    Navigator.pop(ctx);
                    _showCustomerDetailsSheet(entry);
                  },
                ),
                _sheetActionTile(
                  icon: LucideIcons.users,
                  label: hasStaff ? 'Manage Staff' : 'Assign Staff',
                  color: const Color(0xFF0D9488),
                  onTap: () {
                    Navigator.pop(ctx);
                    _openAssignStaffForEntry(entry);
                  },
                ),
                if (canTrack)
                  _sheetActionTile(
                    icon: LucideIcons.locate,
                    label: 'Track Live Location',
                    color: const Color(0xFF3B82F6),
                    onTap: () {
                      Navigator.pop(ctx);
                      Navigator.push(
                        context,
                        MaterialPageRoute(
                          builder: (context) => CustomerLocationMapScreen(
                            queueId: entry['queue_id'].toString(),
                            customerName: name,
                          ),
                        ),
                      );
                    },
                  ),
                if (canReorder && canMoveUp)
                  _sheetActionTile(
                    icon: LucideIcons.arrowUp,
                    label: 'Move Up in Line',
                    color: const Color(0xFF475569),
                    onTap: () {
                      Navigator.pop(ctx);
                      _reorderEntry(entry, -1);
                    },
                  ),
                if (canReorder && canMoveDown)
                  _sheetActionTile(
                    icon: LucideIcons.arrowDown,
                    label: 'Move Down in Line',
                    color: const Color(0xFF475569),
                    onTap: () {
                      Navigator.pop(ctx);
                      _reorderEntry(entry, 1);
                    },
                  ),
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Divider(height: 1, color: Color(0xFFF1F5F9)),
                ),
                _sheetActionTile(
                  icon: LucideIcons.trash2,
                  label: 'Remove from Queue',
                  color: Colors.red,
                  onTap: () {
                    Navigator.pop(ctx);
                    _removeEntry(entry['queue_id']);
                  },
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _sheetActionTile({
    required IconData icon,
    required String label,
    required Color color,
    required VoidCallback onTap,
  }) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: color.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 20, color: color),
              ),
              const SizedBox(width: 16),
              Expanded(
                child: Text(
                  label,
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: color == Colors.red ? Colors.red : const Color(0xFF1E293B),
                  ),
                ),
              ),
              const Icon(LucideIcons.chevronRight, size: 16, color: Color(0xFF94A3B8)),
            ],
          ),
        ),
      ),
    );
  }

  // Helper: extract late report from appointment map or fallback notes string
  Map<String, dynamic>? _getLateReport(Map<String, dynamic>? appt) {
    if (appt == null) return null;
    if (appt['late_report'] is Map) return Map<String, dynamic>.from(appt['late_report']);
    final notes = appt['notes']?.toString() ?? '';
    final m = RegExp(r'\[LateReport:\s*(\{.*?\})\]').firstMatch(notes);
    if (m != null) {
      try {
        final parsed = jsonDecode(m.group(1)!);
        if (parsed is Map) return Map<String, dynamic>.from(parsed);
      } catch (_) {}
    }
    return null;
  }

  // Helper: extract arrival status with fallback to notes
  String _getArrivalStatus(Map<String, dynamic>? appt) {
    if (appt == null) return 'pending';
    if (appt['arrival_status'] != null) return appt['arrival_status'].toString().toLowerCase();
    final notes = appt['notes']?.toString() ?? '';
    final m = RegExp(r'\[ArrivalStatus:\s*(pending|on_the_way|running_late|arrived)\]', caseSensitive: false).firstMatch(notes);
    if (m != null) return m.group(1)!.toLowerCase();
    if (_getLateReport(appt) != null) return 'running_late';
    return 'pending';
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

  // ══════════════════════════════════════════════════════════════════════
  //  Customer Details Sheet
  //
  //  Opens a scrollable bottom sheet that shows everything the owner needs
  //  about a queue entry at a glance:
  //    • Customer profile (name, contact, vehicle)
  //    • Booking metadata (position, scheduled time, source)
  //    • Service (name, base price, estimated duration)
  //    • Loyalty (current balance + customer-locked redemption)
  //    • Payment (method, projected total to collect, points to be granted)
  //    • Queue status with a colored badge
  // ══════════════════════════════════════════════════════════════════════
  Future<void> _showCustomerDetailsSheet(Map<String, dynamic> entry) async {
    final isWalkin = entry['entry_type'] == 'walkin';
    final appt = entry['appointments'] as Map<String, dynamic>?;
    final lateReport = _getLateReport(appt);
    final arrival = _getArrivalStatus(appt);
    final walkin = entry['walk_ins'] as Map<String, dynamic>?;
    final service = (appt?['services'] ?? walkin?['services']) as Map<String, dynamic>?;
    final customerId = appt?['customer_id'] as String?;
    final cp = appt?['customer_profile'];
    final cpMap = (cp is List && cp.isNotEmpty && cp[0] is Map)
        ? cp[0] as Map
        : (cp is Map ? cp : null);
    final customerName = cpMap?['full_name']
        ?? walkin?['customer_name']
        ?? 'Unknown';
    final phone = cpMap?['contact_number']
        ?? walkin?['customer_contact']
        ?? 'No contact';
    final plate = appt?['plate_number'] ?? walkin?['plate_number'] ?? 'No plate';
    final vehicleType = appt?['vehicle_type'] ?? walkin?['vehicle_type'] ?? '—';
    final vehicleModel = appt?['vehicle_model'] ?? walkin?['vehicle_model'];
    final vehicleColor = appt?['vehicle_color'] ?? walkin?['vehicle_color'];
    final scheduled = appt?['scheduled_datetime'];
    final status = (entry['queue_status'] ?? 'waiting').toString();
    final position = entry['queue_position']?.toString() ?? '?';

    final multiPrice = appt?['multi_service_total_price'];
    final price = multiPrice != null
        ? (multiPrice as num).toDouble()
        : (double.tryParse(service?['price']?.toString() ?? '0') ?? 0.0);
    final duration = service?['estimated_duration_minutes'] ?? 60;
    // Mirror backend behavior: services.reward_points defaults to 1, and the
    // served handler also coerces 0/null to 1 (services schema default). So
    // an unset value still grants the customer 1 pt at completion.
    final sheetServicesList = appt?['services_list'] ?? walkin?['services_list'];
    int rewardPoints = 0;
    if (sheetServicesList is List && sheetServicesList.isNotEmpty) {
      for (final s in sheetServicesList) {
        final pts = s['reward_points'];
        rewardPoints += (pts is num ? pts.toInt() : (int.tryParse(pts?.toString() ?? '1') ?? 1));
      }
    } else {
      final rawReward = service?['reward_points'];
      if (rawReward is num && rawReward > 0) {
        rewardPoints = rawReward.toInt();
      } else if (rawReward is String) {
        final parsed = int.tryParse(rawReward);
        rewardPoints = (parsed != null && parsed > 0) ? parsed : 1;
      } else {
        rewardPoints = 1;
      }
    }

    int lockedPts = 0;
    final raw = appt?['points_to_redeem'];
    if (raw is num) lockedPts = raw.toInt();
    if (raw is String) lockedPts = int.tryParse(raw) ?? 0;
    if (lockedPts < 0) lockedPts = 0;
    if (lockedPts > 100) lockedPts = 100;
    final discountPercent = lockedPts / 10.0;
    final discountAmount = price * (discountPercent / 100.0);
    final totalToCollect = price - discountAmount;

    final paymentMethodRaw = (appt?['payment_method'] ?? 'cash').toString();
    final pointsSpent = (appt?['points_spent'] as num?)?.toInt() ?? 0;
    final paidWithPoints = paymentMethodRaw == 'points' && pointsSpent > 0;

    // Show the sheet immediately, then refresh balance asynchronously.
    int? currentBalance;
    bool fetchingBalance = customerId != null;
    String? balanceError;

    Future<void> loadBalance(StateSetter setSheetState) async {
      if (customerId == null) return;
      final res = await _service.getCustomerRewards(customerId);
      if (res['status'] == 'success' && res['data']?['rewards'] != null) {
        final bal = res['data']['rewards']['current_balance'];
        if (bal is num) {
          currentBalance = bal.toInt();
        } else if (bal is String) {
          currentBalance = int.tryParse(bal);
        }
      } else {
        balanceError = res['message']?.toString() ?? 'Could not load balance';
      }
      fetchingBalance = false;
      setSheetState(() {});
    }

    String fmtScheduled() {
      if (scheduled == null) return '—';
      try {
        final dt = DateTime.parse(scheduled.toString()).toLocal();
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        final hr = dt.hour == 0 ? 12 : (dt.hour > 12 ? dt.hour - 12 : dt.hour);
        final mm = dt.minute.toString().padLeft(2, '0');
        final ampm = dt.hour >= 12 ? 'PM' : 'AM';
        return '${months[dt.month - 1]} ${dt.day}, ${dt.year} • $hr:$mm $ampm';
      } catch (_) {
        return scheduled.toString();
      }
    }

    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetCtx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            // Kick off the balance fetch on first build.
            if (fetchingBalance && currentBalance == null && balanceError == null) {
              loadBalance(setSheetState);
            }

            return DraggableScrollableSheet(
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
                    // Drag handle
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

                    // Header — avatar + name + status pill
                    _detailsHeader(
                      name: customerName,
                      isWalkin: isWalkin,
                      status: status,
                      position: position,
                    ),
                    const SizedBox(height: 16),

                    _detailsSection(
                      title: 'CUSTOMER',
                      icon: LucideIcons.user,
                      rows: [
                        _detailKv('Name', customerName),
                        _detailKv('Contact', phone),
                        _detailKv('Source', isWalkin ? 'Walk-in' : 'Appointment'),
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

                    _detailsSection(
                      title: 'VEHICLE',
                      icon: LucideIcons.car,
                      rows: [
                        _detailKv('Plate Number', plate.toString()),
                        if (vehicleColor != null && vehicleColor.toString().trim().isNotEmpty)
                          _detailKv('Car Color', vehicleColor.toString().trim()),
                        _detailKv('Type', vehicleType.toString()),
                        if (vehicleModel != null && vehicleModel.toString().trim().isNotEmpty)
                          _detailKv('Model', vehicleModel.toString().trim()),
                      ],
                    ),

                    if (!isWalkin)
                      _detailsSection(
                        title: 'BOOKING',
                        icon: LucideIcons.calendar,
                        rows: [
                          _detailKv('Scheduled', fmtScheduled()),
                          _detailKv('Queue Position', '#$position'),
                        ],
                      ),

                    _detailsSection(
                      title: 'SERVICE',
                      icon: LucideIcons.settings,
                      rows: [
                        if (appt != null && appt['services_list'] is List && (appt['services_list'] as List).isNotEmpty) ...[
                          for (final s in (appt['services_list'] as List))
                            _detailKv('• ${s['service_name']}', '₱${((s['price'] as num?) ?? 0).toStringAsFixed(0)} (~${s['duration_minutes']}m)'),
                          _detailKv('Total Service Price', '₱${price.toStringAsFixed(2)}'),
                        ] else ...[
                          _detailKv('Service', service?['service_name']?.toString() ?? '—'),
                          _detailKv('Base Price', '₱${price.toStringAsFixed(2)}'),
                          _detailKv('Duration', '$duration min'),
                        ],
                        _detailKv(
                          'Earns on Completion',
                          '+$rewardPoints ${rewardPoints == 1 ? 'pt' : 'pts'}',
                          valueColor: const Color(0xFF0D9488),
                        ),
                      ],
                    ),

                    // Loyalty (only meaningful for appointments — walk-ins
                    // have no customer record and cannot redeem).
                    if (!isWalkin) _loyaltySection(
                      currentBalance: currentBalance,
                      fetching: fetchingBalance,
                      error: balanceError,
                      lockedPts: lockedPts,
                      discountPercent: discountPercent,
                      discountAmount: discountAmount,
                    ),

                    _paymentSection(
                      paidWithPoints: paidWithPoints,
                      pointsSpent: pointsSpent,
                      basePrice: price,
                      discountAmount: discountAmount,
                      totalToCollect: totalToCollect,
                      lockedPts: lockedPts,
                    ),

                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: () => Navigator.pop(ctx),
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
            );
          },
        );
      },
    );
  }

  Widget _detailsHeader({
    required String name,
    required bool isWalkin,
    required String status,
    required String position,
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
                const SizedBox(height: 6),
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: color.withOpacity(0.12),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(LucideIcons.ticket, size: 11, color: color),
                          const SizedBox(width: 4),
                          Text(
                            'POS #$position',
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w900,
                              color: color,
                              letterSpacing: 0.4,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: color,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        _statusLabel(status),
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

  Widget _detailKv(String label, String value, {Color? valueColor, FontWeight? weight}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            flex: 4,
            child: Text(
              label,
              style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
            ),
          ),
          Expanded(
            flex: 6,
            child: Text(
              value,
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 13,
                fontWeight: weight ?? FontWeight.w700,
                color: valueColor ?? const Color(0xFF0F172A),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _loyaltySection({
    required int? currentBalance,
    required bool fetching,
    required String? error,
    required int lockedPts,
    required double discountPercent,
    required double discountAmount,
  }) {
    final balanceText = error != null
        ? 'Unavailable'
        : (fetching ? 'Loading…' : (currentBalance != null ? '$currentBalance pts' : '—'));

    return _detailsSection(
      title: 'LOYALTY',
      icon: LucideIcons.gift,
      rows: [
        _detailKv('Available Balance', balanceText,
          valueColor: error != null ? Colors.orange.shade700 : null),
        if (lockedPts > 0) ...[
          _detailKv('Customer Redemption', '$lockedPts pts'),
          _detailKv('Discount', '${discountPercent.toStringAsFixed(0)}% (-₱${discountAmount.toStringAsFixed(2)})',
            valueColor: const Color(0xFF0D9488)),
        ] else
          _detailKv('Customer Redemption', 'Not used',
            valueColor: const Color(0xFF94A3B8), weight: FontWeight.w600),
      ],
    );
  }

  Widget _paymentSection({
    required bool paidWithPoints,
    required int pointsSpent,
    required double basePrice,
    required double discountAmount,
    required double totalToCollect,
    required int lockedPts,
  }) {
    if (paidWithPoints) {
      return _detailsSection(
        title: 'PAYMENT',
        icon: LucideIcons.creditCard,
        rows: [
          _detailKv('Method', 'Pay with Points', valueColor: const Color(0xFF0D9488)),
          _detailKv('Points Spent', '$pointsSpent pts'),
          _detailKv('Total to Collect', '₱0.00', valueColor: const Color(0xFF0D9488)),
        ],
      );
    }

    return _detailsSection(
      title: 'PAYMENT',
      icon: LucideIcons.creditCard,
      rows: [
        _detailKv('Method', 'Cash'),
        _detailKv('Base Price', '₱${basePrice.toStringAsFixed(2)}'),
        if (lockedPts > 0)
          _detailKv('Loyalty Discount', '-₱${discountAmount.toStringAsFixed(2)}',
            valueColor: const Color(0xFF0D9488)),
        _detailKv('Total to Collect', '₱${totalToCollect.toStringAsFixed(2)}',
          valueColor: const Color(0xFF0D9488)),
      ],
    );
  }

  String _statusLabel(String s) {
    switch (s) {
      case 'waiting': return 'WAITING';
      case 'called': return 'ARRIVED';
      case 'in_service': return 'IN SERVICE';
      case 'drying': return 'DRYING & DETAILING';
      case 'served': return 'COMPLETED';
      case 'abandoned': return 'MISSED / NO-SHOW';
      default: return s.toUpperCase();
    }
  }
}
