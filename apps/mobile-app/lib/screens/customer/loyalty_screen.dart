import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../services/rewards_service.dart';
import '../../utils/api_client.dart';

class LoyaltyScreen extends StatefulWidget {
  final int reloadNonce;

  const LoyaltyScreen({super.key, this.reloadNonce = 0});

  @override
  State<LoyaltyScreen> createState() => _LoyaltyScreenState();
}

class _LoyaltyScreenState extends State<LoyaltyScreen> {
  final RewardsService _rewardsService = RewardsService();
  bool _isLoading = true;
  String? _error;
  String? _errorCode;

  Map<String, dynamic> _rewards = {};
  List<dynamic> _transactions = [];
  List<dynamic> _history = [];
  List<dynamic> _shopWallets = [];
  int _totalServices = 0;

  @override
  void initState() {
    super.initState();
    _loadIfAllowed();
  }

  @override
  void didUpdateWidget(LoyaltyScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.reloadNonce != oldWidget.reloadNonce) {
      _loadIfAllowed();
    }
  }

  Future<void> _loadIfAllowed() async {
    if (await AuthService().isGuestMode() || !await AuthService().isAuthenticated()) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _error = null;
        _errorCode = null;
      });
      return;
    }
    await _load();
  }

  Future<void> _load() async {
    final firstLoad = _rewards.isEmpty;
    if (firstLoad) setState(() { _isLoading = true; _error = null; });
    final res = await _rewardsService.getMyRewards();
    final histRes = await _rewardsService.getServiceHistory();
    if (!mounted) return;
    if (res['status'] == 'success') {
      setState(() {
        _rewards = res['rewards'] as Map<String, dynamic>;
        _transactions = res['transactions'] as List<dynamic>;
        _shopWallets = res['shop_wallets'] as List<dynamic>? ?? [];
        _totalServices = res['total_services'] as int? ?? 0;
        _history = histRes['status'] == 'success' ? histRes['history'] as List<dynamic> : [];
        _isLoading = false;
      });
    } else {
      setState(() {
        _error = res['message']?.toString();
        _errorCode = res['code']?.toString();
        _isLoading = false;
      });
    }
  }

  int get _balance => ((_rewards['current_balance'] ?? 0) as num).toInt();
  int get _totalEarned => ((_rewards['total_points_earned'] ?? 0) as num).toInt();
  int get _totalRedeemed => ((_rewards['total_points_redeemed'] ?? 0) as num).toInt();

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
          IconButton(icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF64748B)), onPressed: _loadIfAllowed),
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
                      _buildBalanceCard(),
                      const SizedBox(height: 24),
                      const Text('POINTS BY SHOP', style: TextStyle(
                          fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 2.0, color: Color(0xFF94A3B8))),
                      const SizedBox(height: 12),
                      if (_shopWallets.isEmpty)
                        Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(16),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(color: const Color(0xFFE2E8F0)),
                          ),
                          child: const Text(
                            'No shop points yet. Complete a wash to earn points at that shop.',
                            style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                          ),
                        )
                      else
                        ..._shopWallets.map((w) => _buildShopWalletCard(w as Map<String, dynamic>)),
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

                      // ── How to Redeem ─────────────────────────────────
                      const Text('HOW TO REDEEM', style: TextStyle(
                          fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 2.0, color: Color(0xFF94A3B8))),
                      const SizedBox(height: 12),
                      _buildRedeemGuide(),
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

                      const SizedBox(height: 32),

                      // ── Service History (Receipts) ────────────────────
                      const Text('RECENT RECEIPTS', style: TextStyle(
                          fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 2.0, color: Color(0xFF94A3B8))),
                      const SizedBox(height: 16),
                      if (_history.isEmpty)
                        const Center(child: Text('No service history yet.', style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12)))
                      else
                        ..._history.map((record) => Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: _buildHistoryItem(record),
                        )),
                    ]),
                  ),
                ),
    );
  }

  Widget _buildRedeemGuide() {
    final steps = [
      (LucideIcons.car, 'Book & complete a car wash', 'You earn points at that shop only (owner sets how many per service).'),
      (LucideIcons.store, 'Points stay with the shop', 'Tesoro points can only be redeemed at Tesoro — not at other car washes.'),
      (LucideIcons.tag, 'Redeem when you book', 'Use that shop’s wallet for a discount. Each owner sets min points and pts-per-% off.'),
    ];
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        children: steps.asMap().entries.map((e) {
          final i = e.key;
          final step = e.value;
          return Padding(
            padding: EdgeInsets.only(bottom: i < steps.length - 1 ? 16 : 0),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 36, height: 36,
                  decoration: BoxDecoration(
                    color: const Color(0xFF0D9488).withOpacity(0.1),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(step.$1, color: const Color(0xFF0D9488), size: 18),
                ),
                const SizedBox(width: 12),
                Expanded(child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(step.$2, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF0F172A))),
                    const SizedBox(height: 2),
                    Text(step.$3, style: const TextStyle(fontSize: 12, color: Color(0xFF64748B))),
                  ],
                )),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildError() {
    final sessionExpired = isSessionExpiredResult({
      if (_errorCode != null) 'code': _errorCode,
      'message': _error ?? '',
    });
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(
              sessionExpired ? LucideIcons.logOut : LucideIcons.wifiOff,
              size: 48,
              color: const Color(0xFF94A3B8),
            ),
            const SizedBox(height: 12),
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: const TextStyle(color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 12),
            if (sessionExpired)
              ElevatedButton.icon(
                onPressed: () => Navigator.pushNamed(context, '/login'),
                icon: const Icon(LucideIcons.logIn),
                label: const Text('Sign in'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  foregroundColor: Colors.white,
                ),
              )
            else
              ElevatedButton.icon(
                onPressed: _loadIfAllowed,
                icon: const Icon(LucideIcons.refreshCw),
                label: const Text('Retry'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  foregroundColor: Colors.white,
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildBalanceCard() {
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
            const Text('TOTAL ACROSS SHOPS', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold,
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
            child: const Icon(LucideIcons.gift, color: Color(0xFF2563EB), size: 32),
          ),
        ]),
        const Divider(height: 32),
        const Text('HOW IT WORKS', style: TextStyle(fontSize: 10, fontWeight: FontWeight.bold, color: Color(0xFF94A3B8), letterSpacing: 0.5)),
        const SizedBox(height: 8),
        Row(children: [
          const Icon(LucideIcons.info, size: 14, color: Color(0xFF0D9488)),
          const SizedBox(width: 8),
          const Expanded(
            child: Text(
              'Points are per shop. Redeem Tesoro points only at Tesoro. Each owner sets their own discount rules.',
              style: TextStyle(fontSize: 12, color: Color(0xFF475569), fontWeight: FontWeight.w500),
            ),
          ),
        ]),
      ]),
    );
  }

  Widget _buildShopWalletCard(Map<String, dynamic> wallet) {
    final shop = wallet['shop_profiles'];
    final shopName = shop is Map
        ? (shop['shop_name']?.toString() ?? 'Shop')
        : 'Shop';
    final bal = ((wallet['current_balance'] ?? 0) as num).toInt();
    final earned = ((wallet['total_points_earned'] ?? 0) as num).toInt();
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: const Color(0xFFECFDF5),
              borderRadius: BorderRadius.circular(12),
            ),
            child: const Icon(LucideIcons.store, size: 18, color: Color(0xFF0D9488)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(shopName, style: const TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF0F172A))),
                const SizedBox(height: 2),
                Text('Earned $earned pts here', style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
              ],
            ),
          ),
          Text(
            '$bal pts',
            style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: Color(0xFF0D9488)),
          ),
        ],
      ),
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
    
    final sp = tx['shop_profiles'];
    String shopName = 'Shop';
    if (sp is List && sp.isNotEmpty) shopName = sp[0]['shop_name'] ?? 'Shop';
    else if (sp is Map) shopName = sp['shop_name'] ?? 'Shop';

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

  Widget _buildHistoryItem(dynamic record) {
    final shopName = record['shop_profiles']?['shop_name'] ?? 'Shop';
    final serviceName = record['services']?['service_name'] ?? 'Service';
    final date = _fmtDate(record['service_end_time']?.toString());
    final originalPrice = double.tryParse(record['original_price']?.toString() ?? '0.0') ?? 0.0;
    final discount = double.tryParse(record['discount_amount']?.toString() ?? '0.0') ?? 0.0;
    final finalPaid = double.tryParse(record['final_amount_paid']?.toString() ?? '0.0') ?? 0.0;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20),
          border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Column(children: [
        Row(children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(12)),
            child: const Icon(LucideIcons.fileText, color: Color(0xFF475569), size: 18),
          ),
          const SizedBox(width: 16),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(shopName, style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
            Text(serviceName, style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
          ])),
          Text(date, style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8))),
        ]),
        const Divider(height: 24),
        _receiptRow('Subtotal', '₱${originalPrice.toStringAsFixed(2)}'),
        if (discount > 0) _receiptRow('Discount', '-₱${discount.toStringAsFixed(2)}', isDiscount: true),
        _receiptRow('Total Paid', '₱${finalPaid.toStringAsFixed(2)}', isBold: true),
      ]),
    );
  }

  Widget _receiptRow(String label, String value, {bool isDiscount = false, bool isBold = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Text(label, style: TextStyle(fontSize: 12, color: isDiscount ? const Color(0xFF0D9488) : const Color(0xFF64748B))),
        Text(value, style: TextStyle(
          fontSize: 12, 
          fontWeight: isBold ? FontWeight.bold : FontWeight.normal,
          color: isBold ? const Color(0xFF0F172A) : (isDiscount ? const Color(0xFF0D9488) : const Color(0xFF0F172A)),
        )),
      ]),
    );
  }
}
