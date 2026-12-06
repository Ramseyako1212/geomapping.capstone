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
  List<String> _cateredVehicles = const ['Sedan', 'SUV', 'Motorcycle', 'Van', 'Pickup'];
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
        final rawCatered = data['catered_vehicles'] ?? _shop['catered_vehicles'];
        _cateredVehicles = (rawCatered is List && rawCatered.isNotEmpty)
            ? rawCatered.map((e) => e.toString()).toList()
            : const ['Sedan', 'SUV', 'Motorcycle', 'Van', 'Pickup'];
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

  static const _commonInclusions = [
    'Exterior washing',
    'Soap application & rinsing',
    'Exterior hand drying',
    'Tire & wheel cleaning',
    'Interior vacuuming',
    'Dashboard cleaning',
    'Window & glass wiping',
    'Air freshener',
    'Wax protection',
  ];

  Widget _buildSizeInputCard({
    required String title,
    required String subtitle,
    required Color color,
    required TextEditingController priceCtrl,
    required TextEditingController durationCtrl,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: color.withOpacity(0.12),
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(
                  title,
                  style: TextStyle(
                    color: color,
                    fontWeight: FontWeight.bold,
                    fontSize: 12,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  subtitle,
                  style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: priceCtrl,
                  decoration: _inputDecor('Price (₱) *'),
                  keyboardType: TextInputType.number,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: TextField(
                  controller: durationCtrl,
                  decoration: _inputDecor('Duration (min)'),
                  keyboardType: TextInputType.number,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  String _addonPackageLabel(Map<String, dynamic> addon) {
    final linkedIds = addon['compatible_service_ids'] as List? ?? [];
    final names = _services.where((service) =>
        linkedIds.contains(service['service_id']) &&
        service['is_active'] != false && service['service_kind'] != 'addon')
        .map((service) => service['service_name']).join(', ');
    return names.isEmpty ? 'Add-on: no active packages' : 'Add-on for $names';
  }

  Widget _serviceTypeFields({
    required bool isAddon,
    required Set<String> packageIds,
    required ValueChanged<bool> onTypeChanged,
    required void Function(String, bool) onPackageChanged,
    String? editingId,
  }) {
    final packages = _services.where((service) =>
        service['service_id'] != null &&
        service['service_id'].toString() != editingId &&
        service['service_kind'] != 'addon' &&
        service['is_active'] != false);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        DropdownButtonFormField<bool>(
          initialValue: isAddon,
          decoration: _inputDecor('Service type'),
          items: const [
            DropdownMenuItem(value: false, child: Text('Main service')),
            DropdownMenuItem(value: true, child: Text('Optional add-on')),
          ],
          onChanged: (value) => onTypeChanged(value ?? false),
        ),
        if (isAddon) ...[
          const SizedBox(height: 12),
          const Text('Offer this add-on with'),
          if (packages.isEmpty) const Text('Create an active main service first.'),
          for (final service in packages)
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(service['service_name']?.toString() ?? 'Service'),
              value: packageIds.contains(service['service_id'].toString()),
              onChanged: (value) =>
                  onPackageChanged(service['service_id'].toString(), value ?? false),
              controlAffinity: ListTileControlAffinity.leading,
            ),
        ],
        const SizedBox(height: 12),
      ],
    );
  }

  void _showAddServiceDialog() {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final priceSmallCtrl = TextEditingController();
    final durSmallCtrl = TextEditingController(text: '20');
    final priceMedCtrl = TextEditingController();
    final durMedCtrl = TextEditingController(text: '30');
    final priceBigCtrl = TextEditingController();
    final durBigCtrl = TextEditingController(text: '45');
    final pointsCtrl = TextEditingController(text: '10');
    final customInclusionCtrl = TextEditingController();
    final selectedInclusions = <String>{};
    var isAddon = false;
    final packageIds = <String>{};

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
              const Text('Add Service with Size Categories', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
              const SizedBox(height: 4),
              const Text('Configure inclusions and size tiers (Small, Medium, Big)', style: TextStyle(fontSize: 12, color: Color(0xFF64748B))),
              const SizedBox(height: 16),
              _serviceTypeFields(
                isAddon: isAddon,
                packageIds: packageIds,
                onTypeChanged: (value) => setSheetState(() => isAddon = value),
                onPackageChanged: (id, checked) => setSheetState(() {
                  if (checked) {
                    packageIds.add(id);
                  } else {
                    packageIds.remove(id);
                  }
                }),
              ),
              TextField(controller: nameCtrl, decoration: _inputDecor('Service Name * (e.g. Basic Wash, Premium Detailing)')),
              const SizedBox(height: 12),
              TextField(controller: descCtrl, decoration: _inputDecor('Description'), maxLines: 2),
              const SizedBox(height: 16),

              // Inclusions Section
              const Text('Service Inclusions', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Color(0xFF1E293B))),
              const SizedBox(height: 4),
              const Text('Specify what items are included in this service:', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _commonInclusions.map((inc) {
                  final has = selectedInclusions.contains(inc);
                  return FilterChip(
                    label: Text(inc, style: TextStyle(fontSize: 11, color: has ? const Color(0xFF0D9488) : const Color(0xFF334155))),
                    selected: has,
                    selectedColor: const Color(0xFF0D9488).withOpacity(0.15),
                    checkmarkColor: const Color(0xFF0D9488),
                    side: BorderSide(color: has ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1)),
                    onSelected: (val) {
                      setSheetState(() {
                        if (val) selectedInclusions.add(inc);
                        else selectedInclusions.remove(inc);
                      });
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: customInclusionCtrl,
                      decoration: InputDecoration(
                        hintText: 'Add custom inclusion...',
                        hintStyle: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    ),
                    onPressed: () {
                      final text = customInclusionCtrl.text.trim();
                      if (text.isNotEmpty) {
                        setSheetState(() {
                          selectedInclusions.add(text);
                          customInclusionCtrl.clear();
                        });
                      }
                    },
                    child: const Text('Add', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                  ),
                ],
              ),
              if (selectedInclusions.isNotEmpty) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: selectedInclusions.map((inc) => Chip(
                    label: Text(inc, style: const TextStyle(fontSize: 11, color: Color(0xFF0F766E), fontWeight: FontWeight.w600)),
                    backgroundColor: const Color(0xFFCCFBF1),
                    deleteIcon: const Icon(LucideIcons.x, size: 14, color: Color(0xFF0F766E)),
                    onDeleted: () => setSheetState(() => selectedInclusions.remove(inc)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  )).toList(),
                ),
              ],

              const SizedBox(height: 20),
              // Size Pricing & Durations Section
              const Text('Vehicle Size Pricing & Durations', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Color(0xFF1E293B))),
              const SizedBox(height: 4),
              const Text('Set prices and estimated wash times per vehicle size category:', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
              const SizedBox(height: 10),

              _buildSizeInputCard(
                title: 'Small',
                subtitle: 'Hatchbacks, compact passenger cars',
                color: const Color(0xFF0284C7),
                priceCtrl: priceSmallCtrl,
                durationCtrl: durSmallCtrl,
              ),
              _buildSizeInputCard(
                title: 'Medium',
                subtitle: 'Sedans, crossovers, mid-size SUVs',
                color: const Color(0xFF0D9488),
                priceCtrl: priceMedCtrl,
                durationCtrl: durMedCtrl,
              ),
              _buildSizeInputCard(
                title: 'Big',
                subtitle: 'Large SUVs, pickup trucks, vans',
                color: const Color(0xFF8B5CF6),
                priceCtrl: priceBigCtrl,
                durationCtrl: durBigCtrl,
              ),

              const SizedBox(height: 12),
              TextField(controller: pointsCtrl, decoration: _inputDecor('Reward Points to Grant'), keyboardType: TextInputType.number),
              const SizedBox(height: 20),
              SizedBox(width: double.infinity, height: 50, child: ElevatedButton(
                style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
                onPressed: () async {
                  if (isAddon && packageIds.isEmpty) {
                    ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(
                      content: Text('Select at least one main service for this add-on'),
                    ));
                    return;
                  }
                  final name = nameCtrl.text.trim();
                  if (name.isEmpty) {
                    ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(content: Text('Service name is required')));
                    return;
                  }
                  final pMed = double.tryParse(priceMedCtrl.text.trim()) ?? 0;
                  final pSmall = double.tryParse(priceSmallCtrl.text.trim()) ?? (pMed > 0 ? (pMed * 0.85).roundToDouble() : 0);
                  final pBig = double.tryParse(priceBigCtrl.text.trim()) ?? (pMed > 0 ? (pMed * 1.3).roundToDouble() : 0);

                  final dMed = int.tryParse(durMedCtrl.text.trim()) ?? 30;
                  final dSmall = int.tryParse(durSmallCtrl.text.trim()) ?? (dMed > 0 ? (dMed * 0.8).round() : 20);
                  final dBig = int.tryParse(durBigCtrl.text.trim()) ?? (dMed > 0 ? (dMed * 1.3).round() : 45);

                  final basePrice = pMed > 0 ? pMed : (pSmall > 0 ? pSmall : pBig);
                  if (basePrice <= 0) {
                    ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(content: Text('Please enter at least one price')));
                    return;
                  }

                  final result = await _service.addService({
                    'service_name': name,
                    'service_description': descCtrl.text.trim(),
                    'price': basePrice,
                    'estimated_duration_minutes': dMed,
                    'reward_points': int.tryParse(pointsCtrl.text.trim()) ?? 10,
                    'service_kind': isAddon ? 'addon' : 'main',
                    'compatible_service_ids': isAddon ? packageIds.toList() : <String>[],
                    'inclusions': selectedInclusions.toList(),
                    'price_small': pSmall > 0 ? pSmall : basePrice,
                    'duration_small': dSmall,
                    'price_medium': pMed > 0 ? pMed : basePrice,
                    'duration_medium': dMed,
                    'price_big': pBig > 0 ? pBig : basePrice,
                    'duration_big': dBig,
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
      ),
    );
  }

  void _showEditServiceDialog(Map<String, dynamic> service) {
    final nameCtrl = TextEditingController(text: service['service_name'] ?? '');
    final descCtrl = TextEditingController(text: service['service_description'] ?? '');

    final tiers = (service['tiers'] is Map) ? (service['tiers'] as Map) : null;
    final smallTier = tiers?['Small'] ?? service['size_pricing']?['small'];
    final medTier = tiers?['Medium'] ?? service['size_pricing']?['medium'];
    final bigTier = tiers?['Big'] ?? service['size_pricing']?['big'];

    final baseP = service['price']?.toString() ?? '';
    final baseD = service['estimated_duration_minutes']?.toString() ?? '30';

    final priceSmallCtrl = TextEditingController(text: smallTier?['price']?.toString() ?? baseP);
    final durSmallCtrl = TextEditingController(text: smallTier?['duration_minutes']?.toString() ?? (int.tryParse(baseD) != null ? (int.parse(baseD) * 0.8).round().toString() : '20'));

    final priceMedCtrl = TextEditingController(text: medTier?['price']?.toString() ?? baseP);
    final durMedCtrl = TextEditingController(text: medTier?['duration_minutes']?.toString() ?? baseD);

    final priceBigCtrl = TextEditingController(text: bigTier?['price']?.toString() ?? (double.tryParse(baseP) != null ? (double.parse(baseP) * 1.3).round().toString() : baseP));
    final durBigCtrl = TextEditingController(text: bigTier?['duration_minutes']?.toString() ?? (int.tryParse(baseD) != null ? (int.parse(baseD) * 1.3).round().toString() : '45'));

    final pointsCtrl = TextEditingController(text: service['reward_points']?.toString() ?? '10');
    final customInclusionCtrl = TextEditingController();
    final selectedInclusions = <String>{};
    var isAddon = service['service_kind'] == 'addon';
    final packageIds = <String>{
      for (final id in (service['compatible_service_ids'] as List? ?? []))
        if (_services.any((main) =>
            main['service_id'] == id && main['is_active'] != false &&
            main['service_kind'] != 'addon' && id != service['service_id']))
          id.toString(),
    };
    if (service['inclusions'] is List) {
      for (final inc in service['inclusions']) {
        if (inc != null && inc.toString().trim().isNotEmpty) {
          selectedInclusions.add(inc.toString().trim());
        }
      }
    }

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
                const Expanded(
                  child: Text('Edit Service Catalog', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold), overflow: TextOverflow.ellipsis),
                ),
                const SizedBox(width: 8),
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
                      if (result['status'] == 'success') {
                        Navigator.pop(ctx);
                        _loadProfile();
                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Service deactivated')));
                      } else {
                        ScaffoldMessenger.of(context).showSnackBar(
                          SnackBar(content: Text(result['message'] ?? 'Failed to deactivate service'), backgroundColor: Colors.red),
                        );
                      }
                    }
                  },
                  icon: const Icon(LucideIcons.trash2, size: 16, color: Colors.red),
                  label: const Text('Deactivate', style: TextStyle(color: Colors.red, fontSize: 12)),
                ),
              ]),
              const SizedBox(height: 16),
              _serviceTypeFields(
                isAddon: isAddon,
                packageIds: packageIds,
                onTypeChanged: (value) => setSheetState(() => isAddon = value),
                onPackageChanged: (id, checked) => setSheetState(() {
                  if (checked) {
                    packageIds.add(id);
                  } else {
                    packageIds.remove(id);
                  }
                }),
                editingId: service['service_id'].toString(),
              ),
              TextField(controller: nameCtrl, decoration: _inputDecor('Service Name *')),
              const SizedBox(height: 12),
              TextField(controller: descCtrl, decoration: _inputDecor('Description'), maxLines: 2),
              const SizedBox(height: 16),

              // Inclusions Section
              const Text('Service Inclusions', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Color(0xFF1E293B))),
              const SizedBox(height: 4),
              const Text('Specify what items are included in this service:', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _commonInclusions.map((inc) {
                  final has = selectedInclusions.contains(inc);
                  return FilterChip(
                    label: Text(inc, style: TextStyle(fontSize: 11, color: has ? const Color(0xFF0D9488) : const Color(0xFF334155))),
                    selected: has,
                    selectedColor: const Color(0xFF0D9488).withOpacity(0.15),
                    checkmarkColor: const Color(0xFF0D9488),
                    side: BorderSide(color: has ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1)),
                    onSelected: (val) {
                      setSheetState(() {
                        if (val) selectedInclusions.add(inc);
                        else selectedInclusions.remove(inc);
                      });
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: customInclusionCtrl,
                      decoration: InputDecoration(
                        hintText: 'Add custom inclusion...',
                        hintStyle: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8)),
                        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    ),
                    onPressed: () {
                      final text = customInclusionCtrl.text.trim();
                      if (text.isNotEmpty) {
                        setSheetState(() {
                          selectedInclusions.add(text);
                          customInclusionCtrl.clear();
                        });
                      }
                    },
                    child: const Text('Add', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                  ),
                ],
              ),
              if (selectedInclusions.isNotEmpty) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: selectedInclusions.map((inc) => Chip(
                    label: Text(inc, style: const TextStyle(fontSize: 11, color: Color(0xFF0F766E), fontWeight: FontWeight.w600)),
                    backgroundColor: const Color(0xFFCCFBF1),
                    deleteIcon: const Icon(LucideIcons.x, size: 14, color: Color(0xFF0F766E)),
                    onDeleted: () => setSheetState(() => selectedInclusions.remove(inc)),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  )).toList(),
                ),
              ],

              const SizedBox(height: 20),
              // Size Pricing & Durations Section
              const Text('Vehicle Size Pricing & Durations', style: TextStyle(fontSize: 14, fontWeight: FontWeight.bold, color: Color(0xFF1E293B))),
              const SizedBox(height: 4),
              const Text('Set custom prices and durations for each size category:', style: TextStyle(fontSize: 11, color: Color(0xFF64748B))),
              const SizedBox(height: 10),

              _buildSizeInputCard(
                title: 'Small',
                subtitle: 'Hatchbacks, compact passenger cars',
                color: const Color(0xFF0284C7),
                priceCtrl: priceSmallCtrl,
                durationCtrl: durSmallCtrl,
              ),
              _buildSizeInputCard(
                title: 'Medium',
                subtitle: 'Sedans, crossovers, mid-size SUVs',
                color: const Color(0xFF0D9488),
                priceCtrl: priceMedCtrl,
                durationCtrl: durMedCtrl,
              ),
              _buildSizeInputCard(
                title: 'Big',
                subtitle: 'Large SUVs, pickup trucks, vans',
                color: const Color(0xFF8B5CF6),
                priceCtrl: priceBigCtrl,
                durationCtrl: durBigCtrl,
              ),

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
                  if (isAddon && isActive && packageIds.isEmpty) {
                    ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(
                      content: Text('Select at least one main service for this add-on'),
                    ));
                    return;
                  }
                  final name = nameCtrl.text.trim();
                  if (name.isEmpty) {
                    ScaffoldMessenger.of(ctx).showSnackBar(const SnackBar(content: Text('Service name is required')));
                    return;
                  }
                  final pMed = double.tryParse(priceMedCtrl.text.trim()) ?? 0;
                  final pSmall = double.tryParse(priceSmallCtrl.text.trim()) ?? (pMed > 0 ? (pMed * 0.85).roundToDouble() : 0);
                  final pBig = double.tryParse(priceBigCtrl.text.trim()) ?? (pMed > 0 ? (pMed * 1.3).roundToDouble() : 0);

                  final dMed = int.tryParse(durMedCtrl.text.trim()) ?? 30;
                  final dSmall = int.tryParse(durSmallCtrl.text.trim()) ?? (dMed > 0 ? (dMed * 0.8).round() : 20);
                  final dBig = int.tryParse(durBigCtrl.text.trim()) ?? (dMed > 0 ? (dMed * 1.3).round() : 45);

                  final basePrice = pMed > 0 ? pMed : (pSmall > 0 ? pSmall : pBig);

                  final result = await _service.updateService(service['service_id'], {
                    'service_name': name,
                    'service_description': descCtrl.text.trim(),
                    'price': basePrice,
                    'estimated_duration_minutes': dMed,
                    'reward_points': int.tryParse(pointsCtrl.text.trim()) ?? 10,
                    'is_active': isActive,
                    'service_kind': isAddon ? 'addon' : 'main',
                    'compatible_service_ids': isAddon ? packageIds.toList() : <String>[],
                    'inclusions': selectedInclusions.toList(),
                    'price_small': pSmall > 0 ? pSmall : basePrice,
                    'duration_small': dSmall,
                    'price_medium': pMed > 0 ? pMed : basePrice,
                    'duration_medium': dMed,
                    'price_big': pBig > 0 ? pBig : basePrice,
                    'duration_big': dBig,
                  });
                  if (!mounted) return;
                  Navigator.pop(ctx);
                  if (result['status'] == 'success') {
                    _loadProfile();
                    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Service updated!'), backgroundColor: Color(0xFF10B981)));
                  } else {
                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(result['message'] ?? 'Failed to update'), backgroundColor: Colors.red));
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

  Widget _buildCateredVehicleBadge(String type) {
    IconData icon;
    final lower = type.toLowerCase();
    if (lower.contains('motor') || lower.contains('bike') || lower.contains('2 wheeler')) {
      icon = LucideIcons.bike;
    } else if (lower.contains('suv') || lower.contains('cuv')) {
      icon = LucideIcons.car;
    } else if (lower.contains('van') || lower.contains('mpv')) {
      icon = LucideIcons.truck;
    } else if (lower.contains('pickup') || lower.contains('truck')) {
      icon = LucideIcons.truck;
    } else {
      icon = LucideIcons.car;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: const Color(0xFFF0FDFA),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFF0D9488).withOpacity(0.3), width: 1.1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: const Color(0xFF0D9488)),
          const SizedBox(width: 6),
          Text(
            type,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: Color(0xFF0F172A),
            ),
          ),
        ],
      ),
    );
  }

  void _showEditCateredVehiclesDialog() {
    const allOptions = ['Sedan', 'SUV', 'Motorcycle', 'Van', 'Pickup'];
    final selected = Set<String>.from(_cateredVehicles);

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Container(
          padding: EdgeInsets.only(
            left: 24,
            right: 24,
            top: 24,
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 40,
                  height: 4,
                  decoration: BoxDecoration(
                    color: const Color(0xFFE2E8F0),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              const Text(
                'Edit Vehicles Catered To',
                style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 6),
              const Text(
                'Select the types of vehicles your shop accepts and services:',
                style: TextStyle(fontSize: 13, color: Color(0xFF64748B)),
              ),
              const SizedBox(height: 16),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: allOptions.map((v) {
                  final isChecked = selected.contains(v);
                  return FilterChip(
                    label: Text(v),
                    selected: isChecked,
                    selectedColor: const Color(0xFF0D9488).withOpacity(0.18),
                    checkmarkColor: const Color(0xFF0D9488),
                    labelStyle: TextStyle(
                      color: isChecked ? const Color(0xFF0D9488) : const Color(0xFF334155),
                      fontWeight: isChecked ? FontWeight.bold : FontWeight.w600,
                    ),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    side: BorderSide(
                      color: isChecked ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1),
                    ),
                    onSelected: (val) {
                      setSheetState(() {
                        if (val) {
                          selected.add(v);
                        } else {
                          if (selected.length > 1) {
                            selected.remove(v);
                          }
                        }
                      });
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                height: 50,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                  ),
                  onPressed: () async {
                    Navigator.pop(ctx);
                    final result = await _service.updateShopProfile({
                      'catered_vehicles': selected.toList(),
                    });
                    if (!mounted) return;
                    if (result['status'] == 'success') {
                      _loadProfile();
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Vehicles catered to updated!'),
                          backgroundColor: Color(0xFF10B981),
                        ),
                      );
                    } else {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(result['message'] ?? 'Failed to update'),
                          backgroundColor: Colors.red,
                        ),
                      );
                    }
                  },
                  child: const Text(
                    'Save Changes',
                    style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold),
                  ),
                ),
              ),
            ],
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
                      onPhotosChanged: _loadProfile,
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

                  // Vehicles Catered To
                  Row(children: [
                    Expanded(child: _sectionHeader('Vehicles Catered To', LucideIcons.car)),
                    TextButton.icon(
                      onPressed: _showEditCateredVehiclesDialog,
                      icon: const Icon(LucideIcons.edit2, size: 16, color: Color(0xFF0D9488)),
                      label: const Text('Edit', style: TextStyle(color: Color(0xFF0D9488))),
                    ),
                  ]),
                  const SizedBox(height: 8),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 10, offset: const Offset(0, 2))],
                    ),
                    child: _cateredVehicles.isEmpty
                        ? const Text('No vehicle types configured', style: TextStyle(color: Color(0xFF94A3B8)))
                        : Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: _cateredVehicles.map((type) => _buildCateredVehicleBadge(type)).toList(),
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

                  if (_services.isEmpty)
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
                    ..._services.map((s) {
                      final inclusions = (s['inclusions'] is List) ? List<String>.from(s['inclusions']) : <String>[];
                      final tiers = (s['tiers'] is Map) ? (s['tiers'] as Map) : null;
                      final smallTier = tiers?['Small'] ?? s['size_pricing']?['small'];
                      final medTier = tiers?['Medium'] ?? s['size_pricing']?['medium'];
                      final bigTier = tiers?['Big'] ?? s['size_pricing']?['big'];

                      return InkWell(
                        onTap: () => _showEditServiceDialog(s),
                        borderRadius: BorderRadius.circular(14),
                        child: Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: s['is_active'] == true ? const Color(0xFFE2E8F0) : const Color(0xFFFEE2E2)),
                            boxShadow: [
                              BoxShadow(color: Colors.black.withOpacity(0.02), blurRadius: 4, offset: const Offset(0, 1)),
                            ],
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(children: [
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
                                  Text(s['service_name'] ?? '', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                                  const SizedBox(height: 2),
                                  Row(children: [
                                    if (s['estimated_duration_minutes'] != null)
                                      Text('~${s['estimated_duration_minutes']} min', style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
                                    if (s['estimated_duration_minutes'] != null)
                                      const Text(' • ', style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
                                    _loyaltyPointsLabel(s),
                                  ]),
                                ])),
                                Text('₱${s['price'] ?? 0}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0D9488))),
                                const SizedBox(width: 4),
                                if (s['is_active'] != true)
                                  Container(
                                    margin: const EdgeInsets.only(left: 6),
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(color: const Color(0xFFFEE2E2), borderRadius: BorderRadius.circular(4)),
                                    child: const Text('OFF', style: TextStyle(fontSize: 9, color: Color(0xFFEF4444), fontWeight: FontWeight.bold)),
                                  ),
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
                                      if (!mounted) return;
                                      if (result['status'] == 'success') {
                                        setState(() {
                                          _services.removeWhere((item) => item['service_id'] == s['service_id']);
                                        });
                                        _loadProfile();
                                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Service deleted successfully'), backgroundColor: Color(0xFF10B981)));
                                      } else {
                                        ScaffoldMessenger.of(context).showSnackBar(
                                          SnackBar(content: Text(result['message'] ?? 'Failed to delete service'), backgroundColor: Colors.red),
                                        );
                                      }
                                    }
                                  },
                                ),
                              ]),

                              if (s['service_kind'] == 'addon')
                                Padding(
                                  padding: const EdgeInsets.only(top: 8),
                                  child: Text(_addonPackageLabel(s)),
                                ),
                              if (inclusions.isNotEmpty) ...[
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 4,
                                  runSpacing: 4,
                                  children: inclusions.map((inc) => Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFF1F5F9),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        const Icon(LucideIcons.check, size: 10, color: Color(0xFF0D9488)),
                                        const SizedBox(width: 4),
                                        Text(inc, style: const TextStyle(fontSize: 10, color: Color(0xFF475569), fontWeight: FontWeight.w600)),
                                      ],
                                    ),
                                  )).toList(),
                                ),
                              ],

                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 6,
                                runSpacing: 4,
                                children: [
                                  _buildTierBadge('Small', smallTier, const Color(0xFF0284C7), s['price'], s['estimated_duration_minutes']),
                                  _buildTierBadge('Medium', medTier, const Color(0xFF0D9488), s['price'], s['estimated_duration_minutes']),
                                  _buildTierBadge('Big', bigTier, const Color(0xFF8B5CF6), s['price'], s['estimated_duration_minutes']),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    }),

                  const SizedBox(height: 80),
                ],
              ),
            ),
    );
  }

  Widget _buildTierBadge(String label, dynamic tier, Color color, dynamic fallbackPrice, dynamic fallbackDur) {
    final price = (tier is Map) ? tier['price'] : fallbackPrice;
    final dur = (tier is Map) ? tier['duration_minutes'] : fallbackDur;
    if (price == null) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
      decoration: BoxDecoration(
        color: color.withOpacity(0.08),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withOpacity(0.25)),
      ),
      child: Text(
        '$label: ₱$price${dur != null ? " (~${dur}m)" : ""}',
        style: TextStyle(
          color: color,
          fontSize: 10,
          fontWeight: FontWeight.bold,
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
