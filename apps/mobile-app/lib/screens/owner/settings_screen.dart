import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';
import '../../services/auth_service.dart';
import '../../utils/phone_util.dart';
import 'operating_hours_screen.dart';
import 'feedback_insights_screen.dart';
import 'owner_profile_screen.dart';


class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final OwnerDashboardService _service = OwnerDashboardService();
  final AuthService _authService = AuthService();
  Map<String, dynamic> _settings = {};
  bool _isLoading = true;
  bool _isSaving = false;
  bool _canSwitchToCustomer = false;
  bool _switchingRole = false;
  String _ownerName = '';
  String _ownerEmail = '';
  String _ownerPhone = '';
  String _ownerPhoto = '';

  // Controllers
  late TextEditingController _rulesCtrl;
  late TextEditingController _washingBaysCtrl;
  late TextEditingController _bayBufferCtrl;

  // Loyalty Settings
  bool _enableLoyalty = false;
  late TextEditingController _minPointsCtrl;
  late TextEditingController _pointsPerPercentCtrl;

  @override
  void initState() {
    super.initState();
    _rulesCtrl = TextEditingController();
    _washingBaysCtrl = TextEditingController(text: '1');
    _bayBufferCtrl = TextEditingController(text: '5');
    _minPointsCtrl = TextEditingController(text: '10');
    _pointsPerPercentCtrl = TextEditingController(text: '10');
    _loadSettings();
    _loadOwnerProfile();
    _loadLinkedProfiles();
  }

  @override
  void dispose() {
    _rulesCtrl.dispose();
    _washingBaysCtrl.dispose();
    _bayBufferCtrl.dispose();
    _minPointsCtrl.dispose();
    _pointsPerPercentCtrl.dispose();
    super.dispose();
  }

  Future<void> _openOwnerProfile() async {
    await Navigator.push(
      context,
      MaterialPageRoute(builder: (context) => const OwnerProfileScreen()),
    );
    if (mounted) _loadOwnerProfile();
  }

  Future<void> _loadLinkedProfiles() async {
    final me = await _authService.fetchAuthMe();
    if (!mounted || me['status'] != 'success') return;
    final linked = me['linked_profiles'];
    setState(() {
      _canSwitchToCustomer = linked is Map && linked['has_customer'] == true;
    });
  }

  Future<void> _switchToCustomer() async {
    setState(() => _switchingRole = true);
    final result = await _authService.switchRole('customer');
    if (!mounted) return;
    setState(() => _switchingRole = false);
    if (result['status'] == 'success') {
      Navigator.of(context, rootNavigator: true)
          .pushNamedAndRemoveUntil('/user-dashboard', (route) => false);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            result['message']?.toString() ?? 'Could not switch to customer',
          ),
          backgroundColor: Colors.red,
        ),
      );
    }
  }

  Future<void> _loadOwnerProfile() async {
    final profile = await _authService.getUserProfile();
    final cachedEmail = await _authService.getUserEmail();
    if (!mounted) return;
    final photo = profile['photo_url'] ?? profile['profile_picture'] ?? profile['profile_image_url'];
    setState(() {
      _ownerName = (profile['full_name'] ?? '').toString().trim();
      _ownerEmail = (profile['email'] ?? cachedEmail).toString().trim();
      _ownerPhone = (profile['contact_number'] ?? '').toString().trim();
      _ownerPhoto = (photo ?? '').toString().trim();
    });
  }

  String get _ownerInitials {
    if (_ownerName.isEmpty) return 'O';
    final parts = _ownerName.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.length == 1) return parts.first[0].toUpperCase();
    return '${parts.first[0]}${parts.last[0]}'.toUpperCase();
  }

  String get _ownerSubtitle {
    if (_ownerEmail.isNotEmpty) return _ownerEmail;
    if (_ownerPhone.isNotEmpty) {
      final national = nationalFromStored(_ownerPhone);
      if (national.length == 10) {
        return '+63 ${national.substring(0, 3)} ${national.substring(3, 6)} ${national.substring(6)}';
      }
      return _ownerPhone;
    }
    return 'Tap to view your account details';
  }

  Future<void> _loadSettings() async {
    setState(() => _isLoading = true);
    final result = await _service.getSettings();
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (result['status'] == 'success') {
        _settings = ((result['data'] as Map)['settings'] ?? {}) as Map<String, dynamic>;
        _rulesCtrl.text = _settings['rules_description'] ?? '';
        _washingBaysCtrl.text = '${_settings['washing_bays'] ?? 1}';
        _bayBufferCtrl.text = '${_settings['bay_buffer_minutes'] ?? 5}';
        _minPointsCtrl.text = '${_settings['min_points_for_redemption'] ?? 10}';
        _pointsPerPercentCtrl.text = '${_settings['reward_value'] ?? 10}';
        // Use grants_reward_points as the standard loyalty toggle
        _enableLoyalty = _settings['grants_reward_points'] == true || _settings['grants_reward_points'] == 1;
      }
    });
  }

  Future<void> _saveSettings() async {
    final bays = int.tryParse(_washingBaysCtrl.text.trim());
    final buffer = int.tryParse(_bayBufferCtrl.text.trim());
    if (bays == null || bays < 1 || bays > 20) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Washing bays must be between 1 and 20'), backgroundColor: Colors.red),
      );
      return;
    }
    if (buffer == null || buffer < 0 || buffer > 60) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Bay buffer must be between 0 and 60 minutes'), backgroundColor: Colors.red),
      );
      return;
    }
    final minPts = int.tryParse(_minPointsCtrl.text.trim());
    final ptsPerPct = int.tryParse(_pointsPerPercentCtrl.text.trim());
    if (minPts == null || minPts < 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Minimum redeem points must be 0 or more'), backgroundColor: Colors.red),
      );
      return;
    }
    if (ptsPerPct == null || ptsPerPct < 1 || ptsPerPct > 100) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Points per 1% discount must be 1–100'), backgroundColor: Colors.red),
      );
      return;
    }

    final loyaltyLine = _enableLoyalty
        ? 'Loyalty on: min $minPts pts to redeem, $ptsPerPct pts = 1% off.'
        : 'Loyalty rewards will be turned off for your shop.';
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Save Settings'),
        content: Text(
          'Save shop settings?\n\n'
          'Washing bays: $bays\n'
          'Bay buffer: $buffer min\n'
          '$loyaltyLine',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488)),
            child: const Text('Save', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (proceed != true || !mounted) return;

    setState(() => _isSaving = true);
    final result = await _service.updateSettings({
      'rules_description': _rulesCtrl.text.trim(),
      'washing_bays': bays,
      'bay_buffer_minutes': buffer,
      'grants_reward_points': _enableLoyalty,
      'accepts_point_redemption': _enableLoyalty,
      'min_points_for_redemption': minPts,
      'reward_type': 'percent',
      'reward_value': ptsPerPct,
    });
    if (!mounted) return;
    setState(() => _isSaving = false);
    if (result['status'] == 'success') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Settings saved!'), backgroundColor: Color(0xFF10B981)),
      );
      _loadSettings(); // Reload to confirm state
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(result['message'] ?? 'Failed to save'), backgroundColor: Colors.red),
      );
    }
  }

  Future<void> _logout() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Log Out'),
        content: const Text('Are you sure you want to log out?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Log Out', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    await _authService.signOut();
    if (!mounted) return;
    
    // Safely defer navigation to prevent '_dependents.isEmpty' assertion error
    Future.microtask(() {
      if (mounted) {
        Navigator.of(context, rootNavigator: true)
            .pushNamedAndRemoveUntil('/', (route) => false);
      }
    });
  }

  InputDecoration _inputDecor(String label, {IconData? icon}) => InputDecoration(
    labelText: label,
    prefixIcon: icon != null ? Icon(icon, size: 18) : null,
    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
  );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white, elevation: 0,
        title: const Text('Settings', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                GestureDetector(
                  onTap: _openOwnerProfile,
                  child: Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Color(0xFF0D9488), Color(0xFF0F766E)]),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Row(
                      children: [
                        CircleAvatar(
                          radius: 28,
                          backgroundColor: Colors.white,
                          backgroundImage: _ownerPhoto.isNotEmpty ? NetworkImage(_ownerPhoto) : null,
                          child: _ownerPhoto.isEmpty
                              ? Text(
                                  _ownerInitials,
                                  style: const TextStyle(
                                    color: Color(0xFF0D9488),
                                    fontWeight: FontWeight.bold,
                                    fontSize: 18,
                                  ),
                                )
                              : null,
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _ownerName.isEmpty ? 'Your profile' : _ownerName,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 18,
                                  fontWeight: FontWeight.bold,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                _ownerSubtitle,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(color: Colors.white70, fontSize: 13),
                              ),
                              const SizedBox(height: 8),
                              const Text(
                                'View profile',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const Icon(LucideIcons.chevronRight, color: Colors.white70, size: 20),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 16),

                // ── Queue Settings ─────────────────────────────────────────
                _sectionCard(
                  title: 'Queue Settings',
                  icon: LucideIcons.users,
                  children: [
                    TextField(
                      controller: _rulesCtrl,
                      decoration: _inputDecor('Queue Rules / Description', icon: LucideIcons.fileText),
                      maxLines: 3,
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _washingBaysCtrl,
                            keyboardType: TextInputType.number,
                            decoration: _inputDecor('Washing Bays', icon: LucideIcons.layoutGrid),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextField(
                            controller: _bayBufferCtrl,
                            keyboardType: TextInputType.number,
                            decoration: _inputDecor('Buffer (min)', icon: LucideIcons.timer),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Each bay handles one vehicle at a time. Buffer minutes are added between jobs for cleanup.',
                      style: TextStyle(fontSize: 12, color: Color(0xFF64748B), height: 1.35),
                    ),
                  ],
                ),

                const SizedBox(height: 16),

                // ── Shop Operations ────────────────────────────────────────
                _sectionCard(
                  title: 'Shop Operations',
                  icon: LucideIcons.settings,
                  children: [
                    _menuRow(
                      icon: LucideIcons.clock,
                      iconColor: const Color(0xFF0D9488),
                      title: 'Operational Hours',
                      description: 'Set when your shop is open for business',
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (context) => const OperatingHoursScreen()),
                        );
                      },
                    ),
                    const _RowDivider(),
                    _menuRow(
                      icon: LucideIcons.award,
                      iconColor: const Color(0xFFF59E0B),
                      title: 'Loyalty Points System',
                      description: _enableLoyalty
                          ? 'Customers earn & redeem points only at your shop'
                          : 'Loyalty rewards are turned off',
                      trailing: Transform.scale(
                        scale: 0.85,
                        child: Switch(
                          value: _enableLoyalty,
                          activeColor: Colors.white,
                          activeTrackColor: const Color(0xFF0D9488),
                          inactiveThumbColor: Colors.white,
                          inactiveTrackColor: const Color(0xFFBFCAD9),
                          onChanged: (val) => setState(() => _enableLoyalty = val),
                        ),
                      ),
                    ),
                    if (_enableLoyalty) ...[
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _minPointsCtrl,
                              keyboardType: TextInputType.number,
                              decoration: _inputDecor('Min pts to redeem', icon: LucideIcons.hash),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: TextField(
                              controller: _pointsPerPercentCtrl,
                              keyboardType: TextInputType.number,
                              decoration: _inputDecor('Pts per 1% off', icon: LucideIcons.percent),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'Example: ${int.tryParse(_pointsPerPercentCtrl.text) ?? 10} pts = 1% off, max 10% off '
                        '(${(int.tryParse(_pointsPerPercentCtrl.text) ?? 10) * 10} pts). '
                        'Points earned here can only be spent at your shop.',
                        style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), height: 1.35),
                      ),
                    ],
                    const _RowDivider(),
                    _menuRow(
                      icon: LucideIcons.messageSquare,
                      iconColor: const Color(0xFFEC4899),
                      title: 'Customer Feedback',
                      description: 'View reviews and sentiment analysis',
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (context) => const FeedbackInsightsScreen()),
                        );
                      },
                    ),
                  ],
                ),

                const SizedBox(height: 24),

                // Save Button
                SizedBox(
                  width: double.infinity, height: 52,
                  child: ElevatedButton.icon(
                    icon: _isSaving
                        ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : const Icon(LucideIcons.save, color: Colors.white),
                    label: Text(_isSaving ? 'Saving...' : 'Save Settings',
                        style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    onPressed: _isSaving ? null : _saveSettings,
                  ),
                ),

                const SizedBox(height: 32),

                // Account Section
                _sectionCard(
                  title: 'Account',
                  icon: LucideIcons.user,
                  children: [
                    _menuRow(
                      icon: LucideIcons.userCircle,
                      iconColor: const Color(0xFF0D9488),
                      title: 'My Profile',
                      description: 'View your name, email, and contact details',
                      onTap: _openOwnerProfile,
                    ),
                    if (_canSwitchToCustomer) ...[
                      const _RowDivider(),
                      ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(LucideIcons.user, color: Color(0xFF0D9488)),
                        title: Text(
                          _switchingRole ? 'Switching...' : 'Switch to Customer',
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                        onTap: _switchingRole ? null : _switchToCustomer,
                      ),
                    ],
                    const _RowDivider(),
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(LucideIcons.logOut, color: Colors.red),
                      title: const Text('Log Out', style: TextStyle(color: Colors.red, fontWeight: FontWeight.bold)),
                      onTap: _logout,
                    ),
                  ],
                ),

                const SizedBox(height: 80),
              ],
            ),
    );
  }

  Widget _sectionCard({required String title, required IconData icon, required List<Widget> children}) {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Icon(icon, size: 20, color: const Color(0xFF0D9488)),
            const SizedBox(width: 8),
            Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
          ]),
          const SizedBox(height: 16),
          ...children,
        ],
      ),
    );
  }

  /// A single labeled row inside a section card.
  /// Renders: [colored icon tile] · [TITLE / description] · [trailing widget]
  Widget _menuRow({
    required IconData icon,
    required Color iconColor,
    required String title,
    required String description,
    Widget? trailing,
    VoidCallback? onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: iconColor.withOpacity(0.12),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(icon, size: 20, color: iconColor),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF0F172A),
                      height: 1.2,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    description,
                    style: const TextStyle(
                      fontSize: 12.5,
                      color: Color(0xFF64748B),
                      height: 1.3,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            trailing ??
                const Icon(
                  LucideIcons.chevronRight,
                  size: 18,
                  color: Color(0xFF94A3B8),
                ),
          ],
        ),
      ),
    );
  }
}

class _RowDivider extends StatelessWidget {
  const _RowDivider();

  @override
  Widget build(BuildContext context) {
    return const Padding(
      padding: EdgeInsets.symmetric(vertical: 4),
      child: Divider(height: 1, thickness: 1, color: Color(0xFFF1F5F9)),
    );
  }
}
