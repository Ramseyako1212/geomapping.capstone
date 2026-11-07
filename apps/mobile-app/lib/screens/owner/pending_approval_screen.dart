import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../services/owner_registration_service.dart';
import '../../utils/web_typography.dart';
import '../../widgets/web_cta_button.dart';

class PendingApprovalScreen extends StatefulWidget {
  const PendingApprovalScreen({super.key});

  @override
  State<PendingApprovalScreen> createState() => _PendingApprovalScreenState();
}

class _PendingApprovalScreenState extends State<PendingApprovalScreen> {
  final OwnerRegistrationService _service = OwnerRegistrationService();
  final AuthService _authService = AuthService();
  bool _isLoading = true;
  String? _errorMessage;
  String? _adminMessage;
  String _status = 'pending';
  int _rejectionCount = 0;
  List<String> _rejectionFields = [];
  List<String> _requiredFixes = [];

  static const Map<String, String> _fieldLabels = {
    'shop_name': 'Shop name',
    'shop_address': 'Shop address',
    'latitude_longitude': 'Shop location coordinates',
    'business_permit_url': 'Business permit photo',
    'personal_id_front_url': 'Personal ID front photo',
    'personal_id_back_url': 'Personal ID back photo',
    'shop_photo_url': 'Shop photo',
    'contact_number': 'Contact number',
    'other': 'Other issue',
  };

  bool get _isRejected => _status == 'rejected';
  bool get _needsOwnerAction => _status == 'under_review';

  Future<void> _refreshStatus() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    final result = await _service.getRegistrationStatus();
    if (!mounted) return;

    if (result['status'] == 'success') {
      final data = result['data'] as Map<String, dynamic>;
      final ownerStatus = (data['owner_registration_status'] ?? '').toString().toLowerCase();
      final latest = data['latest_shop_registration'] as Map<String, dynamic>?;
      final latestStatus = (latest?['status'] ?? '').toString().toLowerCase();
      _status = latestStatus.isNotEmpty ? latestStatus : ownerStatus;

      if (_status == 'approved' || ownerStatus == 'approved') {
        Navigator.pushReplacementNamed(context, '/owner-dashboard');
        return;
      }

      if (latest == null || latestStatus.isEmpty) {
        Navigator.pushReplacementNamed(context, '/owner-shop-registration');
        return;
      }

      setState(() {
        _isLoading = false;
        _rejectionCount = (data['rejection_count'] as num?)?.toInt() ?? 0;
        final parsed = _service.parseReviewNotes(latest?['review_notes']);
        _rejectionFields = (parsed['fields'] as List).map((e) => e.toString()).toList();
        _requiredFixes = (parsed['required_fixes'] as List).map((e) => e.toString()).toList();
        _adminMessage = (parsed['message'] ?? parsed['raw_text'])?.toString();
      });
      return;
    }

    setState(() {
      _isLoading = false;
      _errorMessage = result['message']?.toString() ?? 'Failed to refresh status.';
    });
  }

  Future<void> _signOut() async {
    await _authService.signOut();
    if (!mounted) return;
    Navigator.of(context, rootNavigator: true).pushNamedAndRemoveUntil('/', (route) => false);
  }

  @override
  void initState() {
    super.initState();
    _refreshStatus();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: Colors.white,
        elevation: 0,
        centerTitle: true,
        title: Text(
          _isRejected
              ? 'Registration Not Approved'
              : (_status == 'under_review' ? 'Updates Requested' : 'Awaiting Approval'),
          style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold),
        ),
      ),
      body: SafeArea(
        child: (!_isRejected && !_needsOwnerAction)
                ? LayoutBuilder(
                    builder: (context, constraints) {
                      return SingleChildScrollView(
                        padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
                        child: ConstrainedBox(
                          constraints: BoxConstraints(
                            minHeight: constraints.maxHeight - 56,
                          ),
                          child: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              _buildStatusHeader(),
                              if (_errorMessage != null) ...[
                                const SizedBox(height: 16),
                                _InfoCard(
                                  title: 'Could not refresh status',
                                  items: [_errorMessage!],
                                  background: const Color(0xFFFEF2F2),
                                  border: const Color(0xFFFECACA),
                                  titleColor: const Color(0xFF991B1B),
                                  textColor: const Color(0xFF7F1D1D),
                                ),
                              ],
                              const SizedBox(height: 28),
                              WebCtaButton(
                                label: 'CHECK APPROVAL STATUS',
                                onPressed: _isLoading ? null : _refreshStatus,
                                backgroundColor: const Color(0xFF0D9488),
                                textColor: Colors.white,
                                icon: LucideIcons.refreshCw,
                                isLoading: _isLoading,
                                wrapLabel: true,
                                fontSize: 13,
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  )
                : SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _buildStatusHeader(),
              if (_errorMessage != null) ...[
                const SizedBox(height: 16),
                _InfoCard(
                  title: 'Could not refresh status',
                  items: [_errorMessage!],
                  background: const Color(0xFFFEF2F2),
                  border: const Color(0xFFFECACA),
                  titleColor: const Color(0xFF991B1B),
                  textColor: const Color(0xFF7F1D1D),
                ),
              ],
              if (_isRejected) ...[
                if (_rejectionCount > 0) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFFCA5A5)),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Icon(LucideIcons.alertTriangle, size: 16, color: Color(0xFFDC2626)),
                        const SizedBox(width: 8),
                        Text(
                          _rejectionCount >= 3
                              ? 'Total Times Application Rejected: $_rejectionCount of 3 (Maximum Reached — Application Closed)'
                              : 'Total Times Application Rejected: $_rejectionCount of 3 (${3 - _rejectionCount} attempts remaining)',
                          style: const TextStyle(fontSize: 13, fontWeight: FontWeight.bold, color: Color(0xFF991B1B)),
                        ),
                      ],
                    ),
                  ),
                ],
                if (_adminMessage != null && _adminMessage!.trim().isNotEmpty) ...[
                  const SizedBox(height: 16),
                  _InfoCard(
                    title: 'Admin note',
                    items: [_adminMessage!],
                    background: const Color(0xFFFEF2F2),
                    border: const Color(0xFFFECACA),
                    titleColor: const Color(0xFF991B1B),
                    textColor: const Color(0xFF7F1D1D),
                    bulleted: false,
                  ),
                ],
                const SizedBox(height: 16),
                const _InfoCard(
                  title: 'What this means',
                  items: [
                    'You may resume your application, update your shop details, and resubmit for approval',
                    'Account creation is allowed one time — update your existing application instead of creating a new account',
                    'Carefully review the admin note above before resubmitting',
                  ],
                  background: Color(0xFFF8FAFC),
                  border: Color(0xFFE2E8F0),
                  titleColor: Color(0xFF0F172A),
                  textColor: Color(0xFF475569),
                ),
                const SizedBox(height: 20),
                if (_rejectionCount < 3) ...[
                  WebCtaButton(
                    label: 'RESUME APPLICATION / EDIT DETAILS (Attempt ${_rejectionCount + 1} of 3)',
                    onPressed: () =>
                        Navigator.pushReplacementNamed(context, '/owner-shop-registration'),
                    backgroundColor: const Color(0xFF0D9488),
                    textColor: Colors.white,
                    icon: LucideIcons.pencil,
                    wrapLabel: true,
                    fontSize: 13,
                  ),
                  const SizedBox(height: 12),
                ],
                WebCtaButton(
                  label: 'CHECK APPROVAL STATUS',
                  onPressed: _isLoading ? null : _refreshStatus,
                  backgroundColor: Colors.white,
                  textColor: const Color(0xFF0D9488),
                  borderColor: const Color(0xFF0D9488),
                  icon: LucideIcons.refreshCw,
                  isLoading: _isLoading,
                  wrapLabel: true,
                  fontSize: 13,
                ),
                const SizedBox(height: 12),
                WebCtaButton(
                  label: 'SIGN OUT',
                  onPressed: _signOut,
                  backgroundColor: Colors.white,
                  textColor: const Color(0xFF64748B),
                  borderColor: const Color(0xFFE2E8F0),
                  icon: LucideIcons.logOut,
                  wrapLabel: true,
                  fontSize: 13,
                ),
              ] else if (_needsOwnerAction) ...[
                if (_adminMessage != null && _adminMessage!.trim().isNotEmpty) ...[
                  const SizedBox(height: 16),
                  _InfoCard(
                    title: 'Admin note',
                    items: [_adminMessage!],
                    background: const Color(0xFFFEF2F2),
                    border: const Color(0xFFFECACA),
                    titleColor: const Color(0xFF991B1B),
                    textColor: const Color(0xFF7F1D1D),
                    bulleted: false,
                  ),
                ],
                if (_rejectionFields.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  _InfoCard(
                    title: 'What needs fixing',
                    items: _rejectionFields
                        .map((code) => _fieldLabels[code] ?? code)
                        .toList(),
                    background: const Color(0xFFFEF2F2),
                    border: const Color(0xFFFECACA),
                    titleColor: const Color(0xFF991B1B),
                    textColor: const Color(0xFF7F1D1D),
                  ),
                ],
                if (_requiredFixes.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  _InfoCard(
                    title: 'Required fixes',
                    items: _requiredFixes,
                    background: const Color(0xFFFFFBEB),
                    border: const Color(0xFFFDE68A),
                    titleColor: const Color(0xFF92400E),
                    textColor: const Color(0xFF78350F),
                  ),
                ],
                const SizedBox(height: 20),
                WebCtaButton(
                  label: 'EDIT & RESUBMIT SHOP DETAILS',
                  onPressed: () =>
                      Navigator.pushReplacementNamed(context, '/owner-shop-registration'),
                  backgroundColor: const Color(0xFF0D9488),
                  textColor: Colors.white,
                  icon: LucideIcons.pencil,
                  wrapLabel: true,
                  fontSize: 13,
                ),
                const SizedBox(height: 12),
                WebCtaButton(
                  label: 'CHECK APPROVAL STATUS',
                  onPressed: _isLoading ? null : _refreshStatus,
                  backgroundColor: Colors.white,
                  textColor: const Color(0xFF0D9488),
                  borderColor: const Color(0xFF0D9488),
                  icon: LucideIcons.refreshCw,
                  isLoading: _isLoading,
                  wrapLabel: true,
                  fontSize: 13,
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStatusHeader() {
    final icon = _isRejected
        ? LucideIcons.shieldOff
        : (_needsOwnerAction ? LucideIcons.shieldOff : LucideIcons.shieldCheck);
    final iconColor = _isRejected
        ? const Color(0xFFDC2626)
        : (_needsOwnerAction ? const Color(0xFFD97706) : const Color(0xFF0D9488));
    final iconBg = _isRejected
        ? const Color(0xFFFEF2F2)
        : (_needsOwnerAction ? const Color(0xFFFFFBEB) : const Color(0xFFCCFBF1));
    final statusColor = _isRejected
        ? const Color(0xFFB91C1C)
        : (_needsOwnerAction ? const Color(0xFFB45309) : const Color(0xFF0F766E));
    final statusBg = _isRejected
        ? const Color(0xFFFEE2E2)
        : (_needsOwnerAction ? const Color(0xFFFEF3C7) : const Color(0xFFCCFBF1));

    return Column(
      children: [
        Container(
          width: 88,
          height: 88,
          decoration: BoxDecoration(color: iconBg, shape: BoxShape.circle),
          child: Icon(icon, size: 42, color: iconColor),
        ),
        const SizedBox(height: 16),
        Text(
          _isRejected
              ? 'Your shop registration was not approved.'
              : (_needsOwnerAction
                  ? 'Admin returned your application for updates.'
                  : 'Your shop registration was submitted.'),
          textAlign: TextAlign.center,
          style: WebTypography.roboto(
            color: const Color(0xFF0F172A),
            fontSize: 18,
            fontWeight: FontWeight.w800,
            height: 1.3,
          ),
        ),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          decoration: BoxDecoration(
            color: statusBg,
            borderRadius: BorderRadius.circular(999),
          ),
          child: Text(
            _needsOwnerAction ? 'RETURNED' : _status.toUpperCase(),
            textAlign: TextAlign.center,
            style: WebTypography.roboto(
              color: statusColor,
              fontSize: 12,
              fontWeight: FontWeight.w800,
              letterSpacing: 1.1,
            ),
          ),
        ),
        const SizedBox(height: 10),
        Text(
          _isRejected
              ? 'This decision is final. Contact support if you have questions.'
              : (_needsOwnerAction
                  ? 'Fix the items below and resubmit so admin can review again.'
                  : 'We’ll notify you once an admin reviews your shop.'),
          textAlign: TextAlign.center,
          style: const TextStyle(color: Color(0xFF64748B), height: 1.4),
        ),
      ],
    );
  }
}

class _InfoCard extends StatelessWidget {
  const _InfoCard({
    required this.title,
    required this.items,
    required this.background,
    required this.border,
    required this.titleColor,
    required this.textColor,
    this.bulleted = true,
  });

  final String title;
  final List<String> items;
  final Color background;
  final Color border;
  final Color titleColor;
  final Color textColor;
  final bool bulleted;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: background,
        border: Border.all(color: border),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        children: [
          Text(
            title,
            textAlign: TextAlign.center,
            style: TextStyle(
              color: titleColor,
              fontWeight: FontWeight.w800,
              fontSize: 14,
            ),
          ),
          const SizedBox(height: 10),
          ...items.map(
            (line) => Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Text(
                bulleted ? '• $line' : line,
                textAlign: TextAlign.center,
                style: TextStyle(color: textColor, height: 1.35),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
