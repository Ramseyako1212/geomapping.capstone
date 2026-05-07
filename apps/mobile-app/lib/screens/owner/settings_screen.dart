import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';
import '../../services/auth_service.dart';
import 'operating_hours_screen.dart';
import 'feedback_insights_screen.dart';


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
  late TextEditingController _washingBaysCtrl;
  late TextEditingController _rulesCtrl;

  // Loyalty Settings
  bool _enableLoyalty = false;

  @override
  void initState() {
    super.initState();
    _capacityCtrl = TextEditingController();
    _washingBaysCtrl = TextEditingController();
    _rulesCtrl = TextEditingController();
    _loadSettings();
  }

  @override
  void dispose() {
    _capacityCtrl.dispose();
    _washingBaysCtrl.dispose();
    _rulesCtrl.dispose();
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
        _washingBaysCtrl.text = (_settings['washing_bays'] ?? 1).toString();
        _rulesCtrl.text = _settings['rules_description'] ?? '';
        // Use grants_reward_points as the standard loyalty toggle
        _enableLoyalty = _settings['grants_reward_points'] == true || _settings['grants_reward_points'] == 1;
      }
    });
  }

  Future<void> _saveSettings() async {
    setState(() => _isSaving = true);
    // Align with backend field names: grants_reward_points and accepts_point_redemption
    final result = await _service.updateSettings({
      'queue_capacity': int.tryParse(_capacityCtrl.text.trim()),
      'washing_bays': int.tryParse(_washingBaysCtrl.text.trim()) ?? 1,
      'rules_description': _rulesCtrl.text.trim(),
      'grants_reward_points': _enableLoyalty,
      'accepts_point_redemption': _enableLoyalty,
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
                // Queue Settings
                _sectionCard(
                  title: 'Queue Settings',
                  icon: LucideIcons.users,
                  children: [
                    Row(children: [
                      Expanded(
                        child: TextField(
                          controller: _capacityCtrl,
                          decoration: _inputDecor('Max Queue Capacity', icon: LucideIcons.hash),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: _washingBaysCtrl,
                          decoration: _inputDecor('Washing Bays', icon: LucideIcons.car),
                          keyboardType: TextInputType.number,
                        ),
                      ),
                    ]),
                    const SizedBox(height: 12),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _rulesCtrl,
                      decoration: _inputDecor('Queue Rules / Description', icon: LucideIcons.fileText),
                      maxLines: 3,
                    ),
                    const Divider(height: 32),
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0D9488).withOpacity(0.1),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Icon(LucideIcons.clock, size: 20, color: Color(0xFF0D9488)),
                      ),
                      title: const Text('Operational Hours', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold)),
                      subtitle: const Text('Set when your shop is open for business', style: TextStyle(fontSize: 12)),
                      trailing: const Icon(LucideIcons.chevronRight, size: 18),
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (context) => const OperatingHoursScreen()),
                        );
                      },
                    ),
                    const Divider(height: 32),
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF59E0B).withOpacity(0.1),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Icon(LucideIcons.award, size: 20, color: Color(0xFFF59E0B)),
                      ),
                      title: const Text('Loyalty Points System', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold)),
                      subtitle: Text(_enableLoyalty ? 'Currently active' : 'Currently disabled', style: const TextStyle(fontSize: 12)),
                      trailing: Transform.scale(
                        scale: 0.8,
                        child: Switch(
                          value: _enableLoyalty,
                          activeColor: Colors.white,
                          activeTrackColor: const Color(0xFF0D9488),
                          inactiveThumbColor: Colors.white,
                          inactiveTrackColor: const Color(0xFFBFCAD9),
                          onChanged: (val) {
                            setState(() => _enableLoyalty = val);
                          },
                        ),
                      ),
                    ),
                    if (_enableLoyalty)
                      Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: SizedBox(
                          width: double.infinity,
                          child: ElevatedButton(
                            onPressed: _saveSettings,
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF0D9488).withOpacity(0.1),
                              foregroundColor: const Color(0xFF0D9488),
                              elevation: 0,
                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                            ),
                            child: const Text('Apply Changes Now', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                          ),
                        ),
                      ),
                    const Divider(height: 32),
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEC4899).withOpacity(0.1),
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Icon(LucideIcons.messageSquare, size: 20, color: Color(0xFFEC4899)),
                      ),
                      title: const Text('Customer Feedback', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold)),
                      subtitle: const Text('View reviews and sentiment analysis', style: TextStyle(fontSize: 12)),
                      trailing: const Icon(LucideIcons.chevronRight, size: 18),
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (context) => const FeedbackInsightsScreen()),
                        );
                      },
                    ),
                  ],
                ),


                const SizedBox(height: 16),

                const SizedBox(height: 16),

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
