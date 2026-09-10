import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';
import '../../utils/phone_util.dart';
import '../../widgets/philippine_phone_field.dart';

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
    final firstLoad = _employees.isEmpty;
    if (firstLoad) setState(() => _isLoading = true);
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
    final contactCtrl = TextEditingController(
      text: nationalFromStored((employee?['contact_number'] ?? '').toString()),
    );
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
              PhilippinePhoneField(
                controller: contactCtrl,
                label: 'Contact Number (9XXXXXXXXX)',
                dense: true,
                decoration: _inputDecor('Contact Number (9XXXXXXXXX)', isPhone: true),
                validator: (v) => validatePhilippinePhone(v, required: false),
              ),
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

                    final contactRaw = contactCtrl.text.trim();
                    final formattedContact = contactRaw.isNotEmpty
                        ? normalizePhilippinePhone(contactRaw)
                        : null;

                    if (contactRaw.isNotEmpty && formattedContact == null) {
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        const SnackBar(
                          content: Text('Contact must be a Philippine mobile (9XXXXXXXXX)'),
                          backgroundColor: Color(0xFFEF4444),
                        ),
                      );
                      return;
                    }

                    final data = <String, dynamic>{
                      'full_name': nameCtrl.text.trim(),
                      'position': positionCtrl.text.trim(),
                      'assigned_task': taskCtrl.text.trim(),
                      // Only include contact when valid; backend treats null
                      // as "no contact" instead of choking on a regex mismatch.
                      if (formattedContact != null) 'contact_number': formattedContact,
                      if (isEdit && formattedContact == null) 'contact_number': null,
                    };
                    final result = isEdit
                        ? await _service.updateEmployee(employee!['employee_id'], data)
                        : await _service.addEmployee(data);

                    if (!mounted) return;
                    if (result['status'] == 'success') {
                      Navigator.pop(ctx);
                      _loadStaff();
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(isEdit ? 'Employee updated!' : 'Employee added!'),
                          backgroundColor: const Color(0xFF10B981),
                        ),
                      );
                    } else if (result['status'] == 'conflict') {
                      // Duplicate name / contact — keep the sheet open so the
                      // owner can edit and retry.
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        SnackBar(
                          content: Text(result['message'] ?? 'Duplicate employee'),
                          backgroundColor: const Color(0xFFF59E0B),
                        ),
                      );
                    } else {
                      Navigator.pop(ctx);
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
    final name = (emp['full_name'] ?? 'this employee').toString();
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isActive ? 'Deactivate Staff' : 'Activate Staff'),
        content: Text(
          isActive
              ? 'Deactivate "$name"? They will not appear for new jobs.'
              : 'Activate "$name"? They will be available for assignments again.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(
              backgroundColor: isActive ? Colors.orange : const Color(0xFF0D9488),
            ),
            child: Text(
              isActive ? 'Deactivate' : 'Activate',
              style: const TextStyle(color: Colors.white),
            ),
          ),
        ],
      ),
    );
    if (proceed != true || !mounted) return;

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

  /// Permanently removes an employee. If the backend reports the employee has
  /// linked service records, we offer to deactivate them instead (keeping the
  /// records intact).
  Future<void> _removeEmployee(Map<String, dynamic> emp) async {
    final name = (emp['full_name'] ?? 'this employee').toString();

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dCtx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Row(children: [
          Container(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: const Color(0xFFFEE2E2),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(LucideIcons.trash2, color: Color(0xFFEF4444), size: 22),
          ),
          const SizedBox(width: 12),
          const Expanded(
            child: Text('Remove Employee', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          ),
        ]),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(
            'Permanently remove "$name" from your staff?',
            style: const TextStyle(fontSize: 13, color: Color(0xFF1E293B)),
          ),
          const SizedBox(height: 10),
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: const Color(0xFFF1F5F9),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Text(
              'If this employee has completed services, they cannot be deleted. Deactivate them instead to preserve service history.',
              style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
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
              backgroundColor: const Color(0xFFEF4444),
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              elevation: 0,
            ),
            child: const Text('Remove', style: TextStyle(fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    final result = await _service.deleteEmployee(emp['employee_id']);
    if (!mounted) return;

    if (result['status'] == 'success') {
      _loadStaff();
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('"$name" removed'), backgroundColor: const Color(0xFF10B981)),
      );
      return;
    }

    // Backend refused because of linked service records — offer to deactivate
    // instead so the owner still has a working path.
    final code = result['code'];
    final message = (result['message'] ?? 'Failed to remove').toString();

    if (code == 409 && (emp['is_active'] == true)) {
      final deactivate = await showDialog<bool>(
        context: context,
        builder: (dCtx) => AlertDialog(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          title: const Text('Cannot delete', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
          content: Text(
            '$message\n\nWould you like to deactivate "$name" instead? Their service history will be preserved.',
            style: const TextStyle(fontSize: 13, color: Color(0xFF475569)),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dCtx, false),
              child: const Text('Cancel', style: TextStyle(color: Color(0xFF64748B))),
            ),
            ElevatedButton(
              onPressed: () => Navigator.pop(dCtx, true),
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.orange,
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                elevation: 0,
              ),
              child: const Text('Deactivate', style: TextStyle(fontWeight: FontWeight.bold)),
            ),
          ],
        ),
      );

      if (deactivate == true && mounted) {
        await _toggleActive(emp);
      }
      return;
    }

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), backgroundColor: Colors.red),
    );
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
              Expanded(
                child: Text(
                  'Task: ${emp['assigned_task']}',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                ),
              ),
            ]),
          ],
          const SizedBox(height: 12),
          const SizedBox(height: 12),
          const SizedBox(height: 12),
          Row(children: [
            if (emp['contact_number'] != null) ...[
              const Icon(LucideIcons.phone, size: 12, color: Color(0xFF94A3B8)),
              const SizedBox(width: 4),
              Flexible(
                child: Text(
                  emp['contact_number'].toString(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                ),
              ),
            ],
            const SizedBox(width: 8),
            Text(
              'Joined ${_fmtDate(emp['date_hired'])}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8)),
            ),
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
          const SizedBox(height: 8),
          SizedBox(
            width: double.infinity,
            child: TextButton.icon(
              icon: const Icon(LucideIcons.trash2, size: 14, color: Color(0xFFEF4444)),
              label: const Text(
                'Remove',
                style: TextStyle(fontSize: 12, color: Color(0xFFEF4444), fontWeight: FontWeight.w600),
              ),
              style: TextButton.styleFrom(
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                  side: const BorderSide(color: Color(0xFFFECACA)),
                ),
                padding: const EdgeInsets.symmetric(vertical: 8),
              ),
              onPressed: () => _removeEmployee(emp),
            ),
          ),
        ],
      ),
    );
  }
}
