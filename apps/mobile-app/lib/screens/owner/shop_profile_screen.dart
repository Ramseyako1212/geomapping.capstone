import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/owner_dashboard_service.dart';
import '../../widgets/shop_gallery_carousel.dart';
import '../../utils/phone_util.dart';
import '../../widgets/philippine_phone_field.dart';

class ShopProfileScreen extends StatefulWidget {
  const ShopProfileScreen({super.key});

  @override
  State<ShopProfileScreen> createState() => _ShopProfileScreenState();
}

class _ShopProfileScreenState extends State<ShopProfileScreen> {
  final OwnerDashboardService _service = OwnerDashboardService();
  Map<String, dynamic> _shop = {};
  Map<String, dynamic> _owner = {};
  List<dynamic> _hours = [];
  List<dynamic> _services = [];
  bool _isLoading = true;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  Future<void> _loadProfile() async {
    final firstLoad = _shop.isEmpty;
    if (firstLoad) {
      setState(() {
        _isLoading = true;
        _services = [];
      });
    }
    final result = await _service.getShopProfile();
    debugPrint('🔍 [ShopProfile] Fetch result: ${result['status']}');
    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (result['status'] == 'success') {
        final data = result['data'] as Map<String, dynamic>;
        _shop = (data['shop'] ?? {}) as Map<String, dynamic>;
        _owner = (data['owner'] ?? {}) as Map<String, dynamic>;
        _hours = data['operating_hours'] ?? [];
        _services = data['services'] ?? [];
        debugPrint('✅ [ShopProfile] Loaded ${_hours.length} hours and ${_services.length} services');
      } else {
        debugPrint('❌ [ShopProfile] Load failed: ${result['message']}');
      }
    });
  }

  static const _dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  bool get _loyaltyEnabled {
    final v = _shop['grants_reward_points'];
    return v == true || v == 1;
  }

  Widget _loyaltyPointsLabel(Map<String, dynamic> service) {
    if (!_loyaltyEnabled) {
      return const Text(
        'Loyalty off',
        style: TextStyle(fontSize: 11, color: Color(0xFFEF4444), fontWeight: FontWeight.bold),
      );
    }
    return Text(
      '${service['reward_points'] ?? 10} pts',
      style: const TextStyle(fontSize: 11, color: Color(0xFF0D9488), fontWeight: FontWeight.bold),
    );
  }

  void _showEditProfileDialog() {
    final nameCtrl = TextEditingController(text: _shop['shop_name'] ?? '');
    final descCtrl = TextEditingController(text: _shop['shop_description'] ?? '');
    final addressCtrl = TextEditingController(text: _shop['shop_address'] ?? '');
    final contactCtrl = TextEditingController(
      text: nationalFromStored((_shop['contact_number'] ?? '').toString()),
    );

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        padding: EdgeInsets.only(left: 24, right: 24, top: 24, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
        decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(2)))),
            const SizedBox(height: 16),
            const Text('Edit Shop Profile', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
            const SizedBox(height: 20),
            TextField(controller: nameCtrl, decoration: _inputDecor('Shop Name')),
            const SizedBox(height: 12),
            TextField(controller: descCtrl, decoration: _inputDecor('Description'), maxLines: 3),
            const SizedBox(height: 12),
            TextField(controller: addressCtrl, decoration: _inputDecor('Address')),
            const SizedBox(height: 12),
            PhilippinePhoneField(
              controller: contactCtrl,
              label: 'Contact Number (9XXXXXXXXX)',
              dense: true,
              decoration: _inputDecor('Contact Number (9XXXXXXXXX)', isPhone: true),
              validator: (v) => validatePhilippinePhone(v, required: true),
            ),
            const SizedBox(height: 20),
            SizedBox(width: double.infinity, height: 50, child: ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
              onPressed: () async {
                final contact = normalizePhilippinePhone(contactCtrl.text.trim());
                if (contact == null) {
                  ScaffoldMessenger.of(ctx).showSnackBar(
                    const SnackBar(
                      content: Text('Contact must be a Philippine mobile (9XXXXXXXXX)'),
                      backgroundColor: Color(0xFFEF4444),
                    ),
                  );
                  return;
                }
                final result = await _service.updateShopProfile({
                  'shop_name': nameCtrl.text.trim(),
                  'shop_description': descCtrl.text.trim(),
                  'shop_address': addressCtrl.text.trim(),
                  'contact_number': contact,
                });
                if (!mounted) return;
                Navigator.pop(ctx);
                if (result['status'] == 'success') {
                  _loadProfile();
                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Shop profile updated!'), backgroundColor: Color(0xFF10B981)));
                } else {
                  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(result['message'] ?? 'Failed'), backgroundColor: Colors.red));
                }
              },
              child: const Text('Save', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
            )),
          ]),
        ),
      ),
    );
  }

  void _showAddServiceDialog() {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final priceCtrl = TextEditingController();
    final durationCtrl = TextEditingController();
    final pointsCtrl = TextEditingController(text: '10');

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Container(
        padding: EdgeInsets.only(left: 24, right: 24, top: 24, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
        decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(2)))),
            const SizedBox(height: 16),
            const Text('Add Service', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
            const SizedBox(height: 20),
            TextField(controller: nameCtrl, decoration: _inputDecor('Service Name *')),
            const SizedBox(height: 12),
            TextField(controller: descCtrl, decoration: _inputDecor('Description'), maxLines: 2),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: TextField(controller: priceCtrl, decoration: _inputDecor('Price (₱) *'), keyboardType: TextInputType.number)),
              const SizedBox(width: 12),
              Expanded(child: TextField(controller: durationCtrl, decoration: _inputDecor('Duration (min)'), keyboardType: TextInputType.number)),
            ]),
            const SizedBox(height: 12),
            TextField(controller: pointsCtrl, decoration: _inputDecor('Reward Points to Grant'), keyboardType: TextInputType.number),
            const SizedBox(height: 20),
            SizedBox(width: double.infinity, height: 50, child: ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
              onPressed: () async {
                if (nameCtrl.text.trim().isEmpty || priceCtrl.text.trim().isEmpty) {
                  ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(content: Text('Name and price are required')));
                  return;
                }
                final result = await _service.addService({
                  'service_name': nameCtrl.text.trim(),
                  'service_description': descCtrl.text.trim(),
                  'price': double.tryParse(priceCtrl.text.trim()) ?? 0,
                  'estimated_duration_minutes': int.tryParse(durationCtrl.text.trim()),
                  'reward_points': int.tryParse(pointsCtrl.text.trim()) ?? 10,
                });
                if (!mounted) return;
                Navigator.pop(ctx);
                if (result['status'] == 'success') {
                  _loadProfile();
                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Service added!'), backgroundColor: Color(0xFF10B981)));
                } else {
                  ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(result['message'] ?? 'Failed'), backgroundColor: Colors.red));
                }
              },
              child: const Text('Add Service', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
            )),
          ]),
        ),
      ),
    );
  }

  void _showEditServiceDialog(Map<String, dynamic> service) {
    final nameCtrl = TextEditingController(text: service['service_name'] ?? '');
    final descCtrl = TextEditingController(text: service['service_description'] ?? '');
    final priceCtrl = TextEditingController(text: service['price']?.toString() ?? '');
    final durationCtrl = TextEditingController(text: service['estimated_duration_minutes']?.toString() ?? '');
    final pointsCtrl = TextEditingController(text: service['reward_points']?.toString() ?? '10');
    bool isActive = service['is_active'] ?? true;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Container(
          padding: EdgeInsets.only(left: 24, right: 24, top: 24, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
          decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
          child: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(2)))),
              const SizedBox(height: 16),
              Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                const Text('Edit Service', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                TextButton.icon(
                  onPressed: () async {
                    final confirm = await showDialog<bool>(
                      context: context,
                      builder: (c) => AlertDialog(
                        title: const Text('Delete Service'),
                        content: const Text('Are you sure? This will deactivate the service.'),
                        actions: [
                          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
                          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Deactivate', style: TextStyle(color: Colors.red))),
                        ],
                      ),
                    );
                    if (confirm == true) {
                      final result = await _service.deleteService(service['service_id']);
                      if (!mounted) return;
                      Navigator.pop(ctx);
                      if (result['status'] == 'success') {
                        _loadProfile();
                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Service deactivated')));
                      }
                    }
                  },
                  icon: const Icon(LucideIcons.trash2, size: 16, color: Colors.red),
                  label: const Text('Deactivate', style: TextStyle(color: Colors.red, fontSize: 12)),
                ),
              ]),
              const SizedBox(height: 20),
              TextField(controller: nameCtrl, decoration: _inputDecor('Service Name *')),
              const SizedBox(height: 12),
              TextField(controller: descCtrl, decoration: _inputDecor('Description'), maxLines: 2),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: TextField(controller: priceCtrl, decoration: _inputDecor('Price (₱) *'), keyboardType: TextInputType.number)),
                const SizedBox(width: 12),
                Expanded(child: TextField(controller: durationCtrl, decoration: _inputDecor('Duration (min)'), keyboardType: TextInputType.number)),
              ]),
              const SizedBox(height: 12),
              TextField(controller: pointsCtrl, decoration: _inputDecor('Reward Points to Grant'), keyboardType: TextInputType.number),
              const SizedBox(height: 12),
              SwitchListTile(
                title: const Text('Service Active', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF1E293B))),
                subtitle: Text(isActive ? 'Customers can book this service' : 'Visible but not bookable', 
                  style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
                value: isActive,
                activeColor: Colors.white,
                activeTrackColor: const Color(0xFF0D9488),
                inactiveThumbColor: Colors.white,
                inactiveTrackColor: const Color(0xFFE2E8F0),
                contentPadding: EdgeInsets.zero,
                onChanged: (v) => setSheetState(() => isActive = v),
              ),
              const SizedBox(height: 20),
              SizedBox(width: double.infinity, height: 50, child: ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                onPressed: () async {
                  if (nameCtrl.text.trim().isEmpty || priceCtrl.text.trim().isEmpty) return;
                  final result = await _service.updateService(service['service_id'], {
                    'service_name': nameCtrl.text.trim(),
                    'service_description': descCtrl.text.trim(),
                    'price': double.tryParse(priceCtrl.text.trim()) ?? 0,
                    'estimated_duration_minutes': int.tryParse(durationCtrl.text.trim()),
                    'reward_points': int.tryParse(pointsCtrl.text.trim()) ?? 10,
                    'is_active': isActive,
                  });
                  if (!mounted) return;
                  Navigator.pop(ctx);
                  if (result['status'] == 'success') {
                    _loadProfile();
                    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Service updated!'), backgroundColor: Color(0xFF10B981)));
                  }
                },
                child: const Text('Update Service', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
              )),
            ]),
          ),
        ),
      ),
    );
  }

  InputDecoration _inputDecor(String label, {bool isPhone = false}) => InputDecoration(
    labelText: label,
    prefixIcon: isPhone
        ? Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(LucideIcons.phone, color: Color(0xFF94A3B8), size: 20),
                const SizedBox(width: 8),
                const Text('+63', style: TextStyle(color: Color(0xFF475569), fontWeight: FontWeight.bold, fontSize: 16)),
                const SizedBox(width: 8),
                Container(width: 1, height: 24, color: const Color(0xFFE2E8F0)),
                const SizedBox(width: 8),
              ],
            ),
          )
        : null,
    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
  );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white, elevation: 0,
        title: const Text('Shop Profile', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
        actions: [
          IconButton(icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF94A3B8)), onPressed: _loadProfile),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : RefreshIndicator(
              onRefresh: _loadProfile,
              color: const Color(0xFF0D9488),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  // Shop Info Card
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Color(0xFF0D9488), Color(0xFF0F766E)]),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        const Icon(LucideIcons.store, color: Colors.white, size: 28),
                        const SizedBox(width: 12),
                        Expanded(child: Text(_shop['shop_name'] ?? 'Your Shop', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 20))),
                        IconButton(
                          icon: const Icon(LucideIcons.edit3, color: Colors.white70, size: 20),
                          onPressed: _showEditProfileDialog,
                        ),
                      ]),
                      if (_shop['shop_description'] != null && _shop['shop_description'].toString().isNotEmpty) ...[
                        const SizedBox(height: 8),
                        Text(_shop['shop_description'], style: const TextStyle(color: Colors.white70, fontSize: 13)),
                      ],
                      const SizedBox(height: 12),
                      Row(children: [
                        const Icon(LucideIcons.mapPin, color: Colors.white70, size: 14),
                        const SizedBox(width: 6),
                        Expanded(child: Text(_shop['shop_address'] ?? 'No address', style: const TextStyle(color: Colors.white70, fontSize: 12))),
                      ]),
                      const SizedBox(height: 6),
                      Row(children: [
                        const Icon(LucideIcons.phone, color: Colors.white70, size: 14),
                        const SizedBox(width: 6),
                        Text(_shop['contact_number'] ?? 'No contact', style: const TextStyle(color: Colors.white70, fontSize: 12)),
                      ]),
                    ]),
                  ),

                  const SizedBox(height: 20),

                  if (_shop['shop_id'] != null) ...[
                    const Text(
                      'Map gallery photos',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.bold,
                        color: Color(0xFF0F172A),
                      ),
                    ),
                    const SizedBox(height: 4),
                    const Text(
                      'Add multiple photos — customers swipe through them in a carousel on the map when booking.',
                      style: TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                    ),
                    const SizedBox(height: 12),
                    ShopGalleryCarousel(
                      shopId: _shop['shop_id'].toString(),
                      fallbackPhotoUrl: _shop['shop_photo_url']?.toString(),
                      initialPhotoUrls: (_shop['photo_urls'] as List?)
                              ?.map((e) => e.toString())
                              .where((u) => u.isNotEmpty)
                              .toList() ??
                          const [],
                      allowUpload: true,
                    ),
                    const SizedBox(height: 20),
                  ],

                  // Owner Profile
                  _sectionHeader('Owner Information', LucideIcons.user),
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        const Icon(LucideIcons.userCheck, color: Color(0xFF94A3B8), size: 16),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Name: ${_owner['full_name'] ?? 'Not set'}',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                          ),
                        ),
                      ]),
                      const SizedBox(height: 8),
                      Row(children: [
                        const Icon(LucideIcons.phoneCall, color: Color(0xFF94A3B8), size: 16),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Contact: ${_owner['contact_number'] ?? 'Not set'}',
                            style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
                          ),
                        ),
                      ]),
                    ]),
                  ),
                  const SizedBox(height: 20),

                  // Operating Hours
                  _sectionHeader('Operating Hours', LucideIcons.clock),
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: _hours.isEmpty
                        ? const Padding(
                            padding: EdgeInsets.all(16),
                            child: Text('No operating hours set', style: TextStyle(color: Color(0xFF94A3B8))),
                          )
                        : Column(
                            children: _hours.map<Widget>((h) {
                              final day = h['day_of_week'] as int;
                              final isClosed = h['is_closed'] == true;
                              return Padding(
                                padding: const EdgeInsets.symmetric(vertical: 6),
                                child: Row(children: [
                                  SizedBox(width: 90, child: Text(_dayNames[day], style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13))),
                                  const Spacer(),
                                  Text(
                                    isClosed ? 'Closed' : '${h['opening_time'] ?? ''} - ${h['closing_time'] ?? ''}',
                                    style: TextStyle(
                                      color: isClosed ? const Color(0xFFEF4444) : const Color(0xFF10B981),
                                      fontWeight: FontWeight.bold, fontSize: 13,
                                    ),
                                  ),
                                ]),
                              );
                            }).toList(),
                          ),
                  ),

                  const SizedBox(height: 20),

                  // Services
                  Row(children: [
                    Expanded(child: _sectionHeader('Services', LucideIcons.sparkles)),
                    TextButton.icon(
                      onPressed: _showAddServiceDialog,
                      icon: const Icon(LucideIcons.plus, size: 16, color: Color(0xFF0D9488)),
                      label: const Text('Add', style: TextStyle(color: Color(0xFF0D9488))),
                    ),
                  ]),
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    decoration: BoxDecoration(
                      color: _loyaltyEnabled
                          ? const Color(0xFF0D9488).withOpacity(0.08)
                          : const Color(0xFFFEE2E2),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(
                        color: _loyaltyEnabled
                            ? const Color(0xFF0D9488).withOpacity(0.25)
                            : const Color(0xFFFECACA),
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(
                          LucideIcons.award,
                          size: 14,
                          color: _loyaltyEnabled
                              ? const Color(0xFF0D9488)
                              : const Color(0xFFEF4444),
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            _loyaltyEnabled
                                ? 'Loyalty ON — customers earn points per service'
                                : 'Loyalty OFF — no points earned (enable in Settings)',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: _loyaltyEnabled
                                  ? const Color(0xFF0F766E)
                                  : const Color(0xFFEF4444),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),

                  if (_services.where((s) => s['is_active'] == true || s['is_active'] == 1).isEmpty)
                    Container(
                      padding: const EdgeInsets.all(24),
                      decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: const Center(child: Text('No services yet', style: TextStyle(color: Color(0xFF94A3B8)))),
                    )
                  else
                    ..._services.where((s) => s['is_active'] == true || s['is_active'] == 1).map((s) => InkWell(
                      onTap: () => _showEditServiceDialog(s),
                      borderRadius: BorderRadius.circular(14),
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: s['is_active'] == true ? const Color(0xFFE2E8F0) : const Color(0xFFFEE2E2)),
                        ),
                        child: Row(children: [
                          Container(
                            width: 40, height: 40,
                            decoration: BoxDecoration(
                              color: const Color(0xFF0D9488).withOpacity(0.1),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: const Icon(LucideIcons.droplets, color: Color(0xFF0D9488), size: 20),
                          ),
                          const SizedBox(width: 12),
                          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(s['service_name'] ?? '', style: const TextStyle(fontWeight: FontWeight.bold)),
                            Row(children: [
                              if (s['estimated_duration_minutes'] != null)
                                Text('~${s['estimated_duration_minutes']} min', style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
                              if (s['estimated_duration_minutes'] != null)
                                const Text(' • ', style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
                              _loyaltyPointsLabel(s),
                            ]),
                          ])),
                          Text('₱${s['price'] ?? 0}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0D9488))),
                          const SizedBox(width: 8),
                          if (s['is_active'] != true)
                            Container(
                              margin: const EdgeInsets.only(left: 8),
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(color: const Color(0xFFFEE2E2), borderRadius: BorderRadius.circular(4)),
                              child: const Text('OFF', style: TextStyle(fontSize: 9, color: Color(0xFFEF4444), fontWeight: FontWeight.bold)),
                            ),
                          // Direct Delete Button
                          IconButton(
                            icon: const Icon(LucideIcons.trash2, size: 18, color: Colors.redAccent),
                            onPressed: () async {
                              final confirm = await showDialog<bool>(
                                context: context,
                                builder: (c) => AlertDialog(
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                                  title: const Text('Delete Service'),
                                  content: Text('Are you sure you want to permanently remove "${s['service_name']}"?'),
                                  actions: [
                                    TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel', style: TextStyle(color: Color(0xFF94A3B8)))),
                                    TextButton(
                                      onPressed: () => Navigator.pop(c, true),
                                      child: const Text('Delete', style: TextStyle(color: Colors.red, fontWeight: FontWeight.bold)),
                                    ),
                                  ],
                                ),
                              );
                              if (confirm == true) {
                                final result = await _service.deleteService(s['service_id']);
                                if (result['status'] == 'success') {
                                  setState(() {
                                    _services.removeWhere((item) => item['service_id'] == s['service_id']);
                                  });
                                  _loadProfile();
                                  ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Service deleted successfully'), backgroundColor: Color(0xFF10B981)));
                                }
                              }
                            },
                          ),
                        ]),
                      ),
                    )),

                  const SizedBox(height: 80),
                ],
              ),
            ),
    );
  }

  Widget _sectionHeader(String title, IconData icon) {
    return Row(children: [
      Icon(icon, size: 18, color: const Color(0xFF0F172A)),
      const SizedBox(width: 8),
      Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
    ]);
  }
}
