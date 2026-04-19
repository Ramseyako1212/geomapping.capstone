import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

class EmployeeManagementScreen extends StatefulWidget {
  const EmployeeManagementScreen({super.key});

  @override
  State<EmployeeManagementScreen> createState() => _EmployeeManagementScreenState();
}

class _EmployeeManagementScreenState extends State<EmployeeManagementScreen> {
  final List<Map<String, dynamic>> _employees = [
    {
      'id': '1',
      'name': 'Ricardo Dalisay',
      'role': 'Senior Detailer',
      'status': 'Active',
      'efficiency': 0.95,
      'completedTasks': 12,
      'avatar': 'https://i.pravatar.cc/150?u=1'
    },
    {
      'id': '2',
      'name': 'Cardo Dalisay',
      'role': 'Junior Washer',
      'status': 'On Break',
      'efficiency': 0.82,
      'completedTasks': 8,
      'avatar': 'https://i.pravatar.cc/150?u=2'
    },
    {
      'id': '3',
      'name': 'Ador Dela Torre',
      'role': 'Engine Specialist',
      'status': 'Inactive',
      'efficiency': 0.88,
      'completedTasks': 15,
      'avatar': 'https://i.pravatar.cc/150?u=3'
    },
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Workforce Management', style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
        backgroundColor: Colors.white,
        elevation: 0,
        foregroundColor: const Color(0xFF0F172A),
        actions: [
          IconButton(
            icon: const Icon(LucideIcons.plusCircle, color: Color(0xFF0D9488)),
            onPressed: () => _showAddEmployeeDialog(context),
          ),
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Active Workforce',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
            ),
            const SizedBox(height: 16),
            ListView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              itemCount: _employees.length,
              itemBuilder: (context, index) {
                final emp = _employees[index];
                return _buildEmployeeCard(emp);
              },
            ),
            const SizedBox(height: 32),
            const Text(
              'Task Assignment',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
            ),
            const SizedBox(height: 16),
            _buildTaskBoard(),
          ],
        ),
      ),
    );
  }

  Widget _buildEmployeeCard(Map<String, dynamic> emp) {
    Color statusColor = emp['status'] == 'Active' 
        ? const Color(0xFF059669) 
        : (emp['status'] == 'On Break' ? Colors.orange : Colors.grey);

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Row(
        children: [
          CircleAvatar(
            backgroundImage: NetworkImage(emp['avatar']),
            radius: 25,
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(emp['name'], style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                Text(emp['role'], style: const TextStyle(color: Color(0xFF64748B), fontSize: 13)),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: statusColor.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(
                  emp['status'],
                  style: TextStyle(color: statusColor, fontWeight: FontWeight.bold, fontSize: 10),
                ),
              ),
              const SizedBox(height: 4),
              Text(
                '${(emp['efficiency'] * 100).toInt()}% Eff.',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF0F172A)),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildTaskBoard() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: const Color(0xFF0F172A),
        borderRadius: BorderRadius.circular(24),
      ),
      child: Column(
        children: [
          _buildTaskRow('Toyota Vios (Plate: ABC 123)', 'Ricardo D.', 'In Progress'),
          const Divider(color: Colors.white24),
          _buildTaskRow('Honda Civic (Plate: XYZ 789)', 'Assign Helper', 'Pending'),
          const Divider(color: Colors.white24),
          _buildTaskRow('Ford Raptor (Plate: GHI 456)', 'Ador D.', 'Completed'),
        ],
      ),
    );
  }

  Widget _buildTaskRow(String car, String assignedTo, String status) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(car, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                Text('Assigned: $assignedTo', style: const TextStyle(color: Colors.white70, fontSize: 12)),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: status == 'Completed' ? Colors.green : (status == 'In Progress' ? Colors.blue : Colors.orange),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(status, style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  void _showAddEmployeeDialog(BuildContext context) {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Register New Employee'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: const [
            TextField(decoration: InputDecoration(labelText: 'Full Name')),
            TextField(decoration: InputDecoration(labelText: 'Specialization')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(context),
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488)),
            child: const Text('Register'),
          ),
        ],
      ),
    );
  }
}
