import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Data class holding standard car wash filter preferences.
class CarWashFilterPreferences {
  final bool showOnlyOpen;
  final List<String> vehicleTypes;
  final String serviceType;
  final double? maxDistanceKm;
  final String sortBy; // 'nearest', 'rating', 'price', 'popular'

  // Compatibility flags
  final bool useCurrentLocation;
  final bool limit5Nearest;
  final bool sortNearestToFarthest;
  final bool showDistance;
  final bool displayOnMap;

  const CarWashFilterPreferences({
    this.showOnlyOpen = false,
    this.vehicleTypes = const ['All'],
    this.serviceType = 'All',
    this.maxDistanceKm,
    this.sortBy = 'nearest',
    this.useCurrentLocation = true,
    this.limit5Nearest = false,
    this.sortNearestToFarthest = true,
    this.showDistance = true,
    this.displayOnMap = true,
  });

  /// Backwards compatibility getter for single vehicle type
  String get vehicleType =>
      vehicleTypes.isEmpty || vehicleTypes.contains('All') ? 'All' : vehicleTypes.first;

  bool get isCustomFiltered =>
      showOnlyOpen ||
      (!vehicleTypes.contains('All') && vehicleTypes.isNotEmpty) ||
      (serviceType != 'All' && serviceType.isNotEmpty) ||
      maxDistanceKm != null ||
      sortBy != 'nearest';

  CarWashFilterPreferences copyWith({
    bool? showOnlyOpen,
    List<String>? vehicleTypes,
    String? vehicleType,
    String? serviceType,
    double? maxDistanceKm,
    String? sortBy,
    bool? useCurrentLocation,
    bool? limit5Nearest,
    bool? sortNearestToFarthest,
    bool? showDistance,
    bool? displayOnMap,
  }) {
    return CarWashFilterPreferences(
      showOnlyOpen: showOnlyOpen ?? this.showOnlyOpen,
      vehicleTypes: vehicleTypes ??
          (vehicleType != null ? [vehicleType] : this.vehicleTypes),
      serviceType: serviceType ?? this.serviceType,
      maxDistanceKm: maxDistanceKm ?? this.maxDistanceKm,
      sortBy: sortBy ?? this.sortBy,
      useCurrentLocation: useCurrentLocation ?? this.useCurrentLocation,
      limit5Nearest: limit5Nearest ?? this.limit5Nearest,
      sortNearestToFarthest: sortNearestToFarthest ?? this.sortNearestToFarthest,
      showDistance: showDistance ?? this.showDistance,
      displayOnMap: displayOnMap ?? this.displayOnMap,
    );
  }

  static const String keyShown = 'pref_initial_filter_checklist_shown_v3';
  static const String keyShowOnlyOpen = 'pref_filter_show_only_open';
  static const String keyVehicleTypes = 'pref_filter_vehicle_types_list';
  static const String keyVehicleTypeLegacy = 'pref_filter_vehicle_type';
  static const String keyServiceType = 'pref_filter_service_type';
  static const String keyMaxDistance = 'pref_filter_max_distance_km';
  static const String keySortBy = 'pref_filter_sort_by';

  static Future<bool> hasSeenChecklist() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(keyShown) ?? false;
  }

  static Future<void> markSeen() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(keyShown, true);
  }

  static Future<CarWashFilterPreferences> load() async {
    final prefs = await SharedPreferences.getInstance();
    final distVal = prefs.getDouble(keyMaxDistance);
    final savedList = prefs.getStringList(keyVehicleTypes);
    final legacyVal = prefs.getString(keyVehicleTypeLegacy);

    List<String> resolvedVehicles;
    if (savedList != null && savedList.isNotEmpty) {
      resolvedVehicles = savedList;
    } else if (legacyVal != null && legacyVal.isNotEmpty) {
      resolvedVehicles = [legacyVal];
    } else {
      resolvedVehicles = ['All'];
    }

    return CarWashFilterPreferences(
      showOnlyOpen: prefs.getBool(keyShowOnlyOpen) ?? false,
      vehicleTypes: resolvedVehicles,
      serviceType: prefs.getString(keyServiceType) ?? 'All',
      maxDistanceKm: distVal,
      sortBy: prefs.getString(keySortBy) ?? 'nearest',
      useCurrentLocation: true,
      limit5Nearest: false,
      sortNearestToFarthest: true,
      showDistance: true,
      displayOnMap: true,
    );
  }

  Future<void> save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(keyShown, true);
    await prefs.setBool(keyShowOnlyOpen, showOnlyOpen);
    await prefs.setStringList(keyVehicleTypes, vehicleTypes);
    await prefs.setString(keyVehicleTypeLegacy, vehicleType);
    await prefs.setString(keyServiceType, serviceType);
    if (maxDistanceKm != null) {
      await prefs.setDouble(keyMaxDistance, maxDistanceKm!);
    } else {
      await prefs.remove(keyMaxDistance);
    }
    await prefs.setString(keySortBy, sortBy);
  }
}

/// Professional standard map filter dialog for car washes with multi-selection and sorting.
class ChecklistFilterDialog extends StatefulWidget {
  final CarWashFilterPreferences? initialPreferences;
  final bool isFirstTime;

  const ChecklistFilterDialog({
    super.key,
    this.initialPreferences,
    this.isFirstTime = false,
  });

  @override
  State<ChecklistFilterDialog> createState() => _ChecklistFilterDialogState();
}

class _ChecklistFilterDialogState extends State<ChecklistFilterDialog> {
  late bool _showOnlyOpen;
  late Set<String> _selectedVehicles;
  late String _selectedService;
  late double? _selectedDistance;
  late String _selectedSort;

  static const List<String> _vehicleTypes = [
    'All',
    'Sedan',
    'SUV',
    'Pickup',
    'Van',
    'Motorcycle',
    'Hatchback',
  ];

  static const List<String> _serviceTypes = [
    'All',
    'Body Wash',
    'Under Wash',
    'Foam Wash',
    'Interior Detailing',
    'Ceramic Coating',
    'Engine Wash',
  ];

  static const List<Map<String, dynamic>> _distanceOptions = [
    {'label': 'Any Distance', 'val': null},
    {'label': 'Within 5 km', 'val': 5.0},
    {'label': 'Within 10 km', 'val': 10.0},
    {'label': 'Within 25 km', 'val': 25.0},
  ];

  static const List<Map<String, String>> _sortOptions = [
    {'label': 'Nearest', 'val': 'nearest'},
    {'label': 'Highest Rated', 'val': 'rating'},
    {'label': 'Lowest Price', 'val': 'price'},
    {'label': 'Most Popular', 'val': 'popular'},
  ];

  @override
  void initState() {
    super.initState();
    final p = widget.initialPreferences ?? const CarWashFilterPreferences();
    _showOnlyOpen = p.showOnlyOpen;
    _selectedVehicles = Set<String>.from(p.vehicleTypes);
    if (_selectedVehicles.isEmpty) _selectedVehicles = {'All'};
    _selectedService = p.serviceType;
    _selectedDistance = p.maxDistanceKm;
    _selectedSort = p.sortBy;
  }

  void _toggleVehicle(String vt) {
    setState(() {
      if (vt == 'All') {
        _selectedVehicles = {'All'};
        return;
      }
      _selectedVehicles.remove('All');
      if (_selectedVehicles.contains(vt)) {
        _selectedVehicles.remove(vt);
        if (_selectedVehicles.isEmpty) {
          _selectedVehicles = {'All'};
        }
      } else {
        _selectedVehicles.add(vt);
      }
    });
  }

  void _resetFilters() {
    setState(() {
      _showOnlyOpen = false;
      _selectedVehicles = {'All'};
      _selectedService = 'All';
      _selectedDistance = null;
      _selectedSort = 'nearest';
    });
  }

  Widget _buildSectionLabel({required IconData icon, required String title}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 8, top: 4),
      child: Row(
        children: [
          Icon(icon, size: 14, color: const Color(0xFF0D9488)),
          const SizedBox(width: 6),
          Text(
            title.toUpperCase(),
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              letterSpacing: 0.6,
              color: Color(0xFF64748B),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildFilterChip({
    required String label,
    required bool isSelected,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFF8FAFC),
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1),
            width: isSelected ? 1.5 : 1.0,
          ),
          boxShadow: isSelected
              ? [
                  BoxShadow(
                    color: const Color(0xFF0D9488).withOpacity(0.25),
                    blurRadius: 6,
                    offset: const Offset(0, 2),
                  ),
                ]
              : null,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (isSelected) ...[
              const Icon(LucideIcons.check, size: 13, color: Colors.white),
              const SizedBox(width: 5),
            ],
            Text(
              label,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: isSelected ? FontWeight.w800 : FontWeight.w600,
                color: isSelected ? Colors.white : const Color(0xFF334155),
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
      elevation: 10,
      backgroundColor: Colors.white,
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440, maxHeight: 660),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Header
              Row(
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: const Color(0xFFF0FDFA),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFF99F6E4)),
                    ),
                    child: const Icon(LucideIcons.slidersHorizontal, color: Color(0xFF0D9488), size: 18),
                  ),
                  const SizedBox(width: 12),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Filter Car Washes',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF0F172A),
                            letterSpacing: -0.3,
                          ),
                        ),
                        SizedBox(height: 1),
                        Text(
                          'Filter by vehicle, service & hours',
                          style: TextStyle(
                            fontSize: 11.5,
                            color: Color(0xFF64748B),
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(LucideIcons.x, size: 20, color: Color(0xFF94A3B8)),
                    splashRadius: 20,
                    onPressed: () => Navigator.of(context).pop(null),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              const Divider(height: 1, color: Color(0xFFE2E8F0)),
              const SizedBox(height: 12),

              // Filter Body
              Flexible(
                child: SingleChildScrollView(
                  physics: const BouncingScrollPhysics(),
                  padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 2),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // 1. Operating Status (Open Now)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                        decoration: BoxDecoration(
                          color: _showOnlyOpen ? const Color(0xFFF0FDF4) : const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: _showOnlyOpen ? const Color(0xFF86EFAC) : const Color(0xFFE2E8F0),
                            width: 1.2,
                          ),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              LucideIcons.clock,
                              size: 18,
                              color: _showOnlyOpen ? const Color(0xFF16A34A) : const Color(0xFF64748B),
                            ),
                            const SizedBox(width: 10),
                            const Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'Open Now Only',
                                    style: TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                      color: Color(0xFF0F172A),
                                    ),
                                  ),
                                  Text(
                                    'Hide car washes that are currently closed',
                                    style: TextStyle(fontSize: 11, color: Color(0xFF64748B)),
                                  ),
                                ],
                              ),
                            ),
                            Switch.adaptive(
                              value: _showOnlyOpen,
                              activeColor: const Color(0xFF0D9488),
                              onChanged: (v) => setState(() => _showOnlyOpen = v),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),

                      // 2. Vehicle Compatibility (Multi-selection enabled)
                      _buildSectionLabel(icon: LucideIcons.car, title: 'Vehicle Type'),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: _vehicleTypes.map((vt) {
                          final isSel = _selectedVehicles.contains(vt);
                          return _buildFilterChip(
                            label: vt == 'All' ? 'All Types' : vt,
                            isSelected: isSel,
                            onTap: () => _toggleVehicle(vt),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 14),

                      // 3. Services Offered
                      _buildSectionLabel(icon: LucideIcons.sparkles, title: 'Service Type'),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: _serviceTypes.map((st) {
                          final isSel = _selectedService.toLowerCase() == st.toLowerCase();
                          return _buildFilterChip(
                            label: st == 'All' ? 'All Services' : st,
                            isSelected: isSel,
                            onTap: () => setState(() => _selectedService = st),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 14),

                      // 4. Distance Radius
                      _buildSectionLabel(icon: LucideIcons.mapPin, title: 'Maximum Distance'),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: _distanceOptions.map((opt) {
                          final isSel = _selectedDistance == opt['val'];
                          return _buildFilterChip(
                            label: opt['label'] as String,
                            isSelected: isSel,
                            onTap: () => setState(() => _selectedDistance = opt['val'] as double?),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 14),

                      // 5. Sort By
                      _buildSectionLabel(icon: LucideIcons.arrowUpDown, title: 'Sort By'),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: _sortOptions.map((opt) {
                          final isSel = _selectedSort == opt['val'];
                          return _buildFilterChip(
                            label: opt['label'] as String,
                            isSelected: isSel,
                            onTap: () => setState(() => _selectedSort = opt['val'] as String),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 8),
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 14),
              const Divider(height: 1, color: Color(0xFFE2E8F0)),
              const SizedBox(height: 12),

              // Action Buttons
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: _resetFilters,
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF64748B),
                        side: const BorderSide(color: Color(0xFFCBD5E1)),
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: const Text('Reset', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700)),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 2,
                    child: ElevatedButton.icon(
                      onPressed: () async {
                        final prefs = CarWashFilterPreferences(
                          showOnlyOpen: _showOnlyOpen,
                          vehicleTypes: _selectedVehicles.toList(),
                          serviceType: _selectedService,
                          maxDistanceKm: _selectedDistance,
                          sortBy: _selectedSort,
                        );
                        await prefs.save();
                        if (!mounted) return;
                        Navigator.of(context).pop(prefs);
                      },
                      icon: const Icon(LucideIcons.check, size: 16, color: Colors.white),
                      label: const Text('Apply Filters', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.bold, color: Colors.white)),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0D9488),
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        elevation: 0,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
