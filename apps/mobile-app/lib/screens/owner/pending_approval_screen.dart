import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_registration_service.dart';

class PendingApprovalScreen extends StatefulWidget {
  const PendingApprovalScreen({super.key});

  @override
  State<PendingApprovalScreen> createState() => _PendingApprovalScreenState();
}

class _PendingApprovalScreenState extends State<PendingApprovalScreen> {
  final OwnerRegistrationService _service = OwnerRegistrationService();
  bool _isLoading = false;
  String? _message;
  String _status = 'pending';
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

  Future<void> _refreshStatus() async {
    setState(() {
      _isLoading = true;
      _message = null;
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

      setState(() {
        _isLoading = false;
        final parsed = _service.parseReviewNotes(latest?['review_notes']);
        _rejectionFields = (parsed['fields'] as List).map((e) => e.toString()).toList();
        _requiredFixes = (parsed['required_fixes'] as List).map((e) => e.toString()).toList();
        _message = (parsed['message'] ?? parsed['raw_text'])?.toString();
      });
      return;
    }

    setState(() {
      _isLoading = false;
      _message = result['message']?.toString() ?? 'Failed to refresh status.';
    });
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
        title: const Text(
          'Awaiting Approval',
          style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold),
        ),
      ),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(LucideIcons.shieldCheck, size: 52, color: Color(0xFF0D9488)),
              const SizedBox(height: 12),
              const Text(
                'Your shop registration was submitted.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
              ),
              const SizedBox(height: 8),
              Text(
                'Current status: ${_status.toUpperCase()}',
                style: const TextStyle(color: Color(0xFF64748B)),
              ),
              if (_message != null) ...[
                const SizedBox(height: 12),
                Text(
                  _message!,
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Color(0xFF334155)),
                ),
              ],
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: _isLoading ? null : _refreshStatus,
                  icon: _isLoading
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(LucideIcons.refreshCw),
                  label: const Text('CHECK APPROVAL STATUS'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                ),
              ),
              if (_status == 'rejected') ...[
                if (_rejectionFields.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      border: Border.all(color: const Color(0xFFFECACA)),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'What needs fixing:',
                          style: TextStyle(
                            color: Color(0xFF991B1B),
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 8),
                        ..._rejectionFields.map(
                          (code) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text('• ', style: TextStyle(color: Color(0xFF991B1B))),
                                Expanded(
                                  child: Text(
                                    _fieldLabels[code] ?? code,
                                    style: const TextStyle(color: Color(0xFF7F1D1D)),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                if (_requiredFixes.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFFFBEB),
                      border: Border.all(color: const Color(0xFFFDE68A)),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Required fixes:',
                          style: TextStyle(
                            color: Color(0xFF92400E),
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 8),
                        ..._requiredFixes.map(
                          (line) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text('• ', style: TextStyle(color: Color(0xFF92400E))),
                                Expanded(
                                  child: Text(
                                    line,
                                    style: const TextStyle(color: Color(0xFF78350F)),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 10),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: () => Navigator.pushReplacementNamed(context, '/owner-shop-registration'),
                    child: const Text('EDIT & RESUBMIT SHOP DETAILS'),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

