import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';

class StaffManagementScreen extends StatefulWidget {
  const StaffManagementScreen({super.key});

  @override
  State<StaffManagementScreen> createState() => _StaffManagementScreenState();
}

class _StaffManagementScreenState extends State<StaffManagementScreen> {
  final OwnerDashboardService _service = OwnerDashboardService();
  List<dynamic> _employees = [];
  bool _isLoading = true;
  bool _showActiveOnly = false;

  @override
  void initState() {
    super.initState();
    _loadStaff();
  }

  Future<void> _loadStaff() async {
    setState(() => _isLoading = true);
    final result = await _service.getStaff(activeOnly: _showActiveOnly);
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (result['status'] == 'success') {
        _employees = (result['data'] as Map)['employees'] ?? [];
      }
    });
  }

  void _showAddEditDialog({Map<String, dynamic>? employee}) {
    final isEdit = employee != null;
    final nameCtrl = TextEditingController(text: employee?['full_name'] ?? '');
    final contactCtrl = TextEditingController(text: employee?['contact_number'] ?? '');
    final positionCtrl = TextEditingController(text: employee?['position'] ?? '');
    final taskCtrl = TextEditingController(text: employee?['assigned_task'] ?? '');

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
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
              Center(child: Container(
                width: 40, height: 4,
                decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(2)),
              )),
              const SizedBox(height: 16),
              Text(isEdit ? 'Edit Employee' : 'Add Employee',
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
              const SizedBox(height: 20),
              TextField(controller: nameCtrl, decoration: _inputDecor('Full Name *')),
              const SizedBox(height: 12),
              TextField(controller: contactCtrl, decoration: _inputDecor('Contact Number'), keyboardType: TextInputType.phone),
              const SizedBox(height: 12),
              TextField(controller: positionCtrl, decoration: _inputDecor('Position (e.g. Washer, Detailer)')),
              const SizedBox(height: 12),
              TextField(controller: taskCtrl, decoration: _inputDecor('Assigned Task')),
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity, height: 50,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  onPressed: () async {
                    if (nameCtrl.text.trim().isEmpty) {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        const SnackBar(content: Text('Full name is required')),
                      );
                      return;
                    }
                    final data = {
                      'full_name': nameCtrl.text.trim(),
                      'contact_number': contactCtrl.text.trim(),
                      'position': positionCtrl.text.trim(),
                      'assigned_task': taskCtrl.text.trim(),
                    };
                    final result = isEdit
                        ? await _service.updateEmployee(employee!['employee_id'], data)
                        : await _service.addEmployee(data);

                    if (!mounted) return;
                    Navigator.pop(ctx);
                    if (result['status'] == 'success') {
                      _loadStaff();
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(isEdit ? 'Employee updated!' : 'Employee added!'),
                          backgroundColor: const Color(0xFF10B981),
                        ),
                      );
                    } else {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(content: Text(result['message'] ?? 'Failed'), backgroundColor: Colors.red),
                      );
                    }
                  },
                  child: Text(isEdit ? 'Save Changes' : 'Add Employee',
                      style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _toggleActive(Map<String, dynamic> emp) async {
    final isActive = emp['is_active'] == true;
    final result = isActive
        ? await _service.deactivateEmployee(emp['employee_id'])
        : await _service.activateEmployee(emp['employee_id']);

    if (result['status'] == 'success') {
      _loadStaff();
    } else {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(result['message'] ?? 'Failed'), backgroundColor: Colors.red),
      );
    }
  }

  String _fmtDate(dynamic date) {
    if (date == null) return '';
    try {
      final d = DateTime.parse(date.toString());
      final months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return '${months[d.month - 1]} ${d.day}, ${d.year}';
    } catch (e) {
      return date.toString();
    }
  }

  InputDecoration _inputDecor(String label) => InputDecoration(

    labelText: label,
    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
  );

  @override
  Widget build(BuildContext context) {
    final activeCount = _employees.where((e) => e['is_active'] == true).length;
    final inactiveCount = _employees.length - activeCount;

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white, elevation: 0,
        title: const Text('Staff Management', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
        actions: [
          IconButton(icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B)), onPressed: _loadStaff),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _showAddEditDialog(),
        backgroundColor: const Color(0xFF8B5CF6),
        icon: const Icon(LucideIcons.userPlus, color: Colors.white),
        label: const Text('Add Staff', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : RefreshIndicator(
              onRefresh: _loadStaff,
              color: const Color(0xFF0D9488),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  // Summary
                  Row(children: [
                    _statChip('Total', '${_employees.length}', const Color(0xFF0F172A)),
                    const SizedBox(width: 8),
                    _statChip('Active', '$activeCount', const Color(0xFF10B981)),
                    const SizedBox(width: 8),
                    _statChip('Inactive', '$inactiveCount', const Color(0xFFEF4444)),
                  ]),
                  const SizedBox(height: 12),

                  // Filter
                  Row(children: [
                    FilterChip(
                      label: const Text('All'),
                      selected: !_showActiveOnly,
                      onSelected: (_) { setState(() => _showActiveOnly = false); _loadStaff(); },
                      selectedColor: const Color(0xFFE2F7F5),
                    ),
                    const SizedBox(width: 8),
                    FilterChip(
                      label: const Text('Active Only'),
                      selected: _showActiveOnly,
                      onSelected: (_) { setState(() => _showActiveOnly = true); _loadStaff(); },
                      selectedColor: const Color(0xFFE2F7F5),
                    ),
                  ]),
                  const SizedBox(height: 16),

                  if (_employees.isEmpty)
                    Container(
                      padding: const EdgeInsets.all(40),
                      decoration: BoxDecoration(
                        color: Colors.white, borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: Column(children: const [
                        Icon(LucideIcons.users, size: 48, color: Color(0xFF94A3B8)),
                        SizedBox(height: 12),
                        Text('No staff yet', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF64748B))),
                        SizedBox(height: 4),
                        Text('Tap "Add Staff" to get started', style: TextStyle(color: Color(0xFF94A3B8))),
                      ]),
                    )
                  else
                    ..._employees.map((emp) => _buildEmployeeCard(emp)),
                ],
              ),
            ),
    );
  }

  Widget _statChip(String label, String value, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 8),
        decoration: BoxDecoration(
          color: Colors.white, borderRadius: BorderRadius.circular(14),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: Column(children: [
          Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: color)),
          const SizedBox(height: 2),
          Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
        ]),
      ),
    );
  }

  Widget _buildEmployeeCard(Map<String, dynamic> emp) {
    final isActive = emp['is_active'] == true;
    final score = (emp['productivity_score'] ?? 0).toDouble();
    final scorePercent = (score * 100).toInt();

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white, borderRadius: BorderRadius.circular(16),
        border: Border.all(color: isActive ? const Color(0xFFE2E8F0) : const Color(0xFFFEE2E2)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            CircleAvatar(
              backgroundColor: isActive ? const Color(0xFF0D9488).withOpacity(0.1) : Colors.grey.withOpacity(0.1),
              child: Text(
                (emp['full_name'] ?? '?')[0].toUpperCase(),
                style: TextStyle(fontWeight: FontWeight.bold, color: isActive ? const Color(0xFF0D9488) : Colors.grey),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(emp['full_name'] ?? 'Unknown', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                Text(emp['position'] ?? 'No position set', style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
              ],
            )),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: isActive ? const Color(0xFF10B981).withOpacity(0.1) : const Color(0xFFEF4444).withOpacity(0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                isActive ? 'Active' : 'Inactive',
                style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: isActive ? const Color(0xFF10B981) : const Color(0xFFEF4444)),
              ),
            ),
          ]),
          if (emp['assigned_task'] != null && emp['assigned_task'].toString().isNotEmpty) ...[
            const SizedBox(height: 8),
            Row(children: [
              const Icon(LucideIcons.clipboardList, size: 14, color: Color(0xFF64748B)),
              const SizedBox(width: 6),
              Text('Task: ${emp['assigned_task']}', style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
            ]),
          ],
          const SizedBox(height: 12),
          Row(children: [
            const Icon(LucideIcons.trendingUp, size: 14, color: Color(0xFF64748B)),
            const SizedBox(width: 6),
            Text('Productivity Score', style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
            const Spacer(),
            Text('${(score * 10).toStringAsFixed(1)}%', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
          ]),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: score / 10,
              backgroundColor: const Color(0xFFF1F5F9),
              valueColor: AlwaysStoppedAnimation<Color>(
                score > 7 ? const Color(0xFF10B981) : score > 4 ? const Color(0xFFF59E0B) : const Color(0xFFEF4444),
              ),
              minHeight: 8,
            ),
          ),
          const SizedBox(height: 12),
          Row(children: [
            if (emp['contact_number'] != null) ...[
              const Icon(LucideIcons.phone, size: 12, color: Color(0xFF94A3B8)),
              const SizedBox(width: 4),
              Text(emp['contact_number'], style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
            ],
            const Spacer(),
            Text('Joined ${_fmtDate(emp['date_hired'])}', style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8))),
          ]),

          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: OutlinedButton.icon(
              icon: const Icon(LucideIcons.edit3, size: 14),
              label: const Text('Edit', style: TextStyle(fontSize: 12)),
              style: OutlinedButton.styleFrom(
                foregroundColor: const Color(0xFF0D9488),
                side: const BorderSide(color: Color(0xFF0D9488)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              onPressed: () => _showAddEditDialog(employee: emp),
            )),
            const SizedBox(width: 8),
            Expanded(child: OutlinedButton.icon(
              icon: Icon(isActive ? LucideIcons.userX : LucideIcons.userCheck, size: 14),
              label: Text(isActive ? 'Deactivate' : 'Activate', style: const TextStyle(fontSize: 12)),
              style: OutlinedButton.styleFrom(
                foregroundColor: isActive ? Colors.orange : const Color(0xFF10B981),
                side: BorderSide(color: isActive ? Colors.orange : const Color(0xFF10B981)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
              onPressed: () => _toggleActive(emp),
            )),
          ]),
        ],
      ),
    );
  }
}
