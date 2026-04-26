import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';
import '../../services/auth_service.dart';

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

  // Controllers
  late TextEditingController _capacityCtrl;
  late TextEditingController _rulesCtrl;
  late TextEditingController _pointsPerServiceCtrl;
  late TextEditingController _minRedemptionCtrl;
  bool _grantsRewards = true;
  bool _acceptsRedemption = true;

  @override
  void initState() {
    super.initState();
    _capacityCtrl = TextEditingController();
    _rulesCtrl = TextEditingController();
    _pointsPerServiceCtrl = TextEditingController();
    _minRedemptionCtrl = TextEditingController();
    _loadSettings();
  }

  @override
  void dispose() {
    _capacityCtrl.dispose();
    _rulesCtrl.dispose();
    _pointsPerServiceCtrl.dispose();
    _minRedemptionCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadSettings() async {
    setState(() => _isLoading = true);
    final result = await _service.getSettings();
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (result['status'] == 'success') {
        _settings = ((result['data'] as Map)['settings'] ?? {}) as Map<String, dynamic>;
        _capacityCtrl.text = (_settings['queue_capacity'] ?? '').toString();
        _rulesCtrl.text = _settings['rules_description'] ?? '';
        _grantsRewards = _settings['grants_reward_points'] ?? true;
        _acceptsRedemption = _settings['accepts_point_redemption'] ?? true;
        _pointsPerServiceCtrl.text = (_settings['points_per_service'] ?? 10).toString();
        _minRedemptionCtrl.text = (_settings['min_points_for_redemption'] ?? 100).toString();
      }
    });
  }

  Future<void> _saveSettings() async {
    setState(() => _isSaving = true);
    final result = await _service.updateSettings({
      'queue_capacity': int.tryParse(_capacityCtrl.text.trim()),
      'rules_description': _rulesCtrl.text.trim(),
      'grants_reward_points': _grantsRewards,
      'accepts_point_redemption': _acceptsRedemption,
      'points_per_service': int.tryParse(_pointsPerServiceCtrl.text.trim()) ?? 10,
      'min_points_for_redemption': int.tryParse(_minRedemptionCtrl.text.trim()) ?? 100,
    });
    if (!mounted) return;
    setState(() => _isSaving = false);
    if (result['status'] == 'success') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Settings saved!'), backgroundColor: Color(0xFF10B981)),
      );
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
    await _authService.clearSession();
    if (!mounted) return;
    Navigator.pushNamedAndRemoveUntil(context, '/login', (route) => false);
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
                // Queue Settings
                _sectionCard(
                  title: 'Queue Settings',
                  icon: LucideIcons.users,
                  children: [
                    TextField(
                      controller: _capacityCtrl,
                      decoration: _inputDecor('Max Queue Capacity', icon: LucideIcons.hash),
                      keyboardType: TextInputType.number,
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _rulesCtrl,
                      decoration: _inputDecor('Queue Rules / Description', icon: LucideIcons.fileText),
                      maxLines: 3,
                    ),
                  ],
                ),

                const SizedBox(height: 16),

                // Reward Points
                _sectionCard(
                  title: 'Reward Points',
                  icon: LucideIcons.sparkles,
                  children: [
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Grant reward points', style: TextStyle(fontSize: 14)),
                      subtitle: const Text('Customers earn points per service', style: TextStyle(fontSize: 12)),
                      value: _grantsRewards,
                      activeColor: const Color(0xFF0D9488),
                      onChanged: (v) => setState(() => _grantsRewards = v),
                    ),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Accept point redemption', style: TextStyle(fontSize: 14)),
                      subtitle: const Text('Customers can redeem points here', style: TextStyle(fontSize: 12)),
                      value: _acceptsRedemption,
                      activeColor: const Color(0xFF0D9488),
                      onChanged: (v) => setState(() => _acceptsRedemption = v),
                    ),
                    const SizedBox(height: 8),
                    Row(children: [
                      Expanded(child: TextField(
                        controller: _pointsPerServiceCtrl,
                        decoration: _inputDecor('Points/Service'),
                        keyboardType: TextInputType.number,
                      )),
                      const SizedBox(width: 12),
                      Expanded(child: TextField(
                        controller: _minRedemptionCtrl,
                        decoration: _inputDecor('Min Redeem'),
                        keyboardType: TextInputType.number,
                      )),
                    ]),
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
}
