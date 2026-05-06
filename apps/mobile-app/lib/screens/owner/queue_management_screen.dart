import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:geolocator/geolocator.dart';
import '../../services/owner_dashboard_service.dart';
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
  bool _isLoading = true;
  Map<String, dynamic> _stats = {};
  Map<String, dynamic>? _shopProfile;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  Future<void> _loadData() async {
    setState(() => _isLoading = true);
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
        _queue = (results[0]['data'] as Map)['queue'] ?? [];
      }
      if (results[1]['status'] == 'success') {
        _stats = (results[1]['data'] as Map<String, dynamic>?) ?? {};
      }
      if (results[2]['status'] == 'success') {
        _services = ((results[2]['data'] as Map)['services'] ?? [])
            .where((s) => s['is_active'] == true)
            .toList();
      }
      if (results[3]['status'] == 'success') {
        _shopProfile = results[3]['data']['shop'];
      }
    });

  }

  Color _statusColor(String status) {
    switch (status) {
      case 'waiting': return const Color(0xFFF59E0B);
      case 'called': return const Color(0xFF3B82F6);
      case 'in_service': return const Color(0xFF8B5CF6);
      case 'served': return const Color(0xFF10B981);
      case 'abandoned': return const Color(0xFFEF4444);
      default: return const Color(0xFF94A3B8);
    }
  }

  IconData _statusIcon(String status) {
    switch (status) {
      case 'waiting': return LucideIcons.clock;
      case 'called': return LucideIcons.megaphone;
      case 'in_service': return LucideIcons.wrench;
      case 'served': return LucideIcons.checkCircle;
      case 'abandoned': return LucideIcons.xCircle;
      default: return LucideIcons.helpCircle;
    }
  }

  String _nextAction(String status) {
    switch (status) {
      case 'waiting': return 'Call';
      case 'called': return 'Start Service';
      case 'in_service': return 'Complete';
      default: return '';
    }
  }

  String _nextStatus(String status) {
    switch (status) {
      case 'waiting': return 'called';
      case 'called': return 'in_service';
      case 'in_service': return 'served';
      default: return '';
    }
  }

  Future<void> _advanceStatus(Map<String, dynamic> entry) async {
    final status = entry['queue_status'] ?? 'waiting';
    final target = _nextStatus(status);
    if (target.isNotEmpty) {
      await _updateStatus(entry, target);
    }
  }

  Future<void> _updateStatus(Map<String, dynamic> entry, String targetStatus) async {
    if (targetStatus.isEmpty) return;

    String? employeeId;

    // Staff Assignment Logic: Mandatory for starting (in_service) or completing (served)
    if (targetStatus == 'in_service' || targetStatus == 'served') {
      final selected = await _showStaffSelectionDialog();
      if (selected == null) return; // Owner cancelled selection
      employeeId = selected['employee_id'];
    }

    int pointsToRedeem = 0;
    if (targetStatus == 'served') {
      final summary = await _showCompletionSummaryDialog(entry);
      if (summary == null) return; // User cancelled the summary dialog
      pointsToRedeem = summary['points_to_redeem'] ?? 0;
    }

    final result = await _service.updateQueueStatus(
      entry['queue_id'], 
      targetStatus, 
      employeeId: employeeId,
      pointsToRedeem: pointsToRedeem,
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
        title: const Text('Assign Staff'),
        content: SizedBox(
          width: double.maxFinite,
          child: ListView.builder(
            shrinkWrap: true,
            itemCount: staffList.length,
            itemBuilder: (context, index) {
              final s = staffList[index];
              return ListTile(
                leading: const CircleAvatar(
                  backgroundColor: Color(0xFF0D9488),
                  child: Icon(LucideIcons.user, color: Colors.white, size: 20),
                ),
                title: Text(s['full_name'] ?? 'Unknown'),
                subtitle: Text(s['position'] ?? 'Staff'),
                onTap: () => Navigator.pop(ctx, s),
              );
            },
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
        ],
      ),
    );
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
    if (result['status'] == 'success') {
      _loadData();
    }
  }

  void _showAddWalkinDialog() {
    final nameCtrl = TextEditingController();
    final contactCtrl = TextEditingController();
    final plateCtrl = TextEditingController();
    final vehicleCtrl = TextEditingController();
    final notesCtrl = TextEditingController();
    String? selectedServiceId;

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
                TextField(controller: contactCtrl, decoration: _inputDecor('Contact Number (9XXXXXXXXX)', isPhone: true), keyboardType: TextInputType.phone),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  value: selectedServiceId,
                  decoration: _inputDecor('Service *'),
                  items: _services.map<DropdownMenuItem<String>>((s) => DropdownMenuItem(
                    value: s['service_id'],
                    child: Text('${s['service_name']} — ₱${s['price']}'),
                  )).toList(),
                  onChanged: (v) => setSheetState(() => selectedServiceId = v),
                ),
                const SizedBox(height: 12),
                Row(children: [
                  Expanded(child: TextField(controller: plateCtrl, decoration: _inputDecor('Plate Number'))),
                  const SizedBox(width: 12),
                  Expanded(child: TextField(controller: vehicleCtrl, decoration: _inputDecor('Vehicle Type'))),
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

                      final payload = {
                        'customer_name': nameCtrl.text.trim(),
                        'customer_contact': '+63' + contactCtrl.text.trim(),
                        'service_id': selectedServiceId,
                        'plate_number': plateCtrl.text.trim(),
                        'vehicle_type': vehicleCtrl.text.trim(),
                        'notes': notesCtrl.text.trim(),
                      };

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
                              const Text('Scheduling Conflict', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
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
    prefixIcon: isPhone
        ? Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(LucideIcons.phone, color: Color(0xFF94A3B8), size: 20),
                const SizedBox(width: 8),
                const Text('+63', style: TextStyle(color: Color(0xFF475569), fontWeight: FontWeight.bold, fontSize: 16)),
                const SizedBox(width: 8),
                Container(width: 1, height: 24, color: const Color(0xFFE2E8F0)),
                const SizedBox(width: 8),
              ],
            ),
          )
        : null,
    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
  );

  @override
  Widget build(BuildContext context) {
    final active = _stats['active'] as Map<String, dynamic>? ?? {};
    final activeQueue = _queue.where((e) => ['waiting', 'called', 'in_service'].contains(e['queue_status'])).toList();
    
    // Find current and next
    final inService = activeQueue.where((e) => e['queue_status'] == 'in_service').toList();
    final nextUp = activeQueue.where((e) => e['queue_status'] == 'called' || e['queue_status'] == 'waiting').toList();

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Queue Dashboard', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold, fontSize: 18)),
            if (_shopProfile != null)
              Text(_shopProfile!['shop_name'] ?? 'Car Wash', style: const TextStyle(color: Color(0xFF64748B), fontSize: 12)),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B), size: 20),
            onPressed: _loadData,
          ),
          const SizedBox(width: 8),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _showAddWalkinDialog,
        backgroundColor: const Color(0xFF0D9488),
        icon: const Icon(LucideIcons.userPlus, color: Colors.white, size: 20),
        label: const Text('Add Walk-in', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : RefreshIndicator(
              onRefresh: _loadData,
              color: const Color(0xFF0D9488),
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
                children: [
                  // ── DASHBOARD STATS ──
                  _buildStatsGrid(active),
                  const SizedBox(height: 24),

                  // ── FEATURED: CURRENT & NEXT ──
                  if (activeQueue.isNotEmpty) ...[
                    _buildFeaturedSection(inService, nextUp),
                    const SizedBox(height: 24),
                  ],

                  // ── FULL QUEUE LIST ──
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Live Queue', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(20)),
                        child: Text('${activeQueue.length} Active', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF64748B))),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),

                  if (activeQueue.isEmpty)
                    _buildEmptyState()
                  else
                    ...activeQueue.map((entry) => _buildQueueCard(entry)),
                  
                  const SizedBox(height: 80), // Space for FAB
                ],
              ),
            ),
    );
  }

  Widget _buildStatsGrid(Map<String, dynamic> active) {
    return Row(
      children: [
        _miniStat('Waiting', '${active['waiting'] ?? 0}', const Color(0xFFF59E0B), LucideIcons.clock),
        const SizedBox(width: 10),
        _miniStat('Called', '${active['called'] ?? 0}', const Color(0xFF3B82F6), LucideIcons.megaphone),
        const SizedBox(width: 10),
        _miniStat('Active', '${active['in_service'] ?? 0}', const Color(0xFF8B5CF6), LucideIcons.wrench),
        const SizedBox(width: 10),
        _miniStat('Done', '${_stats['served_today'] ?? 0}', const Color(0xFF10B981), LucideIcons.checkCircle),
      ],
    );
  }

  Widget _miniStat(String label, String value, Color color, IconData icon) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 8),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(color: Colors.black.withOpacity(0.03), blurRadius: 10, offset: const Offset(0, 4)),
          ],
          border: Border.all(color: const Color(0xFFF1F5F9)),
        ),
        child: Column(
          children: [
            Icon(icon, size: 16, color: color.withOpacity(0.7)),
            const SizedBox(height: 8),
            Text(value, style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: color)),
            const SizedBox(height: 2),
            Text(label, style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8), fontWeight: FontWeight.w600)),
          ],
        ),
      ),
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
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  decoration: BoxDecoration(color: Colors.white.withOpacity(0.2), borderRadius: BorderRadius.circular(8)),
                  child: const Text('UPDATE', style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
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

  Widget _buildQueueCard(Map<String, dynamic> entry) {
    final status = entry['queue_status'] ?? 'waiting';
    final color = _statusColor(status);
    final position = entry['queue_position'] ?? '?';
    final isWalkin = entry['entry_type'] == 'walkin';

    String name = 'Unknown';
    String serviceInfo = '';
    String subInfo = '';
    
    if (isWalkin && entry['walk_ins'] != null) {
      name = entry['walk_ins']['customer_name'] ?? 'Walk-in';
      final svc = entry['walk_ins']['services'];
      if (svc != null) serviceInfo = '${svc['service_name']}';
      subInfo = entry['walk_ins']['plate_number'] ?? entry['walk_ins']['vehicle_type'] ?? 'Walk-in';
    } else if (!isWalkin && entry['appointments'] != null) {
      final profile = entry['appointments']['customer_profile'];
      name = profile != null ? profile['full_name'] ?? 'Appointment' : 'Appointment';
      final svc = entry['appointments']['services'];
      if (svc != null) serviceInfo = '${svc['service_name']}';
      subInfo = 'Appointment • ${entry['appointments']['plate_number'] ?? 'No Plate'}';
    }

    final action = _nextAction(status);

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.02), blurRadius: 10, offset: const Offset(0, 4)),
        ],
        border: Border.all(color: const Color(0xFFF1F5F9)),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(20),
        child: IntrinsicHeight(
          child: Row(
            children: [
              // Position Indicator
              Container(
                width: 6,
                color: color,
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(color: color.withOpacity(0.1), borderRadius: BorderRadius.circular(6)),
                            child: Text('#$position', style: TextStyle(fontWeight: FontWeight.bold, color: color, fontSize: 12)),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              name,
                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF1E293B)),
                              maxLines: 1, overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (!isWalkin && entry['appointments']?['customer_profile'] != null)
                            _buildDistanceBadge(entry['appointments']['customer_profile']),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Row(
                        children: [
                          Icon(LucideIcons.wrench, size: 12, color: const Color(0xFF64748B).withOpacity(0.7)),
                          const SizedBox(width: 6),
                          Text(serviceInfo, style: const TextStyle(fontSize: 13, color: Color(0xFF475569), fontWeight: FontWeight.w500)),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text(subInfo, style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
                      
                      // Show assigned worker if in_service
                      if (status == 'in_service' && entry['employees'] != null) ...[
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                          decoration: BoxDecoration(
                            color: const Color(0xFFF1F5F9),
                            borderRadius: BorderRadius.circular(8),
                            border: Border.all(color: const Color(0xFFE2E8F0)),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(LucideIcons.user, size: 12, color: Color(0xFF0D9488)),
                              const SizedBox(width: 6),
                              Text(
                                'Worker: ${entry['employees']['full_name']}',
                                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF0D9488)),
                              ),
                            ],
                          ),
                        ),
                      ],
                      
                      if (!isWalkin) ...[
                        const SizedBox(height: 12),
                        SizedBox(
                          width: double.infinity,
                          child: OutlinedButton.icon(
                            icon: const Icon(LucideIcons.navigation, size: 14),
                            label: const Text('TRACK LIVE LOCATION', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold)),
                            onPressed: () {
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (context) => CustomerLocationMapScreen(
                                    queueId: entry['queue_id'],
                                    customerName: name,
                                  ),
                                ),
                              );
                            },
                            style: OutlinedButton.styleFrom(
                              foregroundColor: const Color(0xFF8B5CF6),
                              side: const BorderSide(color: Color(0xFF8B5CF6)),
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                              padding: const EdgeInsets.symmetric(vertical: 8),
                            ),
                          ),
                        ),
                      ],
                      
                      Row(
                        children: [
                          Expanded(
                            child: Theme(
                              data: Theme.of(context).copyWith(
                                cardColor: Colors.white,
                              ),
                              child: PopupMenuButton<String>(
                                onSelected: (val) {
                                  if (val == 'remove') {
                                    _removeEntry(entry['queue_id']);
                                  } else {
                                    _updateStatus(entry, val);
                                  }
                                },
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                                itemBuilder: (context) => [
                                  if (status == 'waiting') ...[
                                    const PopupMenuItem(value: 'called', child: _ActionItem(LucideIcons.megaphone, 'Call Customer')),
                                    const PopupMenuItem(value: 'in_service', child: _ActionItem(LucideIcons.wrench, 'Start Service')),
                                  ],
                                  if (status == 'called') ...[
                                    const PopupMenuItem(value: 'in_service', child: _ActionItem(LucideIcons.wrench, 'Start Service')),
                                    const PopupMenuItem(value: 'called', child: _ActionItem(LucideIcons.megaphone, 'Re-Call Customer')),
                                    const PopupMenuItem(value: 'waiting', child: _ActionItem(LucideIcons.clock, 'Back to Waiting')),
                                  ],
                                  if (status == 'in_service') ...[
                                    const PopupMenuItem(value: 'served', child: _ActionItem(LucideIcons.checkCircle, 'Complete Service')),
                                    const PopupMenuItem(value: 'called', child: _ActionItem(LucideIcons.megaphone, 'Back to Called')),
                                  ],
                                  const PopupMenuDivider(),
                                  const PopupMenuItem(
                                    value: 'abandoned', 
                                    child: _ActionItem(LucideIcons.userX, 'Mark as No-Show', color: Colors.orange),
                                  ),
                                  const PopupMenuItem(
                                    value: 'remove', 
                                    child: _ActionItem(LucideIcons.trash2, 'Remove from Queue', color: Colors.red),
                                  ),
                                ],
                                child: Container(
                                  padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 16),
                                  decoration: BoxDecoration(
                                    color: color,
                                    borderRadius: BorderRadius.circular(12),
                                    boxShadow: [
                                      BoxShadow(color: color.withOpacity(0.2), blurRadius: 8, offset: const Offset(0, 4)),
                                    ],
                                  ),
                                  child: Row(
                                    mainAxisAlignment: MainAxisAlignment.center,
                                    children: [
                                      Text(
                                        status == 'waiting' ? 'TAKE ACTION' : 'UPDATE STATUS',
                                        style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 11, letterSpacing: 1),
                                      ),
                                      const SizedBox(width: 8),
                                      const Icon(LucideIcons.chevronDown, color: Colors.white, size: 14),
                                    ],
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
                width: 40,
                decoration: BoxDecoration(color: color.withOpacity(0.05)),
                child: RotatedBox(
                  quarterTurns: 1,
                  child: Center(
                    child: Text(
                      status.replaceAll('_', ' ').toUpperCase(),
                      style: TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: color, letterSpacing: 1),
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

  Future<Map<String, dynamic>?> _showCompletionSummaryDialog(Map<String, dynamic> entry) async {
    final appt = entry['appointments'];
    final walkin = entry['walk_ins'];
    final service = appt?['services'] ?? walkin?['services'];
    final price = double.tryParse(service?['price']?.toString() ?? '0.0') ?? 0.0;
    final customerId = appt?['customer_id'];
    final customerName = appt?['customer_profile']?['full_name'] ?? walkin?['customer_name'] ?? 'Walk-in';

    int pointsToRedeem = 0;
    int maxRedeemable = 0;
    if (customerId != null) {
      final rewardData = await _service.getCustomerRewards(customerId);
      if (rewardData['status'] == 'success' && rewardData['data'] != null) {
        final balance = (rewardData['data']['rewards']['current_balance'] ?? 0) as int;
        maxRedeemable = balance > 100 ? 100 : balance; // Cap at 100 pts (10%)
        // Auto-select max redeemable (multiples of 10)
        pointsToRedeem = (maxRedeemable ~/ 10) * 10;
      }
    }

    return showDialog<Map<String, dynamic>>(
      context: context,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setDialogState) {
            final discountPercent = pointsToRedeem / 10.0;
            final discountAmount = price * (discountPercent / 100.0);
            final finalPrice = price - discountAmount;

            return AlertDialog(
              title: const Text('Service Summary', style: TextStyle(fontWeight: FontWeight.bold)),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _summaryRow('Customer', customerName),
                    _summaryRow('Service', service?['service_name'] ?? 'Unknown'),
                    _summaryRow('Base Price', '₱${price.toStringAsFixed(2)}'),
                    const Divider(),
                    if (maxRedeemable >= 10) ...[
                      const Text('Redeem Points', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          Expanded(
                            child: Slider(
                              value: pointsToRedeem.toDouble(),
                              min: 0,
                              max: (maxRedeemable ~/ 10 * 10).toDouble(),
                              divisions: (maxRedeemable ~/ 10) == 0 ? 1 : (maxRedeemable ~/ 10),
                              activeColor: const Color(0xFF0D9488),
                              onChanged: (val) {
                                setDialogState(() => pointsToRedeem = val.toInt());
                              },
                            ),
                          ),
                          Text('$pointsToRedeem pts', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                        ],
                      ),
                      Text(
                        'This will apply a ${discountPercent.toStringAsFixed(1)}% discount.',
                        style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontStyle: FontStyle.italic),
                      ),
                      const SizedBox(height: 8),
                    ] else if (customerId != null) ...[
                      const Text(
                        'Customer has insufficient points for a discount.',
                        style: TextStyle(fontSize: 11, color: Colors.orange, fontStyle: FontStyle.italic),
                      ),
                      const SizedBox(height: 8),
                    ],
                    if (pointsToRedeem > 0)
                      _summaryRow('Loyalty Discount (${discountPercent.toStringAsFixed(0)}%)', '-₱${discountAmount.toStringAsFixed(2)}', color: Colors.teal.shade700),
                    const Divider(height: 24),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.grey.shade100,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          const Text('Total to Collect', style: TextStyle(fontWeight: FontWeight.bold)),
                          Text('₱${finalPrice.toStringAsFixed(2)}', 
                            style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 18, color: Color(0xFF0D9488))),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              actions: [
                TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
                ElevatedButton(
                  style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488)),
                  onPressed: () => Navigator.pop(context, {
                    'confirmed': true,
                    'points_to_redeem': pointsToRedeem,
                  }), 
                  child: const Text('Complete Service', style: TextStyle(color: Colors.white)),
                ),
              ],
            );
          },
        );
      },
    );
  }

  Widget _summaryRow(String label, String value, {Color? color}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: Color(0xFF64748B), fontSize: 13)),
          Text(value, style: TextStyle(fontWeight: FontWeight.w500, fontSize: 13, color: color)),
        ],
      ),
    );
  }
}

class _ActionItem extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color? color;

  const _ActionItem(this.icon, this.label, {this.color});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 16, color: color ?? const Color(0xFF64748B)),
        const SizedBox(width: 12),
        Text(
          label,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w500,
            color: color ?? const Color(0xFF1E293B),
          ),
        ),
      ],
    );
  }
}
