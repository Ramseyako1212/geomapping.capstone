import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/booking_service.dart';
import '../../services/rewards_service.dart';
import '../../utils/plate_number_formatter.dart';

class BookingVehicleItem {
  final String key;
  String? savedVehicleId;
  String nickname;
  String vehicleSize; // 'Small', 'Medium', 'Big'
  final TextEditingController nicknameCtrl;
  final TextEditingController plateCtrl;
  final TextEditingController typeCtrl;
  final TextEditingController modelCtrl;
  final TextEditingController colorCtrl;
  final Set<String> selectedServiceIds;
  final Set<String> selectedServiceNames;
  final Set<String> selectedAddonIds = <String>{};
  String serviceFilter;
  String? assignedBayId;
  String? assignedBayLabel;

  BookingVehicleItem({
    required this.key,
    this.savedVehicleId,
    this.nickname = '',
    this.vehicleSize = 'Medium',
    String plate = '',
    String type = 'Sedan',
    String model = '',
    String color = '',
    Set<String>? initialServiceIds,
    Set<String>? initialServiceNames,
    this.serviceFilter = 'All',
    this.assignedBayId,
    this.assignedBayLabel,
  })  : nicknameCtrl = TextEditingController(text: nickname),
        plateCtrl = TextEditingController(text: plate),
        typeCtrl = TextEditingController(text: type),
        modelCtrl = TextEditingController(text: model),
        colorCtrl = TextEditingController(text: color),
        selectedServiceIds = initialServiceIds ?? <String>{},
        selectedServiceNames = initialServiceNames ?? <String>{};

  void dispose() {
    nicknameCtrl.dispose();
    plateCtrl.dispose();
    typeCtrl.dispose();
    modelCtrl.dispose();
    colorCtrl.dispose();
  }
}

class BookingFormScreen extends StatefulWidget {
  final String? shopId;
  final String? shopName;
  final String? shopAddress;
  final int? washingBays;
  final List<Map<String, dynamic>> services;
  final bool acceptingBookings;
  final List<String> cateredVehicles;
  final String initialMode; // 'vehicleFirst' | 'serviceFirst'
  final double? initialLat;
  final double? initialLng;
  final String? preselectedServiceId;

  const BookingFormScreen({
    super.key,
    this.shopId,
    this.shopName,
    this.shopAddress,
    this.washingBays,
    this.services = const [],
    this.acceptingBookings = true,
    this.cateredVehicles = const ['Sedan', 'SUV', 'Motorcycle', 'Van', 'Pickup'],
    this.initialMode = 'vehicleFirst',
    this.initialLat,
    this.initialLng,
    this.preselectedServiceId,
  });

  @override
  State<BookingFormScreen> createState() => _BookingFormScreenState();
}

class _BookingFormScreenState extends State<BookingFormScreen> {
  // Mode: 'vehicleFirst' or 'serviceFirst'
  late String _workflowMode;

  // Selected Shop State
  String? _currentShopId;
  String? _currentShopName;
  String? _currentShopAddress;
  int _currentShopBays = 1;
  bool _currentShopAcceptingBookings = true;
  List<String> _currentCateredVehicles = const ['Sedan', 'SUV', 'Motorcycle', 'Van', 'Pickup'];
  static const List<String> _vehicleTypeOptions = [
    'Sedan',
    'SUV',
    'Pickup',
    'Van',
    'Hatchback',
    'Motorcycle',
    'Crossover',
  ];


  // Scheduling State
  DateTime _selectedDate = DateTime.now().add(const Duration(days: 1));
  TimeOfDay? _selectedTime;
  String? _selectedBayId;
  int _activeBayVehicleIndex = 0;
  bool _isLoading = false;
  bool _isFetchingServices = false;
  bool _isFetchingSlots = false;
  List<Map<String, dynamic>> _localServices = [];
  int _slotRequest = 0;

  List<Map<String, dynamic>> get _mainServices => _localServices
      .where((service) => service['service_kind'] != 'addon' &&
          service['is_active'] != false)
      .toList();

  List<Map<String, dynamic>> _availableAddons(BookingVehicleItem vehicle) {
    if (vehicle.selectedServiceIds.isEmpty) return [];
    final mainId = vehicle.selectedServiceIds.first;
    if (!_mainServices.any((service) => service['service_id']?.toString() == mainId)) {
      return [];
    }
    final size = vehicle.vehicleSize.toLowerCase();
    return _localServices.where((service) {
      final packages = service['compatible_service_ids'];
      final tiers = service['size_pricing'] ?? service['tiers'];
      final tier = tiers is Map ? (tiers[size] ?? tiers[vehicle.vehicleSize]) : null;
      return service['service_kind'] == 'addon' &&
          service['is_active'] != false &&
          service['service_id'] != null &&
          packages is List && packages.contains(mainId) &&
          (tier is! Map || tier['enabled'] != false);
    }).toList();
  }

  List<String> _bookingServiceIds(BookingVehicleItem vehicle) => [
        ...vehicle.selectedServiceIds,
        ...vehicle.selectedAddonIds,
      ];

  String _bookingServiceNames(BookingVehicleItem vehicle) =>
      _bookingServiceIds(vehicle).map((id) {
        final service = _localServices.firstWhere(
          (item) => item['service_id']?.toString() == id,
          orElse: () => {},
        );
        return service['service_name']?.toString() ?? 'Service';
      }).join(', ');
  List<dynamic> _availableSlots = [];
  List<Map<String, dynamic>> _savedVehicles = [];

  // Recommendations & Catalog State
  List<Map<String, dynamic>> _recommendedShops = [];
  bool _isFetchingRecommendations = false;
  List<Map<String, dynamic>> _globalCatalog = [];
  Map<String, dynamic> _sizeGuidance = {};
  bool _isFetchingCatalog = false;
  final Set<String> _serviceFirstSelectedNames = {};
  String _serviceSearchQuery = '';
  bool _policyAccepted = false;

  // Location
  double? _userLat;
  double? _userLng;

  final BookingService _bookingService = BookingService();
  final RewardsService _rewardsService = RewardsService();

  // Multi-vehicle list
  final List<BookingVehicleItem> _vehicles = [];

  // Loyalty redemption
  int _pointsBalance = 0;
  bool _redeemEnabled = false;
  int _pointsToRedeem = 0;
  int _pointsPerPercent = 10;
  int _maxRedeemPoints = 100;
  int _minRedeemPoints = 0;
  bool _shopAcceptsRedeem = true;

  @override
  void initState() {
    super.initState();
    _workflowMode = widget.initialMode;
    _currentShopId = widget.shopId;
    _currentShopName = widget.shopName;
    _currentShopAddress = widget.shopAddress;
    _currentShopBays = widget.washingBays ?? 1;
    _currentShopAcceptingBookings = widget.acceptingBookings;
    _currentCateredVehicles = widget.cateredVehicles;
    _userLat = widget.initialLat;
    _userLng = widget.initialLng;

    if (widget.services.isNotEmpty) {
      _localServices = widget.services;
    }

    _initLocation();
    _loadSavedVehicles();
    _fetchGlobalCatalog();

    if (_currentShopId != null && _currentShopId!.isNotEmpty) {
      _fetchServices();
      _fetchSlots();
      _fetchPointsBalance();
    }
  }

  Future<void> _initLocation() async {
    if (_userLat != null && _userLng != null) {
      _fetchSmartRecommendations();
    _fetchSlots();
      return;
    }
    try {
      final perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.always || perm == LocationPermission.whileInUse) {
        final pos = await Geolocator.getLastKnownPosition();
        if (pos != null && mounted) {
          setState(() {
            _userLat = pos.latitude;
            _userLng = pos.longitude;
          });
          _fetchSmartRecommendations();
    _fetchSlots();
        }
      }
    } catch (_) {}
  }

  Future<void> _loadSavedVehicles() async {
    final list = await _bookingService.getSavedVehicles();
    if (!mounted) return;
    setState(() {
      _savedVehicles = list;
      if (_savedVehicles.isNotEmpty) {
        final firstSaved = _savedVehicles.first;
        if (_vehicles.isNotEmpty) {
          final firstVeh = _vehicles.first;
          if ((firstVeh.savedVehicleId == null || firstVeh.savedVehicleId!.trim().isEmpty) &&
              firstVeh.plateCtrl.text.trim().isEmpty) {
            firstVeh.savedVehicleId = _savedVehicleUniqueId(firstSaved);
            firstVeh.nicknameCtrl.text = firstSaved['nickname']?.toString() ?? '';
            firstVeh.plateCtrl.text = firstSaved['plate_number']?.toString() ?? '';
            firstVeh.typeCtrl.text = firstSaved['vehicle_type']?.toString() ?? 'Sedan';
            firstVeh.vehicleSize = _normalizeSize(firstSaved['vehicle_size']?.toString());
            firstVeh.modelCtrl.text = firstSaved['vehicle_model']?.toString() ?? '';
            firstVeh.colorCtrl.text = firstSaved['vehicle_color']?.toString() ?? '';
          }
        } else {
          final item = BookingVehicleItem(
            key: 'veh_${DateTime.now().millisecondsSinceEpoch}_0',
            savedVehicleId: firstSaved['id']?.toString(),
            nickname: firstSaved['nickname']?.toString() ?? '',
            plate: firstSaved['plate_number']?.toString() ?? '',
            type: firstSaved['vehicle_type']?.toString() ?? 'Sedan',
            vehicleSize: _normalizeSize(firstSaved['vehicle_size']?.toString()),
            model: firstSaved['vehicle_model']?.toString() ?? '',
            color: firstSaved['vehicle_color']?.toString() ?? '',
            initialServiceIds: widget.preselectedServiceId != null && widget.preselectedServiceId!.isNotEmpty
                ? {widget.preselectedServiceId!}
                : (_mainServices.isNotEmpty
                    ? {_mainServices.first['service_id'].toString()}
                    : {}),
            initialServiceNames: _mainServices.isNotEmpty
                ? {
                    widget.preselectedServiceId != null
                        ? (_mainServices.firstWhere(
                            (s) => s['service_id']?.toString() == widget.preselectedServiceId || s['id']?.toString() == widget.preselectedServiceId,
                            orElse: () => _mainServices.first,
                          )['service_name']?.toString() ?? _mainServices.first['service_name'].toString())
                        : _mainServices.first['service_name'].toString()
                  }
                : {},
          );
          _attachListeners(item);
          _vehicles.add(item);
        }
      } else if (_vehicles.isEmpty) {
        _addNewVehicle();
      }
    });
    _fetchSmartRecommendations();
    _fetchSlots();
  }

  void _addNewVehicle({Map<String, dynamic>? prefill}) {
    final defaultType = _currentCateredVehicles.isNotEmpty ? _currentCateredVehicles.first : 'Sedan';
    final initialSvcIds = <String>{};
    final initialSvcNames = <String>{};

    if (_workflowMode == 'serviceFirst' && _serviceFirstSelectedNames.isNotEmpty) {
      initialSvcNames.addAll(_serviceFirstSelectedNames);
      for (final sName in _serviceFirstSelectedNames) {
        final found = _mainServices.firstWhere(
          (s) => s['service_name']?.toString().toLowerCase() == sName.toLowerCase(),
          orElse: () => {},
        );
        if (found.isNotEmpty) {
          initialSvcIds.add(found['service_id'].toString());
        }
      }
    } else if (widget.preselectedServiceId != null && widget.preselectedServiceId!.isNotEmpty && _vehicles.isEmpty) {
      initialSvcIds.add(widget.preselectedServiceId!);
      final found = _mainServices.firstWhere(
        (s) => s['service_id']?.toString() == widget.preselectedServiceId || s['id']?.toString() == widget.preselectedServiceId,
        orElse: () => {},
      );
      if (found.isNotEmpty && found['service_name'] != null) {
        initialSvcNames.add(found['service_name'].toString());
      }
    } else if (_mainServices.isNotEmpty) {
      initialSvcIds.add(_mainServices.first['service_id'].toString());
      initialSvcNames.add(_mainServices.first['service_name'].toString());
    }

    final item = BookingVehicleItem(
      key: 'veh_${DateTime.now().millisecondsSinceEpoch}_${_vehicles.length}',
      savedVehicleId: prefill?['id']?.toString(),
      nickname: prefill?['nickname']?.toString() ?? '',
      plate: prefill?['plate_number']?.toString() ?? '',
      type: prefill?['vehicle_type']?.toString() ?? defaultType,
      vehicleSize: _normalizeSize(prefill?['vehicle_size']?.toString()),
      model: prefill?['vehicle_model']?.toString() ?? '',
      color: prefill?['vehicle_color']?.toString() ?? '',
      initialServiceIds: initialSvcIds,
      initialServiceNames: initialSvcNames,
    );
    _attachListeners(item);
    setState(() {
      _vehicles.add(item);
    });
    _fetchSmartRecommendations();
    _fetchSlots();
  }

  void _attachListeners(BookingVehicleItem item) {
    item.plateCtrl.addListener(_onVehicleFieldChanged);
    item.typeCtrl.addListener(_onVehicleFieldChanged);
    item.modelCtrl.addListener(_onVehicleFieldChanged);
    item.colorCtrl.addListener(_onVehicleFieldChanged);
  }

  void _removeVehicle(int index) {
    if (_vehicles.length <= 1) return;
    final item = _vehicles.removeAt(index);
    item.dispose();
    setState(() {});
    _fetchSmartRecommendations();
    _fetchSlots();
    _fetchSlots();
  }

  String _normalizeSize(String? raw) {
    final s = (raw ?? 'Medium').toLowerCase();
    if (s == 'small') return 'Small';
    if (s == 'big' || s == 'large') return 'Big';
    return 'Medium';
  }

  String _savedVehicleUniqueId(Map<String, dynamic> sv) {
    final rawId = sv['id']?.toString().trim() ?? '';
    if (rawId.isNotEmpty) return rawId;
    final plate = _normalizePlateKey(sv['plate_number']?.toString() ?? '');
    return plate.isNotEmpty ? 'plate:$plate' : '';
  }

  String _normalizePlateKey(String raw) {
    return raw.trim().toUpperCase().replaceAll(RegExp(r'\s+'), '');
  }

  Set<String> _selectedSavedVehicleIds({int? excludeIndex}) {
    final ids = <String>{};
    for (int i = 0; i < _vehicles.length; i++) {
      if (excludeIndex != null && i == excludeIndex) continue;
      final id = _vehicles[i].savedVehicleId?.trim() ?? '';
      if (id.isNotEmpty) {
        ids.add(id);
      }
    }
    return ids;
  }

  String? _findDuplicateVehicleError() {
    final seenIds = <String, int>{};
    final seenPlates = <String, int>{};
    for (int i = 0; i < _vehicles.length; i++) {
      final v = _vehicles[i];
      final id = v.savedVehicleId?.trim() ?? '';
      if (id.isNotEmpty) {
        if (seenIds.containsKey(id)) {
          return 'Car ${i + 1}: This registered vehicle is already selected in Car ${seenIds[id]! + 1}. Each registered vehicle can only be selected once per booking.';
        }
        seenIds[id] = i;
      }
      final plateKey = _normalizePlateKey(v.plateCtrl.text);
      if (plateKey.isNotEmpty) {
        if (seenPlates.containsKey(plateKey)) {
          return 'Car ${i + 1}: Vehicle ${v.plateCtrl.text.trim().toUpperCase()} is already selected in Car ${seenPlates[plateKey]! + 1}. Each vehicle can only be selected once per booking.';
        }
        seenPlates[plateKey] = i;
      }
    }
    return null;
  }

  void _onVehicleFieldChanged() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    for (final v in _vehicles) {
      v.dispose();
    }
    super.dispose();
  }

  Future<void> _fetchGlobalCatalog() async {
    setState(() => _isFetchingCatalog = true);
    final res = await _bookingService.getGlobalServiceCatalog();
    if (!mounted) return;
    setState(() {
      _isFetchingCatalog = false;
      if (res['status'] == 'success') {
        _globalCatalog = List<Map<String, dynamic>>.from(res['services']);
        _sizeGuidance = res['vehicle_size_guidance'] as Map<String, dynamic>? ?? {};
        if (_serviceFirstSelectedNames.isEmpty && _globalCatalog.isNotEmpty) {
          _serviceFirstSelectedNames.add(_globalCatalog.first['service_name'].toString());
        }
      }
    });
    _fetchSmartRecommendations();
    _fetchSlots();
  }

  Future<void> _fetchSmartRecommendations() async {
    if (_vehicles.isEmpty && _serviceFirstSelectedNames.isEmpty) return;
    setState(() => _isFetchingRecommendations = true);

    final vehiclesPayload = _vehicles.map((v) {
      final names = <String>[];
      for (final sId in v.selectedServiceIds) {
        final match = _mainServices.firstWhere((s) => s['service_id']?.toString() == sId, orElse: () => {});
        if (match.isNotEmpty && match['service_name'] != null) {
          names.add(match['service_name'].toString());
        }
      }
      names.addAll(v.selectedServiceNames);

      return {
        'vehicle_size': v.vehicleSize,
        'vehicle_type': v.typeCtrl.text.trim().isNotEmpty ? v.typeCtrl.text.trim() : 'Sedan',
        'vehicle_model': v.modelCtrl.text.trim(),
        'service_names': names.toList(),
      };
    }).toList();

    final desiredServices = _workflowMode == 'serviceFirst'
        ? _serviceFirstSelectedNames.toList()
        : null;

    final dateStr =
        '${_selectedDate.year}-${_selectedDate.month.toString().padLeft(2, '0')}-${_selectedDate.day.toString().padLeft(2, '0')}';

    final res = await _bookingService.getBookingRecommendations(
      lat: _userLat,
      lng: _userLng,
      vehicles: vehiclesPayload,
      desiredServices: desiredServices,
      date: dateStr,
    );

    if (!mounted) return;
    setState(() {
      _isFetchingRecommendations = false;
      if (res['status'] == 'success') {
        _recommendedShops = List<Map<String, dynamic>>.from(res['recommended_shops']);

        // If no shop was selected yet, select the top recommended shop
        if ((_currentShopId == null || _currentShopId!.isEmpty) && _recommendedShops.isNotEmpty) {
          _selectShop(_recommendedShops.first);
        } else if (_currentShopId != null) {
          // Update current shop bays and services from recommendation data if available
          final cur = _recommendedShops.firstWhere(
            (s) => s['shop_id']?.toString() == _currentShopId,
            orElse: () => {},
          );
          if (cur.isNotEmpty) {
            _currentShopBays = (cur['washing_bays'] as num?)?.toInt() ?? 1;
            if (cur['available_services'] is List) {
              _localServices = List<Map<String, dynamic>>.from(cur['available_services']);
            }
          }
        }
      }
    });
  }

  void _clearShopSelections() {
    for (final vehicle in _vehicles) {
      vehicle.selectedServiceIds.clear();
      vehicle.selectedServiceNames.clear();
      vehicle.selectedAddonIds.clear();
    }
    _localServices = [];
    _isFetchingServices = false;
    _slotRequest++;
    _availableSlots = [];
    _selectedTime = null;
    _selectedBayId = null;
  }

  void _selectShop(Map<String, dynamic> shop) {
    final changingShop = _currentShopId != null &&
        _currentShopId != shop['shop_id']?.toString();
    setState(() {
      if (changingShop) {
        _clearShopSelections();
      }
      _currentShopId = shop['shop_id']?.toString();
      _currentShopName = shop['shop_name']?.toString() ?? 'Car Wash';
      _currentShopAddress = shop['shop_address']?.toString();
      _currentShopBays = (shop['washing_bays'] as num?)?.toInt() ?? 1;
      _currentShopAcceptingBookings = shop['accepting_bookings'] != false;
      if (shop['catered_vehicles'] is List) {
        _currentCateredVehicles = List<String>.from(shop['catered_vehicles']);
      }
      if (shop['available_services'] is List) {
        _localServices = List<Map<String, dynamic>>.from(shop['available_services']);
      }
      _syncVehicleServicesWithShop();
    });
    if (shop['available_services'] is! List) _fetchServices();
    _fetchSlots();
    _fetchPointsBalance();
  }

  void _syncVehicleServicesWithShop() {
    for (final v in _vehicles) {
      final validIds = _mainServices.map((s) => s['service_id']?.toString()).toSet();
      v.selectedServiceIds.retainWhere((id) => validIds.contains(id));
      for (final sName in v.selectedServiceNames) {
        final match = _mainServices.firstWhere(
          (s) => s['service_name']?.toString().toLowerCase() == sName.toLowerCase(),
          orElse: () => {},
        );
        if (match.isNotEmpty && match['service_id'] != null) {
          v.selectedServiceIds.add(match['service_id'].toString());
        }
      }
      // Keep one main service per vehicle.
      if (v.selectedServiceIds.length > 1) {
        final firstId = v.selectedServiceIds.first;
        v.selectedServiceIds.clear();
        v.selectedServiceIds.add(firstId);
      }
      if (v.selectedServiceNames.length > 1) {
        final firstName = v.selectedServiceNames.first;
        v.selectedServiceNames.clear();
        v.selectedServiceNames.add(firstName);
      }
    }
  }

  double _getServicePriceForSize(Map<String, dynamic> service, String size) {
    final tiers = service['tiers'];
    if (tiers is Map && tiers[size] != null) {
      final t = tiers[size];
      final p = (t is Map) ? t['price'] : null;
      if (p != null) return (p as num).toDouble();
    }
    final sp = service['size_pricing'];
    if (sp is Map) {
      final key = size.toLowerCase();
      if (sp[key] != null && sp[key]['price'] != null) {
        return (sp[key]['price'] as num).toDouble();
      }
    }
    return double.tryParse(service['price']?.toString() ?? '0') ?? 0.0;
  }

  int _getServiceDurationForSize(Map<String, dynamic> service, String size) {
    final tiers = service['tiers'];
    if (tiers is Map && tiers[size] != null) {
      final t = tiers[size];
      final d = (t is Map) ? t['duration_minutes'] : null;
      if (d != null) return (d as num).toInt();
    }
    final sp = service['size_pricing'];
    if (sp is Map) {
      final key = size.toLowerCase();
      if (sp[key] != null && sp[key]['duration_minutes'] != null) {
        return (sp[key]['duration_minutes'] as num).toInt();
      }
    }
    return (num.tryParse(service['estimated_duration_minutes']?.toString() ?? '30') ?? 30).toInt();
  }

  double _getVehicleSubtotal(BookingVehicleItem v) {
    double total = 0.0;
    for (final sId in _bookingServiceIds(v)) {
      final svc = _localServices.firstWhere(
        (s) => s['service_id']?.toString() == sId,
        orElse: () => <String, dynamic>{},
      );
      if (svc.isNotEmpty) {
        total += _getServicePriceForSize(svc, v.vehicleSize);
      }
    }
    return total;
  }

  int _getVehicleDuration(BookingVehicleItem v) {
    int total = 0;
    for (final sId in _bookingServiceIds(v)) {
      final svc = _localServices.firstWhere(
        (s) => s['service_id']?.toString() == sId,
        orElse: () => <String, dynamic>{},
      );
      if (svc.isNotEmpty) {
        total += _getServiceDurationForSize(svc, v.vehicleSize);
      }
    }
    return total > 0 ? total : 30;
  }

  double get _grandTotalPrice {
    double total = 0.0;
    for (final v in _vehicles) {
      total += _getVehicleSubtotal(v);
    }
    return total;
  }

  int get _compositeDuration {
    if (_vehicles.isEmpty) return 30;
    final durations = _vehicles.map((v) => _getVehicleDuration(v)).toList();
    final bays = _currentShopBays > 0 ? _currentShopBays : 1;

    final longestVehicle = durations.fold(30, (max, d) => d > max ? d : max);
    final waves = (durations.length / bays).ceil();
    return longestVehicle * waves;
  }

  int get _totalSelectedServicesCount {
    int count = 0;
    for (final v in _vehicles) {
      count += _bookingServiceIds(v).length;
    }
    return count;
  }

  bool get _allVehiclesValid {
    if (_vehicles.isEmpty) return false;
    for (final v in _vehicles) {
      if (v.plateCtrl.text.trim().length < 3 || !isValidPhilippinePlate(v.plateCtrl.text.trim())) return false;
      if (v.typeCtrl.text.trim().length < 2) return false;
      if (v.modelCtrl.text.trim().length < 2) return false;
      if (v.colorCtrl.text.trim().length < 2) return false;
      if (v.selectedServiceIds.isEmpty) return false;
    }
    if (_findDuplicateVehicleError() != null) return false;
    return true;
  }

  Future<void> _fetchPointsBalance() async {
    if (_currentShopId == null || _currentShopId!.isEmpty) return;
    final res = await _rewardsService.getMyRewards(shopId: _currentShopId);
    if (!mounted) return;
    if (res['status'] == 'success') {
      final shopWallet = res['shop_wallet'] as Map<String, dynamic>? ?? {};
      final rules = res['shop_rules'] as Map<String, dynamic>? ?? {};
      final balance = (shopWallet['current_balance'] ?? 0);
      final perPct = (rules['points_per_percent'] as num?)?.toInt() ?? 10;
      final maxPts = (rules['max_redeem_points'] as num?)?.toInt() ?? (perPct * 10);
      final minPts = (rules['min_points_for_redemption'] as num?)?.toInt() ?? 0;
      final accepts = rules['accepts_point_redemption'] != false;
      setState(() {
        _pointsBalance = (balance is num) ? balance.toInt() : 0;
        _pointsPerPercent = perPct > 0 ? perPct : 10;
        _maxRedeemPoints = maxPts > 0 ? maxPts : 100;
        _minRedeemPoints = minPts < 0 ? 0 : minPts;
        _shopAcceptsRedeem = accepts;
        if (!_shopAcceptsRedeem) {
          _redeemEnabled = false;
          _pointsToRedeem = 0;
        }
      });
    }
  }

  int get _maxRedeemable {
    final capByRule = _maxRedeemPoints;
    final capByBalance = _pointsBalance > capByRule ? capByRule : _pointsBalance;
    final stepped = (capByBalance ~/ _pointsPerPercent) * _pointsPerPercent;
    return stepped;
  }

  Future<void> _fetchServices() async {
    if (_currentShopId == null || _currentShopId!.isEmpty) return;
    setState(() => _isFetchingServices = true);
    final shopId = _currentShopId!;
    final res = await _bookingService.getShopServices(shopId);
    if (!mounted || shopId != _currentShopId) return;
    setState(() {
      _isFetchingServices = false;
      if (res['status'] == 'success') {
        _localServices = List<Map<String, dynamic>>.from(res['services']);
        _syncVehicleServicesWithShop();
      }
    });
    _fetchSlots();
  }

  Future<void> _fetchSlots() async {
    if (_currentShopId == null || _currentShopId!.isEmpty) return;
    final request = ++_slotRequest;
    setState(() {
      for (final vehicle in _vehicles) {
        final validAddons = _availableAddons(vehicle)
            .map((service) => service['service_id'].toString()).toSet();
        vehicle.selectedAddonIds.retainAll(validAddons);
      }
      _isFetchingSlots = true;
      _availableSlots = [];
      _selectedTime = null;
      _selectedBayId = null;
      for (final v in _vehicles) {
        v.assignedBayId = null;
        v.assignedBayLabel = null;
      }
    });

    final primaryServiceId = _vehicles.isNotEmpty &&
            _vehicles.first.selectedServiceIds.isNotEmpty
        ? _vehicles.first.selectedServiceIds.first
        : (_mainServices.isNotEmpty ? _mainServices.first['service_id']?.toString() : null);
    final primarySize = _vehicles.isNotEmpty ? _vehicles.first.vehicleSize : 'Medium';

    final res = await _bookingService.getAvailability(
      _currentShopId!,
      _selectedDate,
      serviceId: primaryServiceId,
      vehicleSize: primarySize,
      durationMinutes: _compositeDuration,
    );

    if (!mounted || request != _slotRequest) return;
    setState(() {
      _isFetchingSlots = false;
      if (res['status'] == 'success') {
        _availableSlots = res['slots'] ?? [];
        _autoAssignBaysForVehicles();
      }
    });
  }

  String _fmtDate(DateTime d) {
    const m = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${m[d.month]} ${d.day}, ${d.year}';
  }

  Future<void> _pickDate() async {
    final d = await showDatePicker(
      context: context,
      initialDate: _selectedDate,
      firstDate: DateTime.now().add(const Duration(hours: 1)),
      lastDate: DateTime.now().add(const Duration(days: 30)),
      builder: (c, child) => Theme(
        data: Theme.of(c).copyWith(colorScheme: const ColorScheme.light(primary: Color(0xFF0D9488))),
        child: child!,
      ),
    );
    if (d != null) {
      setState(() => _selectedDate = d);
      _fetchSlots();
      _fetchSmartRecommendations();
    _fetchSlots();
    }
  }

  DateTime? get _scheduled {
    if (_selectedTime == null) return null;
    return DateTime(
      _selectedDate.year,
      _selectedDate.month,
      _selectedDate.day,
      _selectedTime!.hour,
      _selectedTime!.minute,
    );
  }

  List<dynamic> _baysForSelectedSlot() {
    if (_selectedTime == null) return [];
    final h = _selectedTime!.hour;
    final m = _selectedTime!.minute;
    for (final s in _availableSlots) {
      final tStr = s['time']?.toString() ?? '';
      final parts = tStr.split(':');
      if (parts.length >= 2) {
        final sh = int.tryParse(parts[0]);
        final sm = int.tryParse(parts[1]);
        if (sh == h && sm == m) {
          final bays = s['bays'];
          if (bays is List) return bays;
        }
      }
    }
    return [];
  }

  void _autoAssignBaysForVehicles() {
    final slotBays = _baysForSelectedSlot();
    if (slotBays.isEmpty) {
      for (final v in _vehicles) {
        v.assignedBayId = null;
        v.assignedBayLabel = null;
      }
      _selectedBayId = null;
      return;
    }

    final availableBays = slotBays.where((b) => b['is_available'] == true).toList();
    final assignedBayIds = <String>{};

    for (int i = 0; i < _vehicles.length; i++) {
      final v = _vehicles[i];
      final currentBayValid = v.assignedBayId != null &&
          !assignedBayIds.contains(v.assignedBayId) &&
          availableBays.any((b) => b['bay_id']?.toString() == v.assignedBayId);

      if (currentBayValid) {
        assignedBayIds.add(v.assignedBayId!);
        final bObj = availableBays.firstWhere((b) => b['bay_id']?.toString() == v.assignedBayId);
        v.assignedBayLabel = (bObj['label'] ?? 'Bay ${bObj['bay_number']}').toString();
      } else {
        final freeBay = availableBays.firstWhere(
          (b) => !assignedBayIds.contains(b['bay_id']?.toString()),
          orElse: () => {},
        );
        if (freeBay.isNotEmpty && freeBay['bay_id'] != null) {
          final bId = freeBay['bay_id'].toString();
          v.assignedBayId = bId;
          v.assignedBayLabel = (freeBay['label'] ?? 'Bay ${freeBay['bay_number']}').toString();
          assignedBayIds.add(bId);
        } else {
          v.assignedBayId = null;
          v.assignedBayLabel = null;
        }
      }
    }

    if (_vehicles.isNotEmpty) {
      _selectedBayId = _vehicles.first.assignedBayId;
    }
    if (_activeBayVehicleIndex >= _vehicles.length) {
      _activeBayVehicleIndex = 0;
    }
  }

  void _showAddVehicleModal() {
    final nickCtrl = TextEditingController();
    final plateCtrl = TextEditingController();
    final modelCtrl = TextEditingController();
    final colorCtrl = TextEditingController();
    final typeCtrl = TextEditingController(text: 'Sedan');
    String chosenSize = 'Medium';
    bool saveToAccount = true;
    bool isSaving = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            final bInset = MediaQuery.of(context).viewInsets.bottom;
            final bPad = MediaQuery.of(context).viewPadding.bottom;
            return SafeArea(
              top: false,
              child: Container(
                padding: EdgeInsets.only(
                  left: 20,
                  right: 20,
                  top: 20,
                  bottom: bInset > 0 ? bInset + 16 : bPad + 24,
                ),
              decoration: const BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Register Vehicle',
                          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0F172A)),
                        ),
                        IconButton(
                          onPressed: () => Navigator.pop(ctx),
                          icon: const Icon(LucideIcons.x, size: 20, color: Color(0xFF64748B)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    _field(ctrl: nickCtrl, hint: 'e.g. Daily Ride (Optional)', label: 'Nickname', icon: LucideIcons.tag),
                    const SizedBox(height: 12),
                    _plateField(ctrl: plateCtrl),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(child: _field(ctrl: modelCtrl, hint: 'e.g. Toyota Vios', label: 'Model', icon: LucideIcons.car)),
                        const SizedBox(width: 10),
                        Expanded(child: _field(ctrl: colorCtrl, hint: 'e.g. White', label: 'Color', icon: LucideIcons.palette)),
                      ],
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      value: _vehicleTypeOptions.contains(typeCtrl.text.trim())
                          ? typeCtrl.text.trim()
                          : (_vehicleTypeOptions.any((t) => t.toLowerCase() == typeCtrl.text.toLowerCase().trim())
                              ? _vehicleTypeOptions.firstWhere((t) => t.toLowerCase() == typeCtrl.text.toLowerCase().trim())
                              : 'Sedan'),
                      isExpanded: true,
                      icon: const Icon(LucideIcons.chevronDown, size: 16, color: Color(0xFF64748B)),
                      dropdownColor: Colors.white,
                      style: const TextStyle(color: Color(0xFF0F172A), fontSize: 13.5, fontWeight: FontWeight.w700),
                      decoration: InputDecoration(
                        labelText: 'Vehicle Type',
                        labelStyle: const TextStyle(color: Color(0xFF64748B), fontSize: 13, fontWeight: FontWeight.w600),
                        prefixIcon: const Icon(LucideIcons.tags, size: 18, color: Color(0xFF94A3B8)),
                        filled: true,
                        fillColor: Colors.white,
                        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
                        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFF0D9488), width: 2)),
                      ),
                      items: _vehicleTypeOptions.map((vt) => DropdownMenuItem(value: vt, child: Text(vt))).toList(),
                      onChanged: (val) {
                        if (val != null) {
                          setModalState(() {
                            typeCtrl.text = val;
                            if (val == 'Motorcycle' || val == 'Hatchback') {
                              chosenSize = 'Small';
                            } else if (val == 'Sedan') {
                              chosenSize = 'Medium';
                            } else if (val == 'SUV' || val == 'Pickup' || val == 'Van' || val == 'Crossover') {
                              chosenSize = 'Big';
                            }
                          });
                        }
                      },
                    ),
                    const SizedBox(height: 16),
                    const Text('Vehicle Size Category', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: Color(0xFF0F172A))),
                    const SizedBox(height: 8),
                    Row(
                      children: ['Small', 'Medium', 'Big'].map((sz) {
                        final isSel = chosenSize == sz;
                        return Expanded(
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            child: ChoiceChip(
                              label: Center(child: Text(sz)),
                              selected: isSel,
                              selectedColor: const Color(0xFF0D9488),
                              labelStyle: TextStyle(
                                color: isSel ? Colors.white : const Color(0xFF0F172A),
                                fontWeight: FontWeight.bold,
                                fontSize: 12,
                              ),
                              onSelected: (_) => setModalState(() => chosenSize = sz),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 14),
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      value: saveToAccount,
                      activeColor: const Color(0xFF0D9488),
                      title: const Text('Save vehicle to my account for future bookings', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                      onChanged: (v) => setModalState(() => saveToAccount = v ?? true),
                    ),
                    const SizedBox(height: 16),
                    SizedBox(
                      width: double.infinity,
                      height: 50,
                      child: ElevatedButton(
                        onPressed: isSaving
                            ? null
                            : () async {
                                final plate = formatPhilippinePlate(plateCtrl.text.trim());
                                if (plate.isEmpty || !isValidPhilippinePlate(plate)) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(content: Text('Please enter a valid Philippine plate number (e.g. ABC 1234)'), backgroundColor: Colors.red),
                                  );
                                  return;
                                }
                                if (modelCtrl.text.trim().length < 2 || colorCtrl.text.trim().length < 2 || typeCtrl.text.trim().length < 2) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    const SnackBar(content: Text('Please complete vehicle model, color, and type'), backgroundColor: Colors.red),
                                  );
                                  return;
                                }

                                final normalizedPlate = _normalizePlateKey(plate);
                                final alreadyInBooking = _vehicles.any(
                                  (v) => _normalizePlateKey(v.plateCtrl.text) == normalizedPlate,
                                );
                                if (alreadyInBooking) {
                                  ScaffoldMessenger.of(context).showSnackBar(
                                    SnackBar(
                                      content: Text('Vehicle $plate is already selected in this booking.'),
                                      backgroundColor: Colors.red,
                                    ),
                                  );
                                  return;
                                }

                                setModalState(() => isSaving = true);
                                try {
                                  final vehicleMap = <String, dynamic>{
                                    'nickname': nickCtrl.text.trim(),
                                    'plate_number': plate,
                                    'vehicle_type': typeCtrl.text.trim(),
                                    'vehicle_size': chosenSize,
                                    'vehicle_model': modelCtrl.text.trim(),
                                    'vehicle_color': colorCtrl.text.trim(),
                                  };

                                  if (saveToAccount) {
                                    final saveRes = await _bookingService.saveVehicle(vehicleMap);
                                    if (saveRes['vehicles'] is List) {
                                      final savedList = List<Map<String, dynamic>>.from(saveRes['vehicles']);
                                      final matched = savedList.where(
                                        (sv) => _normalizePlateKey(sv['plate_number']?.toString() ?? '') == normalizedPlate,
                                      );
                                      if (matched.isNotEmpty) {
                                        final matchedId = _savedVehicleUniqueId(matched.first);
                                        if (matchedId.isNotEmpty) {
                                          vehicleMap['id'] = matchedId;
                                        }
                                      }
                                    }
                                    await _loadSavedVehicles();
                                  }

                                  if (!ctx.mounted) return;
                                  Navigator.pop(ctx);
                                  _addNewVehicle(prefill: vehicleMap);
                                } finally {
                                  if (ctx.mounted) setModalState(() => isSaving = false);
                                }
                              },
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF0D9488),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        ),
                        child: isSaving
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2),
                              )
                            : const Text('Add Vehicle', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 15)),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
          },
        );
      },
    );
  }

  Future<void> _confirm() async {
    if (_currentShopId == null || _currentShopId!.isEmpty) {
      _err('Please select a car wash shop first');
      return;
    }
    if (!_currentShopAcceptingBookings) {
      _err('This shop is Busy and is not accepting new bookings right now.');
      return;
    }
    if (_vehicles.isEmpty) {
      _err('Please add at least one vehicle');
      return;
    }
    if (_scheduled == null) {
      _err('Please select a time slot');
      return;
    }
    if (_scheduled!.isBefore(DateTime.now())) {
      _err('Please select a future time');
      return;
    }

    final slotBays = _baysForSelectedSlot();
    if (slotBays.isNotEmpty) {
      for (int i = 0; i < _vehicles.length; i++) {
        final v = _vehicles[i];
        if (v.assignedBayId == null ||
            !slotBays.any((b) => b['bay_id']?.toString() == v.assignedBayId && b['is_available'] == true)) {
          _err('Car ${i + 1} (${v.plateCtrl.text}): Please pick an available washing bay');
          return;
        }
      }
      final assignedBayIds = _vehicles.map((v) => v.assignedBayId).whereType<String>().toSet();
      if (assignedBayIds.length < _vehicles.length) {
        _err('Each vehicle must be assigned to a separate washing bay');
        return;
      }
    }

    // Validate each vehicle
    for (int i = 0; i < _vehicles.length; i++) {
      final v = _vehicles[i];
      final plate = formatPhilippinePlate(v.plateCtrl.text.trim());
      if (plate.isEmpty || !isValidPhilippinePlate(plate)) {
        _err('Car ${i + 1}: Valid plate number is required (e.g. ABC 1234)');
        return;
      }
      if (v.typeCtrl.text.trim().length < 2) {
        _err('Car ${i + 1}: Vehicle type is required');
        return;
      }
      if (v.modelCtrl.text.trim().length < 2) {
        _err('Car ${i + 1}: Vehicle model is required');
        return;
      }
      if (v.colorCtrl.text.trim().length < 2) {
        _err('Car ${i + 1}: Vehicle color is required');
        return;
      }
      if (v.selectedServiceIds.isEmpty) {
        _err('Car ${i + 1} (${v.plateCtrl.text}): Please select 1 service');
        return;
      }
      if (v.selectedServiceIds.length > 1) {
        _err('Car ${i + 1} (${v.plateCtrl.text}): Only 1 service is allowed per car');
        return;
      }
    }

    final duplicateVehicleError = _findDuplicateVehicleError();
    if (duplicateVehicleError != null) {
      _err(duplicateVehicleError);
      return;
    }

    final pointsToRedeem = _redeemEnabled ? _pointsToRedeem : 0;
    final when = _scheduled!;
    final whenLabel = '${when.year}-'
        '${when.month.toString().padLeft(2, '0')}-'
        '${when.day.toString().padLeft(2, '0')} '
        '${when.hour.toString().padLeft(2, '0')}:'
        '${when.minute.toString().padLeft(2, '0')}';

    if (!_policyAccepted) {
      _err('Please acknowledge and accept the Appointment Lateness Policy before confirming.');
      return;
    }

    final discountPercent = pointsToRedeem > 0 ? (pointsToRedeem / _pointsPerPercent) : 0.0;
    final discountAmount = _grandTotalPrice * (discountPercent / 100.0);
    final finalPrice = _grandTotalPrice - discountAmount;

    final proceed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) {
        final screenW = MediaQuery.of(ctx).size.width;
        final screenH = MediaQuery.of(ctx).size.height;
        final isNarrow = screenW < 360;

        return Dialog(
          backgroundColor: Colors.white,
          surfaceTintColor: Colors.transparent,
          clipBehavior: Clip.antiAlias,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
          insetPadding: EdgeInsets.symmetric(
            horizontal: isNarrow ? 12 : 16,
            vertical: 20,
          ),
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: 420,
              maxHeight: screenH * 0.88,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                // 1. Fixed Header
                Padding(
                  padding: EdgeInsets.fromLTRB(isNarrow ? 14 : 18, 14, isNarrow ? 14 : 18, 12),
                  child: Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(7),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0D9488).withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Icon(LucideIcons.calendarCheck, color: Color(0xFF0D9488), size: 18),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          'Confirm Appointment',
                          style: TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: isNarrow ? 15.5 : 17,
                            color: const Color(0xFF0F172A),
                          ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ),
                const Divider(height: 1, thickness: 1, color: Color(0xFFF1F5F9)),

                // 2. Scrollable Body
                Flexible(
                  child: SingleChildScrollView(
                    padding: EdgeInsets.fromLTRB(isNarrow ? 14 : 18, 12, isNarrow ? 14 : 18, 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Shop Info
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Padding(
                              padding: EdgeInsets.only(top: 2),
                              child: Icon(LucideIcons.store, size: 14, color: Color(0xFF0D9488)),
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: RichText(
                                text: TextSpan(
                                  children: [
                                    const TextSpan(
                                      text: 'Shop: ',
                                      style: TextStyle(fontSize: 12.5, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                                    ),
                                    TextSpan(
                                      text: _currentShopName ?? 'Car Wash',
                                      style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13, color: Color(0xFF0F172A), height: 1.25),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),

                        // Schedule Info
                        Row(
                          children: [
                            const Icon(LucideIcons.calendarDays, size: 14, color: Color(0xFF0D9488)),
                            const SizedBox(width: 6),
                            Expanded(
                              child: RichText(
                                text: TextSpan(
                                  children: [
                                    const TextSpan(
                                      text: 'Schedule: ',
                                      style: TextStyle(fontSize: 12.5, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                                    ),
                                    TextSpan(
                                      text: whenLabel,
                                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5, color: Color(0xFF0F172A)),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                        const Divider(height: 20, thickness: 1, color: Color(0xFFF1F5F9)),

                        Text(
                          'VEHICLES INCLUDED (${_vehicles.length}):',
                          style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w900, letterSpacing: 0.8, color: Color(0xFF0D9488)),
                        ),
                        const SizedBox(height: 8),

                        ..._vehicles.asMap().entries.map((entry) {
                          final idx = entry.key;
                          final v = entry.value;
                          final vSub = _getVehicleSubtotal(v);
                          final vDur = _getVehicleDuration(v);
                          final serviceNames = _bookingServiceNames(v);
                          final desc = '${v.modelCtrl.text.isNotEmpty ? v.modelCtrl.text : v.typeCtrl.text}${v.colorCtrl.text.isNotEmpty ? ' (${v.colorCtrl.text})' : ''} · ${v.vehicleSize}';

                          return Container(
                            margin: const EdgeInsets.only(bottom: 8),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              color: const Color(0xFFF8FAFC),
                              borderRadius: BorderRadius.circular(12),
                              border: Border.all(color: const Color(0xFFE2E8F0)),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(
                                      child: Text(
                                        'Car ${idx + 1}: ${v.plateCtrl.text.trim().toUpperCase()}',
                                        style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13, color: Color(0xFF0F172A)),
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Text(
                                      '₱${vSub.toStringAsFixed(0)}',
                                      style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 13, color: Color(0xFF0D9488)),
                                    ),
                                  ],
                                ),
                                if (desc.trim() != '· ${v.vehicleSize}') ...[
                                  const SizedBox(height: 2),
                                  Text(
                                    desc,
                                    style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                                const SizedBox(height: 4),
                                RichText(
                                  text: TextSpan(
                                    children: [
                                      const TextSpan(
                                        text: 'Services: ',
                                        style: TextStyle(fontSize: 11, color: Color(0xFF475569), fontWeight: FontWeight.w700),
                                      ),
                                      TextSpan(
                                        text: '$serviceNames (~$vDur mins)',
                                        style: const TextStyle(fontSize: 11, color: Color(0xFF1E293B), fontWeight: FontWeight.w500, height: 1.25),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 5),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2.5),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFECFDF5),
                                    borderRadius: BorderRadius.circular(6),
                                    border: Border.all(color: const Color(0xFFA7F3D0)),
                                  ),
                                  child: Text(
                                    'Assigned Bay: ${v.assignedBayLabel ?? "Bay 1"}',
                                    style: const TextStyle(fontSize: 10, color: Color(0xFF065F46), fontWeight: FontWeight.w800),
                                  ),
                                ),
                              ],
                            ),
                          );
                        }),

                        const Divider(height: 18, thickness: 1, color: Color(0xFFF1F5F9)),

                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('Subtotal:', style: TextStyle(fontSize: 12.5, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
                            Text('₱${_grandTotalPrice.toStringAsFixed(2)}', style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: Color(0xFF0F172A))),
                          ],
                        ),
                        if (pointsToRedeem > 0) ...[
                          const SizedBox(height: 4),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text('Loyalty Discount (${discountPercent.toStringAsFixed(0)}%):', style: const TextStyle(fontSize: 12, color: Color(0xFF0D9488), fontWeight: FontWeight.w600)),
                              Text('-₱${discountAmount.toStringAsFixed(2)}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
                            ],
                          ),
                        ],
                        const SizedBox(height: 6),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Text('Grand Total:', style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
                            Text('₱${finalPrice.toStringAsFixed(2)}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF0D9488))),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const Divider(height: 1, thickness: 1, color: Color(0xFFF1F5F9)),

                // 3. Fixed Actions (Bottom Bar, compliant with minimum touch target)
                Padding(
                  padding: EdgeInsets.fromLTRB(isNarrow ? 12 : 16, 10, isNarrow ? 12 : 16, 12),
                  child: Row(
                    children: [
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () => Navigator.pop(ctx, false),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(0, 46),
                            side: const BorderSide(color: Color(0xFFCBD5E1)),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            foregroundColor: const Color(0xFF475569),
                          ),
                          child: const Text('Cancel', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5)),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: ElevatedButton(
                          onPressed: () => Navigator.pop(ctx, true),
                          style: ElevatedButton.styleFrom(
                            backgroundColor: const Color(0xFF0D9488),
                            foregroundColor: Colors.white,
                            minimumSize: const Size(0, 46),
                            elevation: 0,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                          ),
                          child: const Text('Confirm', style: TextStyle(fontWeight: FontWeight.w900, fontSize: 13.5)),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );

    if (proceed != true || !mounted) return;

    setState(() => _isLoading = true);

    final vehiclesPayload = _vehicles.map((v) => {
      if (v.savedVehicleId != null && v.savedVehicleId!.trim().isNotEmpty) 'id': v.savedVehicleId!.trim(),
      'nickname': v.nicknameCtrl.text.trim(),
      'plate_number': formatPhilippinePlate(v.plateCtrl.text.trim()),
      'vehicle_type': v.typeCtrl.text.trim(),
      'vehicle_size': v.vehicleSize,
      'vehicle_model': v.modelCtrl.text.trim(),
      'vehicle_color': v.colorCtrl.text.trim(),
      'main_service_id': v.selectedServiceIds.first,
      'service_ids': _bookingServiceIds(v),
      if (v.assignedBayId != null && v.assignedBayId!.isNotEmpty) 'bay_id': v.assignedBayId,
    }).toList();

    final primaryVehicle = _vehicles.first;
    final primaryServiceId = primaryVehicle.selectedServiceIds.isNotEmpty
        ? primaryVehicle.selectedServiceIds.first
        : (_mainServices.isNotEmpty ? _mainServices.first['service_id']?.toString() : null);

    final res = await _bookingService.createBooking(
      shopId: _currentShopId!,
      serviceId: primaryServiceId,
      serviceIds: _bookingServiceIds(primaryVehicle),
      vehicleType: primaryVehicle.typeCtrl.text.trim().isNotEmpty ? primaryVehicle.typeCtrl.text.trim() : 'Sedan',
      vehicleSize: primaryVehicle.vehicleSize,
      vehicleModel: primaryVehicle.modelCtrl.text.trim().isNotEmpty ? primaryVehicle.modelCtrl.text.trim() : 'Standard',
      vehicleColor: primaryVehicle.colorCtrl.text.trim().isNotEmpty ? primaryVehicle.colorCtrl.text.trim() : 'Standard',
      plateNumber: formatPhilippinePlate(primaryVehicle.plateCtrl.text.trim()),
      vehicles: vehiclesPayload,
      scheduledDatetime: _scheduled!,
      pointsToRedeem: pointsToRedeem,
      bayId: _selectedBayId,
      policyAccepted: _policyAccepted,
      policyVersion: 'v1.0',
    );

    if (!mounted) return;
    setState(() => _isLoading = false);

    if (res['status'] == 'success') {
      _showSuccess();
    } else {
      _err(res['message'] ?? 'Failed to create booking');
      if (res['code'] == 'BOOKING_SERVICES_UNAVAILABLE') {
        _fetchServices();
      }
    }
  }

  void _err(String msg) => ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(content: Text(msg), backgroundColor: const Color(0xFFEF4444), behavior: SnackBarBehavior.floating),
  );

  void _showSuccess() {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (context) => Dialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
        child: Padding(
          padding: const EdgeInsets.all(28.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 72,
                height: 72,
                decoration: const BoxDecoration(color: Color(0xFFF0FDF4), shape: BoxShape.circle),
                child: const Center(
                  child: Icon(LucideIcons.checkCheck, color: Color(0xFF16A34A), size: 36),
                ),
              ),
              const SizedBox(height: 20),
              const Text(
                'Appointment Confirmed!',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: Color(0xFF0F172A), letterSpacing: -0.5),
              ),
              const SizedBox(height: 10),
              Text(
                'Successfully booked ${_vehicles.length} vehicle${_vehicles.length > 1 ? 's' : ''} at ${_currentShopName ?? "Car Wash"}. Total: ₱${_grandTotalPrice.toStringAsFixed(0)}',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 13, color: Color(0xFF64748B), height: 1.5),
              ),
              const SizedBox(height: 28),
              SizedBox(
                width: double.infinity,
                height: 52,
                child: ElevatedButton(
                  onPressed: () {
                    Navigator.pop(context);
                    Navigator.pop(context);
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  child: const Text('View in Timeline', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              _currentShopName != null ? _currentShopName! : 'Smart Car Wash Booking',
              style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 16, color: Color(0xFF0F172A)),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            const Text(
              'Dynamic Multi-Vehicle Booking',
              style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF0D9488)),
            ),
          ],
        ),
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF0F172A),
        elevation: 0,
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(1),
          child: Divider(height: 1, color: Color(0xFFE2E8F0)),
        ),
      ),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final isNarrow = constraints.maxWidth < 360;
            return SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(
                isNarrow ? 12 : 16,
                12,
                isNarrow ? 12 : 16,
                36,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
            // Selected Car Wash Header Card (if opened from map or shop selected)
            if (_currentShopId != null && _currentShopId!.isNotEmpty) ...[
              _buildSelectedShopCard(),
              const SizedBox(height: 20),
            ],

            // Dynamic Vehicles & Services Configuration
            _buildVehiclesSection(),
            const SizedBox(height: 24),

            // Step: Smart Matching Car Wash Shops (shown only when no shop chosen yet)
            if (_currentShopId == null || _currentShopId!.isEmpty) ...[
              _buildShopMatchingSection(),
              const SizedBox(height: 24),
            ],

            // Step: Date & Time Slot Selection (if shop chosen)
            if (_currentShopId != null && _currentShopId!.isNotEmpty) ...[
              _buildSchedulingSection(),
              const SizedBox(height: 24),
            ],

            // Step: Loyalty Points
            if (_maxRedeemable >= 10 && _currentShopId != null) ...[
              _buildLoyaltyCard(),
              const SizedBox(height: 24),
            ],

            // Step: Consolidated Booking Summary
            _buildBookingSummaryCard(),
            const SizedBox(height: 24),

            // Step: Appointment Lateness Policy Agreement
            _buildPolicyAgreementCard(),
            const SizedBox(height: 24),

            // Confirm Button
            Container(
              width: double.infinity,
              constraints: const BoxConstraints(minHeight: 56),
              child: ElevatedButton(
                onPressed: (!_currentShopAcceptingBookings || _isLoading || _currentShopId == null)
                    ? null
                    : () {
                        if (!_policyAccepted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('⚠️ Please accept the Appointment Lateness Policy checkbox above to continue.'),
                              backgroundColor: Color(0xFF0F766E),
                            ),
                          );
                          return;
                        }
                        if (!_allVehiclesValid) {
                          for (int i = 0; i < _vehicles.length; i++) {
                            final v = _vehicles[i];
                            final plate = v.plateCtrl.text.trim();
                            if (plate.length < 3 || !isValidPhilippinePlate(plate)) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('⚠️ Please enter a valid Philippine plate number for Car ${i + 1} (e.g. ABC 1234 or ABC 123).'),
                                  backgroundColor: const Color(0xFFDC2626),
                                ),
                              );
                              return;
                            }
                            if (v.typeCtrl.text.trim().length < 2) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('⚠️ Please choose vehicle type for Car ${i + 1}.'),
                                  backgroundColor: const Color(0xFFDC2626),
                                ),
                              );
                              return;
                            }
                            if (v.modelCtrl.text.trim().length < 2) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('⚠️ Please enter vehicle model (e.g. Vios) for Car ${i + 1}.'),
                                  backgroundColor: const Color(0xFFDC2626),
                                ),
                              );
                              return;
                            }
                            if (v.colorCtrl.text.trim().length < 2) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('⚠️ Please enter color for Car ${i + 1}.'),
                                  backgroundColor: const Color(0xFFDC2626),
                                ),
                              );
                              return;
                            }
                            if (v.selectedServiceIds.isEmpty) {
                              ScaffoldMessenger.of(context).showSnackBar(
                                SnackBar(
                                  content: Text('⚠️ Please select at least one wash service for Car ${i + 1}.'),
                                  backgroundColor: const Color(0xFFDC2626),
                                ),
                              );
                              return;
                            }
                          }
                          final dupErr = _findDuplicateVehicleError();
                          if (dupErr != null) {
                            ScaffoldMessenger.of(context).showSnackBar(
                              SnackBar(
                                content: Text('⚠️ $dupErr'),
                                backgroundColor: const Color(0xFFDC2626),
                              ),
                            );
                          }
                          return;
                        }
                        _confirm();
                      },
                style: ElevatedButton.styleFrom(
                  backgroundColor: _allVehiclesValid && _policyAccepted
                      ? const Color(0xFF0D9488)
                      : const Color(0xFF0F766E),
                  disabledBackgroundColor: const Color(0xFFCBD5E1),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  elevation: 0,
                ),
                child: _isLoading
                    ? const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5))
                    : FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(
                          _currentShopId == null
                              ? 'Please Select a Matching Car Wash'
                              : (!_currentShopAcceptingBookings
                                  ? 'Shop Busy — Booking Unavailable'
                                  : (!_policyAccepted
                                      ? 'Accept Lateness Policy to Continue'
                                      : (_vehicles.any((v) => v.selectedServiceIds.isEmpty)
                                          ? 'Select Service for Car ${_vehicles.indexWhere((v) => v.selectedServiceIds.isEmpty) + 1}'
                                          : (!_allVehiclesValid
                                              ? 'Complete Car Details'
                                              : 'Confirm Booking (${_vehicles.length} Car${_vehicles.length > 1 ? 's' : ''} · ₱${_grandTotalPrice.toStringAsFixed(0)})')))),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                      ),
              ),
            ),
            if (!_allVehiclesValid) ...[
              const SizedBox(height: 8),
              Center(
                child: Text(
                  '💡 Tap button to see missing details (Plate #, Model, Color, or Services)',
                  style: TextStyle(fontSize: 11.5, color: Colors.amber.shade800, fontWeight: FontWeight.w600),
                ),
              ),
            ],
            SizedBox(height: 70 + MediaQuery.of(context).padding.bottom),
          ],
        ),
        );
          },
        ),
      ),
    );
  }

  Widget _buildSelectedShopCard() {
    final isAccepting = _currentShopAcceptingBookings;
    final bays = _currentShopBays > 0 ? _currentShopBays : 1;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.03),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Top line: tag on left, Change Shop on right
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(6),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0D9488).withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: const Icon(LucideIcons.store, size: 16, color: Color(0xFF0D9488)),
                    ),
                    const SizedBox(width: 8),
                    const Flexible(
                      child: Text(
                        'SELECTED CAR WASH',
                        style: TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 0.8,
                          color: Color(0xFF0D9488),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              InkWell(
                onTap: () {
                  setState(() {
                    _clearShopSelections();
                    _currentShopId = null;
                    _currentShopName = null;
                  });
                  _fetchSmartRecommendations();
                  _fetchSlots();
                },
                borderRadius: BorderRadius.circular(6),
                child: const Padding(
                  padding: EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                  child: Text(
                    'Change Shop',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF0D9488),
                      decoration: TextDecoration.underline,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          // Full Shop Name (wraps naturally without truncating to "AUTO TRU...")
          Text(
            _currentShopName ?? 'Car Wash',
            style: const TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w900,
              color: Color(0xFF0F172A),
              height: 1.25,
            ),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          if (_currentShopAddress != null && _currentShopAddress!.isNotEmpty) ...[
            const SizedBox(height: 6),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Padding(
                  padding: EdgeInsets.only(top: 2),
                  child: Icon(LucideIcons.mapPin, size: 13, color: Color(0xFF94A3B8)),
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    _currentShopAddress!,
                    style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), height: 1.3),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ],
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: isAccepting ? const Color(0xFFF0FDF4) : const Color(0xFFFEF2F2),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: isAccepting ? const Color(0xFFBBF7D0) : const Color(0xFFFECACA)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      isAccepting ? LucideIcons.checkCircle2 : LucideIcons.alertCircle,
                      size: 13,
                      color: isAccepting ? const Color(0xFF16A34A) : const Color(0xFFEF4444),
                    ),
                    const SizedBox(width: 5),
                    Text(
                      isAccepting ? 'Accepting Bookings' : 'Shop Busy',
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.bold,
                        color: isAccepting ? const Color(0xFF166534) : const Color(0xFF991B1B),
                      ),
                    ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: const Color(0xFFF0FDFA),
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: const Color(0xFF99F6E4)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(LucideIcons.zap, size: 13, color: Color(0xFF0D9488)),
                    const SizedBox(width: 5),
                    Text(
                      '$bays Washing Bay${bays > 1 ? 's' : ''}',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.bold,
                        color: Color(0xFF0F766E),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildMultiVehicleCapacityBanner() {
    final bays = _currentShopBays > 0 ? _currentShopBays : 1;
    final count = _vehicles.length;
    final isParallel = bays >= count;
    final waves = (count / bays).ceil();

    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFF0FDFA),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFF99F6E4)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(
              color: const Color(0xFF0D9488).withOpacity(0.15),
              shape: BoxShape.circle,
            ),
            child: const Icon(LucideIcons.zap, size: 16, color: Color(0xFF0D9488)),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Multi-Vehicle Washing Capacity ($count Cars)',
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: Color(0xFF0F766E)),
                ),
                const SizedBox(height: 3),
                Text(
                  isParallel
                      ? 'This car wash has $bays washing bays. All $count vehicles will be serviced in parallel at the same time!'
                      : 'This car wash has $bays bay${bays > 1 ? 's' : ''}. Your $count vehicles will be washed across $bays bay${bays > 1 ? 's' : ''} in $waves wave${waves > 1 ? 's' : ''}.',
                  style: const TextStyle(fontSize: 11, color: Color(0xFF334155), height: 1.3),
                ),
                const SizedBox(height: 4),
                Text(
                  'Est. combined turnaround: ~$_compositeDuration mins',
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF0D9488)),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildModeSwitcher() {
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: const Color(0xFFE2E8F0),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(
        children: [
          Expanded(
            child: GestureDetector(
              onTap: () {
                if (_workflowMode != 'vehicleFirst') {
                  setState(() => _workflowMode = 'vehicleFirst');
                  _fetchSmartRecommendations();
    _fetchSlots();
                }
              },
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 10),
                decoration: BoxDecoration(
                  color: _workflowMode == 'vehicleFirst' ? Colors.white : Colors.transparent,
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: _workflowMode == 'vehicleFirst'
                      ? [BoxShadow(color: Colors.black.withOpacity(0.06), blurRadius: 4, offset: const Offset(0, 2))]
                      : null,
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      LucideIcons.car,
                      size: 16,
                      color: _workflowMode == 'vehicleFirst' ? const Color(0xFF0D9488) : const Color(0xFF64748B),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      'Vehicle First',
                      style: TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 13,
                        color: _workflowMode == 'vehicleFirst' ? const Color(0xFF0F172A) : const Color(0xFF64748B),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          Expanded(
            child: GestureDetector(
              onTap: () {
                if (_workflowMode != 'serviceFirst') {
                  setState(() => _workflowMode = 'serviceFirst');
                  _fetchSmartRecommendations();
    _fetchSlots();
                }
              },
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 10),
                decoration: BoxDecoration(
                  color: _workflowMode == 'serviceFirst' ? Colors.white : Colors.transparent,
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: _workflowMode == 'serviceFirst'
                      ? [BoxShadow(color: Colors.black.withOpacity(0.06), blurRadius: 4, offset: const Offset(0, 2))]
                      : null,
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      LucideIcons.sparkles,
                      size: 16,
                      color: _workflowMode == 'serviceFirst' ? const Color(0xFF0D9488) : const Color(0xFF64748B),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      'Service First',
                      style: TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 13,
                        color: _workflowMode == 'serviceFirst' ? const Color(0xFF0F172A) : const Color(0xFF64748B),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildServiceFirstSection() {
    final filtered = _globalCatalog.where((svc) {
      if (_serviceSearchQuery.isEmpty) return true;
      final q = _serviceSearchQuery.toLowerCase();
      final n = svc['service_name']?.toString().toLowerCase() ?? '';
      final d = svc['description']?.toString().toLowerCase() ?? '';
      return n.contains(q) || d.contains(q);
    }).toList();

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(color: Colors.black.withOpacity(0.02), blurRadius: 10, offset: const Offset(0, 3)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              _label('1. Choose Desired Services'),
              Text(
                '${_serviceFirstSelectedNames.length} selected',
                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0D9488)),
              ),
            ],
          ),
          const SizedBox(height: 4),
          const Text(
            'Select the wash packages you want. We will find matching car washes and compatible vehicle sizes.',
            style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
          ),
          const SizedBox(height: 12),

          // Search Field
          TextField(
            onChanged: (v) => setState(() => _serviceSearchQuery = v.trim()),
            decoration: InputDecoration(
              hintText: 'Search services (e.g. Basic Wash, Detailing)...',
              prefixIcon: const Icon(LucideIcons.search, size: 16, color: Color(0xFF94A3B8)),
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              isDense: true,
              filled: true,
              fillColor: const Color(0xFFF8FAFC),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
            ),
          ),
          const SizedBox(height: 14),

          if (_isFetchingCatalog)
            const Center(child: Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator(color: Color(0xFF0D9488))))
          else if (filtered.isEmpty)
            const Center(child: Padding(padding: EdgeInsets.all(12), child: Text('No matching services found', style: TextStyle(color: Color(0xFF94A3B8)))))
          else
            ...filtered.map((svc) {
              final sName = svc['service_name']?.toString() ?? 'Service';
              final isChecked = _serviceFirstSelectedNames.contains(sName);
              final desc = svc['description']?.toString() ?? '';
              final pSmall = (svc['sample_price_small'] as num?)?.toDouble() ?? 150.0;
              final pMed = (svc['sample_price_medium'] as num?)?.toDouble() ?? 200.0;
              final pBig = (svc['sample_price_big'] as num?)?.toDouble() ?? 280.0;
              final inclusions = svc['inclusions'] as List? ?? [];
              final shopCount = svc['shop_count'] ?? 1;

              return Container(
                margin: const EdgeInsets.only(bottom: 8),
                decoration: BoxDecoration(
                  color: isChecked ? const Color(0xFFF0FDFA) : const Color(0xFFFAFAFA),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: isChecked ? const Color(0xFF0D9488) : const Color(0xFFE2E8F0),
                    width: isChecked ? 1.5 : 1,
                  ),
                ),
                child: RadioListTile<String>(
                  value: sName,
                  groupValue: _serviceFirstSelectedNames.isEmpty ? null : _serviceFirstSelectedNames.first,
                  toggleable: true,
                  activeColor: const Color(0xFF0D9488),
                  contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                  onChanged: (val) {
                    setState(() {
                      _serviceFirstSelectedNames.clear();
                      if (val != null) {
                        _serviceFirstSelectedNames.add(val);
                      }
                    });
                    // Sync with vehicles (only 1 service per vehicle)
                    for (final v in _vehicles) {
                      v.selectedServiceNames.clear();
                      if (val != null) {
                        v.selectedServiceNames.add(val);
                      }
                    }
                    _syncVehicleServicesWithShop();
                    _fetchSmartRecommendations();
                    _fetchSlots();
                  },
                  title: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Expanded(
                        child: Text(
                          sName,
                          style: TextStyle(
                            fontWeight: FontWeight.bold,
                            fontSize: 14,
                            color: isChecked ? const Color(0xFF0F172A) : const Color(0xFF334155),
                          ),
                        ),
                      ),
                      Text(
                        '₱${pMed.toStringAsFixed(0)}',
                        style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 14, color: Color(0xFF0D9488)),
                      ),
                    ],
                  ),
                  subtitle: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const SizedBox(height: 2),
                      Text(
                        'Tier prices: Small ₱${pSmall.toStringAsFixed(0)} · Med ₱${pMed.toStringAsFixed(0)} · Big ₱${pBig.toStringAsFixed(0)}',
                        style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                      ),
                      if (desc.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text(desc, style: const TextStyle(fontSize: 11, color: Color(0xFF475569)), maxLines: 2, overflow: TextOverflow.ellipsis),
                      ],
                      if (inclusions.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(
                          'Includes: ${inclusions.take(3).join(', ')}${inclusions.length > 3 ? '...' : ''}',
                          style: const TextStyle(fontSize: 10, color: Color(0xFF16A34A), fontWeight: FontWeight.w600),
                        ),
                      ],
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(6)),
                            child: Text('Available at $shopCount shop${shopCount == 1 ? '' : 's'}', style: const TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: Color(0xFF475569))),
                          ),
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(color: const Color(0xFFCCFBF1), borderRadius: BorderRadius.circular(6)),
                            child: const Text('Compatible: Small, Med, Big', style: TextStyle(fontSize: 9, fontWeight: FontWeight.bold, color: Color(0xFF0F766E))),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildVehiclesSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  _label('Your Vehicles & Services'),
                  const SizedBox(height: 2),
                  Text(
                    'Configured: ${_vehicles.length} vehicle${_vehicles.length > 1 ? 's' : ''}',
                    style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                InkWell(
                  onTap: () => _showAddVehicleModal(),
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF0FDFA),
                      borderRadius: BorderRadius.circular(8),
                      border: Border.all(color: const Color(0xFFCCFBF1)),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(LucideIcons.plus, size: 13, color: Color(0xFF0D9488)),
                        SizedBox(width: 3),
                        Text('Register', style: TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold, fontSize: 11.5)),
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                InkWell(
                  onTap: () => _addNewVehicle(),
                  borderRadius: BorderRadius.circular(8),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0D9488),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(LucideIcons.plus, size: 13, color: Colors.white),
                        SizedBox(width: 3),
                        Text('Add Car', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 11.5)),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
        const SizedBox(height: 12),

        // Multi-Vehicle Bay Capacity Banner if more than 1 vehicle
        if (_vehicles.length > 1) _buildMultiVehicleCapacityBanner(),

        // Vehicle Cards List
        ..._vehicles.asMap().entries.map((entry) {
          final idx = entry.key;
          final vehicle = entry.value;
          return _buildVehicleCard(vehicle, idx);
        }),

        const SizedBox(height: 4),
        OutlinedButton.icon(
          onPressed: () => _addNewVehicle(),
          icon: const Icon(LucideIcons.car, size: 18, color: Color(0xFF0D9488)),
          label: const Text(
            '+ Add Another Vehicle to This Booking',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14, color: Color(0xFF0D9488)),
          ),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(double.infinity, 48),
            side: const BorderSide(color: Color(0xFF0D9488), width: 1.5),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            backgroundColor: const Color(0xFFF0FDFA),
          ),
        ),
      ],
    );
  }

  Widget _buildVehicleCard(BookingVehicleItem vehicle, int index) {
    final bool isFixed = (vehicle.savedVehicleId != null && vehicle.savedVehicleId!.isNotEmpty) ||
        (_savedVehicles.isNotEmpty && index == 0) ||
        _savedVehicles.any((sv) =>
            sv['plate_number']?.toString().trim().toUpperCase() == vehicle.plateCtrl.text.trim().toUpperCase() &&
            vehicle.plateCtrl.text.trim().isNotEmpty);

    return Container(
      margin: const EdgeInsets.only(bottom: 20),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.03),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Header Bar
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: const BoxDecoration(
              color: Color(0xFFF8FAFC),
              borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
              border: Border(bottom: BorderSide(color: Color(0xFFF1F5F9))),
            ),
            child: Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0D9488).withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: const Icon(LucideIcons.car, size: 16, color: Color(0xFF0D9488)),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Car ${index + 1}${vehicle.plateCtrl.text.isNotEmpty ? ' · ${vehicle.plateCtrl.text.toUpperCase()}' : ''}',
                    style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w900, color: Color(0xFF0F172A)),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(width: 6),
                if (_savedVehicles.isNotEmpty)
                  PopupMenuButton<Map<String, dynamic>>(
                    tooltip: _savedVehicles.length > 1 ? 'Switch Saved Vehicle' : 'Registered Vehicle',
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF0FDFA),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFF99F6E4)),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(LucideIcons.lock, size: 11, color: Color(0xFF0D9488)),
                          const SizedBox(width: 4),
                          Text(
                            isFixed ? 'Saved (Locked)' : 'Saved',
                            style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.bold, color: Color(0xFF0D9488)),
                          ),
                          if (_savedVehicles.length > 1) ...[
                            const SizedBox(width: 2),
                            const Icon(LucideIcons.chevronDown, size: 11, color: Color(0xFF0D9488)),
                          ],
                        ],
                      ),
                    ),
                    itemBuilder: (ctx) {
                      final otherSelectedIds = _selectedSavedVehicleIds(excludeIndex: index);
                      return _savedVehicles.map((sv) {
                        final svId = _savedVehicleUniqueId(sv);
                        final isAlreadySelected = svId.isNotEmpty && otherSelectedIds.contains(svId);
                        final label = '${sv['plate_number']} (${sv['vehicle_model'] ?? sv['vehicle_type']})';
                        return PopupMenuItem<Map<String, dynamic>>(
                          value: sv,
                          enabled: !isAlreadySelected,
                          child: Text(
                            isAlreadySelected ? '$label — Already selected' : label,
                            style: isAlreadySelected
                                ? const TextStyle(color: Color(0xFF94A3B8))
                                : null,
                          ),
                        );
                      }).toList();
                    },
                    onSelected: (sv) {
                      final svId = _savedVehicleUniqueId(sv);
                      if (svId.isNotEmpty && _selectedSavedVehicleIds(excludeIndex: index).contains(svId)) {
                        _err('This registered vehicle is already selected in another car for this booking.');
                        return;
                      }
                      setState(() {
                        vehicle.savedVehicleId = svId.isNotEmpty ? svId : null;
                        vehicle.nicknameCtrl.text = sv['nickname']?.toString() ?? '';
                        vehicle.plateCtrl.text = sv['plate_number']?.toString() ?? '';
                        vehicle.typeCtrl.text = sv['vehicle_type']?.toString() ?? 'Sedan';
                        vehicle.modelCtrl.text = sv['vehicle_model']?.toString() ?? '';
                        vehicle.colorCtrl.text = sv['vehicle_color']?.toString() ?? '';
                        vehicle.vehicleSize = _normalizeSize(sv['vehicle_size']?.toString());
                      });
                      _fetchSmartRecommendations();
                      _fetchSlots();
                    },
                  ),
                if (_vehicles.length > 1) ...[
                  const SizedBox(width: 4),
                  IconButton(
                    visualDensity: VisualDensity.compact,
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(minWidth: 26, minHeight: 26),
                    icon: const Icon(LucideIcons.trash2, size: 15, color: Color(0xFFEF4444)),
                    onPressed: () => _removeVehicle(index),
                  ),
                ],
              ],
            ),
          ),

          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (isFixed) ...[
                  // Sleek, compact verified vehicle summary card
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: const Color(0xFF0D9488).withValues(alpha: 0.12),
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: const Icon(LucideIcons.car, size: 20, color: Color(0xFF0D9488)),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Text(
                                    vehicle.plateCtrl.text.toUpperCase(),
                                    style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: Color(0xFF0F172A), letterSpacing: 0.5),
                                  ),
                                  const SizedBox(width: 8),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFDCFCE7),
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: const Text('Verified', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFF166534))),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 3),
                              Text(
                                '${vehicle.typeCtrl.text} · ${vehicle.modelCtrl.text.isNotEmpty ? vehicle.modelCtrl.text : 'Vehicle'}${vehicle.colorCtrl.text.isNotEmpty ? ' (${vehicle.colorCtrl.text})' : ''} · ${vehicle.vehicleSize} Tier',
                                style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w600, height: 1.3),
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ],
                          ),
                        ),
                        const Icon(LucideIcons.lock, size: 16, color: Color(0xFF94A3B8)),
                      ],
                    ),
                  ),
                ] else ...[
                  // Vehicle Inputs for New / Unregistered Vehicles
                  Row(
                    children: [
                      Expanded(
                        flex: 5,
                        child: _plateField(ctrl: vehicle.plateCtrl, isFixed: false),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        flex: 6,
                        child: _vehicleTypeDropdown(vehicle: vehicle),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  // 1-Tap Quick Vehicle Type Selection
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        const Text('Quick Type: ', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF64748B))),
                        ...['Sedan', 'SUV', 'Pickup', 'Van', 'Motorcycle', 'Hatchback'].map((vt) {
                          final isSel = vehicle.typeCtrl.text.toLowerCase().trim() == vt.toLowerCase();
                          return Padding(
                            padding: const EdgeInsets.only(right: 5),
                            child: InkWell(
                              onTap: () {
                                setState(() {
                                  vehicle.typeCtrl.text = vt;
                                  if (vt == 'Motorcycle' || vt == 'Hatchback') {
                                    vehicle.vehicleSize = 'Small';
                                  } else if (vt == 'Sedan') {
                                    vehicle.vehicleSize = 'Medium';
                                  } else if (vt == 'SUV' || vt == 'Pickup' || vt == 'Van') {
                                    vehicle.vehicleSize = 'Big';
                                  }
                                  vehicle.serviceFilter = vt == 'SUV' ? 'SUV Only' : vt;
                                });
                                _fetchSmartRecommendations();
                                _fetchSlots();
                              },
                              borderRadius: BorderRadius.circular(14),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                                decoration: BoxDecoration(
                                  color: isSel ? const Color(0xFF0D9488) : const Color(0xFFF1F5F9),
                                  borderRadius: BorderRadius.circular(14),
                                  border: Border.all(
                                    color: isSel ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1),
                                    width: isSel ? 1.4 : 1.0,
                                  ),
                                ),
                                child: Text(
                                  vt,
                                  style: TextStyle(
                                    fontSize: 11,
                                    fontWeight: isSel ? FontWeight.bold : FontWeight.w600,
                                    color: isSel ? Colors.white : const Color(0xFF334155),
                                  ),
                                ),
                              ),
                            ),
                          );
                        }),
                      ],
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(child: _field(ctrl: vehicle.modelCtrl, hint: 'e.g. Toyota Vios', label: 'Model', icon: LucideIcons.car, isFixed: false)),
                      const SizedBox(width: 10),
                      Expanded(child: _field(ctrl: vehicle.colorCtrl, hint: 'e.g. White', label: 'Color', icon: LucideIcons.palette, isFixed: false)),
                    ],
                  ),
                  const SizedBox(height: 12),
                  const Text('Vehicle Size Category (determines tier pricing):', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF475569))),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      _buildSizeChip(vehicle, 'Small', 'Hatchback/Compact', const Color(0xFF0284C7), isFixed: false),
                      const SizedBox(width: 6),
                      _buildSizeChip(vehicle, 'Medium', 'Sedan/Crossover', const Color(0xFF0D9488), isFixed: false),
                      const SizedBox(width: 6),
                      _buildSizeChip(vehicle, 'Big', 'SUV/Pickup/Van', const Color(0xFF8B5CF6), isFixed: false),
                    ],
                  ),
                ],
                const SizedBox(height: 6),

                const Divider(height: 24),

                // Single-Service Selection for this vehicle
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'Select Service:',
                        style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w900, color: Color(0xFF0F172A)),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                      decoration: BoxDecoration(
                        color: vehicle.selectedServiceIds.isEmpty ? const Color(0xFFF1F5F9) : const Color(0xFFDCFCE7),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        vehicle.selectedServiceIds.isEmpty ? '0 selected' : '1 selected',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          color: vehicle.selectedServiceIds.isEmpty ? const Color(0xFF64748B) : const Color(0xFF166534),
                        ),
                      ),
                    ),
                    if (vehicle.selectedServiceIds.isNotEmpty) ...[
                      const SizedBox(width: 6),
                      InkWell(
                        onTap: () {
                          setState(() {
                            vehicle.selectedServiceIds.clear();
                            vehicle.selectedAddonIds.clear();
                            vehicle.selectedServiceNames.clear();
                          });
                          _fetchSmartRecommendations();
                          _fetchSlots();
                        },
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                          decoration: BoxDecoration(
                            color: const Color(0xFFFEE2E2),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: const Text('Clear', style: TextStyle(fontSize: 11, color: Color(0xFFDC2626), fontWeight: FontWeight.w800)),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 10),

                if (_isFetchingServices && _mainServices.isEmpty)
                  const LinearProgressIndicator()
                else if (_mainServices.isEmpty)
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8FAFC),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Row(
                      children: [
                        Icon(LucideIcons.info, size: 16, color: Color(0xFF94A3B8)),
                        SizedBox(width: 8),
                        Expanded(child: Text('Select a matching car wash below to view services.', style: TextStyle(fontSize: 12, color: Color(0xFF64748B)))),
                      ],
                    ),
                  )
                else ...[
                  // Recommendation #14: 1-Tap Quick Select Suggested Service button (Vehicle-Adaptive)
                  Builder(
                    builder: (ctx) {
                      final vTypeLower = vehicle.typeCtrl.text.toLowerCase().trim();
                      Map<String, dynamic> topSvc = _mainServices.first;
                      if (vTypeLower.isNotEmpty) {
                        final vehicleMatch = _mainServices.firstWhere(
                          (s) {
                            final n = (s['service_name'] ?? '').toString().toLowerCase();
                            final d = (s['service_description'] ?? '').toString().toLowerCase();
                            return n.contains(vTypeLower) || d.contains(vTypeLower);
                          },
                          orElse: () => _mainServices.first,
                        );
                        if (vehicleMatch.isNotEmpty) {
                          topSvc = vehicleMatch;
                        }
                      }

                      final topId = topSvc['service_id']?.toString() ?? topSvc['id']?.toString() ?? '';
                      final isSuggestedAdded = vehicle.selectedServiceIds.contains(topId);
                      final topName = topSvc['service_name']?.toString() ?? 'Service';

                      return Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(
                          color: isSuggestedAdded ? const Color(0xFFF0FDFA) : const Color(0xFFF8FAFC),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: isSuggestedAdded ? const Color(0xFF99F6E4) : const Color(0xFFE2E8F0),
                            width: 1.2,
                          ),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            Container(
                              padding: const EdgeInsets.all(7),
                              decoration: BoxDecoration(
                                color: isSuggestedAdded
                                    ? const Color(0xFF0D9488).withValues(alpha: 0.12)
                                    : const Color(0xFF0F172A).withValues(alpha: 0.05),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Icon(
                                isSuggestedAdded ? LucideIcons.sparkles : LucideIcons.badgeCheck,
                                size: 16,
                                color: const Color(0xFF0D9488),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    vehicle.typeCtrl.text.trim().isNotEmpty
                                        ? 'RECOMMENDED FOR ${vehicle.typeCtrl.text.trim().toUpperCase()}'
                                        : 'RECOMMENDED SERVICE',
                                    style: TextStyle(
                                      fontSize: 9.5,
                                      fontWeight: FontWeight.w800,
                                      letterSpacing: 0.6,
                                      color: isSuggestedAdded ? const Color(0xFF0D9488) : const Color(0xFF64748B),
                                    ),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    topName,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                      fontSize: 12.5,
                                      color: Color(0xFF0F172A),
                                      height: 1.25,
                                    ),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 10),
                            InkWell(
                              onTap: () {
                                setState(() {
                                  if (isSuggestedAdded) {
                                    vehicle.selectedServiceIds.clear();
                                    vehicle.selectedAddonIds.clear();
                                    vehicle.selectedServiceNames.clear();
                                  } else {
                                    vehicle.selectedServiceIds.clear();
                                    vehicle.selectedAddonIds.clear();
                                    vehicle.selectedServiceNames.clear();
                                    vehicle.selectedServiceIds.add(topId);
                                    vehicle.selectedServiceNames.add(topName);
                                  }
                                });
                                _fetchSmartRecommendations();
                                _fetchSlots();
                              },
                              borderRadius: BorderRadius.circular(8),
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 180),
                                padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                                decoration: BoxDecoration(
                                  color: isSuggestedAdded ? const Color(0xFF0D9488) : Colors.white,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: const Color(0xFF0D9488),
                                    width: 1.2,
                                  ),
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    if (isSuggestedAdded) ...[
                                      const Icon(LucideIcons.check, size: 12.5, color: Colors.white),
                                      const SizedBox(width: 4),
                                    ],
                                    Text(
                                      isSuggestedAdded ? 'Applied' : 'Apply',
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w800,
                                        color: isSuggestedAdded ? Colors.white : const Color(0xFF0D9488),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                  Builder(
                    builder: (ctx) {
                      final filter = vehicle.serviceFilter;
                      final filterLower = filter
                          .toLowerCase()
                          .replaceAll(' only', '')
                          .replaceAll(' services', '')
                          .trim();

                      final matchedServices = _mainServices.where((svc) {
                        if (filter == 'All') return true;
                        final name = (svc['service_name'] ?? '').toString().toLowerCase();
                        final desc = (svc['service_description'] ?? '').toString().toLowerCase();
                        if (filterLower == 'van') {
                          return name.contains('van') || desc.contains('van') || name.contains('mpv') || desc.contains('mpv') || desc.contains('all vehicles');
                        }
                        if (filterLower == 'suv') {
                          return name.contains('suv') || desc.contains('suv') || desc.contains('all vehicles');
                        }
                        if (filterLower == 'sedan') {
                          return name.contains('sedan') || desc.contains('sedan') || desc.contains('all vehicles');
                        }
                        if (filterLower == 'pickup') {
                          return name.contains('pickup') || desc.contains('pickup') || desc.contains('truck') || desc.contains('all vehicles');
                        }
                        if (filterLower == 'motorcycle') {
                          return name.contains('motorcycle') || desc.contains('motorcycle') || name.contains('scooter') || desc.contains('scooter');
                        }
                        if (filterLower == 'hatchback') {
                          return name.contains('hatchback') || desc.contains('hatchback') || desc.contains('all vehicles');
                        }
                        return name.contains(filterLower) || desc.contains(filterLower);
                      }).toList();

                      final bool hasDirectMatches = matchedServices.isNotEmpty;
                      final displayedServices = hasDirectMatches ? matchedServices : _mainServices;

                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.only(bottom: 6),
                            child: Row(
                              children: [
                                const Icon(LucideIcons.filter, size: 12, color: Color(0xFF64748B)),
                                const SizedBox(width: 4),
                                const Text(
                                  'FILTER BY TYPE:',
                                  style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: Color(0xFF64748B), letterSpacing: 0.6),
                                ),
                              ],
                            ),
                          ),
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Row(
                              children: [
                                _buildVehicleServiceFilterChip(vehicle, 'All'),
                                _buildVehicleServiceFilterChip(vehicle, 'SUV Only'),
                                _buildVehicleServiceFilterChip(vehicle, 'Sedan'),
                                _buildVehicleServiceFilterChip(vehicle, 'Pickup'),
                                _buildVehicleServiceFilterChip(vehicle, 'Van'),
                                _buildVehicleServiceFilterChip(vehicle, 'Motorcycle'),
                                _buildVehicleServiceFilterChip(vehicle, 'Hatchback'),
                                _buildVehicleServiceFilterChip(vehicle, 'Underwash'),
                                _buildVehicleServiceFilterChip(vehicle, 'Detailing'),
                                _buildVehicleServiceFilterChip(vehicle, 'Basic Wash'),
                              ],
                            ),
                          ),
                          if (!hasDirectMatches && filter != 'All')
                            Container(
                              padding: const EdgeInsets.all(10),
                              margin: const EdgeInsets.only(bottom: 8),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF8FAFC),
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(color: const Color(0xFFE2E8F0)),
                              ),
                              child: Row(
                                children: [
                                  const Icon(LucideIcons.info, size: 14, color: Color(0xFF0D9488)),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      'Showing general compatible services for this shop:',
                                      style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFF334155)),
                                    ),
                                  ),
                                  TextButton(
                                    onPressed: () => setState(() => vehicle.serviceFilter = 'All'),
                                    child: const Text('Reset', style: TextStyle(fontSize: 11.5, color: Color(0xFF0D9488))),
                                  ),
                                ],
                              ),
                            ),
                          // Embedded Service Selector
                          _buildVehicleServiceDropdown(vehicle: vehicle, displayedServices: displayedServices),
                          _buildAddonChecklist(vehicle),
                        ],
                      );
                    },
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildAddonChecklist(BookingVehicleItem vehicle) {
    final addons = _availableAddons(vehicle);
    if (vehicle.selectedServiceIds.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 16),
        const Text('Add-ons', style: TextStyle(fontWeight: FontWeight.w700)),
        if (addons.isEmpty)
          const Padding(
            padding: EdgeInsets.only(top: 4),
            child: Text('No add-ons available for this service and vehicle size.'),
          ),
        for (final addon in addons)
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            title: Text(addon['service_name']?.toString() ?? 'Add-on'),
            subtitle: Text(
              '₱${_getServicePriceForSize(addon, vehicle.vehicleSize).toStringAsFixed(2)}'
              ' + ${_getServiceDurationForSize(addon, vehicle.vehicleSize)} min',
            ),
            value: vehicle.selectedAddonIds.contains(addon['service_id'].toString()),
            onChanged: (checked) {
              final id = addon['service_id'].toString();
              setState(() {
                if (checked == true) {
                  vehicle.selectedAddonIds.add(id);
                } else {
                  vehicle.selectedAddonIds.remove(id);
                }
              });
              _fetchSlots();
            },
          ),
      ],
    );
  }

  Widget _buildVehicleServiceDropdown({
    required BookingVehicleItem vehicle,
    required List<Map<String, dynamic>> displayedServices,
  }) {
    if (displayedServices.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: const Color(0xFFF8FAFC),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: const Text('No services found matching this filter.', style: TextStyle(fontSize: 12, color: Color(0xFF64748B))),
      );
    }

    final currentId = vehicle.selectedServiceIds.isNotEmpty ? vehicle.selectedServiceIds.first : null;
    final validVal = (currentId != null && displayedServices.any((s) => s['service_id']?.toString() == currentId))
        ? currentId
        : null;

    Map<String, dynamic>? selectedService;
    if (validVal != null) {
      selectedService = displayedServices.firstWhere(
        (s) => s['service_id']?.toString() == validVal,
        orElse: () => _mainServices.firstWhere(
          (s) => s['service_id']?.toString() == validVal,
          orElse: () => <String, dynamic>{},
        ),
      );
    } else if (currentId != null) {
      selectedService = _mainServices.firstWhere(
        (s) => s['service_id']?.toString() == currentId,
        orElse: () => <String, dynamic>{},
      );
    }
    if (selectedService != null && selectedService.isEmpty) {
      selectedService = null;
    }

    final double sPrice = selectedService != null ? _getServicePriceForSize(selectedService, vehicle.vehicleSize) : 0.0;
    final int sDur = selectedService != null ? _getServiceDurationForSize(selectedService, vehicle.vehicleSize) : 0;
    final inclusions = selectedService != null ? (selectedService['inclusions'] as List? ?? []) : [];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Embedded Clean Service List UI (Requested in screenshot)
        Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: const Color(0xFFE2E8F0), width: 1.5),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.03),
                blurRadius: 8,
                offset: const Offset(0, 2),
              ),
            ],
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(15),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 270),
                  child: Scrollbar(
                    thumbVisibility: displayedServices.length > 4,
                    child: ListView.builder(
                      shrinkWrap: true,
                      padding: EdgeInsets.zero,
                      itemCount: displayedServices.length,
                      itemBuilder: (ctx, index) {
                        final svc = displayedServices[index];
                        final id = svc['service_id']?.toString() ?? '';
                        final name = svc['service_name']?.toString() ?? 'Service';
                        final price = _getServicePriceForSize(svc, vehicle.vehicleSize);
                        final dur = _getServiceDurationForSize(svc, vehicle.vehicleSize);
                        final isSelected = currentId != null && currentId == id;

                        return InkWell(
                          onTap: () {
                            setState(() {
                              if (isSelected) {
                                vehicle.selectedServiceIds.clear();
                                vehicle.selectedAddonIds.clear();
                                vehicle.selectedServiceNames.clear();
                              } else {
                                vehicle.selectedServiceIds.clear();
                                vehicle.selectedAddonIds.clear();
                                vehicle.selectedServiceNames.clear();
                                vehicle.selectedServiceIds.add(id);
                                vehicle.selectedServiceNames.add(name);
                              }
                            });
                            _fetchSmartRecommendations();
                            _fetchSlots();
                          },
                          child: Container(
                            color: isSelected
                                ? const Color(0xFFD1D5DB).withValues(alpha: 0.65)
                                : (index.isEven ? Colors.white : const Color(0xFFFAFAFA)),
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                            child: Row(
                              children: [
                                if (isSelected) ...[
                                  Container(
                                    width: 3.5,
                                    height: 18,
                                    margin: const EdgeInsets.only(right: 10),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFF0D9488),
                                      borderRadius: BorderRadius.circular(2),
                                    ),
                                  ),
                                ],
                                Expanded(
                                  child: Text(
                                    name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      fontSize: 13.5,
                                      fontWeight: isSelected ? FontWeight.w800 : FontWeight.w700,
                                      color: const Color(0xFF0F172A),
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Text(
                                  '₱${price.toStringAsFixed(0)} (~${dur}m)',
                                  style: const TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w800,
                                    color: Color(0xFF0D9488),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                ),

                // Selected service details strip
                if (selectedService != null) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: const BoxDecoration(
                      color: Color(0xFFF0FDFA),
                      border: Border(
                        top: BorderSide(color: Color(0xFFCCFBF1), width: 1.2),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Row(
                                children: [
                                  const Icon(LucideIcons.checkCircle2, size: 14, color: Color(0xFF0D9488)),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      'Selected: ${selectedService['service_name'] ?? 'Service'}',
                                      style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(
                                color: const Color(0xFF0D9488),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: Text(
                                '₱${sPrice.toStringAsFixed(0)}',
                                style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.w900, color: Colors.white),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            const Icon(LucideIcons.clock, size: 12, color: Color(0xFF64748B)),
                            const SizedBox(width: 4),
                            Flexible(
                              child: Text(
                                '~$sDur mins · ${vehicle.vehicleSize} tier pricing',
                                style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                              ),
                            ),
                          ],
                        ),
                        if (inclusions.isNotEmpty) ...[
                          const SizedBox(height: 5),
                          Text(
                            'Includes: ${inclusions.join(', ')}',
                            style: const TextStyle(fontSize: 11, color: Color(0xFF0F766E), fontStyle: FontStyle.italic),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ],
                    ),
                  ),
                ] else ...[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                    decoration: const BoxDecoration(
                      color: Color(0xFFF8FAFC),
                      border: Border(
                        top: BorderSide(color: Color(0xFFE2E8F0), width: 1.2),
                      ),
                    ),
                    child: const Row(
                      children: [
                        Icon(LucideIcons.mousePointerClick, size: 15, color: Color(0xFF64748B)),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'No service selected — tap any service above to select it.',
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF64748B)),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildVehicleServiceFilterChip(BookingVehicleItem vehicle, String label) {
    final isSelected = vehicle.serviceFilter == label;
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: FilterChip(
        label: Text(
          label,
          style: TextStyle(
            fontSize: 11,
            fontWeight: isSelected ? FontWeight.w900 : FontWeight.w600,
            color: isSelected ? Colors.white : const Color(0xFF475569),
          ),
        ),
        selected: isSelected,
        onSelected: (_) {
          setState(() {
            vehicle.serviceFilter = label;
          });
        },
        selectedColor: const Color(0xFF0D9488),
        backgroundColor: const Color(0xFFF1F5F9),
        showCheckmark: false,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        side: BorderSide(
          color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1),
          width: isSelected ? 1.5 : 1.0,
        ),
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 0),
      ),
    );
  }

  Widget _buildSizeChip(BookingVehicleItem vehicle, String size, String label, Color color, {bool isFixed = false}) {
    final isSel = vehicle.vehicleSize == size;
    return Expanded(
      child: GestureDetector(
        onTap: isFixed
            ? null
            : () {
                setState(() => vehicle.vehicleSize = size);
                _fetchSmartRecommendations();
                _fetchSlots();
              },
        child: Opacity(
          opacity: isFixed && !isSel ? 0.45 : 1.0,
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
            decoration: BoxDecoration(
              color: isSel ? color.withOpacity(0.12) : (isFixed ? const Color(0xFFF8FAFC) : Colors.white),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: isSel ? color : const Color(0xFFCBD5E1), width: isSel ? 2 : 1),
            ),
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(size, style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: isSel ? color : const Color(0xFF334155))),
                    if (isFixed && isSel) ...[
                      const SizedBox(width: 4),
                      Icon(LucideIcons.lock, size: 10, color: color),
                    ],
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 9,
                    color: isSel ? color : const Color(0xFF94A3B8),
                    fontWeight: isSel ? FontWeight.w600 : FontWeight.normal,
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildShopMatchingSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            _label('Matching Car Wash Shops'),
            if (_isFetchingRecommendations)
              const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF0D9488)))
            else
              Text('${_recommendedShops.length} shops found', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
          ],
        ),
        const SizedBox(height: 4),
        const Text(
          'Ranked by compatibility with your vehicle sizes, service coverage, distance, and washing bays capacity.',
          style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
        ),
        const SizedBox(height: 12),

        if (_recommendedShops.isEmpty && !_isFetchingRecommendations)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: const Color(0xFFFEF2F2),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFFFECACA)),
            ),
            child: const Row(
              children: [
                Icon(LucideIcons.alertCircle, color: Color(0xFFDC2626), size: 20),
                SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'No active car wash shops found matching your current configuration. Try selecting standard services or nearby locations.',
                    style: TextStyle(fontSize: 12, color: Color(0xFF991B1B), fontWeight: FontWeight.w600),
                  ),
                ),
              ],
            ),
          )
        else
          ..._recommendedShops.map((shop) {
            final sId = shop['shop_id']?.toString() ?? '';
            final sName = shop['shop_name']?.toString() ?? 'Car Wash';
            final isSelected = sId == _currentShopId;
            final distFormatted = shop['distance_formatted']?.toString();
            final badges = (shop['badges'] as List? ?? []).map((b) => b.toString()).toList();
            final reasons = (shop['recommendation_reasons'] as List? ?? []).map((r) => r.toString()).toList();
            final sPrice = (shop['total_price'] as num?)?.toDouble() ?? 0.0;
            final sDuration = (shop['estimated_duration_minutes'] as num?)?.toInt() ?? 45;
            final bays = (shop['washing_bays'] as num?)?.toInt() ?? 1;
            final rating = shop['avg_rating']?.toString() ?? 'Good';
            final matchStatus = shop['match_status']?.toString() ?? 'full_match';

            return GestureDetector(
              onTap: () => _selectShop(shop),
              child: Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: isSelected ? const Color(0xFFF0FDFA) : Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFE2E8F0),
                    width: isSelected ? 2 : 1,
                  ),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withOpacity(isSelected ? 0.05 : 0.02),
                      blurRadius: 8,
                      offset: const Offset(0, 3),
                    ),
                  ],
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Top Row: Shop Name & Selected Badge
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            sName,
                            style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 15, color: Color(0xFF0F172A)),
                          ),
                        ),
                        if (isSelected)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: const Color(0xFF0D9488),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Row(
                              children: [
                                Icon(LucideIcons.check, size: 12, color: Colors.white),
                                SizedBox(width: 4),
                                Text('Selected', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)),
                              ],
                            ),
                          )
                        else
                          Text(
                            'Tap to Select',
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: const Color(0xFF0D9488)),
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),

                    // Address, Distance & Rating
                    Row(
                      children: [
                        if (distFormatted != null) ...[
                          const Icon(LucideIcons.mapPin, size: 12, color: Color(0xFF64748B)),
                          const SizedBox(width: 3),
                          Text('$distFormatted away · ', style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
                        ],
                        const Icon(LucideIcons.star, size: 12, color: Color(0xFFF59E0B)),
                        const SizedBox(width: 3),
                        Text(rating, style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.bold)),
                        const SizedBox(width: 8),
                        Text('· $bays bay${bays == 1 ? '' : 's'}', style: const TextStyle(fontSize: 11, color: Color(0xFF64748B))),
                      ],
                    ),
                    const SizedBox(height: 8),

                    // Badges Wrap
                    if (badges.isNotEmpty)
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        children: badges.map((b) {
                          Color bColor = const Color(0xFF0D9488);
                          if (b.contains('Nearest')) bColor = const Color(0xFF0284C7);
                          if (b.contains('Value')) bColor = const Color(0xFF16A34A);
                          if (b.contains('Services')) bColor = const Color(0xFFF59E0B);

                          return Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: bColor.withOpacity(0.1),
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(b, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: bColor)),
                          );
                        }).toList(),
                      ),
                    const SizedBox(height: 8),

                    // Price & Duration Strip
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF8FAFC),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              const Icon(LucideIcons.clock, size: 13, color: Color(0xFF64748B)),
                              const SizedBox(width: 5),
                              Text('Est. ~$sDuration mins (for ${_vehicles.length} car${_vehicles.length > 1 ? 's' : ''})', style: const TextStyle(fontSize: 11, color: Color(0xFF475569), fontWeight: FontWeight.w600)),
                                      const SizedBox(width: 12),
                            ],
                          ),
                          Text('₱${sPrice.toStringAsFixed(0)}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: Color(0xFF0D9488))),
                        ],
                      ),
                    ),

                    if (reasons.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        '💡 ${reasons.first}',
                        style: const TextStyle(fontSize: 11, color: Color(0xFF475569), fontWeight: FontWeight.w500),
                      ),
                    ],
                  ],
                ),
              ),
            );
          }),
      ],
    );
  }

  Widget _buildSchedulingSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (!_currentShopAcceptingBookings) ...[
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            margin: const EdgeInsets.only(bottom: 20),
            decoration: BoxDecoration(
              color: const Color(0xFFFEF2F2),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: const Color(0xFFFECACA)),
            ),
            child: const Row(
              children: [
                Icon(LucideIcons.store, color: Color(0xFFDC2626), size: 18),
                SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'This shop is Busy. Booking is unavailable until the owner turns bookings back on.',
                    style: TextStyle(color: Color(0xFF991B1B), fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                ),
              ],
            ),
          ),
        ],

        _label('Schedule Date & Time'),
        const SizedBox(height: 10),
        _picker(icon: LucideIcons.calendar, label: _fmtDate(_selectedDate), sub: 'Tap to change date', onTap: _pickDate),
        const SizedBox(height: 16),
        const Text('Available Time Slots (accounting for multi-car wash workload)', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF475569))),
        const SizedBox(height: 8),

        if (_isFetchingSlots)
          const Center(child: Padding(
            padding: EdgeInsets.all(16.0),
            child: CircularProgressIndicator(color: Color(0xFF0D9488)),
          ))
        else if (_availableSlots.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
            decoration: BoxDecoration(
              color: const Color(0xFFF8FAFC),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: const Color(0xFFE2E8F0)),
            ),
            child: Column(
              children: [
                const Icon(LucideIcons.calendarX2, size: 36, color: Color(0xFF94A3B8)),
                const SizedBox(height: 10),
                const Text(
                  'No time slots available for this date',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Color(0xFF334155)),
                ),
                const SizedBox(height: 4),
                const Text(
                  'The shop may be closed on this day or all bays are fully booked.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                ),
                const SizedBox(height: 14),
                ElevatedButton.icon(
                  onPressed: () {
                    setState(() {
                      _selectedDate = _selectedDate.add(const Duration(days: 1));
                    });
                    _fetchSlots();
                    _fetchSmartRecommendations();
                  },
                  icon: const Icon(LucideIcons.calendarDays, size: 16, color: Colors.white),
                  label: Text('Check ${_fmtDate(_selectedDate.add(const Duration(days: 1)))}'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  ),
                ),
              ],
            ),
          )
        else
          _buildSlotGrid(),

        if (_selectedTime != null && _baysForSelectedSlot().isNotEmpty) ...[
          const SizedBox(height: 16),
          Row(
            children: [
              const Icon(LucideIcons.store, size: 15, color: Color(0xFF0D9488)),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  _vehicles.length > 1
                      ? 'Washing Bay Assignment (${_vehicles.length} cars will occupy ${_vehicles.length} bays simultaneously):'
                      : 'Washing Bay Assignment (1 bay reserved):',
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Color(0xFF334155)),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),

          if (_vehicles.length > 1) ...[
            // Vehicle selection tabs to toggle or customize bay for specific vehicle
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                children: List.generate(_vehicles.length, (vIdx) {
                  final v = _vehicles[vIdx];
                  final isCurrent = _activeBayVehicleIndex == vIdx;
                  final plate = v.plateCtrl.text.trim();
                  final carTitle = plate.isNotEmpty ? plate : (v.nickname.isNotEmpty ? v.nickname : 'Car ${vIdx + 1}');
                  final bayText = v.assignedBayLabel ?? 'No bay';
                  return Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: InkWell(
                      onTap: () => setState(() => _activeBayVehicleIndex = vIdx),
                      borderRadius: BorderRadius.circular(10),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                        decoration: BoxDecoration(
                          color: isCurrent ? const Color(0xFF0D9488) : const Color(0xFFF1F5F9),
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: isCurrent ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1),
                            width: isCurrent ? 1.5 : 1,
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              LucideIcons.car,
                              size: 13,
                              color: isCurrent ? Colors.white : const Color(0xFF475569),
                            ),
                            const SizedBox(width: 5),
                            Text(
                              'Car ${vIdx + 1} ($carTitle): ',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: isCurrent ? Colors.white : const Color(0xFF334155),
                              ),
                            ),
                            Text(
                              bayText,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: isCurrent ? const Color(0xFFCCFBF1) : const Color(0xFF0D9488),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  );
                }),
              ),
            ),
          ],

          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: _baysForSelectedSlot().map((bay) {
              final bayId = bay['bay_id']?.toString();
              final available = bay['is_available'] == true;
              final assignedVehIdx = _vehicles.indexWhere((v) => v.assignedBayId == bayId);
              final isAssigned = assignedVehIdx != -1;
              final baseLabel = (bay['label'] ?? 'Bay ${bay['bay_number']}').toString();

              String chipLabel;
              if (!available) {
                chipLabel = '$baseLabel (occupied)';
              } else if (isAssigned) {
                if (_vehicles.length > 1) {
                  chipLabel = '$baseLabel · Car ${assignedVehIdx + 1}';
                } else {
                  chipLabel = baseLabel;
                }
              } else {
                chipLabel = baseLabel;
              }

              final isSelected = isAssigned;

              return ChoiceChip(
                label: Text(chipLabel),
                selected: isSelected,
                onSelected: !available
                    ? null
                    : (_) {
                        setState(() {
                          if (isAssigned) {
                            _activeBayVehicleIndex = assignedVehIdx;
                          } else {
                            if (_vehicles.isNotEmpty && _activeBayVehicleIndex < _vehicles.length) {
                              final currentVeh = _vehicles[_activeBayVehicleIndex];
                              currentVeh.assignedBayId = bayId;
                              currentVeh.assignedBayLabel = baseLabel;

                              final nextEmpty = _vehicles.indexWhere((v) => v.assignedBayId == null);
                              if (nextEmpty != -1) {
                                _activeBayVehicleIndex = nextEmpty;
                              }
                            }
                            if (_vehicles.isNotEmpty) {
                              _selectedBayId = _vehicles.first.assignedBayId;
                            }
                          }
                        });
                      },
                selectedColor: const Color(0xFF0D9488),
                labelStyle: TextStyle(
                  color: isSelected ? Colors.white : (available ? const Color(0xFF0F172A) : const Color(0xFF94A3B8)),
                  fontWeight: FontWeight.w700,
                  fontSize: 12,
                ),
              );
            }).toList(),
          ),

          if (_vehicles.length > 1) ...[
            Container(
              margin: const EdgeInsets.only(top: 10),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: const Color(0xFFF0FDFA),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFF99F6E4)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(LucideIcons.checkCheck, size: 14, color: Color(0xFF0D9488)),
                      const SizedBox(width: 6),
                      Text(
                        '${_vehicles.length} Bays Booked Simultaneously:',
                        style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.bold, color: Color(0xFF0F766E)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  ...List.generate(_vehicles.length, (i) {
                    final v = _vehicles[i];
                    final plate = v.plateCtrl.text.trim();
                    final carName = plate.isNotEmpty ? plate : (v.nickname.isNotEmpty ? v.nickname : 'Car ${i + 1}');
                    final bayName = v.assignedBayLabel ?? 'Pending assignment';
                    return Padding(
                      padding: const EdgeInsets.symmetric(vertical: 2),
                      child: Row(
                        children: [
                          Container(
                            width: 6,
                            height: 6,
                            decoration: const BoxDecoration(color: Color(0xFF0D9488), shape: BoxShape.circle),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            'Car ${i + 1} ($carName): ',
                            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Color(0xFF1E293B)),
                          ),
                          Text(
                            bayName,
                            style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: Color(0xFF0D9488)),
                          ),
                        ],
                      ),
                    );
                  }),
                ],
              ),
            ),
          ],
        ],
      ],
    );
  }

  Widget _buildBookingSummaryCard() {
    final pointsToRedeem = _redeemEnabled ? _pointsToRedeem : 0;
    final discountPercent = pointsToRedeem > 0 ? (pointsToRedeem / _pointsPerPercent) : 0.0;
    final discountAmount = _grandTotalPrice * (discountPercent / 100.0);
    final finalPrice = _grandTotalPrice - discountAmount;

    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.04),
            blurRadius: 16,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Expanded(
                child: Text(
                  'CONSOLIDATED BOOKING SUMMARY',
                  style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 0.8, color: Color(0xFF0D9488)),
                ),
              ),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: const Color(0xFF0D9488).withOpacity(0.12),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text('${_vehicles.length} Vehicle${_vehicles.length > 1 ? 's' : ''}', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text('Selected Shop:', style: TextStyle(fontSize: 12.5, color: Color(0xFF64748B))),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  _currentShopName ?? 'None selected',
                  textAlign: TextAlign.right,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Expanded(
                child: Text('Total Services Selected:', style: TextStyle(fontSize: 12.5, color: Color(0xFF64748B))),
              ),
              const SizedBox(width: 8),
              Text(
                '$_totalSelectedServicesCount service${_totalSelectedServicesCount == 1 ? '' : 's'}',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Expanded(
                child: Text('Estimated Wash Workload:', style: TextStyle(fontSize: 12.5, color: Color(0xFF64748B))),
              ),
              const SizedBox(width: 8),
              Text(
                '~$_compositeDuration mins (${_currentShopBays} bay${_currentShopBays == 1 ? '' : 's'})',
                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
              ),
            ],
          ),
          const Divider(height: 20),
          ..._vehicles.asMap().entries.map((entry) {
            final idx = entry.key;
            final v = entry.value;
            final sub = _getVehicleSubtotal(v);
            final plate = v.plateCtrl.text.isNotEmpty ? v.plateCtrl.text : 'Car ${idx + 1}';
            final hasSvc = v.selectedServiceIds.isNotEmpty;
            final svcDesc = hasSvc
                ? _bookingServiceNames(v)
                : 'No service selected';
            return Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: RichText(
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      text: TextSpan(
                        style: const TextStyle(fontSize: 12, color: Color(0xFF334155)),
                        children: [
                          TextSpan(text: 'Car ${idx + 1} ($plate · ${v.vehicleSize}): '),
                          TextSpan(
                            text: svcDesc,
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: hasSvc ? const Color(0xFF0F766E) : const Color(0xFFDC2626),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    hasSvc ? '₱${sub.toStringAsFixed(0)}' : '—',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.bold,
                      color: hasSvc ? const Color(0xFF0F172A) : const Color(0xFF94A3B8),
                    ),
                  ),
                ],
              ),
            );
          }),
          if (_selectedTime != null && _baysForSelectedSlot().isNotEmpty) ...[
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  _vehicles.length > 1 ? 'Washing Bays Reserved:' : 'Washing Bay Reserved:',
                  style: const TextStyle(fontSize: 12.5, color: Color(0xFF64748B)),
                ),
                const SizedBox(width: 8),
                Text(
                  _vehicles.length > 1
                      ? _vehicles.map((v) => v.assignedBayLabel ?? 'Bay ?').join(', ')
                      : (_vehicles.first.assignedBayLabel ?? 'Bay 1'),
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF0D9488)),
                ),
              ],
            ),
          ],
          if (pointsToRedeem > 0) ...[
            const SizedBox(height: 4),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text('Loyalty Discount (${discountPercent.toStringAsFixed(0)}%):', style: const TextStyle(fontSize: 12, color: Color(0xFF0D9488), fontWeight: FontWeight.bold)),
                Text('-₱${discountAmount.toStringAsFixed(2)}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF0D9488))),
              ],
            ),
          ],
          const Divider(height: 20),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Expanded(
                child: Text('Grand Total Price:', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
              ),
              const SizedBox(width: 8),
              Text(
                '₱${finalPrice.toStringAsFixed(2)}',
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Color(0xFF0D9488)),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildLoyaltyCard() {
    if (!_shopAcceptsRedeem && _pointsBalance <= 0) {
      return const SizedBox.shrink();
    }

    final servicePrice = _grandTotalPrice;
    final discountPercent = _redeemEnabled && _pointsPerPercent > 0 ? (_pointsToRedeem / _pointsPerPercent) : 0.0;
    final discountAmount = servicePrice * (discountPercent / 100.0);
    final maxPts = _maxRedeemable;
    final step = _pointsPerPercent > 0 ? _pointsPerPercent : 10;
    final canRedeem = _shopAcceptsRedeem && maxPts >= (_minRedeemPoints > 0 ? _minRedeemPoints : step);

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: const Color(0xFF0D9488).withOpacity(0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(LucideIcons.gift, size: 18, color: Color(0xFF0D9488)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: const [
                    Text(
                      'SHOP LOYALTY POINTS',
                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 0.8, color: Color(0xFF0D9488)),
                    ),
                    SizedBox(height: 2),
                    Text(
                      'Redeem points earned at this shop',
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                    ),
                  ],
                ),
              ),
              Switch(
                value: _redeemEnabled && canRedeem,
                activeColor: const Color(0xFF0D9488),
                onChanged: !canRedeem
                    ? null
                    : (v) {
                        setState(() {
                          _redeemEnabled = v;
                          if (!v) {
                            _pointsToRedeem = 0;
                          } else if (_pointsToRedeem == 0) {
                            final start = _minRedeemPoints > 0 ? _minRedeemPoints : step;
                            _pointsToRedeem = start <= maxPts ? start : step;
                          }
                        });
                      },
              ),
            ],
          ),
          const SizedBox(height: 4),
          Row(
            children: [
              const Icon(LucideIcons.wallet, size: 12, color: Color(0xFF94A3B8)),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'You have $_pointsBalance pts at ${_currentShopName ?? "this shop"}',
                  style: const TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
          if (_redeemEnabled && canRedeem) ...[
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: const Color(0xFFF8FAFC),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: const Color(0xFFE2E8F0)),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: SliderTheme(
                      data: SliderTheme.of(context).copyWith(
                        trackHeight: 4,
                        thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 8),
                      ),
                      child: Slider(
                        value: _pointsToRedeem.clamp(0, maxPts).toDouble(),
                        min: 0,
                        max: maxPts.toDouble(),
                        divisions: (maxPts ~/ step) == 0 ? 1 : (maxPts ~/ step),
                        activeColor: const Color(0xFF0D9488),
                        inactiveColor: const Color(0xFFE2E8F0),
                        onChanged: (val) => setState(() => _pointsToRedeem = val.toInt()),
                      ),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(
                      color: const Color(0xFF0D9488).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text('$_pointsToRedeem pts', style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 12, color: Color(0xFF0D9488))),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            if (_pointsToRedeem > 0)
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Discount: ${discountPercent.toStringAsFixed(1)}%', style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
                  Text('You save -₱${discountAmount.toStringAsFixed(2)}', style: const TextStyle(fontSize: 12, color: Color(0xFF0D9488), fontWeight: FontWeight.w900)),
                ],
              ),
          ],
        ],
      ),
    );
  }

  Widget _label(String t) => Text(
        t,
        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, letterSpacing: 0.5, color: Color(0xFF0F172A)),
      );

  Widget _card({required Widget child}) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
        child: child,
      );

  Widget _picker({required IconData icon, required String label, required String sub, required VoidCallback onTap}) =>
      GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
          child: Column(
            children: [
              Icon(icon, color: const Color(0xFF0D9488), size: 20),
              const SizedBox(height: 6),
              Text(label, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
              Text(sub, style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8))),
            ],
          ),
        ),
      );

  Widget _vehicleTypeDropdown({required BookingVehicleItem vehicle}) {
    final currentText = vehicle.typeCtrl.text.trim();
    String selectedValue = 'Sedan';
    if (_vehicleTypeOptions.contains(currentText)) {
      selectedValue = currentText;
    } else {
      final match = _vehicleTypeOptions.firstWhere(
        (t) => t.toLowerCase() == currentText.toLowerCase(),
        orElse: () => '',
      );
      if (match.isNotEmpty) {
        selectedValue = match;
      } else if (currentText.isNotEmpty) {
        selectedValue = _vehicleTypeOptions.first;
      }
    }

    return DropdownButtonFormField<String>(
      value: selectedValue,
      isExpanded: true,
      icon: const Icon(LucideIcons.chevronDown, size: 16, color: Color(0xFF64748B)),
      dropdownColor: Colors.white,
      style: const TextStyle(
        color: Color(0xFF0F172A),
        fontSize: 13.5,
        fontWeight: FontWeight.w700,
      ),
      decoration: InputDecoration(
        labelText: 'Type',
        labelStyle: const TextStyle(color: Color(0xFF64748B), fontSize: 13, fontWeight: FontWeight.w600),
        prefixIcon: const Icon(LucideIcons.tags, size: 18, color: Color(0xFF94A3B8)),
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 12),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFF0D9488), width: 2)),
      ),
      items: _vehicleTypeOptions.map((vt) {
        return DropdownMenuItem<String>(
          value: vt,
          child: Text(
            vt,
            style: const TextStyle(
              fontSize: 13.5,
              fontWeight: FontWeight.w600,
              color: Color(0xFF0F172A),
            ),
          ),
        );
      }).toList(),
      onChanged: (val) {
        if (val != null) {
          setState(() {
            vehicle.typeCtrl.text = val;
            if (val == 'Motorcycle' || val == 'Hatchback') {
              vehicle.vehicleSize = 'Small';
            } else if (val == 'Sedan') {
              vehicle.vehicleSize = 'Medium';
            } else if (val == 'SUV' || val == 'Pickup' || val == 'Van' || val == 'Crossover') {
              vehicle.vehicleSize = 'Big';
            }
            vehicle.serviceFilter = val == 'SUV' ? 'SUV Only' : val;
          });
          _fetchSmartRecommendations();
          _fetchSlots();
        }
      },
    );
  }

  Widget _field({
    required TextEditingController ctrl,
    required String hint,
    required String label,
    required IconData icon,
    bool isFixed = false,
  }) =>
      TextField(
        controller: ctrl,
        readOnly: isFixed,
        enableInteractiveSelection: !isFixed,
        style: TextStyle(
          color: isFixed ? const Color(0xFF1E293B) : const Color(0xFF0F172A),
          fontWeight: isFixed ? FontWeight.w700 : FontWeight.normal,
        ),
        decoration: InputDecoration(
          labelText: label,
          hintText: hint,
          labelStyle: const TextStyle(color: Color(0xFF64748B)),
          hintStyle: const TextStyle(color: Color(0xFF94A3B8)),
          prefixIcon: Icon(icon, size: 18, color: const Color(0xFF94A3B8)),
          suffixIcon: isFixed ? const Icon(LucideIcons.lock, size: 16, color: Color(0xFF94A3B8)) : null,
          filled: true,
          fillColor: isFixed ? const Color(0xFFF1F5F9) : Colors.white,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: isFixed ? const Color(0xFFE2E8F0) : const Color(0xFF0D9488), width: isFixed ? 1 : 2)),
        ),
      );

  Widget _plateField({required TextEditingController ctrl, bool isFixed = false}) => TextField(
        controller: ctrl,
        readOnly: isFixed,
        enableInteractiveSelection: !isFixed,
        textCapitalization: TextCapitalization.characters,
        inputFormatters: [
          PhilippinePlateFormatter(),
        ],
        style: TextStyle(
          color: isFixed ? const Color(0xFF1E293B) : const Color(0xFF0F172A),
          fontWeight: FontWeight.w800,
          letterSpacing: 1.5,
        ),
        decoration: InputDecoration(
          labelText: 'Plate No.',
          hintText: 'e.g. ABC 1234',
          counterText: '',
          labelStyle: const TextStyle(color: Color(0xFF64748B)),
          hintStyle: const TextStyle(color: Color(0xFF94A3B8), letterSpacing: 1.0),
          prefixIcon: const Icon(LucideIcons.hash, size: 18, color: Color(0xFF94A3B8)),
          suffixIcon: isFixed ? const Icon(LucideIcons.lock, size: 16, color: Color(0xFF94A3B8)) : null,
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
          filled: true,
          fillColor: isFixed ? const Color(0xFFF1F5F9) : Colors.white,
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
          enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: const BorderSide(color: Color(0xFFE2E8F0))),
          focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: isFixed ? const Color(0xFFE2E8F0) : const Color(0xFF0D9488), width: isFixed ? 1 : 2)),
        ),
      );

  Widget _buildSlotGrid() {
    final screenWidth = MediaQuery.of(context).size.width;
    final int cols = screenWidth < 340 ? 2 : 3;
    final double aspect = screenWidth < 360 ? 2.0 : 2.2;
    return GridView.builder(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: cols,
        childAspectRatio: aspect,
        crossAxisSpacing: 8,
        mainAxisSpacing: 8,
      ),
      itemCount: _availableSlots.length,
      itemBuilder: (ctx, idx) {
        final slot = _availableSlots[idx];
        final timeStr = slot['time'];
        final isAvailable = slot['isAvailable'] == true;
        final currentBookings = slot['currentBookings'] ?? 0;
        final capacity = slot['capacity'] ?? 1;
        final availableBays = slot['availableBays'] ?? (capacity - currentBookings);

        final parts = timeStr.split(':');
        final slotTime = TimeOfDay(hour: int.parse(parts[0]), minute: int.parse(parts[1]));
        final isSelected = _selectedTime?.hour == slotTime.hour && _selectedTime?.minute == slotTime.minute;

        return GestureDetector(
          onTap: isAvailable
              ? () {
                  setState(() {
                    _selectedTime = slotTime;
                    _autoAssignBaysForVehicles();
                  });
                }
              : null,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              Container(
                decoration: BoxDecoration(
                  color: isSelected
                      ? const Color(0xFF0D9488)
                      : (isAvailable ? Colors.white : const Color(0xFFF1F5F9)),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: isSelected
                        ? const Color(0xFF0D9488)
                        : (isAvailable ? const Color(0xFFE2E8F0) : const Color(0xFFCBD5E1)),
                  ),
                ),
                child: Center(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        timeStr,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.bold,
                          color: isSelected
                              ? Colors.white
                              : (isAvailable ? const Color(0xFF1E293B) : const Color(0xFF94A3B8)),
                          decoration: isAvailable ? null : TextDecoration.lineThrough,
                        ),
                      ),
                      if (!isAvailable)
                        const Text(
                          'TAKEN',
                          style: TextStyle(fontSize: 8, fontWeight: FontWeight.w900, color: Color(0xFFEF4444)),
                        )
                      else if (availableBays > 0)
                        Text(
                          '$availableBays bay${availableBays == 1 ? '' : 's'} free',
                          style: const TextStyle(fontSize: 8, fontWeight: FontWeight.w700, color: Color(0xFF059669)),
                        ),
                    ],
                  ),
                ),
              ),
              if (isAvailable && currentBookings > 0)
                Positioned(
                  right: -4,
                  top: -4,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF59E0B),
                      borderRadius: BorderRadius.circular(6),
                      border: Border.all(color: Colors.white, width: 1),
                    ),
                    child: Text(
                      '$currentBookings/$capacity',
                      style: const TextStyle(fontSize: 8, fontWeight: FontWeight.bold, color: Colors.white),
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildPolicyAgreementCard() {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: _policyAccepted ? const Color(0xFFF0FDF4) : const Color(0xFFFFFBEB),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: _policyAccepted ? const Color(0xFF86EFAC) : const Color(0xFFFDE68A),
          width: 1.5,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                padding: const EdgeInsets.all(7),
                decoration: BoxDecoration(
                  color: _policyAccepted ? const Color(0xFFDCFCE7) : const Color(0xFFFEF3C7),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(
                  _policyAccepted ? LucideIcons.shieldCheck : LucideIcons.alertCircle,
                  color: _policyAccepted ? const Color(0xFF16A34A) : const Color(0xFFD97706),
                  size: 16,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            '5-Minute Lateness Policy',
                            style: TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 13,
                              color: _policyAccepted ? const Color(0xFF166534) : const Color(0xFF92400E),
                            ),
                          ),
                        ),
                        InkWell(
                          onTap: _showPolicyDetailsDialog,
                          child: const Padding(
                            padding: EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                            child: Text(
                              'View Details',
                              style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.bold, color: Color(0xFF0D9488), decoration: TextDecoration.underline),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 3),
                    const Text(
                      'Please arrive on time. A strict 5-minute arrival grace period applies before bay capacity is released.',
                      style: TextStyle(
                        fontSize: 11.5,
                        height: 1.35,
                        color: Color(0xFF475569),
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          InkWell(
            onTap: () {
              setState(() {
                _policyAccepted = !_policyAccepted;
              });
            },
            borderRadius: BorderRadius.circular(8),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                SizedBox(
                  width: 22,
                  height: 22,
                  child: Checkbox(
                    value: _policyAccepted,
                    activeColor: const Color(0xFF0D9488),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
                    onChanged: (val) {
                      setState(() {
                        _policyAccepted = val ?? false;
                      });
                    },
                  ),
                ),
                const SizedBox(width: 10),
                const Expanded(
                  child: Text(
                    'I accept the Appointment Terms & 5-Minute Lateness Policy',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF0F172A)),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  void _showPolicyDetailsDialog() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Row(
          children: [
            Icon(LucideIcons.shieldAlert, color: Color(0xFF0D9488)),
            SizedBox(width: 10),
            Text('Appointment Policy (v1.0)', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18)),
          ],
        ),
        content: const SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '1. Punctuality & Scheduling',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Color(0xFF0F172A)),
              ),
              SizedBox(height: 4),
              Text(
                'Customers must arrive at the car wash shop on or before their scheduled appointment time. Bays are reserved specifically for your slot.',
                style: TextStyle(fontSize: 13, color: Color(0xFF475569)),
              ),
              SizedBox(height: 12),
              Text(
                '2. 5-Minute Grace Period & Auto-Voiding',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Color(0xFF0F172A)),
              ),
              SizedBox(height: 4),
              Text(
                'Customers who arrive more than five (5) minutes after their scheduled appointment time without confirmed check-in will have their appointment automatically marked as Voided.',
                style: TextStyle(fontSize: 13, color: Color(0xFF475569)),
              ),
              SizedBox(height: 12),
              Text(
                '3. Slot Forfeiture & Rebooking',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Color(0xFF0F172A)),
              ),
              SizedBox(height: 4),
              Text(
                'A voided appointment frees up bay and queue capacity for waiting customers. Voided bookings cannot be serviced under the original reservation; customers must book another available slot.',
                style: TextStyle(fontSize: 13, color: Color(0xFF475569)),
              ),
              SizedBox(height: 12),
              Text(
                '4. Running Late Reporting',
                style: TextStyle(fontWeight: FontWeight.bold, fontSize: 14, color: Color(0xFF0F172A)),
              ),
              SizedBox(height: 4),
              Text(
                'If you are delayed, notify the shop via the "I\'m Running Late" button in the app. Note that submitting this notice does NOT guarantee an extension. Extensions are granted only at the shop\'s sole operational discretion.',
                style: TextStyle(fontSize: 13, color: Color(0xFF475569)),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Close', style: TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.bold)),
          ),
          ElevatedButton(
            onPressed: () {
              setState(() => _policyAccepted = true);
              Navigator.pop(ctx);
            },
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0D9488),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
            ),
            child: const Text('Accept Terms', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }
}
