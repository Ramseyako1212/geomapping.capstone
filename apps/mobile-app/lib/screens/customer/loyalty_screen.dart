import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/rewards_service.dart';

class LoyaltyScreen extends StatefulWidget {
  const LoyaltyScreen({super.key});

  @override
  State<LoyaltyScreen> createState() => _LoyaltyScreenState();
}

class _LoyaltyScreenState extends State<LoyaltyScreen> {
  final RewardsService _rewardsService = RewardsService();
  bool _isLoading = true;
  String? _error;

  Map<String, dynamic> _rewards = {};
  List<dynamic> _transactions = [];
  int _totalServices = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() { _isLoading = true; _error = null; });
    final res = await _rewardsService.getMyRewards();
    if (!mounted) return;
    if (res['status'] == 'success') {
      setState(() {
        _rewards = res['rewards'] as Map<String, dynamic>;
        _transactions = res['transactions'] as List<dynamic>;
        _totalServices = res['total_services'] as int? ?? 0;
        _isLoading = false;
      });
    } else {
      setState(() { _error = res['message']; _isLoading = false; });
    }
  }

  int get _balance => (_rewards['current_balance'] ?? 0) as int;
  int get _totalEarned => (_rewards['total_points_earned'] ?? 0) as int;
  int get _totalRedeemed => (_rewards['total_points_redeemed'] ?? 0) as int;

  // Next tier threshold (every 500 pts = a tier milestone)
  int get _nextTier {
    if (_balance == 0) return 500;
    return ((_balance ~/ 500) + 1) * 500;
  }

  String _fmtDate(String? raw) {
    if (raw == null) return '';
    final d = DateTime.tryParse(raw);
    if (d == null) return '';
    final local = d.toLocal();
    const mo = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${mo[local.month]} ${local.day}, ${local.year}';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text('Benefits',
            style: TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF0F172A), fontSize: 32)),
        backgroundColor: Colors.transparent, elevation: 0, centerTitle: false, toolbarHeight: 80,
        actions: [
          IconButton(icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B)), onPressed: _load),
          const SizedBox(width: 8),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : _error != null
              ? _buildError()
              : RefreshIndicator(
                  color: const Color(0xFF0D9488),
                  onRefresh: _load,
                  child: SingleChildScrollView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(24.0),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      // ── Balance Card ──────────────────────────────────
                      _buildBalanceCard(),
                      const SizedBox(height: 32),

                      // ── Stats Row ─────────────────────────────────────
                      Row(children: [
                        Expanded(child: _buildBooster(LucideIcons.sparkles, 'EARNED', '+$_totalEarned')),
                        const SizedBox(width: 16),
                        Expanded(child: _buildBooster(LucideIcons.gift, 'REDEEMED', '-$_totalRedeemed')),
                        const SizedBox(width: 16),
                        Expanded(child: _buildBooster(LucideIcons.car, 'WASHES', '$_totalServices')),
                      ]),

                      const SizedBox(height: 32),

                      // ── Transaction History ───────────────────────────
                      const Text('ACTIVITY LOG', style: TextStyle(
                          fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 2.0, color: Color(0xFF94A3B8))),
                      const SizedBox(height: 16),
                      if (_transactions.isEmpty)
                        Container(
                          padding: const EdgeInsets.all(24),
                          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20),
                              border: Border.all(color: const Color(0xFFE2E8F0))),
                          child: Center(
                            child: Column(children: const [
                              Icon(LucideIcons.sparkles, size: 32, color: Color(0xFF94A3B8)),
                              SizedBox(height: 12),
                              Text('No points yet!', style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
                              SizedBox(height: 4),
                              Text('Use a car wash service to start earning.',
                                  textAlign: TextAlign.center, style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12)),
                            ]),
                          ),
                        )
                      else
                        ..._transactions.map((tx) => Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: _buildTransactionItem(tx),
                        )),
                    ]),
                  ),
                ),
    );
  }

  Widget _buildError() => Center(
    child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
      const Icon(LucideIcons.wifiOff, size: 48, color: Color(0xFF94A3B8)),
      const SizedBox(height: 12),
      Text(_error!, textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF64748B))),
      const SizedBox(height: 12),
      ElevatedButton.icon(onPressed: _load, icon: const Icon(LucideIcons.refreshCw), label: const Text('Retry'),
          style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), foregroundColor: Colors.white)),
    ]),
  );

  Widget _buildBalanceCard() {
    final progress = _nextTier > 0 ? (_balance / _nextTier).clamp(0.0, 1.0) : 0.0;
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        color: Colors.white, borderRadius: BorderRadius.circular(32),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 20, offset: const Offset(0, 10))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Text('POINTS BALANCE', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold,
                color: Color(0xFF94A3B8), letterSpacing: 0.5)),
            Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text('$_balance', style: const TextStyle(fontSize: 48, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
              const Padding(
                padding: EdgeInsets.only(bottom: 8, left: 4),
                child: Text('PTS', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: Color(0xFF0D9488))),
              ),
            ]),
          ]),
          Container(
            width: 80, height: 80,
            decoration: BoxDecoration(color: const Color(0xFFDCEBFF).withOpacity(0.5), borderRadius: BorderRadius.circular(24)),
            child: const Icon(LucideIcons.trophy, color: Color(0xFF2563EB), size: 32),
          ),
        ]),
        const SizedBox(height: 24),
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Row(children: const [
            Icon(LucideIcons.sparkles, size: 12, color: Color(0xFF0D9488)),
            SizedBox(width: 8),
            Text('NEXT TIER', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900,
                color: Color(0xFF0D9488), letterSpacing: 0.5)),
          ]),
          Text('$_balance / $_nextTier', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
        ]),
        const SizedBox(height: 12),
        ClipRRect(
          borderRadius: BorderRadius.circular(10),
          child: LinearProgressIndicator(
            value: progress, minHeight: 8,
            backgroundColor: const Color(0xFFF1F5F9),
            valueColor: const AlwaysStoppedAnimation<Color>(Color(0xFF0D9488)),
          ),
        ),
      ]),
    );
  }

  Widget _buildBooster(IconData icon, String label, String value) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 20, horizontal: 12),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Column(children: [
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: const Color(0xFFDCEBFF).withOpacity(0.5), shape: BoxShape.circle),
          child: Icon(icon, color: const Color(0xFF2563EB), size: 18),
        ),
        const SizedBox(height: 8),
        Text(label, style: const TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: Color(0xFF94A3B8), letterSpacing: 0.5)),
        const SizedBox(height: 4),
        Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
      ]),
    );
  }

  Widget _buildTransactionItem(dynamic tx) {
    final isEarned = tx['transaction_type'] == 'earned';
    final pts = tx['point_amount'] ?? 0;
    final shopName = (tx['shop_profiles'] ?? {})['shop_name'] ?? 'Shop';
    final date = _fmtDate(tx['transaction_date']?.toString());

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Row(children: [
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: isEarned ? const Color(0xFFDDF4E6) : const Color(0xFFFFEEEE),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Icon(isEarned ? LucideIcons.plus : LucideIcons.minus,
              color: isEarned ? const Color(0xFF0D9488) : const Color(0xFFEF4444), size: 18),
        ),
        const SizedBox(width: 16),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(shopName, style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
          Text(isEarned ? 'Points earned' : 'Points redeemed',
              style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
        ])),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(
            '${isEarned ? '+' : '-'}$pts pts',
            style: TextStyle(
              fontWeight: FontWeight.w900,
              fontSize: 14,
              color: isEarned ? const Color(0xFF0D9488) : const Color(0xFFEF4444),
            ),
          ),
          Text(date, style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8))),
        ]),
      ]),
    );
  }
}
