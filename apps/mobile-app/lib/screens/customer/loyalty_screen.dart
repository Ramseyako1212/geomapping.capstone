import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../services/rewards_service.dart';
import '../../utils/api_client.dart';
import '../../utils/responsive.dart';

class LoyaltyScreen extends StatefulWidget {
  final int reloadNonce;

  const LoyaltyScreen({super.key, this.reloadNonce = 0});

  @override
  State<LoyaltyScreen> createState() => _LoyaltyScreenState();
}

class _LoyaltyScreenState extends State<LoyaltyScreen> {
  final RewardsService _rewardsService = RewardsService();
  bool _isLoading = true;
  bool _loadInFlight = false;
  DateTime? _lastLoadedAt;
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
      // Soft refresh when returning to tab — skip if we just loaded.
      final fresh = _lastLoadedAt != null &&
          DateTime.now().difference(_lastLoadedAt!) < const Duration(seconds: 45);
      if (!fresh) _loadIfAllowed();
    }
  }

  Future<void> _loadIfAllowed() async {
    // isAuthenticated() already treats guest as unauthenticated.
    if (!await AuthService().isAuthenticated()) {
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
    if (_loadInFlight) return;
    _loadInFlight = true;

    final firstLoad = _rewards.isEmpty && _transactions.isEmpty;
    if (firstLoad) {
      setState(() {
        _isLoading = true;
        _error = null;
      });
    }

    try {
      // Parallel: rewards UI used to wait on history (extra round-trip).
      final results = await Future.wait([
        _rewardsService.getMyRewards(),
        _rewardsService.getServiceHistory(),
      ]);
      if (!mounted) return;

      final res = results[0];
      final histRes = results[1];

      if (res['status'] == 'success') {
        setState(() {
          _rewards = res['rewards'] as Map<String, dynamic>;
          _transactions = res['transactions'] as List<dynamic>;
          _shopWallets = res['shop_wallets'] as List<dynamic>? ?? [];
          _totalServices = res['total_services'] as int? ?? 0;
          _history =
              histRes['status'] == 'success' ? histRes['history'] as List<dynamic> : [];
          _isLoading = false;
          _error = null;
          _errorCode = null;
          _lastLoadedAt = DateTime.now();
        });
      } else {
        setState(() {
          _error = res['message']?.toString();
          _errorCode = res['code']?.toString();
          _isLoading = false;
        });
      }
    } finally {
      _loadInFlight = false;
    }
  }

  int get _balance => ((_rewards['current_balance'] ?? 0) as num).toInt();
  int get _totalEarned => ((_rewards['total_points_earned'] ?? 0) as num).toInt();
  int get _totalRedeemed =>
      ((_rewards['total_points_redeemed'] ?? 0) as num).toInt();

  String _fmtDate(String? raw) {
    if (raw == null) return '';
    final d = DateTime.tryParse(raw);
    if (d == null) return '';
    final local = d.toLocal();
    const mo = [
      '',
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec'
    ];
    return '${mo[local.month]} ${local.day}, ${local.year}';
  }

  Widget _sectionLabel(String text) {
    return Text(
      text,
      style: const TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w700,
        letterSpacing: 0.4,
        color: Color(0xFF64748B),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final pad = Responsive.pagePadding(context, vertical: 16);

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: const Text(
          'Benefits',
          style: TextStyle(
            fontWeight: FontWeight.w800,
            color: Color(0xFF0F172A),
            fontSize: 22,
            letterSpacing: -0.3,
          ),
        ),
        backgroundColor: const Color(0xFFF8FAFC),
        elevation: 0,
        centerTitle: false,
        toolbarHeight: 56,
        actions: [
          IconButton(
            icon: const Icon(LucideIcons.refreshCw, size: 20, color: Color(0xFF64748B)),
            onPressed: _loadIfAllowed,
          ),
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
                    padding: pad.copyWith(bottom: pad.bottom + 24),
                    child: Responsive.constrainedContent(
                      context: context,
                      maxWidth: 560,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          _buildBalanceCard(),
                          const SizedBox(height: 28),
                          _sectionLabel('Points by shop'),
                          const SizedBox(height: 10),
                          if (_shopWallets.isEmpty)
                            _emptyCard(
                              'No shop points yet. Complete a wash to earn points at that shop.',
                            )
                          else
                            ..._shopWallets.map(
                              (w) => _buildShopWalletCard(w as Map<String, dynamic>),
                            ),
                          const SizedBox(height: 28),
                          Row(
                            children: [
                              Expanded(
                                child: _buildBooster('Earned', '+$_totalEarned'),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: _buildBooster('Redeemed', '-$_totalRedeemed'),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: _buildBooster('Washes', '$_totalServices'),
                              ),
                            ],
                          ),
                          const SizedBox(height: 28),
                          _sectionLabel('How to redeem'),
                          const SizedBox(height: 10),
                          _buildRedeemGuide(),
                          const SizedBox(height: 28),
                          _sectionLabel('Activity'),
                          const SizedBox(height: 10),
                          if (_transactions.isEmpty)
                            _emptyCard('No points yet. Use a car wash to start earning.')
                          else
                            Container(
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: const Color(0xFFE2E8F0)),
                              ),
                              child: Column(
                                children: [
                                  for (var i = 0; i < _transactions.length; i++) ...[
                                    if (i > 0)
                                      const Divider(
                                        height: 1,
                                        thickness: 1,
                                        color: Color(0xFFF1F5F9),
                                        indent: 16,
                                        endIndent: 16,
                                      ),
                                    _buildTransactionItem(_transactions[i]),
                                  ],
                                ],
                              ),
                            ),
                          const SizedBox(height: 28),
                          _sectionLabel('Recent receipts'),
                          const SizedBox(height: 10),
                          if (_history.isEmpty)
                            _emptyCard('No service history yet.')
                          else
                            ..._history.map(
                              (record) => Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: _buildHistoryItem(record),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ),
                ),
    );
  }

  Widget _emptyCard(String message) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Text(
        message,
        style: const TextStyle(fontSize: 13, height: 1.4, color: Color(0xFF64748B)),
      ),
    );
  }

  Widget _buildRedeemGuide() {
    final steps = [
      ('1', 'Complete a wash', 'Earn points at that shop only.'),
      ('2', 'Points stay with the shop', 'Redeem only where you earned them.'),
      ('3', 'Apply when you book', 'Owners set their own discount rules.'),
    ];
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        children: steps.map((step) {
          return Padding(
            padding: const EdgeInsets.only(bottom: 14),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 24,
                  height: 24,
                  alignment: Alignment.center,
                  decoration: const BoxDecoration(
                    color: Color(0xFFECFDF5),
                    shape: BoxShape.circle,
                  ),
                  child: Text(
                    step.$1,
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                      color: Color(0xFF0D9488),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        step.$2,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                          color: Color(0xFF0F172A),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        step.$3,
                        style: const TextStyle(
                          fontSize: 12,
                          height: 1.35,
                          color: Color(0xFF64748B),
                        ),
                      ),
                    ],
                  ),
                ),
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
              size: 40,
              color: const Color(0xFF94A3B8),
            ),
            const SizedBox(height: 12),
            Text(
              _error!,
              textAlign: TextAlign.center,
              style: const TextStyle(color: Color(0xFF64748B), fontSize: 14),
            ),
            const SizedBox(height: 16),
            if (sessionExpired)
              ElevatedButton(
                onPressed: () => Navigator.pushNamed(context, '/login'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  foregroundColor: Colors.white,
                ),
                child: const Text('Sign in'),
              )
            else
              ElevatedButton(
                onPressed: _loadIfAllowed,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0D9488),
                  foregroundColor: Colors.white,
                ),
                child: const Text('Retry'),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildBalanceCard() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 18),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Total balance',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: Color(0xFF64748B),
            ),
          ),
          const SizedBox(height: 6),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                '$_balance',
                style: const TextStyle(
                  fontSize: 40,
                  fontWeight: FontWeight.w800,
                  color: Color(0xFF0F172A),
                  height: 1,
                  letterSpacing: -1,
                ),
              ),
              const Padding(
                padding: EdgeInsets.only(bottom: 6, left: 6),
                child: Text(
                  'pts',
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFF0D9488),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          const Text(
            'Points are per shop. Redeem only where you earned them.',
            style: TextStyle(fontSize: 12, height: 1.4, color: Color(0xFF64748B)),
          ),
        ],
      ),
    );
  }

  Widget _buildShopWalletCard(Map<String, dynamic> wallet) {
    final shop = wallet['shop_profiles'];
    final shopName = shop is Map ? (shop['shop_name']?.toString() ?? 'Shop') : 'Shop';
    final bal = ((wallet['current_balance'] ?? 0) as num).toInt();
    final earned = ((wallet['total_points_earned'] ?? 0) as num).toInt();
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  shopName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                    color: Color(0xFF0F172A),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  'Earned $earned pts',
                  style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                ),
              ],
            ),
          ),
          Text(
            '$bal pts',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15,
              color: Color(0xFF0D9488),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBooster(String label, String value) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        children: [
          Text(
            value,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w800,
              color: Color(0xFF0F172A),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: Color(0xFF64748B),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTransactionItem(dynamic tx) {
    final isEarned = tx['transaction_type'] == 'earned';
    final pts = tx['point_amount'] ?? 0;

    final sp = tx['shop_profiles'];
    String shopName = 'Shop';
    if (sp is List && sp.isNotEmpty) {
      shopName = sp[0]['shop_name'] ?? 'Shop';
    } else if (sp is Map) {
      shopName = sp['shop_name'] ?? 'Shop';
    }

    final date = _fmtDate(tx['transaction_date']?.toString());
    final ptsColor = isEarned ? const Color(0xFF0D9488) : const Color(0xFFDC2626);

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Container(
              width: 8,
              height: 8,
              decoration: BoxDecoration(color: ptsColor, shape: BoxShape.circle),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  shopName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                    color: Color(0xFF0F172A),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  isEarned ? 'Points earned' : 'Points redeemed',
                  style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                ),
                if (date.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    date,
                    style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(width: 12),
          Text(
            '${isEarned ? '+' : '−'}$pts',
            style: TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15,
              color: ptsColor,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildHistoryItem(dynamic record) {
    final shopName = record['shop_profiles']?['shop_name'] ?? 'Shop';
    final serviceName = record['services']?['service_name'] ?? 'Service';
    final date = _fmtDate(record['service_end_time']?.toString());
    final originalPrice =
        double.tryParse(record['original_price']?.toString() ?? '0.0') ?? 0.0;
    final discount =
        double.tryParse(record['discount_amount']?.toString() ?? '0.0') ?? 0.0;
    final finalPaid =
        double.tryParse(record['final_amount_paid']?.toString() ?? '0.0') ?? 0.0;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      shopName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                        color: Color(0xFF0F172A),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      serviceName,
                      style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                    ),
                  ],
                ),
              ),
              Text(
                date,
                style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
              ),
            ],
          ),
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 12),
            child: Divider(height: 1, color: Color(0xFFF1F5F9)),
          ),
          _receiptRow('Subtotal', '₱${originalPrice.toStringAsFixed(2)}'),
          if (discount > 0)
            _receiptRow(
              'Discount',
              '-₱${discount.toStringAsFixed(2)}',
              isDiscount: true,
            ),
          _receiptRow(
            'Total paid',
            '₱${finalPaid.toStringAsFixed(2)}',
            isBold: true,
          ),
        ],
      ),
    );
  }

  Widget _receiptRow(
    String label,
    String value, {
    bool isDiscount = false,
    bool isBold = false,
  }) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              color: isDiscount ? const Color(0xFF0D9488) : const Color(0xFF64748B),
            ),
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 12,
              fontWeight: isBold ? FontWeight.w700 : FontWeight.w500,
              color: isBold
                  ? const Color(0xFF0F172A)
                  : (isDiscount ? const Color(0xFF0D9488) : const Color(0xFF0F172A)),
            ),
          ),
        ],
      ),
    );
  }
}
