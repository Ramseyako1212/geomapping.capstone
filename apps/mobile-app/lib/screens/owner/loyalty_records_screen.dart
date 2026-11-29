import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';

class LoyaltyRecordsScreen extends StatefulWidget {
  const LoyaltyRecordsScreen({super.key});

  @override
  State<LoyaltyRecordsScreen> createState() => _LoyaltyRecordsScreenState();
}

enum _PointsDateFilter { all, today, month, year }

class _LoyaltyRecordsScreenState extends State<LoyaltyRecordsScreen> {
  final OwnerDashboardService _service = OwnerDashboardService();
  List<dynamic> _customers = [];
  List<dynamic> _filteredCustomers = [];
  bool _isLoading = true;
  _PointsDateFilter _dateFilter = _PointsDateFilter.all;
  final TextEditingController _searchCtrl = TextEditingController();

  static const _filterLabels = {
    _PointsDateFilter.all: 'All',
    _PointsDateFilter.today: 'Today',
    _PointsDateFilter.month: 'This month',
    _PointsDateFilter.year: 'This year',
  };

  @override
  void initState() {
    super.initState();
    _loadLoyaltyData();
    _searchCtrl.addListener(_applyFilters);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadLoyaltyData() async {
    setState(() => _isLoading = true);
    final result = await _service.getLoyaltyCustomers();
    if (mounted) {
      setState(() {
        _isLoading = false;
        if (result['status'] == 'success') {
          _customers = result['data']['customers'] ?? [];
          _applyFilters();
        }
      });
    }
  }

  DateTime? _pointsEarnedDate(dynamic raw) {
    if (raw == null || raw.toString().isEmpty) return null;
    return DateTime.tryParse(raw.toString())?.toLocal();
  }

  bool _matchesPointsDateFilter(Map<String, dynamic> c) {
    if (_dateFilter == _PointsDateFilter.all) return true;

    final earnedAt = _pointsEarnedDate(c['last_points_earned_at']);
    if (earnedAt == null) return false;

    final now = DateTime.now();
    switch (_dateFilter) {
      case _PointsDateFilter.today:
        return earnedAt.year == now.year && earnedAt.month == now.month && earnedAt.day == now.day;
      case _PointsDateFilter.month:
        return earnedAt.year == now.year && earnedAt.month == now.month;
      case _PointsDateFilter.year:
        return earnedAt.year == now.year;
      case _PointsDateFilter.all:
        return true;
    }
  }

  void _applyFilters() {
    final query = _searchCtrl.text.toLowerCase();
    setState(() {
      _filteredCustomers = _customers.where((c) {
        final row = Map<String, dynamic>.from(c as Map);
        final name = (row['customer_profile']?['full_name'] ?? '').toString().toLowerCase();
        if (!name.contains(query)) return false;
        return _matchesPointsDateFilter(row);
      }).toList();
    });
  }

  String _formatPointsDate(dynamic raw) {
    final dt = _pointsEarnedDate(raw);
    if (dt == null) return 'No points earned yet';
    return DateFormat('MMM d, yyyy').format(dt);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        title: const Text('Loyalty Records', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
        actions: [
          IconButton(
            icon: const Icon(LucideIcons.refreshCw, size: 20, color: Color(0xFF0D9488)),
            onPressed: _loadLoyaltyData,
          ),
        ],
      ),
      body: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            color: Colors.white,
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Search customer name...',
                prefixIcon: const Icon(LucideIcons.search, size: 20),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                filled: true,
                fillColor: const Color(0xFFF1F5F9),
                contentPadding: const EdgeInsets.symmetric(horizontal: 16),
              ),
            ),
          ),
          Container(
            color: Colors.white,
            padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: _PointsDateFilter.values.map((f) {
                  final selected = _dateFilter == f;
                  return Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: FilterChip(
                      label: Text(_filterLabels[f]!),
                      selected: selected,
                      onSelected: (_) {
                        setState(() => _dateFilter = f);
                        _applyFilters();
                      },
                      selectedColor: const Color(0xFF0D9488).withValues(alpha: 0.15),
                      checkmarkColor: const Color(0xFF0D9488),
                      labelStyle: TextStyle(
                        fontWeight: FontWeight.w600,
                        fontSize: 12,
                        color: selected ? const Color(0xFF0D9488) : const Color(0xFF64748B),
                      ),
                    ),
                  );
                }).toList(),
              ),
            ),
          ),
          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
                : _filteredCustomers.isEmpty
                    ? Center(
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Icon(LucideIcons.userX, size: 48, color: Colors.grey.shade400),
                            const SizedBox(height: 16),
                            Text(
                              _customers.isEmpty
                                  ? 'No customer records found'
                                  : 'No customers earned points in this period',
                              style: TextStyle(color: Colors.grey.shade600),
                            ),
                          ],
                        ),
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.all(16),
                        itemCount: _filteredCustomers.length,
                        itemBuilder: (context, index) {
                          final c = Map<String, dynamic>.from(_filteredCustomers[index] as Map);
                          final name = c['customer_profile']?['full_name'] ?? 'Unknown Customer';
                          final balance = c['current_balance'] ?? 0;
                          final totalVisits = c['visit_count'] ?? 0;
                          final pointsDate = _formatPointsDate(c['last_points_earned_at']);

                          return Container(
                            margin: const EdgeInsets.only(bottom: 12),
                            padding: const EdgeInsets.all(16),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(16),
                              border: Border.all(color: const Color(0xFFE2E8F0)),
                            ),
                            child: Row(
                              children: [
                                CircleAvatar(
                                  backgroundColor: const Color(0xFF0D9488).withValues(alpha: 0.1),
                                  child: Text(
                                    name.toString().isNotEmpty ? name[0].toUpperCase() : '?',
                                    style: const TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold),
                                  ),
                                ),
                                const SizedBox(width: 16),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        name,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 16,
                                          color: Color(0xFF1E293B),
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        'Total visits: $totalVisits',
                                        style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        'Last points: $pointsDate',
                                        style: const TextStyle(
                                          fontSize: 11,
                                          color: Color(0xFF0D9488),
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF0D9488).withValues(alpha: 0.1),
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        '$balance',
                                        style: const TextStyle(
                                          color: Color(0xFF0D9488),
                                          fontWeight: FontWeight.w900,
                                          fontSize: 14,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    const Text(
                                      'Points',
                                      style: TextStyle(
                                        fontSize: 10,
                                        color: Color(0xFF94A3B8),
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }
}
