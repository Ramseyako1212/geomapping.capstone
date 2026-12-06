import 'package:flutter/foundation.dart'
    show kIsWeb, defaultTargetPlatform, TargetPlatform;
import 'utils/map_geo.dart';
import 'utils/map_place_search.dart';
import 'utils/unique_labels.dart';
import 'package:flutter/material.dart';
import 'dart:math' as math;
import 'package:flutter_map/flutter_map.dart';
import 'package:lucide_icons/lucide_icons.dart';
import './screens/customer/booking_form_screen.dart';
import 'package:latlong2/latlong.dart';
import 'package:geolocator/geolocator.dart';
import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';
import 'config/backend_config.dart';
import 'config/live_location_config.dart';
import 'config/map_tiles.dart';
import 'utils/app_messenger.dart';
import 'utils/live_location_filter.dart';
import 'utils/map_heading.dart';
import 'utils/map_navigation.dart';
import 'utils/web_typography.dart';
import 'package:flutter_compass/flutter_compass.dart';
import 'screens/common/notification_screen.dart';
import 'screens/common/notification_panel.dart';
import 'services/notification_service.dart';
import 'services/notification_alert_helper.dart';
import 'services/auth_service.dart';
import 'services/location_broadcast_service.dart';
import 'services/map_route_service.dart';
import 'services/navigation_route_service.dart';
import 'widgets/auth_required_sheet.dart';
import 'widgets/washqueue_brand.dart';
import 'widgets/shop_gallery_carousel.dart';
import 'widgets/infra_photo_carousel.dart';
import 'widgets/map/map_pin_marker.dart';
import 'widgets/checklist_filter_dialog.dart';
import 'widgets/first_launch_checklist_dialog.dart';
import 'utils/map_search_filter_engine.dart';
import 'screens/customer/user_dashboard_screen.dart';
class _BackendShopMarker {
  final String shopName;
  final String shopAddress;
  final double latitude;
  final double longitude;
  final String contactNumber;
  final String ownerName;
  final String shopId;
  final int queueCount;
  final int queueCapacity;
  final int washingBays;
  final String? shopPhotoUrl;
  final List<String> photoUrls;
  final String avgRating;
  final bool isOpen;
  /// False only when the shop is Busy. Closed/outside hours still allow early booking.
  final bool acceptingBookings;
  final DateTime createdAt;
  final bool isSaved;
  final List<String> serviceNames;
  final List<String> cateredVehicles;

  const _BackendShopMarker({
    required this.shopName,
    required this.shopAddress,
    required this.latitude,
    required this.longitude,
    this.contactNumber = '',
    this.ownerName = 'Unknown Owner',
    this.shopId = '',
    this.queueCount = 0,
    this.queueCapacity = 0,
    this.washingBays = 1,
    this.shopPhotoUrl,
    this.photoUrls = const [],
    this.avgRating = 'Good',
    this.isOpen = true,
    this.acceptingBookings = true,
    required this.createdAt,
    this.isSaved = false,
    this.serviceNames = const [],
    this.cateredVehicles = const ['Sedan', 'SUV', 'Motorcycle', 'Van', 'Pickup'],
  });

  String get city => resolveLocationCity(latitude, longitude, shopAddress);
  String get municipality => city;
  String get category => 'carwash';
  bool get hasPesoVendo => false;
  bool get hasComfortRoom => false;

  double get queueLoad => queueCapacity > 0 ? queueCount / queueCapacity : 0.0;

  Color get loadColor {
    if (!isOpen) return const Color(0xFF64748B); // Slate Grey for Closed
    if (queueLoad >= 0.9 || (queueCapacity > 0 && queueCount >= queueCapacity)) return Colors.red;
    if (queueLoad >= 0.6) return Colors.orange;
    return const Color(0xFF0D9488); // Teal for Open
  }
}

class _AddOnLayerMarker {
  final String layerId;
  final String name;
  final String type;
  final String address;
  final double latitude;
  final double longitude;
  final String operatingHours;
  final String notes;
  final List<String> photoUrls;

  const _AddOnLayerMarker({
    this.layerId = '',
    required this.name,
    required this.type,
    required this.address,
    required this.latitude,
    required this.longitude,
    this.operatingHours = '',
    this.notes = '',
    this.photoUrls = const [],
  });

  String get city => resolveLocationCity(latitude, longitude, address);
  String get municipality => city;
  String get category => type;
  bool get hasPesoVendo => type == 'peso_vendo';
  bool get hasComfortRoom => type == 'public_restroom';

  String get categoryLabel {
    switch (type) {
      case 'public_restroom':
        return 'Pee Station';
      case 'peso_vendo':
        return 'Peso Vendo Carwash';
      default:
        return 'Place';
    }
  }

  IconData get iconData {
    switch (type) {
      case 'public_restroom':
        return LucideIcons.droplets;
      case 'peso_vendo':
        return LucideIcons.coins;
      default:
        return LucideIcons.mapPin;
    }
  }

  Color get color {
    switch (type) {
      case 'public_restroom':
        return MapPinColors.restroom;
      case 'peso_vendo':
        return MapPinColors.pesoVendo;
      default:
        return MapPinColors.carwash;
    }
  }
}

class _MapSearchHit {
  final _BackendShopMarker? shop;
  final _AddOnLayerMarker? layer;
  final int score;
  final String? matchedService;

  const _MapSearchHit.shop(this.shop, this.score, {this.matchedService}) : layer = null;

  const _MapSearchHit.layer(this.layer, this.score)
      : shop = null,
        matchedService = null;

  bool get isShop => shop != null;

  String get title {
    if (isShop) return shop!.shopName;
    final name = layer!.name.trim();
    return name.isEmpty ? layer!.categoryLabel : name;
  }

  String get address => isShop ? shop!.shopAddress : layer!.address;

  double get latitude => isShop ? shop!.latitude : layer!.latitude;

  double get longitude => isShop ? shop!.longitude : layer!.longitude;

  IconData get icon => isShop ? LucideIcons.store : layer!.iconData;

  Color get accent => isShop ? shop!.loadColor : layer!.color;

  String get categoryLabel => isShop ? 'Car Wash' : layer!.categoryLabel;

  String get city => isShop ? shop!.city : layer!.city;
  String get municipality => city;
  String get category => isShop ? 'carwash' : layer!.type;
  String get operatingHours => isShop ? '' : (layer?.operatingHours ?? '');
  bool get hasPesoVendo => !isShop && layer!.hasPesoVendo;
  bool get hasComfortRoom => !isShop && layer!.hasComfortRoom;
}


class ExploreMapScreen extends StatefulWidget {
  final VoidCallback? onOpenProfile;
  const ExploreMapScreen({super.key, this.onOpenProfile});

  @override
  State<ExploreMapScreen> createState() => _ExploreMapScreenState();
}

class _ExploreMapScreenState extends State<ExploreMapScreen>
    with TickerProviderStateMixin, WidgetsBindingObserver {
  final MapController _mapController = MapController();
  LatLng? _currentLocation;
  final List<_BackendShopMarker> _shopMarkers = [];
  final List<_AddOnLayerMarker> _layerMarkers = [];

  // Search-as-you-type state for the "Search shops..." field.
  final TextEditingController _searchController = TextEditingController();
  final FocusNode _searchFocus = FocusNode();
  String _searchQuery = '';
  bool _searchFocused = false;
  /// Kept open after keyboard dismiss so a tap on a shop can register
  /// (unfocus used to remove the list mid-gesture on mobile web).
  bool _searchDropdownOpen = false;
  bool _focusShopInFlight = false;
  List<LatLng> _routePoints = [];
  bool _isNavigating = false;
  bool _loadingRoutes = false;
  bool _showRoutePicker = false;
  List<MapRouteResult> _routeOptions = [];
  int _recommendedRouteIndex = 0;
  int _activeRouteIndex = 0;
  int? _previewRouteIndex;
  LatLng? _navDestination;
  String? _navShopId;
  String? _navLayerId;
  String _navDestinationName = '';
  DateTime? _lastCompassUiAt;
  final MapRouteService _routeService = MapRouteService();
  final NavigationRouteService _navRouteService = NavigationRouteService();
  String _eta = '';
  String _distance = '';
  AnimationController? _navigationAnimationController;
  double _currentZoom = 14.0;
  double _currentRotation = 0.0;
  Timer? _syncTimer;
  int _shopSheetGeneration = 0;
  bool _isSyncing = false;
  bool _isLocating = false;
  /// Display heading for the facing cone (compass and/or GPS course).
  double _userHeading = 0.0;
  double _compassHeading = 0.0;
  double? _gpsCourseDeg;
  bool _gpsCourseValid = false;
  double _lastSpeedMps = 0.0;
  StreamSubscription? _compassSubscription;
  StreamSubscription<Position>? _positionSubscription;
  DateTime? _locationTrackingStartedAt;
  double? _bestFixAccuracyM;
  /// Accuracy of the fix currently shown as the blue dot.
  double? _displayedFixAccuracyM;
  LatLng? _lastSyncedLocation;
  bool _shownApproximateLocationToast = false;
  String _debugMessage = 'Initializing...';
  String _apiUrl = '';
  int _failCount = 0;
  // Used to snap-on-first-fix only; subsequent location updates just refresh
  // the marker without yanking the camera around.
  bool _didInitialSnap = false;
  bool _didInitialFitShops = false;
  // Throttle for camera-event setStates so panning/zooming doesn't rebuild
  // the screen 60 times per second.
  Timer? _camThrottle;
  // Cached filtered marker lists so MarkerLayer doesn't re-filter on every
  // camera event. Repopulated only when source lists or filters change.
  List<Marker> _visibleMarkers = const [];
  // Persisted last-known location keys (shared_preferences).
  static const String _kLastLatPref = 'map_last_lat';
  static const String _kLastLngPref = 'map_last_lng';
  // The center used by FlutterMap on first build. Filled synchronously in
  // initState from prefs (if available) so the map opens already framed on
  // the user's previous location instead of a hard-coded default.
  LatLng _initialCenter = const LatLng(10.6765, 122.9509);
  double _initialZoom = 12.5;
  LatLng _lastValidCenter = const LatLng(10.6765, 122.9509);
  double _lastValidZoom = 12.5;
  AnimationController? _mapMoveAnimController;
  final NotificationService _notificationService = NotificationService();
  final AuthService _authService = AuthService();
  String? _userPhotoUrl;
  bool _hasUnreadNotifications = false;
  int _unreadNotificationCount = 0;

  Future<void> _checkNotifications() async {
    if (!mounted) return;
    if (await _authService.isGuestMode()) {
      setState(() {
        _hasUnreadNotifications = false;
        _unreadNotificationCount = 0;
      });
      return;
    }
    if (!await _authService.isAuthenticated()) {
      setState(() {
        _hasUnreadNotifications = false;
        _unreadNotificationCount = 0;
      });
      return;
    }
    final unread =
        await NotificationAlertHelper.pollUnreadAndAlert(_notificationService, role: 'customer');
    if (!mounted) return;
    setState(() {
      _unreadNotificationCount = unread;
      _hasUnreadNotifications = unread > 0;
    });
  }

  Future<void> _loadUserPhoto() async {
    try {
      final profile = await _authService.getUserProfile();
      if (mounted && profile['photo_url'] != null) {
        setState(() {
          _userPhotoUrl = profile['photo_url'];
        });
      }
    } catch (e) {
      debugPrint('Error loading user photo for map: $e');
    }
  }

  Future<void> _navigateToProfile() async {
    if (await _authService.isGuestMode()) {
      if (!mounted) return;
      await AuthRequiredSheet.show(
        context,
        title: 'Sign in for Profile',
        message: 'Sign in to manage your profile, saved shops, and account settings.',
      );
      return;
    }
    if (widget.onOpenProfile != null) {
      widget.onOpenProfile!();
      return;
    }
    if (!mounted) return;
    await Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => const UserDashboardScreen()),
    );
    _loadUserPhoto();
  }

  bool _appInForeground = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) => AppMessenger.clear());
    // Hydrate the map's initial center from the last persisted fix BEFORE
    // FlutterMap is built. Reads SharedPreferences synchronously after the
    // first frame; if it's already initialized in another part of the app
    // the value lands before the user can perceive a jump.
    _restoreLastLocation();
    _loadChecklistPreferences();
    _loadUserPhoto();
    _fetchMapData();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (mounted) await _checkNotifications();
      if (mounted) await _checkAndShowInitialFilterChecklist();
    });

    // Search field: rebuild on every keystroke so the suggestion list filters
    // live. Keep the dropdown open after unfocus so taps still hit shop rows.
    _searchController.addListener(() {
      if (!mounted) return;
      final text = _searchController.text;
      if (text == _searchQuery) return;
      setState(() {
        _searchQuery = text;
        _searchDropdownOpen = text.trim().isNotEmpty;
        _rebuildVisibleMarkers();
      });
    });
    _searchFocus.addListener(() {
      if (!mounted) return;
      final focused = _searchFocus.hasFocus;
      setState(() {
        _searchFocused = focused;
        if (focused) {
          _searchDropdownOpen = true;
        }
      });
    });
    _setupCompass();

    // Start GPS immediately — no fake loader, no artificial delays. The
    // first fix triggers a single instant snap (see _startLocationTracking).
    _startLocationTracking();

    // Background sync while Explore is visible (paused when app is backgrounded).
    _syncTimer = Timer.periodic(LiveLocationConfig.exploreMapSyncInterval, (_) {
      if (!_appInForeground) return;
      _fetchMapData();
      _checkNotifications();
    });

    _navigationAnimationController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 6), // Slower, more luxury glide
    );
  }

  Future<void> _restoreLastLocation() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final lat = prefs.getDouble(_kLastLatPref);
      final lng = prefs.getDouble(_kLastLngPref);
      if (lat == null || lng == null) return;
      if (!lat.isFinite || !lng.isFinite) return;
      if (!mounted) return;
      // The map is already built with the default center; move it instantly
      // to the cached location so the user opens the screen already framed
      // on the area they last saw, with no animation.
      final restored = LatLng(lat, lng);
      _safeMapMove(restored, 12.0);
      setState(() {
        _initialCenter = restored;
        _initialZoom = 12.0;
        // Map center only — blue dot waits for a fresh GPS fix (see _tryApplyPosition).
      });
    } catch (_) {
      // Pref read failure is non-fatal; fall back to default center.
    }
  }

  void _setupCompass() {
    if (kIsWeb) return;
    _compassSubscription = FlutterCompass.events?.listen((event) {
      final heading = event.heading;
      if (heading == null || !heading.isFinite || !mounted) return;
      // flutter_compass: negative accuracy means unreliable / unavailable.
      final accuracy = event.accuracy;
      if (accuracy != null && accuracy < 0) return;

      final normalized = normalizeHeadingDeg(heading);
      final smoothed = smoothHeadingDeg(
        previousDeg: _compassHeading,
        sampleDeg: normalized,
        alpha: 0.4,
      );

      // Ignore sub-degree noise after smoothing.
      if (shortestHeadingDeltaDeg(_compassHeading, smoothed).abs() < 1.0 &&
          shortestHeadingDeltaDeg(_userHeading, _displayHeadingFromSensors(smoothed))
                  .abs() <
              1.5) {
        _compassHeading = smoothed;
        return;
      }

      final now = DateTime.now();
      if (_lastCompassUiAt != null &&
          now.difference(_lastCompassUiAt!) < const Duration(milliseconds: 40)) {
        return;
      }
      _lastCompassUiAt = now;
      setState(() {
        _compassHeading = smoothed;
        _userHeading = _displayHeadingFromSensors(smoothed);
      });
    });
  }

  double _displayHeadingFromSensors([double? compassOverride]) {
    return resolveDisplayHeadingDeg(
      compassDeg: compassOverride ?? _compassHeading,
      gpsCourseDeg: _gpsCourseDeg,
      speedMps: _lastSpeedMps,
      gpsCourseValid: _gpsCourseValid,
      gpsCourseMinSpeedMps: LiveLocationConfig.exploreMapGpsCourseMinSpeedMps,
    );
  }

  void _ingestGpsCourse(Position position) {
    final speed =
        position.speed.isFinite && position.speed >= 0 ? position.speed : 0.0;
    _lastSpeedMps = speed;

    final course = position.heading;
    final courseAcc = position.headingAccuracy;
    // Geolocator uses 0 when unavailable on some devices; require motion + finite.
    final looksValid = course.isFinite &&
        speed >= LiveLocationConfig.exploreMapGpsCourseMinSpeedMps &&
        (courseAcc <= 0 || !courseAcc.isFinite || courseAcc <= 45);
    _gpsCourseValid = looksValid;
    if (looksValid) {
      _gpsCourseDeg = normalizeHeadingDeg(course);
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final wasForeground = _appInForeground;
    _appInForeground = state == AppLifecycleState.resumed;
    if (!wasForeground && _appInForeground) {
      _fetchMapData();
      _checkNotifications();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _camThrottle?.cancel();
    _mapMoveAnimController?.dispose();
    _syncTimer?.cancel();
    _navigationAnimationController?.dispose();
    _compassSubscription?.cancel();
    _positionSubscription?.cancel();
    _searchController.dispose();
    _searchFocus.dispose();
    _mapController.dispose();
    super.dispose();
  }

  /// Only path to [MapController.move] — rejects NaN/infinite/out-of-range coords.
  void _safeMapMove(LatLng center, double zoom) {
    final point = MapGeo.sanitizeLatLng(center);
    final z = MapGeo.sanitizeZoom(zoom);
    if (point == null || z == null) return;
    _lastValidCenter = point;
    _lastValidZoom = z;
    try {
      _mapController.move(point, z);
    } catch (e) {
      debugPrint('[Map] safeMapMove failed: $e');
    }
  }

  void _fetchMapData() {
    if (_isSyncing) return;
    _isSyncing = true;
    _performMapSync();
  }

  Future<void> _performMapSync() async {
    // We collect everything we want to commit and call setState exactly
    // ONCE at the end. The previous version did 4–5 setStates per sync
    // which caused a perceptible jank pulse every 15s on the map.
    String nextDebug = _debugMessage;
    final List<_BackendShopMarker> shops = [];
    final List<_AddOnLayerMarker> layers = [];
    int nextFailCount = _failCount;
    bool dataChanged = false;

    try {
      final shopsUrl = BackendConfig.getApiUrl(path: '/maps/shops');
      final layersUrl = BackendConfig.getApiUrl(path: '/maps/layers');

      final token = await AuthService().getAuthToken();
      final headers = {
        ...BackendConfig.jsonApiHeaders,
        if (token != null) 'Authorization': 'Bearer $token',
      };

      debugPrint('[Map] 🔄 Syncing shops from $shopsUrl');

      // 1. Fetch Shops
      final shopResponse = await http.get(
        Uri.parse(shopsUrl),
        headers: headers,
      ).timeout(const Duration(seconds: 10));

      debugPrint('[Map] Shops response: ${shopResponse.statusCode}');

      if (shopResponse.statusCode != 200) {
        debugPrint('[Map] ❌ Shops fetch failed (${shopResponse.statusCode}): ${shopResponse.body}');
        nextDebug = '❌ HTTP ${shopResponse.statusCode}';
        nextFailCount++;
      } else {
        nextFailCount = 0;
      }

      // 2. Fetch Layers
      final layerResponse = await http.get(
        Uri.parse(layersUrl),
        headers: headers,
      ).timeout(const Duration(seconds: 10));

      debugPrint('[Map] Layers response: ${layerResponse.statusCode}');

      if (shopResponse.statusCode == 200) {
        final body = jsonDecode(shopResponse.body);
        final markers = (body['markers'] as List<dynamic>? ?? []);

        debugPrint('[Map] Received ${markers.length} raw markers from backend');

        for (final s in markers) {
          if (s['latitude'] == null || s['longitude'] == null) {
            debugPrint('[Map] ⚠️ Skipping shop with missing coordinates: ${s['shop_name']}');
            continue;
          }
          final double lat = (s['latitude'] as num).toDouble();
          final double lng = (s['longitude'] as num).toDouble();
          if (!MapGeo.isValidCoord(lat, lng)) {
            debugPrint('[Map] ⚠️ Skipping shop with invalid coordinates: ${s['shop_name']}');
            continue;
          }
          final rawShopPhotos = s['photo_urls'];
          final List<String> shopPhotoUrls = rawShopPhotos is List
              ? rawShopPhotos.map((e) => e.toString()).where((u) => u.isNotEmpty).toList()
              : s['shop_photo_url'] != null && s['shop_photo_url'].toString().isNotEmpty
                  ? [s['shop_photo_url'].toString()]
                  : [];
          final rawServices = s['service_names'];
          final List<String> serviceNames = rawServices is List
              ? rawServices.map((e) => e.toString()).where((n) => n.isNotEmpty).toList()
              : const [];
          final rawCatered = s['catered_vehicles'];
          final List<String> cateredVehicles = rawCatered is List && rawCatered.isNotEmpty
              ? rawCatered.map((e) => e.toString()).where((n) => n.isNotEmpty).toList()
              : const ['Sedan', 'SUV', 'Motorcycle', 'Van', 'Pickup'];
          final manualStatus = (s['manual_status']?.toString() ?? 'open').toLowerCase();
          final acceptingBookings = s['accepting_bookings'] == true ||
              (s['accepting_bookings'] == null && manualStatus != 'busy');
          final isOpen = s['is_open'] == true && manualStatus != 'closed';
          shops.add(_BackendShopMarker(
            shopName: s['shop_name'] ?? 'Carwash',
            shopAddress: s['shop_address'] ?? '',
            latitude: lat,
            longitude: lng,
            contactNumber: s['contact_number'] ?? '',
            ownerName: s['owner_name'] ?? 'Unknown',
            shopId: s['shop_id'] ?? '',
            queueCount: s['queue_count'] ?? 0,
            queueCapacity: s['queue_capacity'] ?? 0,
            washingBays: (s['washing_bays'] as num?)?.toInt() ?? 1,
            shopPhotoUrl: s['shop_photo_url'],
            photoUrls: shopPhotoUrls,
            avgRating: s['avg_rating'] ?? 'Good',
            isOpen: isOpen,
            acceptingBookings: acceptingBookings,
            createdAt: s['created_at'] != null ? DateTime.parse(s['created_at']) : DateTime.now(),
            isSaved: s['is_saved'] ?? false,
            serviceNames: serviceNames,
            cateredVehicles: cateredVehicles,
          ));
        }

        debugPrint('[Map] ✅ Processed ${shops.length} valid carwash markers');
        nextDebug = '✅ ${shops.length} shops loaded';
        dataChanged = true;
      }

      if (layerResponse.statusCode == 200) {
        final body = jsonDecode(layerResponse.body);
        final markers = (body['markers'] as List<dynamic>? ?? []);
        for (final item in markers) {
          if (item['latitude'] == null || item['longitude'] == null) continue;
          final double lat = (item['latitude'] as num).toDouble();
          final double lng = (item['longitude'] as num).toDouble();
          if (!MapGeo.isValidCoord(lat, lng)) continue;
          final rawUrls = item['photo_urls'];
          final List<String> photoUrls = rawUrls is List
              ? rawUrls.map((e) => e.toString()).where((u) => u.isNotEmpty).toList()
              : item['photo_url'] != null && item['photo_url'].toString().isNotEmpty
                  ? [item['photo_url'].toString()]
                  : [];
          layers.add(_AddOnLayerMarker(
            layerId: item['id']?.toString() ?? '',
            name: item['name']?.toString() ?? '',
            type: item['marker_type']?.toString() ?? '',
            address: item['address']?.toString() ?? '',
            latitude: lat,
            longitude: lng,
            operatingHours: item['operating_hours']?.toString() ?? '',
            notes: item['notes']?.toString() ?? '',
            photoUrls: photoUrls,
          ));
        }
        dataChanged = true;
      }

      if (!mounted) return;
      setState(() {
        _apiUrl = shopsUrl;
        _debugMessage = nextDebug;
        _failCount = nextFailCount;
        if (dataChanged) {
          _shopMarkers
            ..clear()
            ..addAll(shops);
          _layerMarkers
            ..clear()
            ..addAll(layers);
          // Source data changed — invalidate the memoized marker list.
          _rebuildVisibleMarkers();
        }
        if (shops.isNotEmpty) _showCarWash = true;
      });
      if (!_didInitialFitShops && shops.isNotEmpty && mounted) {
        _didInitialFitShops = true;
        final shopHits = _getFilteredLocations().where((h) => h.isShop).toList();
        if (shopHits.isNotEmpty) {
          _fitSearchHitsOnMap(shopHits);
        }
      }
    } catch (e) {
      _failCount++;
      debugPrint('[Map] ❌ Sync error: $e');
      if (mounted) {
        setState(() => _debugMessage = '❌ Error: ${e.toString().split('\n').first}');
      }
    } finally {
      _isSyncing = false;
    }
  }

  /// Re-derives `_visibleMarkers` from the source lists + the current
  /// filter / toggle state. Called only when something that affects
  /// marker membership changes — NOT on every camera pan.
  void _rebuildVisibleMarkers({List<_MapSearchHit>? explicitHits}) {
    final List<Marker> next = [];

    // While choosing a route or actively navigating, hide clutter
    // (other shops / restrooms / vendo) so the path stays readable.
    final declutterMap = _isNavigating || _showRoutePicker;
    if (declutterMap) {
      _BackendShopMarker? destinationShop;
      if (_navShopId != null && _navShopId!.isNotEmpty) {
        for (final m in _shopMarkers) {
          if (m.shopId == _navShopId) {
            destinationShop = m;
            break;
          }
        }
      }
      if (destinationShop != null) {
        // Keep original facility circle; pin tip = exact shop lat/lng.
        next.add(_buildShopMarker(destinationShop, navigationFocus: true));
        _visibleMarkers = next;
        return;
      }

      _AddOnLayerMarker? destinationLayer;
      if (_navLayerId != null && _navLayerId!.isNotEmpty) {
        for (final l in _layerMarkers) {
          if (l.layerId == _navLayerId) {
            destinationLayer = l;
            break;
          }
        }
      }
      // Fallback: match by exact destination coords if layer id missing.
      if (destinationLayer == null && _navDestination != null) {
        for (final l in _layerMarkers) {
          if ((l.latitude - _navDestination!.latitude).abs() < 1e-8 &&
              (l.longitude - _navDestination!.longitude).abs() < 1e-8) {
            destinationLayer = l;
            break;
          }
        }
      }
      if (destinationLayer != null) {
        next.add(_buildLayerMarker(destinationLayer, navigationFocus: true));
        _visibleMarkers = next;
        return;
      }

      if (_navDestination != null && MapGeo.isValidLatLng(_navDestination)) {
        // Last resort: still use facility-style circle, center-anchored.
        next.add(
          Marker(
            point: _navDestination!,
            width: _shopMarkerBaseW,
            height: _shopMarkerBaseH,
            alignment: _shopPinAlignment,
            child: FacilityCircleMarker(
              color: MapPinColors.carwash,
              icon: LucideIcons.car,
              circleSize: _shopCircleSize,
              boxWidth: _shopMarkerBaseW,
              boxHeight: _shopMarkerBaseH,
              label: _navDestinationName.isNotEmpty
                  ? _navDestinationName.toUpperCase()
                  : null,
              showLabel: _navDestinationName.isNotEmpty,
            ),
          ),
        );
      }
      _visibleMarkers = next;
      return;
    }

    final filteredHits = explicitHits ?? _getFilteredLocations();
    for (final hit in filteredHits) {
      if (hit.isShop) {
        if (!MapGeo.isValidCoord(hit.shop!.latitude, hit.shop!.longitude)) continue;
        next.add(_buildShopMarker(hit.shop!));
      } else if (hit.layer != null) {
        if (!MapGeo.isValidCoord(hit.layer!.latitude, hit.layer!.longitude)) continue;
        next.add(_buildLayerMarker(hit.layer!));
      }
    }

    _visibleMarkers = next;
  }


  List<LatLng> _densifyRoutePoints(List<LatLng> points, {double maxSegmentLength = 5.0}) {
    final valid = MapGeo.filterValidPoints(points);
    if (valid.length < 2) return valid;
    final Distance distance = const Distance();
    final List<LatLng> densified = [];

    for (int i = 0; i < valid.length - 1; i++) {
      densified.add(valid[i]);
      final double distMeters = distance.as(LengthUnit.Meter, valid[i], valid[i + 1]);
      if (distMeters > maxSegmentLength) {
        final int numPointsToAdd = (distMeters / maxSegmentLength).floor();
        for (int j = 1; j <= numPointsToAdd; j++) {
          final fraction = j / (numPointsToAdd + 1);
          final lat = valid[i].latitude + (valid[i + 1].latitude - valid[i].latitude) * fraction;
          final lng = valid[i].longitude + (valid[i + 1].longitude - valid[i].longitude) * fraction;
          final interpolated = MapGeo.sanitizeLatLng(LatLng(lat, lng));
          if (interpolated != null) densified.add(interpolated);
        }
      }
    }
    densified.add(valid.last);
    return MapGeo.filterValidPoints(densified);
  }

  void _mapToast(String title, {String body = ''}) {
    AppMessenger.showAlert(title: title, body: body);
  }

  Future<LatLng?> _ensureOriginForRoute() async {
    if (_currentLocation != null && MapGeo.isValidLatLng(_currentLocation)) {
      return _currentLocation;
    }
    await _startLocationTracking();
    if (_currentLocation != null && MapGeo.isValidLatLng(_currentLocation)) {
      return _currentLocation;
    }
    return null;
  }

  Future<void> _startNavigationFlow(
    LatLng destination, {
    String? shopId,
    String? layerId,
    String destinationName = 'Destination',
  }) async {
    if (!mounted) return;
    // Prefer exact stored facility coords over any rounded/copied LatLng.
    LatLng resolved = destination;
    if (shopId != null && shopId.isNotEmpty) {
      for (final m in _shopMarkers) {
        if (m.shopId == shopId && MapGeo.isValidCoord(m.latitude, m.longitude)) {
          resolved = LatLng(m.latitude, m.longitude);
          break;
        }
      }
    } else if (layerId != null && layerId.isNotEmpty) {
      for (final l in _layerMarkers) {
        if (l.layerId == layerId && MapGeo.isValidCoord(l.latitude, l.longitude)) {
          resolved = LatLng(l.latitude, l.longitude);
          break;
        }
      }
    }
    if (!MapGeo.isValidLatLng(resolved)) {
      _mapToast('Invalid destination');
      return;
    }

    final origin = await _ensureOriginForRoute();
    if (origin == null) {
      AppMessenger.showAlert(
        title: 'Location needed for directions',
        body: kIsWeb
            ? 'Allow browser location or open Google Maps.'
            : 'Enable location services, then try again.',
        actionLabel: kIsWeb ? 'Open Maps' : null,
        onAction: kIsWeb ? () => openExternalDirections(destination: resolved) : null,
      );
      return;
    }

    setState(() {
      _loadingRoutes = true;
      _showRoutePicker = false;
      _routeOptions = [];
      _activeRouteIndex = 0;
      _isNavigating = false;
      _routePoints = [];
      _navDestination = resolved;
      _navShopId = shopId;
      _navLayerId = layerId;
      _navDestinationName = destinationName;
    });

    final response = await _routeService.fetchDrivingRoutes(
      from: origin,
      to: resolved,
      alternatives: 3,
    );

    if (!mounted) return;

    if (response == null || response.routes.isEmpty) {
      setState(() => _loadingRoutes = false);
      await _suggestAvailableWhenNoRoute(
        origin: origin,
        destination: resolved,
        shopId: shopId,
        destinationName: destinationName,
      );
      return;
    }

    final recommended = response.recommendedIndex.clamp(0, response.routes.length - 1);

    // Only one road exists — plan it and skip empty alternative chips.
    if (response.routes.length == 1) {
      setState(() {
        _loadingRoutes = false;
        _routeOptions = response.routes;
        _recommendedRouteIndex = 0;
        _previewRouteIndex = 0;
        _showRoutePicker = false;
      });
      await _applySelectedRoute(response.routes.first);
      if (!mounted) return;
      _mapToast(
        'Fastest route planned',
        body:
            '${response.routes.first.durationLabel} • ${response.routes.first.distanceLabel}',
      );
      return;
    }

    // 2–3 different roads: picker opens with the fastest route pre-selected.

    setState(() {
      _loadingRoutes = false;
      _routeOptions = response.routes;
      _recommendedRouteIndex = recommended;
      _previewRouteIndex = recommended;
      _showRoutePicker = true;
      _rebuildVisibleMarkers();
    });
    if (_navShopId != null && _navShopId!.isNotEmpty) {
      await _navRouteService.saveRouteOptions(
        shopId: _navShopId!,
        recommendedIndex: recommended,
        routes: response.routes,
      );
    }
    _fitRouteOptions();
  }

  List<({_BackendShopMarker shop, double km})> _nearbyAvailableShops({
    required LatLng from,
    String? excludeShopId,
    int limit = 3,
  }) {
    final scored = <({_BackendShopMarker shop, double km})>[];
    for (final shop in _shopMarkers) {
      if (excludeShopId != null &&
          excludeShopId.isNotEmpty &&
          shop.shopId == excludeShopId) {
        continue;
      }
      if (!MapGeo.isValidCoord(shop.latitude, shop.longitude)) continue;
      final km = const Distance().as(
        LengthUnit.Kilometer,
        from,
        LatLng(shop.latitude, shop.longitude),
      );
      scored.add((shop: shop, km: km.toDouble()));
    }
    scored.sort((a, b) => a.km.compareTo(b.km));
    return scored.take(limit).toList();
  }

  Future<void> _suggestAvailableWhenNoRoute({
    required LatLng origin,
    required LatLng destination,
    String? shopId,
    required String destinationName,
  }) async {
    if (!mounted) return;
    final nearby = _nearbyAvailableShops(from: origin, excludeShopId: shopId);
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: const Color(0xFF0F172A),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (sheetContext) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.white24,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                const Text(
                  'NO MAPPED ROUTE',
                  style: TextStyle(
                    color: Color(0xFF5EEAD4),
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    letterSpacing: 1.3,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'No driving road on the map to $destinationName. Here is what is available instead.',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    height: 1.35,
                  ),
                ),
                const SizedBox(height: 14),
                ElevatedButton.icon(
                  onPressed: () {
                    Navigator.of(sheetContext).pop();
                    openExternalDirections(
                      origin: origin,
                      destination: destination,
                    );
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    elevation: 0,
                    minimumSize: const Size.fromHeight(44),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                    ),
                  ),
                  icon: const Icon(LucideIcons.map, size: 16),
                  label: const Text(
                    'OPEN GOOGLE MAPS',
                    style: TextStyle(fontWeight: FontWeight.w900, letterSpacing: 0.6),
                  ),
                ),
                if (nearby.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  const Text(
                    'NEARBY SHOPS YOU CAN TRY',
                    style: TextStyle(
                      color: Colors.white54,
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 1.1,
                    ),
                  ),
                  const SizedBox(height: 8),
                  for (final item in nearby)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      dense: true,
                      leading: const Icon(LucideIcons.droplets, color: Color(0xFF5EEAD4), size: 18),
                      title: Text(
                        item.shop.shopName,
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w800,
                          fontSize: 13,
                        ),
                      ),
                      subtitle: Text(
                        '${item.km.toStringAsFixed(1)} km away'
                        '${item.shop.isOpen ? '' : ' • closed'}',
                        style: const TextStyle(color: Colors.white54, fontSize: 11),
                      ),
                      trailing: const Icon(LucideIcons.navigation, color: Colors.white38, size: 16),
                      onTap: () {
                        Navigator.of(sheetContext).pop();
                        _startNavigationFlow(
                          LatLng(item.shop.latitude, item.shop.longitude),
                          shopId: item.shop.shopId,
                          destinationName: item.shop.shopName,
                        );
                      },
                    ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildRouteChip({
    required MapRouteResult route,
    required bool isRecommended,
    required bool isSelected,
    required VoidCallback onTap,
  }) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Container(
          width: 100,
          padding: const EdgeInsets.fromLTRB(8, 6, 8, 6),
          decoration: BoxDecoration(
            color: isSelected
                ? const Color(0xFF0D9488).withOpacity(0.32)
                : Colors.white.withOpacity(0.07),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: isSelected ? const Color(0xFF0D9488) : Colors.white12,
              width: isSelected ? 1.5 : 1,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (isRecommended)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                  decoration: BoxDecoration(
                    color: const Color(0xFF0D9488),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: const Text(
                    'FASTEST',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 7,
                      fontWeight: FontWeight.w900,
                      letterSpacing: 0.4,
                    ),
                  ),
                )
              else
                const Text(
                  'Other route',
                  style: TextStyle(
                    color: Colors.white54,
                    fontSize: 9,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              const SizedBox(height: 4),
              Text(
                route.durationLabel,
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w800,
                  fontSize: 12,
                  height: 1.1,
                ),
              ),
              Text(
                route.distanceLabel,
                style: const TextStyle(
                  color: Colors.white54,
                  fontSize: 9,
                  fontWeight: FontWeight.w600,
                  height: 1.2,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildRoutePickerOverlay() {
    final preview = (_previewRouteIndex ?? _recommendedRouteIndex)
        .clamp(0, _routeOptions.isEmpty ? 0 : _routeOptions.length - 1)
        .toInt();

    return Positioned(
      left: 0,
      right: 0,
      bottom: 0,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: Material(
            color: Colors.transparent,
            elevation: 16,
            borderRadius: BorderRadius.circular(16),
            child: Container(
              decoration: BoxDecoration(
                color: const Color(0xFF0F172A).withOpacity(0.96),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: Colors.white12),
                boxShadow: const [
                  BoxShadow(color: Colors.black45, blurRadius: 14, offset: Offset(0, -2)),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const SizedBox(height: 6),
                  Center(
                    child: Container(
                      width: 28,
                      height: 3,
                      decoration: BoxDecoration(
                        color: Colors.white24,
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(12, 6, 4, 0),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'ROUTE SUGGESTIONS',
                                style: TextStyle(
                                  color: Colors.tealAccent,
                                  fontSize: 9,
                                  fontWeight: FontWeight.w900,
                                  letterSpacing: 1.2,
                                ),
                              ),
                              const SizedBox(height: 1),
                              Text(
                                _routeOptions.length >= 3
                                    ? '3 routes to $_navDestinationName'
                                    : '${_routeOptions.length} route${_routeOptions.length == 1 ? '' : 's'} to $_navDestinationName',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          onPressed: _cancelRoutePicker,
                          visualDensity: VisualDensity.compact,
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                          icon: const Icon(LucideIcons.x, color: Colors.white38, size: 16),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 6),
                  SizedBox(
                    height: 72,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      itemCount: _routeOptions.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 6),
                      itemBuilder: (_, i) {
                        final route = _routeOptions[i];
                        return _buildRouteChip(
                          route: route,
                          isRecommended: i == _recommendedRouteIndex,
                          isSelected: i == preview,
                          onTap: () => setState(() => _previewRouteIndex = i),
                        );
                      },
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
                    child: SizedBox(
                      height: 36,
                      width: double.infinity,
                      child: ElevatedButton(
                        onPressed: _routeOptions.isEmpty
                            ? null
                            : () => _applySelectedRoute(_routeOptions[preview]),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: const Color(0xFF0D9488),
                          foregroundColor: Colors.white,
                          disabledBackgroundColor: const Color(0xFF334155),
                          elevation: 0,
                          padding: EdgeInsets.zero,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(10),
                          ),
                        ),
                        child: Text(
                          preview == _recommendedRouteIndex
                              ? 'USE FASTEST ROUTE'
                              : 'USE THIS ROUTE',
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            letterSpacing: 0.6,
                            fontSize: 11,
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  void _fitRouteOptions() {
    final allPoints = <LatLng>[];
    for (final route in _routeOptions) {
      allPoints.addAll(route.points);
    }
    if (_navDestination != null) allPoints.add(_navDestination!);
    if (_currentLocation != null) allPoints.add(_currentLocation!);
    final safe = MapGeo.filterValidPoints(allPoints);
    if (safe.length < 2) return;

    final bounds = LatLngBounds.fromPoints(safe);
    final center = MapGeo.sanitizeLatLng(LatLng(
      (bounds.north + bounds.south) / 2,
      (bounds.east + bounds.west) / 2,
    ));
    if (center == null) return;

    final latDiff = (bounds.north - bounds.south).abs();
    final lngDiff = (bounds.east - bounds.west).abs();
    final maxDiff = latDiff > lngDiff ? latDiff : lngDiff;
    double destZoom = 14.0;
    if (maxDiff > 0.5) {
      destZoom = 10.0;
    } else if (maxDiff > 0.1) {
      destZoom = 11.5;
    } else if (maxDiff > 0.05) {
      destZoom = 13.0;
    } else if (maxDiff > 0.02) {
      destZoom = 14.0;
    } else {
      destZoom = 15.0;
    }
    _animatedMapMove(center, destZoom);
  }

  Future<void> _applySelectedRoute(MapRouteResult route) async {
    if (!mounted) return;

    final activeIndex = _routeOptions.indexWhere((option) => identical(option, route) || option.index == route.index);

    setState(() {
      _routePoints = _densifyRoutePoints(route.points);
      _isNavigating = true;
      _showRoutePicker = false;
      _activeRouteIndex = activeIndex >= 0 ? activeIndex : 0;
      _distance = route.distanceLabel;
      _eta = route.durationLabel;
      _rebuildVisibleMarkers();
    });

    _startNavigationAnimation();
    _fitRoute();

    if (_navShopId != null && _navShopId!.isNotEmpty) {
      await _navRouteService.saveSelectedRoute(
        shopId: _navShopId!,
        routeIndex: route.index,
        points: route.points,
        distanceMeters: route.distanceMeters,
        durationSeconds: route.durationSeconds,
      );
    }
  }

  void _cancelRoutePicker() {
    if (!mounted) return;
    if (_navShopId != null && _navShopId!.isNotEmpty) {
      _navRouteService.clearSelectedRoute();
    }
    setState(() {
      _showRoutePicker = false;
      _routeOptions = [];
      _activeRouteIndex = 0;
      _previewRouteIndex = null;
      _navDestination = null;
      _navShopId = null;
      _navLayerId = null;
      _navDestinationName = '';
      _rebuildVisibleMarkers();
    });
  }

  Future<void> _stopNavigation() async {
    await _navRouteService.clearSelectedRoute();
    if (!mounted) return;
    setState(() {
      _isNavigating = false;
      _routePoints = [];
      _showRoutePicker = false;
      _routeOptions = [];
      _activeRouteIndex = 0;
      _previewRouteIndex = null;
      _navDestination = null;
      _navShopId = null;
      _navLayerId = null;
      _navDestinationName = '';
      _navigationAnimationController?.stop();
      _rebuildVisibleMarkers();
    });
  }

  Future<void> _fetchRoute(LatLng destination) async {
    await _startNavigationFlow(destination);
  }

  void _startNavigationAnimation() {
    _navigationAnimationController?.stop();
    _navigationAnimationController?.repeat();
  }

  /// Builds multiple "Glowing White Pulses" that stream along the route.
  List<Polyline> _buildFlowingDashes() {
    final route = _safeRoutePoints;
    if (route.length < 2 || _navigationAnimationController == null) return [];

    final progress = _navigationAnimationController!.value; // 0.0 → 1.0
    final total = route.length;
    
    // 1. THE OUTLINE (Black shadow for maximum contrast on bright maps)
    final ghostPath = Polyline(
      points: route,
      strokeWidth: 6,
      color: Colors.black.withOpacity(0.2),
      strokeCap: StrokeCap.round,
    );

    final List<Polyline> polylines = [ghostPath];
    const int numPulses = 3; // Fewer pulses for a cleaner look
    const double pulseLength = 0.05; // Shorter pulses
    const double gap = 1.0 / numPulses;

    for (int i = 0; i < numPulses; i++) {
      double start = ((i * gap) + progress) % 1.0;
      double end = (start + pulseLength).clamp(0.0, 1.0);
      
      if (start >= end) continue;

      // Smooth Vignette: Fade opacity near the ends of the route
      double opacity = 1.0;
      if (start < 0.1) opacity = start / 0.1;
      if (end > 0.9) opacity = (1.0 - end) / 0.1;
      opacity = opacity.clamp(0.0, 1.0);

      final int startIdx = (start * (total - 1)).floor();
      final int endIdx = (end * (total - 1)).ceil();
      if (startIdx >= endIdx) continue;

      final points = MapGeo.filterValidPoints(route.sublist(startIdx, endIdx + 1));
      if (points.length < 2) continue;

      // A. OUTER GLOW (Electric Blue with fade)
      polylines.add(Polyline(
        points: points,
        strokeWidth: 12,
        color: const Color(0xFF3B82F6).withOpacity(0.4 * opacity),
        strokeCap: StrokeCap.round,
      ));
      // B. INNER CORE (Pure White with fade)
      polylines.add(Polyline(
        points: points,
        strokeWidth: 4,
        color: Colors.white.withOpacity(0.9 * opacity),
        strokeCap: StrokeCap.round,
      ));
    }

    return polylines;
  }

  /// Compact dropdown that appears under the search field while the user
  /// is typing. Shows a preview of matches; tap "See all" or press Search
  /// to open the full results sheet.

  Widget _buildNearbyProximityBanner() {
    if (_currentLocation == null || _shopMarkers.isEmpty || _isNavigating) {
      return const SizedBox.shrink();
    }
    _BackendShopMarker? nearest;
    double minKm = 2.0;
    for (final shop in _shopMarkers) {
      if (!shop.acceptingBookings) continue;
      if (!MapGeo.isValidCoord(shop.latitude, shop.longitude)) continue;
      final km = const Distance().as(
        LengthUnit.Kilometer,
        _currentLocation!,
        LatLng(shop.latitude, shop.longitude),
      );
      if (km < minKm) {
        minKm = km;
        nearest = shop;
      }
    }
    if (nearest == null) return const SizedBox.shrink();

    final distStr = minKm < 1.0 ? '${(minKm * 1000).round()}m' : '${minKm.toStringAsFixed(1)}km';

    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: () => _showShopPreview(context, nearest!),
          borderRadius: BorderRadius.circular(16),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF0F766E), Color(0xFF0D9488)],
              ),
              borderRadius: BorderRadius.circular(16),
              boxShadow: [
                BoxShadow(color: const Color(0xFF0D9488).withValues(alpha: 0.35), blurRadius: 8, offset: const Offset(0, 3)),
              ],
            ),
            child: Row(
              children: [
                const Icon(LucideIcons.sparkles, size: 16, color: Colors.amber),
                const SizedBox(width: 8),
                Expanded(
                  child: RichText(
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    text: TextSpan(
                      style: const TextStyle(fontSize: 12, color: Colors.white),
                      children: [
                        const TextSpan(text: 'Nearby: ', style: TextStyle(fontWeight: FontWeight.w900, color: Color(0xFF99F6E4))),
                        TextSpan(text: '${nearest.shopName} ($distStr) — ', style: const TextStyle(fontWeight: FontWeight.bold)),
                        const TextSpan(text: 'Book Recommended Service', style: TextStyle(fontWeight: FontWeight.w600, decoration: TextDecoration.underline)),
                      ],
                    ),
                  ),
                ),
                const Icon(LucideIcons.chevronRight, size: 14, color: Colors.white70),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSearchSuggestions() {
    final results = _searchAllResults();
    const previewCount = 5;
    final preview = results.take(previewCount).toList(growable: false);
    final hasMore = results.length > previewCount;
    final query = _searchQuery.trim();

    return Container(
      margin: const EdgeInsets.only(top: 8),
      decoration: BoxDecoration(
        color: const Color(0xFF0F172A).withOpacity(0.97),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF0D9488).withOpacity(0.3), width: 1.2),
        boxShadow: const [
          BoxShadow(
            color: Color(0x55000000),
            blurRadius: 16,
            offset: Offset(0, 8),
          ),
        ],
      ),
      child: results.isEmpty
          ? Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 18),
              child: Row(
                children: [
                  const Icon(LucideIcons.searchX,
                      size: 18, color: Color(0xFF94A3B8)),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'No places matched "$query"',
                      style: WebTypography.roboto(
                        color: const Color(0xFFCBD5E1),
                        fontWeight: FontWeight.w600,
                        fontSize: 13,
                      ),
                    ),
                  ),
                ],
              ),
            )
          : Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (int i = 0; i < preview.length; i++)
                  _SearchSuggestionTile(
                    hit: preview[i],
                    isLast: i == preview.length - 1 && !hasMore,
                    currentLocation: _effectiveDistanceOrigin,
                    showDistance: _prefShowDistance,
                    query: query,
                    onTap: () => _focusOnSearchHit(preview[i]),
                  ),
                if (hasMore)
                  Material(
                    color: Colors.transparent,
                    child: InkWell(
                      onTap: _showAllSearchResults,
                      borderRadius: const BorderRadius.vertical(
                        bottom: Radius.circular(16),
                      ),
                      child: Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                        decoration: const BoxDecoration(
                          border: Border(
                            top: BorderSide(color: Color(0x22FFFFFF), width: 0.6),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(LucideIcons.list, size: 16, color: Color(0xFF2DD4BF)),
                            const SizedBox(width: 8),
                            Text(
                              'See all ${results.length} results',
                              style: WebTypography.roboto(
                                color: const Color(0xFF2DD4BF),
                                fontWeight: FontWeight.w700,
                                fontSize: 13,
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

  /// Circle markers — same colors/icons as admin filter chips (red car, blue droplet, amber coins).
  Marker _buildShopMarker(_BackendShopMarker m, {bool navigationFocus = false}) {
    final zoom = _currentZoom;
    final showQueueBadge =
        !navigationFocus && zoom >= 14.5 && m.queueCapacity > 0 && m.isOpen;
    final showLabel = navigationFocus || zoom < 16;
    // Carwash pins always use category red; open/closed is shown in the detail badge only.
    const pinColor = MapPinColors.carwash;

    // Keep original facility circle during navigation (never swap to a map-pin icon).
    // Dot-only at very far country zoom (< 8.5) when not navigating.
    if (!navigationFocus && zoom < 8.5) {
      return Marker(
        point: LatLng(m.latitude, m.longitude),
        width: _dotMarkerSize,
        height: _dotMarkerSize,
        alignment: _dotPinAlignment,
        child: RepaintBoundary(
          child: GestureDetector(
            onTap: () => _showShopPreview(context, m),
            child: FacilityCircleMarker.dot(color: pinColor),
          ),
        ),
      );
    }

    final distBadge = _prefShowDistance ? _formatDistanceBadge(m.latitude, m.longitude) : '';
    final String? badgeText = showQueueBadge
        ? (distBadge.isNotEmpty ? '$distBadge · Q:${m.queueCount}' : 'Q: ${m.queueCount}')
        : (!m.isOpen
            ? (distBadge.isNotEmpty ? '$distBadge · Closed' : 'Closed')
            : (distBadge.isNotEmpty ? distBadge : null));
    final Color badgeColor = !m.isOpen ? const Color(0xFFEF4444) : m.loadColor;

    return Marker(
      point: LatLng(m.latitude, m.longitude),
      width: _shopMarkerBaseW,
      height: _shopMarkerBaseH,
      alignment: _shopPinAlignment,
      child: RepaintBoundary(
        child: GestureDetector(
          onTap: () => _showShopPreview(context, m),
          child: FacilityCircleMarker(
            color: pinColor,
            icon: LucideIcons.car,
            circleSize: _shopCircleSize,
            boxWidth: _shopMarkerBaseW,
            boxHeight: _shopMarkerBaseH,
            label: showLabel ? m.shopName.toUpperCase() : null,
            showLabel: showLabel,
            badgeText: badgeText,
            badgeColor: badgeColor,
          ),
        ),
      ),
    );
  }

  Marker _buildLayerMarker(_AddOnLayerMarker l, {bool navigationFocus = false}) {
    final zoom = _currentZoom;
    final color = l.color;
    final showLabel = navigationFocus || zoom < 16;

    if (!navigationFocus && zoom < 11.5) {
      return Marker(
        point: LatLng(l.latitude, l.longitude),
        width: _dotMarkerSize,
        height: _dotMarkerSize,
        alignment: _dotPinAlignment,
        child: RepaintBoundary(
          child: GestureDetector(
            onTap: () => _showLayerPreview(context, l),
            child: FacilityCircleMarker.dot(color: color),
          ),
        ),
      );
    }

    return Marker(
      point: LatLng(l.latitude, l.longitude),
      width: _layerMarkerBaseW,
      height: _layerMarkerBaseH,
      alignment: _layerPinAlignment,
      child: RepaintBoundary(
        child: GestureDetector(
          onTap: () => _showLayerPreview(context, l),
          child: FacilityCircleMarker(
            color: color,
            icon: l.iconData,
            circleSize: _layerCircleSize,
            boxWidth: _layerMarkerBaseW,
            boxHeight: _layerMarkerBaseH,
            label: showLabel ? l.name : null,
            showLabel: showLabel,
          ),
        ),
      ),
    );
  }

  void _fitRoute() {
    final safeRoute = MapGeo.filterValidPoints(_routePoints);
    if (safeRoute.isEmpty) return;

    final bounds = LatLngBounds.fromPoints(safeRoute);

    final center = MapGeo.sanitizeLatLng(LatLng(
      (bounds.north + bounds.south) / 2,
      (bounds.east + bounds.west) / 2,
    ));
    if (center == null) return;

    final latDiff = (bounds.north - bounds.south).abs();
    final lngDiff = (bounds.east - bounds.west).abs();
    final maxDiff = latDiff > lngDiff ? latDiff : lngDiff;
    
    double destZoom = 14.0;
    if (maxDiff > 0.5) {
      destZoom = 10.0;
    } else if (maxDiff > 0.1) {
      destZoom = 11.5;
    } else if (maxDiff > 0.05) {
      destZoom = 13.0;
    } else if (maxDiff > 0.02) {
      destZoom = 14.0;
    } else if (maxDiff > 0.005) {
      destZoom = 15.0;
    } else {
      destZoom = 16.0;
    }

    // Use the smooth cinematic animation instead of snapping
    _animatedMapMove(center, destZoom);
  }

  List<LatLng> get _safeRoutePoints => MapGeo.filterValidPoints(_routePoints);

  /// Cinematic glide between two camera states. Used by the GPS FAB and the
  /// route-fit helper. Kept short (1.8s) and softly curved so it feels
  /// responsive instead of laggy — the previous 3s "fastLinearToSlowEaseIn"
  /// felt sluggish on the open path.
  void _animatedMapMove(LatLng destLocation, double destZoom) {
    final dest = MapGeo.sanitizeLatLng(destLocation);
    final z = MapGeo.sanitizeZoom(destZoom);
    if (dest == null || z == null) return;

    try {
      final start = MapGeo.sanitizeLatLng(_mapController.camera.center) ?? _lastValidCenter;
      final startZoom = MapGeo.sanitizeZoom(_mapController.camera.zoom) ?? _lastValidZoom;

      final latTween = Tween<double>(begin: start.latitude, end: dest.latitude);
      final lngTween = Tween<double>(begin: start.longitude, end: dest.longitude);
      final zoomTween = Tween<double>(begin: startZoom, end: z);

      const duration = Duration(milliseconds: 1800);
      final controller = AnimationController(duration: duration, vsync: this);
      final Animation<double> animation =
          CurvedAnimation(parent: controller, curve: Curves.easeInOutCubic);

      controller.addListener(() {
        _safeMapMove(
          LatLng(latTween.evaluate(animation), lngTween.evaluate(animation)),
          zoomTween.evaluate(animation),
        );
      });

      animation.addStatusListener((status) {
        if (status == AnimationStatus.completed ||
            status == AnimationStatus.dismissed) {
          controller.dispose();
        }
      });

      controller.forward();
    } catch (e) {
      debugPrint('Could not animate map: $e');
      _safeMapMove(dest, z);
    }
  }

  /// Instant, animation-free recenter. Used on the **first** GPS fix and on
  /// app open from a saved location — animating those paths is what made
  /// the map feel laggy when it first appeared.
  void _snapToLocation(LatLng dest, double zoom) {
    if (!mounted) return;
    _safeMapMove(dest, zoom);
  }

  /// Map-event handler. Updates `_currentZoom` / `_currentRotation`
  /// immediately (cheap field writes — these are read by the build code
  /// for the compass button and marker scaling) but defers any `setState`
  /// to a throttled timer. The previous version called `setState` via a
  /// microtask on every map event, which forced the whole 400+ line
  /// `build()` to re-run dozens of times per second while panning.
  void _handleMapEvent(MapEvent event) {
    if (event is! MapEventMove &&
        event is! MapEventScrollWheelZoom &&
        event is! MapEventRotate &&
        event is! MapEventDoubleTapZoom &&
        event is! MapEventFlingAnimation) {
      return;
    }

    final cam = _mapController.camera;
    final center = MapGeo.sanitizeLatLng(cam.center);
    final newZoom = MapGeo.sanitizeZoom(cam.zoom);
    if (center == null || newZoom == null) {
      // Bad camera math during aggressive pinch-zoom — don't rebuild layers.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        _safeMapMove(_lastValidCenter, _lastValidZoom);
      });
      return;
    }
    _lastValidCenter = center;
    _lastValidZoom = newZoom;

    final newRotation = cam.rotation;
    final prevZoom = _currentZoom;
    final prevRotation = _currentRotation;

    final zoomChanged = (newZoom - prevZoom).abs() > 0.05;
    final rotChanged = (newRotation - prevRotation).abs() > 1.0;
    if (!zoomChanged && !rotChanged) return;

    _currentZoom = newZoom;
    _currentRotation = newRotation;

    if (zoomChanged && _markerZoomBucket(prevZoom) != _markerZoomBucket(newZoom)) {
      _rebuildVisibleMarkers();
    } else if (zoomChanged && (prevZoom < 16) != (newZoom < 16)) {
      _rebuildVisibleMarkers();
    }

    // Coalesce setStates: one update at most every ~120ms while the user
    // is interacting. The compass button needs setState to show/hide and
    // the markers may have rebuilt above.
    _camThrottle?.cancel();
    _camThrottle = Timer(const Duration(milliseconds: 120), () {
      if (!mounted) return;
      setState(() {});
    });
  }

  int _markerZoomBucket(double zoom) {
    if (zoom < 8.5) return 0;
    if (zoom < 11.5) return 1;
    if (zoom < 14.5) return 2;
    return 3;
  }

  static const double _shopMarkerBaseW = 140;
  static const double _shopMarkerBaseH = 100;
  static const double _shopCircleSize = 42;
  static const double _shopCircleCenterX = _shopMarkerBaseW / 2;
  static const double _shopCircleCenterY = _shopCircleSize / 2;

  static const double _layerMarkerBaseW = 130;
  static const double _layerMarkerBaseH = 90;
  static const double _layerCircleSize = 46;
  static const double _layerCircleCenterX = _layerMarkerBaseW / 2;
  static const double _layerCircleCenterY = _layerCircleSize / 2;

  static const double _dotMarkerSize = 12;

  static final Alignment _shopPinAlignment = Marker.computePixelAlignment(
    width: _shopMarkerBaseW,
    height: _shopMarkerBaseH,
    left: _shopCircleCenterX,
    top: _shopCircleCenterY,
  );

  static final Alignment _layerPinAlignment = Marker.computePixelAlignment(
    width: _layerMarkerBaseW,
    height: _layerMarkerBaseH,
    left: _layerCircleCenterX,
    top: _layerCircleCenterY,
  );

  static final Alignment _dotPinAlignment = Marker.computePixelAlignment(
    width: _dotMarkerSize,
    height: _dotMarkerSize,
    left: _dotMarkerSize / 2,
    top: _dotMarkerSize / 2,
  );

  static const double _userMarkerSize = 56;
  static const double _userDotCenter = _userMarkerSize / 2;

  static final Alignment _userPinAlignment = Marker.computePixelAlignment(
    width: _userMarkerSize,
    height: _userMarkerSize,
    left: _userDotCenter,
    top: _userDotCenter,
  );

  LocationSettings _exploreLocationSettings() {
    const filter = LiveLocationConfig.exploreMapDistanceFilter;
    if (kIsWeb) {
      return WebSettings(
        accuracy: LocationAccuracy.high,
        distanceFilter: filter,
      );
    }
    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return AndroidSettings(
          accuracy: LocationAccuracy.bestForNavigation,
          distanceFilter: filter,
          intervalDuration: const Duration(milliseconds: 1500),
        );
      case TargetPlatform.iOS:
      case TargetPlatform.macOS:
        return AppleSettings(
          accuracy: LocationAccuracy.bestForNavigation,
          distanceFilter: filter,
        );
      default:
        return LocationSettings(
          accuracy: LocationAccuracy.bestForNavigation,
          distanceFilter: filter,
        );
    }
  }

  double _positionAccuracyMeters(Position position) {
    final acc = position.accuracy;
    if (!acc.isFinite || acc < 0) return double.infinity;
    return acc;
  }

  bool _isPositionFresh(Position position) {
    final ts = position.timestamp;
    return DateTime.now().difference(ts) <= LiveLocationConfig.exploreMapFixMaxAge;
  }

  bool _shouldAcceptPosition(Position position) {
    if (!_isPositionFresh(position)) return false;

    final accuracyM = _positionAccuracyMeters(position);
    final started = _locationTrackingStartedAt ?? DateTime.now();
    final waitedLongEnough =
        DateTime.now().difference(started) >= LiveLocationConfig.exploreMapAcceptAnyFixAfter;
    final isGood = accuracyM <= LiveLocationConfig.exploreMapMaxAccuracyMeters;

    if (isGood) {
      // Prefer improving or near-best fixes; reject large accuracy regressions.
      if (_bestFixAccuracyM == null || accuracyM <= _bestFixAccuracyM! + 8) {
        return true;
      }
      return false;
    }

    if (_currentLocation == null && waitedLongEnough) return true;
    if (_bestFixAccuracyM != null && accuracyM < _bestFixAccuracyM!) return true;
    return false;
  }

  /// Standing-still gate: ignore moves still inside the GPS accuracy circle.
  bool _isStationaryJitter(LatLng candidate, double accuracyM) {
    final current = _currentLocation;
    if (current == null) return false;
    final moved = LiveLocationFilter.distanceMeters(
      lat1: current.latitude,
      lng1: current.longitude,
      lat2: candidate.latitude,
      lng2: candidate.longitude,
    );
    return LiveLocationFilter.isJitterMove(
      distanceMovedM: moved,
      newAccuracyM: accuracyM,
      previousAccuracyM: _displayedFixAccuracyM,
      minMoveMeters: LiveLocationConfig.exploreMapMinMoveMeters,
    );
  }

  void _maybeShowApproximateLocationToast(double accuracyM) {
    if (_shownApproximateLocationToast) return;
    if (accuracyM <= LiveLocationConfig.exploreMapMaxAccuracyMeters) return;
    _shownApproximateLocationToast = true;
    _mapToast(
      'Location approximate',
      body: 'Move outdoors or tap locate for a fresher GPS fix.',
    );
  }

  /// Returns true when the dot was updated.
  Future<bool> _tryApplyPosition(Position position, {bool snapIfFirst = false, bool snap = false}) async {
    _ingestGpsCourse(position);
    // Refresh facing cone from GPS course while moving (compass stream may be quiet).
    if (_gpsCourseValid && mounted) {
      final next = _displayHeadingFromSensors();
      if (shortestHeadingDeltaDeg(_userHeading, next).abs() >= 2.0) {
        setState(() => _userHeading = next);
      }
    }

    if (!_shouldAcceptPosition(position)) return false;

    final rawFix = MapGeo.sanitizeLatLng(LatLng(position.latitude, position.longitude));
    if (rawFix == null) return false;

    final accuracyM = _positionAccuracyMeters(position);

    // Keep the blue dot glued while standing still (GPS wander inside accuracy).
    if (!snap && !snapIfFirst && _isStationaryJitter(rawFix, accuracyM)) {
      // Still allow a better accuracy to refresh the noise radius without moving.
      if (_displayedFixAccuracyM == null || accuracyM < _displayedFixAccuracyM!) {
        _displayedFixAccuracyM = accuracyM;
        _bestFixAccuracyM = _bestFixAccuracyM == null
            ? accuracyM
            : math.min(_bestFixAccuracyM!, accuracyM);
      }
      return false;
    }

    _bestFixAccuracyM = _bestFixAccuracyM == null
        ? accuracyM
        : math.min(_bestFixAccuracyM!, accuracyM);

    LatLng fix = rawFix;
    final prev = _currentLocation;
    if (prev != null && !snap) {
      final alpha = LiveLocationConfig.exploreMapSmoothingAlpha;
      final smoothed = MapGeo.sanitizeLatLng(LatLng(
        LiveLocationFilter.smoothCoord(prev.latitude, rawFix.latitude, alpha),
        LiveLocationFilter.smoothCoord(prev.longitude, rawFix.longitude, alpha),
      ));
      if (smoothed != null) fix = smoothed;
    }

    _displayedFixAccuracyM = accuracyM;
    await _applyLocationFix(fix, snapIfFirst: snapIfFirst, snap: snap);
    _maybeShowApproximateLocationToast(accuracyM);
    _syncLocationToBackend(fix.latitude, fix.longitude);
    return true;
  }

  /// Locate FAB: always accept a valid coordinate fix (skip accuracy / jitter gates).
  Future<void> _forceApplyLocationFromPosition(Position position) async {
    final fix = MapGeo.sanitizeLatLng(LatLng(position.latitude, position.longitude));
    if (fix == null || !mounted) return;

    _ingestGpsCourse(position);
    final accuracyM = _positionAccuracyMeters(position);
    if (accuracyM.isFinite && accuracyM >= 0) {
      _bestFixAccuracyM = _bestFixAccuracyM == null
          ? accuracyM
          : math.min(_bestFixAccuracyM!, accuracyM);
      _displayedFixAccuracyM = accuracyM;
    }

    setState(() {
      _currentLocation = fix;
      _userHeading = _displayHeadingFromSensors();
      _rebuildVisibleMarkers();
    });
    await _persistLastLocation(fix);
    _syncLocationToBackend(fix.latitude, fix.longitude, force: true);
  }

  Future<void> _applyLocationFix(
    LatLng fix, {
    bool snapIfFirst = false,
    bool snap = false,
  }) async {
    if (!mounted) return;
    setState(() {
      _currentLocation = fix;
      _rebuildVisibleMarkers();
    });
    await _persistLastLocation(fix);
    // Camera only on first good fix or explicit locate — never chase GPS noise.
    if (snap) {
      _snapToLocation(fix, 15.5);
    } else if (snapIfFirst && !_didInitialSnap) {
      _didInitialSnap = true;
      final shopHits = _getFilteredLocations().where((h) => h.isShop).toList();
      if (shopHits.isNotEmpty) {
        _fitSearchHitsOnMap(shopHits);
      } else {
        _snapToLocation(fix, 12.5);
      }
    }
  }

  Future<void> _startLocationTracking() async {
    LocationPermission permission;

    if (!kIsWeb) {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        _mapToast(
          'Location is off',
          body: 'Turn on location services to see the blue dot on the map.',
        );
        return;
      }
    }

    permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        _mapToast(
          'Location permission needed',
          body: kIsWeb
              ? 'Click the 🔒 lock icon in your browser address bar and allow location.'
              : 'Allow location access to show your position on the map.',
        );
        return;
      }
    }

    if (permission == LocationPermission.deniedForever) {
      _mapToast(
        'Location blocked',
        body: kIsWeb
            ? 'Location is blocked. Click the 🔒 lock icon in your address bar to allow it.'
            : 'Enable location for WashQueue in your device settings.',
      );
      return;
    }

    // Best-accuracy GPS for the explore blue dot (see LiveLocationConfig).
    final settings = _exploreLocationSettings();
    _locationTrackingStartedAt = DateTime.now();
    _bestFixAccuracyM = null;
    _displayedFixAccuracyM = null;

    _positionSubscription?.cancel();
    _positionSubscription =
        Geolocator.getPositionStream(locationSettings: settings)
            .listen((Position position) {
      if (!mounted) return;
      _tryApplyPosition(position);
    }, onError: (Object e) {
      debugPrint('[Map] position stream error: $e');
    });

    try {
      final initialPosition = await Geolocator.getCurrentPosition(
        locationSettings: settings,
      ).timeout(LiveLocationConfig.exploreMapInitialFixTimeout);
      if (!mounted) return;
      await _tryApplyPosition(initialPosition, snapIfFirst: true);
    } catch (e) {
      debugPrint('Error getting initial location: $e');
      try {
        final last = await Geolocator.getLastKnownPosition();
        if (!mounted || last == null) return;
        final acc = _positionAccuracyMeters(last);
        if (acc > LiveLocationConfig.exploreMapFallbackMaxAccuracyMeters) return;
        if (!_isPositionFresh(last)) return;
        await _tryApplyPosition(last, snapIfFirst: true);
      } catch (e2) {
        debugPrint('Error getting last known location: $e2');
      }
    }
  }

  Future<void> _persistLastLocation(LatLng loc) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setDouble(_kLastLatPref, loc.latitude);
      await prefs.setDouble(_kLastLngPref, loc.longitude);
    } catch (_) {
      // Persistence is best-effort.
    }
  }

  Future<void> _getCurrentLocation() async {
    if (_isLocating) return;

    // Immediate response: snap/animate instantly to current position if known
    if (_currentLocation != null && mounted) {
      _animatedMapMove(_currentLocation!, 15.5);
    }

    setState(() => _isLocating = true);

    try {
      if (_positionSubscription == null) {
        await _startLocationTracking();
      }

      LatLng? moveTarget;
      final fixTimeout = kIsWeb
          ? const Duration(seconds: 4)
          : LiveLocationConfig.exploreMapInitialFixTimeout;

      try {
        final position = await Geolocator.getCurrentPosition(
          locationSettings: _exploreLocationSettings(),
        ).timeout(fixTimeout);
        if (!mounted) return;
        final fix = MapGeo.sanitizeLatLng(LatLng(position.latitude, position.longitude));
        if (fix != null) {
          moveTarget = fix;
          await _forceApplyLocationFromPosition(position);
        }
      } catch (e) {
        debugPrint('[Map] locate FAB fresh fix failed: $e');
        if (kIsWeb) {
          try {
            final fallbackPos = await Geolocator.getCurrentPosition(
              locationSettings: WebSettings(accuracy: LocationAccuracy.low),
            ).timeout(const Duration(seconds: 3));
            if (mounted) {
              final fix = MapGeo.sanitizeLatLng(LatLng(fallbackPos.latitude, fallbackPos.longitude));
              if (fix != null) {
                moveTarget = fix;
                await _forceApplyLocationFromPosition(fallbackPos);
              }
            }
          } catch (eWeb) {
            debugPrint('[Map] locate FAB web low-accuracy fallback failed: $eWeb');
          }
        }
        if (moveTarget == null) {
          try {
            final last = await Geolocator.getLastKnownPosition();
            if (last != null && mounted) {
              final fix = MapGeo.sanitizeLatLng(LatLng(last.latitude, last.longitude));
              if (fix != null) {
                moveTarget = fix;
                await _forceApplyLocationFromPosition(last);
              }
            }
          } catch (e2) {
            debugPrint('[Map] locate FAB last-known fallback failed: $e2');
          }
        }
      }

      moveTarget ??= _currentLocation;

      if (moveTarget != null && mounted) {
        _animatedMapMove(moveTarget, 15.5);
      } else if (mounted) {
        _mapToast(
          'Location unavailable',
          body: kIsWeb
              ? 'Please allow location in your browser (tap 🔒 in address bar).'
              : 'Allow location access or wait a moment for GPS, then try again.',
        );
      }
    } catch (err) {
      debugPrint('[Map] _getCurrentLocation error: $err');
      if (mounted) {
        _mapToast('Location error', body: 'Could not acquire location: $err');
      }
    } finally {
      if (mounted) {
        setState(() => _isLocating = false);
      }
    }
  }

  Future<void> _syncLocationToBackend(double lat, double lng, {bool force = false}) async {
    if (!LocationBroadcastService().hasCustomerConsent) {
      return;
    }
    final next = LatLng(lat, lng);
    if (!force && _lastSyncedLocation != null) {
      final moved = LiveLocationFilter.distanceMeters(
        lat1: _lastSyncedLocation!.latitude,
        lng1: _lastSyncedLocation!.longitude,
        lat2: lat,
        lng2: lng,
      );
      if (moved < LiveLocationConfig.exploreMapBackendSyncMinMeters) {
        return;
      }
    }
    _lastSyncedLocation = next;
    final authService = AuthService();
    await authService.updateLocation(lat, lng);
  }


  bool _showCarWash = true;
  bool _showPeeStations = true;
  bool _showPisonet = true;
  String _activeFilter = 'All';

  // One-time / saved checklist filter preferences
  CarWashFilterPreferences _activeFilterPrefs = const CarWashFilterPreferences();
  bool _prefUseCurrentLocation = true;
  bool _prefLimit5Nearest = false;
  bool _prefSortNearestToFarthest = false;
  bool _prefShowDistance = true;
  bool _prefDisplayOnMap = true;
  bool _prefShowOnlyOpen = false;

  // Top 5 Matched Car Washes Filter state
  bool _isTop5FilterActive = false;
  Set<String>? _top5FilteredShopIds;

  LatLng? get _effectiveDistanceOrigin => _currentLocation ?? _lastSyncedLocation;

  String _formatDistanceBadge(double lat, double lng) {
    final origin = _effectiveDistanceOrigin;
    if (origin == null) return '';
    final meters = const Distance().as(LengthUnit.Meter, origin, LatLng(lat, lng));
    if (meters < 1000) {
      return '${meters.round()}m';
    }
    return '${(meters / 1000).toStringAsFixed(1)}km';
  }

  Future<void> _loadChecklistPreferences() async {
    try {
      final prefs = await CarWashFilterPreferences.load();
      if (!mounted) return;
      setState(() {
        _activeFilterPrefs = prefs;
        _prefUseCurrentLocation = prefs.useCurrentLocation;
        _prefLimit5Nearest = prefs.limit5Nearest;
        _prefSortNearestToFarthest = prefs.sortNearestToFarthest;
        _prefShowDistance = prefs.showDistance;
        _prefDisplayOnMap = prefs.displayOnMap;
        _prefShowOnlyOpen = prefs.showOnlyOpen;
      });
      _rebuildVisibleMarkers();
    } catch (e) {
      debugPrint('[Map] Error loading filter preferences: $e');
    }
  }

  Future<void> _checkAndShowInitialFilterChecklist() async {
    try {
      // First-time app launch checklist check
      final shouldShow = await FirstLaunchChecklistDialog.shouldShowChecklist();
      if (shouldShow && mounted) {
        // Wait briefly for initial map markers to arrive so shops are immediately ready
        int waits = 0;
        while (_shopMarkers.isEmpty && waits < 15 && mounted) {
          await Future.delayed(const Duration(milliseconds: 200));
          waits++;
        }
        if (mounted) {
          await _openNearestMatcherDialog();
        }
      }
      await CarWashFilterPreferences.markSeen();
    } catch (e) {
      debugPrint('[Map] Initial checklist filter error: $e');
    }
  }

  Future<void> _openNearestMatcherDialog() async {
    if (!mounted) return;
    final matcherShops = _shopMarkers.map((s) => MatcherShopItem(
      shopId: s.shopId,
      shopName: s.shopName,
      shopAddress: s.shopAddress,
      latitude: s.latitude,
      longitude: s.longitude,
      queueCount: s.queueCount,
      queueCapacity: s.queueCapacity,
      washingBays: s.washingBays,
      avgRating: s.avgRating,
      isOpen: s.isOpen,
      acceptingBookings: s.acceptingBookings,
      serviceNames: s.serviceNames,
      cateredVehicles: s.cateredVehicles,
      shopPhotoUrl: s.shopPhotoUrl,
    )).toList();

    await showDialog(
      context: context,
      barrierDismissible: true,
      builder: (ctx) => FirstLaunchChecklistDialog(
        shops: matcherShops,
        currentLocation: _currentLocation,
        currentLocationGranted: _currentLocation != null,
        onShopSelected: (matched) {
          final target = _shopMarkers.firstWhere(
            (s) => s.shopId == matched.shopId,
            orElse: () => _BackendShopMarker(
              shopName: matched.shopName,
              shopAddress: matched.shopAddress,
              latitude: matched.latitude,
              longitude: matched.longitude,
              contactNumber: '',
              ownerName: '',
              shopId: matched.shopId,
              queueCount: matched.queueCount,
              queueCapacity: matched.queueCapacity,
              washingBays: matched.washingBays,
              shopPhotoUrl: matched.shopPhotoUrl,
              photoUrls: matched.shopPhotoUrl != null ? [matched.shopPhotoUrl!] : const [],
              avgRating: matched.avgRating,
              isOpen: matched.isOpen,
              acceptingBookings: matched.acceptingBookings,
              createdAt: DateTime.now(),
              serviceNames: matched.serviceNames,
              cateredVehicles: matched.cateredVehicles,
            ),
          );
          _safeMapMove(LatLng(target.latitude, target.longitude), 16.5);
          _showShopPreview(context, target);
        },
        onLocationRequested: () => _getCurrentLocation(),
        isFilterActive: _isTop5FilterActive,
        onShowTop5OnMap: (matchedShops) {
          _applyTop5ChecklistFilter(matchedShops);
        },
        onTurnOffFilter: () {
          _clearAllFilters();
        },
        onExploreTap: () {},
      ),
    );
  }

  void _applyTop5ChecklistFilter(List<MatcherShopItem> matchedShops) {
    if (matchedShops.isEmpty) return;
    setState(() {
      _isTop5FilterActive = true;
      _top5FilteredShopIds = matchedShops.map((s) => s.shopId).toSet();
      _activeFilterPrefs = const CarWashFilterPreferences();
      _prefShowOnlyOpen = false;
      _showCarWash = true;
      _showPeeStations = false;
      _showPisonet = false;
      _activeFilter = 'All';
    });

    _rebuildVisibleMarkers();

    final filteredShops = _getFilteredLocations().where((h) => h.isShop).toList();
    if (filteredShops.isNotEmpty) {
      _fitSearchHitsOnMap(filteredShops);
    }
  }

  Future<void> _openFilterChecklistPreferences() async {
    final current = await CarWashFilterPreferences.load();
    if (!mounted) return;
    final updated = await showDialog<CarWashFilterPreferences?>(
      context: context,
      barrierDismissible: true,
      builder: (ctx) => ChecklistFilterDialog(
        initialPreferences: current,
        isFirstTime: false,
      ),
    );
    if (updated != null && mounted) {
      _applyChecklistPreferences(updated);
    }
  }

  Future<void> _clearAllFilters() async {
    setState(() {
      _activeFilter = 'All';
      _prefShowOnlyOpen = false;
      _isTop5FilterActive = false;
      _top5FilteredShopIds = null;
      _showCarWash = true;
      _showPeeStations = true;
      _showPisonet = true;
      _activeFilterPrefs = const CarWashFilterPreferences();
    });
    await const CarWashFilterPreferences().save();
    _rebuildVisibleMarkers();
    final filteredShops = _getFilteredLocations().where((h) => h.isShop).toList();
    if (filteredShops.isNotEmpty) {
      _fitSearchHitsOnMap(filteredShops);
    }
  }

  void _applyChecklistPreferences(CarWashFilterPreferences prefs) {
    setState(() {
      _activeFilterPrefs = prefs;
      _isTop5FilterActive = false;
      _top5FilteredShopIds = null;
      _prefUseCurrentLocation = prefs.useCurrentLocation;
      _prefLimit5Nearest = prefs.limit5Nearest;
      _prefSortNearestToFarthest = prefs.sortNearestToFarthest || prefs.sortBy == 'nearest';
      _prefShowDistance = prefs.showDistance;
      _prefDisplayOnMap = true;
      _prefShowOnlyOpen = prefs.showOnlyOpen;
      _showCarWash = true;

      // Keep `_activeFilter` aligned without overriding multi-select vehicle or combined filters.
      final hasVehicles = !prefs.vehicleTypes.contains('All') && prefs.vehicleTypes.isNotEmpty;
      final hasService = prefs.serviceType != 'All' && prefs.serviceType.isNotEmpty;
      if (hasVehicles && prefs.vehicleTypes.length == 1 && !hasService) {
        final firstV = prefs.vehicleTypes.first;
        _activeFilter = firstV == 'SUV' ? 'SUV Services' : firstV;
      } else if (!hasVehicles && !hasService && prefs.showOnlyOpen) {
        _activeFilter = 'Open now';
      } else {
        _activeFilter = 'All';
      }
    });

    if (prefs.useCurrentLocation && _positionSubscription == null) {
      unawaited(_startLocationTracking());
    }

    _rebuildVisibleMarkers();

    final filteredShops = _getFilteredLocations().where((h) => h.isShop).toList();
    if (filteredShops.isNotEmpty) {
      _fitSearchHitsOnMap(filteredShops);
    }
  }

  static const List<String> _staticMapFilters = [
    'All',
    'Car Wash',
    'SUV Services',
    'Sedan',
    'Pickup',
    'Van',
    'Motorcycle',
    'Hatchback',
    'Peso Vendo',
    'Comfort Room',
    'Open now',
    'New',
    'Saved',
  ];

  List<String> get _serviceFilterChips {
    final names = uniqueLabelsCaseInsensitive(
      _shopMarkers.expand((shop) => shop.serviceNames),
    );
    names.sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
    return names.take(8).toList(growable: false);
  }

  void _setActiveFilter(String filter) {
    final next = (_activeFilter == filter && filter != 'All') ? 'All' : filter;
    setState(() {
      _activeFilter = next;
      if (next == 'All' || next == 'Car Wash') {
        _showCarWash = true;
        _prefDisplayOnMap = true;
      }
    });
    _rebuildVisibleMarkers();
    final matching = _getFilteredLocations();
    if (matching.isNotEmpty) {
      final shopsOnly = matching.where((h) => h.isShop).toList();
      _fitSearchHitsOnMap(shopsOnly.isNotEmpty ? shopsOnly : matching);
    }
  }

  Widget _buildMapFilterChip(String label) {
    final selected = _activeFilter == label;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: FilterChip(
        label: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: selected ? Colors.white : const Color(0xFF475569),
          ),
        ),
        selected: selected,
        onSelected: (_) => _setActiveFilter(label),
        selectedColor: const Color(0xFF0D9488),
        backgroundColor: Colors.white,
        showCheckmark: false,
        side: BorderSide(
          color: selected ? const Color(0xFF0D9488) : const Color(0xFFE2E8F0),
        ),
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 0),
      ),
    );
  }

  /// Single Source of Truth for filtered places (consumed by map markers,
  /// suggestions dropdown, and full search results bottom sheet).
  List<_MapSearchHit> _getFilteredLocations() {
    final raw = _searchQuery.trim().toLowerCase();
    final hits = <_MapSearchHit>[];

    // When actively searching, if activeFilter is 'All', search across all
    // amenities (Car Wash, Pee Stations, Peso Vendo) so list and map markers stay 100% in sync!
    final isSearching = raw.isNotEmpty;
    final allowCarWash = isSearching
        ? (_activeFilter == 'All' || _activeFilter == 'Car Wash')
        : _showCarWash;
    final allowPee = isSearching
        ? (_activeFilter == 'All' ||
            _activeFilter == 'Comfort Room' ||
            _activeFilter == 'Pee Station' ||
            _activeFilter == 'Pee Stations')
        : _showPeeStations;
    final allowVendo = isSearching
        ? (_activeFilter == 'All' ||
            _activeFilter == 'Peso Vendo' ||
            _activeFilter == 'Pisonet')
        : _showPisonet;

    // 1. Process Shops (Car Wash)
    if (allowCarWash) {
      for (final m in _shopMarkers) {
        if (!MapGeo.isValidCoord(m.latitude, m.longitude)) continue;

        // If Top 5 checklist filter is active, only show the matched shops
        if (_isTop5FilterActive && _top5FilteredShopIds != null) {
          if (!_top5FilteredShopIds!.contains(m.shopId)) continue;
        }

        // Saved checklist filter: Show only currently open car washes
        if ((_prefShowOnlyOpen || _activeFilterPrefs.showOnlyOpen) && !m.isOpen) continue;

        // Vehicle Type Filter (supports multi-select)
        if (!_activeFilterPrefs.vehicleTypes.contains('All') && _activeFilterPrefs.vehicleTypes.isNotEmpty) {
          final matchesVeh = _activeFilterPrefs.vehicleTypes.any((v) {
            final vLower = v.toLowerCase();
            return m.cateredVehicles.any((cv) => cv.toLowerCase().contains(vLower)) ||
                   m.serviceNames.any((sn) => sn.toLowerCase().contains(vLower));
          });
          if (!matchesVeh) continue;
        }

        // Service Type Filter (matches exact, spaceless, and common synonyms)
        if (_activeFilterPrefs.serviceType != 'All' && _activeFilterPrefs.serviceType.isNotEmpty) {
          final sLower = _activeFilterPrefs.serviceType.toLowerCase().trim();
          final sCompact = sLower.replaceAll(' ', '');
          final List<String> keywords;
          switch (sLower) {
            case 'under wash':
              keywords = ['under wash', 'underwash', 'underchassis', 'undercoat'];
              break;
            case 'body wash':
              keywords = ['body wash', 'bodywash', 'exterior', 'basic wash', 'standard wash', 'quick wash', 'shine wash'];
              break;
            case 'foam wash':
              keywords = ['foam', 'bubble', 'shampoo'];
              break;
            case 'interior detailing':
              keywords = ['interior', 'vacuum', 'cabin', 'detailing', 'detail'];
              break;
            case 'ceramic coating':
              keywords = ['ceramic', 'coating', 'gloss', 'wax', 'shield', 'polish'];
              break;
            case 'engine wash':
              keywords = ['engine'];
              break;
            default:
              keywords = [sLower, sCompact];
          }
          final matchesSvc = m.serviceNames.any((sn) {
            final lower = sn.toLowerCase();
            final compact = lower.replaceAll(' ', '');
            return keywords.any((kw) => lower.contains(kw) || compact.contains(kw.replaceAll(' ', '')));
          });
          if (!matchesSvc) continue;
        }

        // Maximum Distance Filter (fallback to Bacolod center when GPS not granted yet)
        if (_activeFilterPrefs.maxDistanceKm != null) {
          final origin = _effectiveDistanceOrigin ?? const LatLng(10.6765, 122.9510);
          final dKm = const Distance().as(
            LengthUnit.Kilometer,
            origin,
            LatLng(m.latitude, m.longitude),
          );
          if (dKm > _activeFilterPrefs.maxDistanceKm!) continue;
        }

        final passesFilter = checkCategoryAndChipFilter(
          locationCategory: 'carwash',
          activeFilter: _activeFilter,
          showCarWash: allowCarWash,
          showPeeStations: allowPee,
          showPisonet: allowVendo,
          isOpen: m.isOpen,
          isSaved: m.isSaved,
          createdAt: m.createdAt,
          serviceNames: m.serviceNames,
          cateredVehicles: m.cateredVehicles,
        );
        if (!passesFilter) continue;

        if (raw.isNotEmpty) {
          final matches = matchesLocationQuery(
            rawQuery: raw,
            lat: m.latitude,
            lng: m.longitude,
            name: m.shopName,
            address: m.shopAddress,
            extraText: '${m.ownerName} ${m.shopAddress}',
            category: 'carwash',
            serviceNames: m.serviceNames,
          );
          if (!matches) continue;
        }

        final score = raw.isEmpty
            ? 0
            : scoreLocationMatch(
                rawQuery: raw,
                lat: m.latitude,
                lng: m.longitude,
                name: m.shopName,
                address: m.shopAddress,
                serviceNames: m.serviceNames,
                isOpen: m.isOpen,
                isCategoryMatch: raw.contains('car') || raw.contains('wash'),
              );

        String? matchedService;
        if (raw.isNotEmpty) {
          for (final s in m.serviceNames) {
            if (s.toLowerCase().contains(raw)) {
              matchedService = s;
              break;
            }
          }
        }

        hits.add(_MapSearchHit.shop(m, score, matchedService: matchedService));
      }
    }

    // 2. Process Layer Markers (Comfort Room / Pee Stations, Peso Vendo)
    // When showing the Top 5 car washes filter, hide comfort rooms and peso carwash pins completely!
    if (!_isTop5FilterActive) {
      for (final layer in _layerMarkers) {
        if (!MapGeo.isValidCoord(layer.latitude, layer.longitude)) continue;

        final isRestroom = layer.type == 'public_restroom';
        final isVendo = layer.type == 'peso_vendo';

        if (isRestroom && !allowPee) continue;
        if (isVendo && !allowVendo) continue;

        final passesFilter = checkCategoryAndChipFilter(
          locationCategory: layer.type,
          activeFilter: _activeFilter,
          showCarWash: allowCarWash,
          showPeeStations: allowPee,
          showPisonet: allowVendo,
        );
        if (!passesFilter) continue;

        if (raw.isNotEmpty) {
          final matches = matchesLocationQuery(
            rawQuery: raw,
            lat: layer.latitude,
            lng: layer.longitude,
            name: layer.name,
            address: layer.address,
            extraText: '${layer.notes} ${layer.address}',
            category: layer.type,
          );
          if (!matches) continue;
        }

        final isCategoryHit = (layer.type == 'public_restroom' &&
                MapPlaceSearch.matchesPeeStation(raw)) ||
            (layer.type == 'peso_vendo' && MapPlaceSearch.matchesPesoVendo(raw));

        final score = raw.isEmpty
            ? 0
            : scoreLocationMatch(
                rawQuery: raw,
                lat: layer.latitude,
                lng: layer.longitude,
                name: layer.name,
                address: layer.address,
                isCategoryMatch: isCategoryHit,
              );

        hits.add(_MapSearchHit.layer(layer, score));
      }
    }

    // Separate shop hits and other layer hits for 5-nearest limiting
    final shopHits = hits.where((h) => h.isShop).toList();
    final otherHits = hits.where((h) => !h.isShop).toList();

    // 1. Sort shops by requested sort criteria or distance
    if (_activeFilterPrefs.sortBy == 'rating') {
      shopHits.sort((a, b) {
        final rA = double.tryParse(a.shop?.avgRating ?? '') ?? 4.0;
        final rB = double.tryParse(b.shop?.avgRating ?? '') ?? 4.0;
        return rB.compareTo(rA);
      });
    } else if (_activeFilterPrefs.sortBy == 'popular') {
      shopHits.sort((a, b) {
        final qA = a.shop?.queueCount ?? 0;
        final qB = b.shop?.queueCount ?? 0;
        return qB.compareTo(qA);
      });
    } else if (_activeFilterPrefs.sortBy == 'price') {
      shopHits.sort((a, b) {
        final bA = a.shop?.washingBays ?? 1;
        final bB = b.shop?.washingBays ?? 1;
        return bA.compareTo(bB);
      });
    } else if (_prefLimit5Nearest || _prefSortNearestToFarthest || _activeFilterPrefs.sortBy == 'nearest') {
      shopHits.sort((a, b) {
        final distA = _distanceKm(a.latitude, a.longitude);
        final distB = _distanceKm(b.latitude, b.longitude);
        return distA.compareTo(distB);
      });
    }

    // 2. Limit to 5 nearest car washes when at least 5 are available
    List<_MapSearchHit> effectiveShopHits = shopHits;
    if (_prefLimit5Nearest) {
      effectiveShopHits = shopHits.length > 5 ? shopHits.sublist(0, 5) : shopHits;
    }

    hits.clear();
    hits.addAll(effectiveShopHits);
    hits.addAll(otherHits);

    // 3. Final sorting
    if (_prefSortNearestToFarthest) {
      hits.sort((a, b) {
        final distA = _distanceKm(a.latitude, a.longitude);
        final distB = _distanceKm(b.latitude, b.longitude);
        return distA.compareTo(distB);
      });
    } else if (raw.isNotEmpty) {
      hits.sort((a, b) {
        final byScore = b.score.compareTo(a.score);
        if (byScore != 0) return byScore;
        return _distanceKm(a.latitude, a.longitude)
            .compareTo(_distanceKm(b.latitude, b.longitude));
      });
    }

    return hits;
  }

  /// Shop, pee station, and peso vendo suggestions for `_searchQuery`.
  List<_MapSearchHit> _searchAllResults() {
    return _getFilteredLocations();
  }

  double _distanceKm(double lat, double lng) {
    if (_currentLocation == null) return double.infinity;
    if (!_currentLocation!.latitude.isFinite || !_currentLocation!.longitude.isFinite) {
      return double.infinity;
    }
    if (!lat.isFinite || !lng.isFinite) return double.infinity;
    return const Distance().as(
      LengthUnit.Kilometer,
      _currentLocation!,
      LatLng(lat, lng),
    );
  }

  String _searchResultsHeadline(List<_MapSearchHit> results) {
    if (results.isEmpty) return 'No results';
    final shops = results.where((hit) => hit.isShop).length;
    final pee = results.where((hit) => hit.layer?.type == 'public_restroom').length;
    final vendo = results.where((hit) => hit.layer?.type == 'peso_vendo').length;
    final parts = <String>[];
    if (shops > 0) parts.add('$shops car wash${shops == 1 ? '' : 'es'}');
    if (pee > 0) parts.add('$pee pee station${pee == 1 ? '' : 's'}');
    if (vendo > 0) parts.add('$vendo peso vendo');
    if (parts.isEmpty) return '${results.length} place${results.length == 1 ? '' : 's'} found';
    return parts.join(' · ');
  }

  void _fitSearchHitsOnMap(List<_MapSearchHit> hits) {
    if (hits.isEmpty) return;
    final points = hits
        .map((hit) => LatLng(hit.latitude, hit.longitude))
        .where((p) => MapGeo.isValidCoord(p.latitude, p.longitude))
        .toList();
    if (points.isEmpty) return;

    if (points.length == 1) {
      _safeMapMove(points.first, 15.0);
      return;
    }

    final bounds = LatLngBounds.fromPoints(points);
    final center = MapGeo.sanitizeLatLng(LatLng(
      (bounds.north + bounds.south) / 2,
      (bounds.east + bounds.west) / 2,
    ));
    if (center == null) return;

    final latDiff = (bounds.north - bounds.south).abs();
    final lngDiff = (bounds.east - bounds.west).abs();
    final maxDiff = latDiff > lngDiff ? latDiff : lngDiff;
    double destZoom = 14.0;
    if (maxDiff > 0.5) {
      destZoom = 10.0;
    } else if (maxDiff > 0.1) {
      destZoom = 11.5;
    } else if (maxDiff > 0.05) {
      destZoom = 13.0;
    } else if (maxDiff > 0.02) {
      destZoom = 14.0;
    } else {
      destZoom = 15.0;
    }
    _safeMapMove(center, destZoom);
  }

  void _showAllSearchResults() {
    final query = _searchQuery.trim();
    if (query.isEmpty) return;

    final results = _searchAllResults();
    _searchFocus.unfocus();
    setState(() {
      _searchFocused = false;
      _searchDropdownOpen = false;
    });

    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (sheetContext) {
        return DraggableScrollableSheet(
          initialChildSize: results.length <= 3 ? 0.45 : 0.72,
          minChildSize: 0.35,
          maxChildSize: 0.92,
          builder: (context, scrollController) {
            return SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                child: Container(
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(24),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withOpacity(0.12),
                        blurRadius: 24,
                        offset: const Offset(0, 8),
                      ),
                    ],
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Padding(
                        padding: const EdgeInsets.fromLTRB(20, 16, 12, 8),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                   Text(
                                    results.isEmpty
                                        ? 'No locations found'
                                        : _searchResultsHeadline(results),
                                    style: WebTypography.roboto(
                                      color: const Color(0xFF0F172A),
                                      fontWeight: FontWeight.w800,
                                      fontSize: 18,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'for "$query"',
                                    style: WebTypography.roboto(
                                      color: const Color(0xFF64748B),
                                      fontWeight: FontWeight.w600,
                                      fontSize: 13,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              onPressed: () => Navigator.pop(sheetContext),
                              icon: const Icon(LucideIcons.x, color: Color(0xFF64748B)),
                            ),
                          ],
                        ),
                      ),
                      if (results.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
                          child: OutlinedButton.icon(
                            onPressed: () {
                              Navigator.pop(sheetContext);
                              setState(() {
                                if (results.any((h) => h.isShop)) _showCarWash = true;
                                if (results.any((h) => h.layer?.type == 'public_restroom')) _showPeeStations = true;
                                if (results.any((h) => h.layer?.type == 'peso_vendo')) _showPisonet = true;
                                _rebuildVisibleMarkers(explicitHits: results);
                              });
                              _fitSearchHitsOnMap(results);
                            },
                            icon: const Icon(LucideIcons.map, size: 16),
                            label: const Text('Show all on map'),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: const Color(0xFF0D9488),
                              side: const BorderSide(color: Color(0xFF0D9488)),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(12),
                              ),
                            ),
                          ),
                        ),
                      Expanded(
                        child: results.isEmpty
                            ? Center(
                                child: Padding(
                                  padding: const EdgeInsets.all(24),
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    children: [
                                      const Icon(LucideIcons.searchX, size: 36, color: Color(0xFF94A3B8)),
                                      const SizedBox(height: 12),
                                      Text(
                                        'No locations found in "$query"',
                                        textAlign: TextAlign.center,
                                        style: WebTypography.roboto(
                                          color: const Color(0xFF0F172A),
                                          fontWeight: FontWeight.w700,
                                          fontSize: 15,
                                        ),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        'Try another city, barangay, or check your active category filters.',
                                        textAlign: TextAlign.center,
                                        style: WebTypography.roboto(
                                          color: const Color(0xFF64748B),
                                          fontWeight: FontWeight.w500,
                                          fontSize: 13,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              )
                            : ListView.separated(
                                controller: scrollController,
                                padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
                                itemCount: results.length,
                                separatorBuilder: (_, __) => const SizedBox(height: 4),
                                itemBuilder: (context, index) {
                                  final hit = results[index];
                                  return _SearchResultListTile(
                                    hit: hit,
                                    currentLocation: _currentLocation,
                                    showDistance: _prefShowDistance,
                                    onTap: () {
                                      Navigator.pop(sheetContext);
                                      _focusOnSearchHit(hit);
                                    },
                                  );
                                },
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

  void _focusOnSearchHit(_MapSearchHit hit) {
    if (hit.isShop) {
      _focusOnShop(hit.shop!);
      return;
    }
    final layer = hit.layer;
    if (layer == null) return;
    _focusOnLayer(layer);
  }

  void _focusOnLayer(_AddOnLayerMarker layer) {
    if (_focusShopInFlight) return;
    if (!MapGeo.isValidCoord(layer.latitude, layer.longitude)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('This place has no map location yet.'),
          backgroundColor: Color(0xFFEF4444),
        ),
      );
      return;
    }

    _focusShopInFlight = true;
    final target = LatLng(layer.latitude, layer.longitude);
    _searchFocus.unfocus();
    setState(() {
      _searchFocused = false;
      _searchDropdownOpen = false;
      _searchController.clear();
      _searchQuery = '';
      if (layer.type == 'public_restroom') _showPeeStations = true;
      if (layer.type == 'peso_vendo') _showPisonet = true;
      _rebuildVisibleMarkers();
    });

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        _focusShopInFlight = false;
        return;
      }
      _safeMapMove(target, 16.5);
      Future.delayed(const Duration(milliseconds: 280), () {
        _focusShopInFlight = false;
        if (!mounted) return;
        _showLayerPreview(context, layer);
      });
    });
  }

  void _focusOnShop(_BackendShopMarker shop) {
    if (_focusShopInFlight) return;
    final lat = shop.latitude;
    final lng = shop.longitude;
    if (!MapGeo.isValidCoord(lat, lng)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('This shop has no map location yet.'),
          backgroundColor: Color(0xFFEF4444),
        ),
      );
      return;
    }

    _focusShopInFlight = true;
    final target = LatLng(lat, lng);
    _searchFocus.unfocus();
    setState(() {
      _searchFocused = false;
      _searchDropdownOpen = false;
      _searchController.clear();
      _searchQuery = '';
      _showCarWash = true;
      _rebuildVisibleMarkers();
    });

    // Move after the dropdown rebuild so FlutterMap isn't mid-layout.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        _focusShopInFlight = false;
        return;
      }
      _safeMapMove(target, 16.5);
      Future.delayed(const Duration(milliseconds: 280), () {
        _focusShopInFlight = false;
        if (!mounted) return;
        _showShopPreview(context, shop);
      });
    });
  }

  String _calculateDistance() {
    if (_currentLocation == null || _shopMarkers.isEmpty) return '-- KM';
    
    // Safety check for finite coordinates
    if (!_currentLocation!.latitude.isFinite || !_currentLocation!.longitude.isFinite) return '-- KM';

    double shortest = double.infinity;
    for (var shop in _shopMarkers) {
      if (!shop.latitude.isFinite || !shop.longitude.isFinite) continue;
      
      final d = const Distance().as(
        LengthUnit.Kilometer,
        _currentLocation!,
        LatLng(shop.latitude, shop.longitude),
      );
      if (d < shortest) shortest = d.toDouble();
    }
    return shortest == double.infinity ? '-- KM' : '${shortest.toStringAsFixed(1)} KM';
  }

  void _showShopPreview(BuildContext mapContext, _BackendShopMarker marker) {
    final hoursFetchGen = ++_shopSheetGeneration;
    final distBadge = _formatDistanceBadge(marker.latitude, marker.longitude);

    showModalBottomSheet(
      context: mapContext,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      barrierColor: Colors.black.withOpacity(0.4),
      builder: (sheetContext) {
        final screenH = MediaQuery.of(sheetContext).size.height;
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Align(
              alignment: Alignment.bottomCenter,
              child: Container(
                constraints: BoxConstraints(
                  maxHeight: screenH * 0.80,
                  maxWidth: 580,
                ),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(24),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withOpacity(0.16),
                      blurRadius: 28,
                      offset: const Offset(0, 10),
                    ),
                  ],
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    // Top Drag Indicator & Explicit Close Button
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 12, 14, 4),
                      child: Row(
                        children: [
                          const SizedBox(width: 32),
                          Expanded(
                            child: Center(
                              child: Container(
                                width: 38,
                                height: 4,
                                decoration: BoxDecoration(
                                  color: const Color(0xFFCBD5E1),
                                  borderRadius: BorderRadius.circular(10),
                                ),
                              ),
                            ),
                          ),
                          Material(
                            color: const Color(0xFFF1F5F9),
                            shape: const CircleBorder(),
                            child: InkWell(
                              borderRadius: BorderRadius.circular(20),
                              onTap: () => Navigator.pop(sheetContext),
                              child: const Padding(
                                padding: EdgeInsets.all(6),
                                child: Icon(LucideIcons.x, size: 18, color: Color(0xFF64748B)),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    // Scrollable Details
                    Flexible(
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.fromLTRB(20, 8, 20, 0),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            ShopGalleryCarousel(
                              shopId: marker.shopId,
                              fallbackPhotoUrl: marker.shopPhotoUrl,
                              initialPhotoUrls: marker.photoUrls,
                              allowUpload: false,
                            ),
                            const SizedBox(height: 14),

                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: marker.isOpen
                                        ? const Color(0xFF10B981).withOpacity(0.12)
                                        : Colors.red.withOpacity(0.1),
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: Text(
                                    marker.isOpen ? 'Open now' : 'Closed now',
                                    style: TextStyle(
                                      color: marker.isOpen ? const Color(0xFF10B981) : Colors.red.shade600,
                                      fontWeight: FontWeight.bold,
                                      fontSize: 11,
                                    ),
                                  ),
                                ),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFF0D9488).withOpacity(0.1),
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: const Text(
                                    'Featured Car Wash',
                                    style: TextStyle(
                                      color: Color(0xFF0D9488),
                                      fontWeight: FontWeight.bold,
                                      fontSize: 11,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),

                            // Shop Name + Save/Bookmark
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    marker.shopName,
                                    style: const TextStyle(
                                      fontSize: 22,
                                      fontWeight: FontWeight.w900,
                                      color: Color(0xFF0F172A),
                                    ),
                                  ),
                                ),
                                IconButton(
                                  icon: Icon(
                                    marker.isSaved ? Icons.bookmark : Icons.bookmark_border,
                                    color: marker.isSaved ? const Color(0xFF0D9488) : const Color(0xFF94A3B8),
                                  ),
                                  onPressed: () {
                                    _toggleSaveShop(marker.shopId);
                                    Navigator.pop(sheetContext);
                                  },
                                ),
                              ],
                            ),

                            // Distance and contact badge
                            if (distBadge.isNotEmpty || marker.contactNumber.isNotEmpty) ...[
                              const SizedBox(height: 4),
                              Wrap(
                                spacing: 8,
                                runSpacing: 6,
                                children: [
                                  if (distBadge.isNotEmpty)
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFF0FDFA),
                                        borderRadius: BorderRadius.circular(8),
                                        border: Border.all(color: const Color(0xFF99F6E4)),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const Icon(LucideIcons.navigation, size: 12, color: Color(0xFF0D9488)),
                                          const SizedBox(width: 4),
                                          Text(
                                            '$distBadge away',
                                            style: const TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w700,
                                              color: Color(0xFF0F766E),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  if (marker.contactNumber.isNotEmpty)
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFFF8FAFC),
                                        borderRadius: BorderRadius.circular(8),
                                        border: Border.all(color: const Color(0xFFE2E8F0)),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          const Icon(LucideIcons.phone, size: 12, color: Color(0xFF64748B)),
                                          const SizedBox(width: 4),
                                          Text(
                                            marker.contactNumber,
                                            style: const TextStyle(
                                              fontSize: 11.5,
                                              fontWeight: FontWeight.w600,
                                              color: Color(0xFF475569),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                ],
                              ),
                            ],
                            const SizedBox(height: 10),

                            // Dynamic Rating + Reviews Section
                            FutureBuilder<Map<String, dynamic>>(
                              future: _fetchShopReviews(marker.shopId),
                              builder: (_, snapshot) {
                                if (snapshot.connectionState == ConnectionState.waiting) {
                                  return const _ShopDetailReviewsSkeleton();
                                }
                                
                                final reviews = (snapshot.data?['reviews'] is List) ? (snapshot.data!['reviews'] as List) : [];
                                final avgRating = _calculateAverageRating(reviews);
                                
                                return Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                                          decoration: BoxDecoration(
                                            color: const Color(0xFFFEF3C7),
                                            borderRadius: BorderRadius.circular(8),
                                            border: Border.all(color: const Color(0xFFFDE68A)),
                                          ),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              const Icon(LucideIcons.star, size: 14, color: Color(0xFFD97706)),
                                              const SizedBox(width: 4),
                                              Text(
                                                avgRating['display'] == 'New' ? 'New' : '${avgRating['stars']} / 5.0',
                                                style: const TextStyle(
                                                  color: Color(0xFF92400E),
                                                  fontSize: 13,
                                                  fontWeight: FontWeight.w800,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Text(
                                            reviews.isEmpty ? 'No ratings yet' : 'Average (${reviews.length} ${reviews.length == 1 ? "review" : "reviews"})',
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(color: Color(0xFF64748B), fontSize: 13, fontWeight: FontWeight.w600),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                          decoration: BoxDecoration(
                                            color: marker.loadColor.withValues(alpha: 0.1),
                                            borderRadius: BorderRadius.circular(20),
                                          ),
                                          child: Text(
                                            marker.queueCount == 0
                                                ? 'No queue'
                                                : marker.queueCount == 1
                                                    ? '1 in queue'
                                                    : '${marker.queueCount} in queue',
                                            style: TextStyle(
                                              color: marker.loadColor,
                                              fontSize: 12,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),

                                    if (reviews.isNotEmpty) ...[
                                      const SizedBox(height: 20),
                                      const Text('CUSTOMER REVIEWS & COMMENTS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF94A3B8), letterSpacing: 1.2)),
                                      const SizedBox(height: 12),
                                      ...reviews.take(5).map((r) => _buildReviewItem(r)),
                                      if (reviews.length > 5) ...[
                                        const SizedBox(height: 6),
                                        SizedBox(
                                          width: double.infinity,
                                          child: OutlinedButton.icon(
                                            style: OutlinedButton.styleFrom(
                                              foregroundColor: const Color(0xFF0D9488),
                                              side: const BorderSide(color: Color(0xFF0D9488), width: 1.2),
                                              padding: const EdgeInsets.symmetric(vertical: 12),
                                              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                            ),
                                            icon: const Icon(LucideIcons.messageSquare, size: 15),
                                            label: Text(
                                              'View all ${reviews.length} reviews',
                                              style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                                            ),
                                            onPressed: () {
                                              _showAllReviewsModal(sheetContext, marker.shopName, reviews);
                                            },
                                          ),
                                        ),
                                      ],
                                    ],
                                  ],
                                );
                              },
                            ),
                            const SizedBox(height: 24),

                            // Vehicles Catered To Section
                            const Text(
                              'VEHICLES CATERED TO',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: Color(0xFF94A3B8),
                                letterSpacing: 1.2,
                              ),
                            ),
                            const SizedBox(height: 10),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: marker.cateredVehicles
                                  .map((v) => _buildCateredVehicleCard(v))
                                  .toList(),
                            ),
                            const SizedBox(height: 24),

                            // Available Services Section
                            const Text('AVAILABLE SERVICES', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF94A3B8), letterSpacing: 1.2)),
                            const SizedBox(height: 12),
                            FutureBuilder<List<Map<String, dynamic>>>(
                              future: _fetchShopServices(marker.shopId),
                              builder: (_, snapshot) {
                                if (snapshot.connectionState == ConnectionState.waiting) {
                                  return const _ShopDetailServicesSkeleton();
                                }
                                final services = snapshot.data ?? [];
                                if (services.isEmpty) {
                                  return const Padding(
                                    padding: EdgeInsets.symmetric(vertical: 8.0),
                                    child: Text('No services listed yet.', style: TextStyle(color: Color(0xFF94A3B8), fontSize: 13, fontStyle: FontStyle.italic)),
                                  );
                                }
                                return Container(
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(color: const Color(0xFFE2E8F0), width: 1.2),
                                    boxShadow: [
                                      BoxShadow(
                                        color: Colors.black.withValues(alpha: 0.02),
                                        blurRadius: 6,
                                        offset: const Offset(0, 2),
                                      ),
                                    ],
                                  ),
                                  child: ClipRRect(
                                    borderRadius: BorderRadius.circular(15),
                                    child: Column(
                                      children: services.asMap().entries.map((entry) {
                                        final index = entry.key;
                                        final s = entry.value;
                                        final inclusions = (s['inclusions'] is List)
                                            ? List<String>.from(s['inclusions'])
                                            : <String>[];
                                        final tiers = (s['tiers'] is Map) ? (s['tiers'] as Map) : null;
                                        final smallTier = tiers?['Small'] ?? s['size_pricing']?['small'];
                                        final medTier = tiers?['Medium'] ?? s['size_pricing']?['medium'];
                                        final bigTier = tiers?['Big'] ?? s['size_pricing']?['big'];
                                        final dur = s['duration_mins'] ?? s['estimated_duration_minutes'];

                                        return Container(
                                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
                                          decoration: BoxDecoration(
                                            color: index.isEven ? Colors.white : const Color(0xFFFAFAFA),
                                            border: index > 0
                                                ? const Border(top: BorderSide(color: Color(0xFFF1F5F9)))
                                                : null,
                                          ),
                                          child: Column(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              Row(
                                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                                children: [
                                                  Expanded(
                                                    child: Text(
                                                      s['service_name'] ?? 'Service',
                                                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5, color: Color(0xFF0F172A)),
                                                      maxLines: 1,
                                                      overflow: TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                  const SizedBox(width: 8),
                                                  Text(
                                                    '₱${s['price']}${dur != null ? ' (~${dur}m)' : ''}',
                                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5, color: Color(0xFF0D9488)),
                                                  ),
                                                ],
                                              ),
                                              if (inclusions.isNotEmpty) ...[
                                                const SizedBox(height: 6),
                                                Wrap(
                                                  spacing: 4,
                                                  runSpacing: 4,
                                                  children: inclusions.map((inc) => Container(
                                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                                    decoration: BoxDecoration(
                                                      color: Colors.white,
                                                      borderRadius: BorderRadius.circular(4),
                                                      border: Border.all(color: const Color(0xFFCBD5E1)),
                                                    ),
                                                    child: Text(
                                                      '• $inc',
                                                      style: const TextStyle(fontSize: 10, color: Color(0xFF475569), fontWeight: FontWeight.w500),
                                                    ),
                                                  )).toList(),
                                                ),
                                              ],
                                              const SizedBox(height: 6),
                                              Wrap(
                                                spacing: 6,
                                                runSpacing: 4,
                                                children: [
                                                  if (smallTier != null && smallTier['price'] != null)
                                                    Container(
                                                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                                                      decoration: BoxDecoration(
                                                        color: const Color(0xFFF0F9FF),
                                                        borderRadius: BorderRadius.circular(6),
                                                        border: Border.all(color: const Color(0xFFBAE6FD).withValues(alpha: 0.6)),
                                                      ),
                                                      child: RichText(
                                                        text: TextSpan(
                                                          style: const TextStyle(fontSize: 10.5),
                                                          children: [
                                                            const TextSpan(
                                                              text: 'Small: ',
                                                              style: TextStyle(color: Color(0xFF0369A1), fontWeight: FontWeight.w700),
                                                            ),
                                                            TextSpan(
                                                              text: '₱${smallTier['price']}',
                                                              style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w800),
                                                            ),
                                                            if (smallTier['duration_minutes'] != null)
                                                              TextSpan(
                                                                text: ' (~${smallTier['duration_minutes']}m)',
                                                                style: const TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                                                              ),
                                                          ],
                                                        ),
                                                      ),
                                                    ),
                                                  if (medTier != null && medTier['price'] != null)
                                                    Container(
                                                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                                                      decoration: BoxDecoration(
                                                        color: const Color(0xFFF0FDFA),
                                                        borderRadius: BorderRadius.circular(6),
                                                        border: Border.all(color: const Color(0xFF99F6E4).withValues(alpha: 0.6)),
                                                      ),
                                                      child: RichText(
                                                        text: TextSpan(
                                                          style: const TextStyle(fontSize: 10.5),
                                                          children: [
                                                            const TextSpan(
                                                              text: 'Med: ',
                                                              style: TextStyle(color: Color(0xFF0F766E), fontWeight: FontWeight.w700),
                                                            ),
                                                            TextSpan(
                                                              text: '₱${medTier['price']}',
                                                              style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w800),
                                                            ),
                                                            if (medTier['duration_minutes'] != null)
                                                              TextSpan(
                                                                text: ' (~${medTier['duration_minutes']}m)',
                                                                style: const TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                                                              ),
                                                          ],
                                                        ),
                                                      ),
                                                    ),
                                                  if (bigTier != null && bigTier['price'] != null)
                                                    Container(
                                                      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
                                                      decoration: BoxDecoration(
                                                        color: const Color(0xFFFAF5FF),
                                                        borderRadius: BorderRadius.circular(6),
                                                        border: Border.all(color: const Color(0xFFE9D5FF).withValues(alpha: 0.6)),
                                                      ),
                                                      child: RichText(
                                                        text: TextSpan(
                                                          style: const TextStyle(fontSize: 10.5),
                                                          children: [
                                                            const TextSpan(
                                                              text: 'Big: ',
                                                              style: TextStyle(color: Color(0xFF7E22CE), fontWeight: FontWeight.w700),
                                                            ),
                                                            TextSpan(
                                                              text: '₱${bigTier['price']}',
                                                              style: const TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.w800),
                                                            ),
                                                            if (bigTier['duration_minutes'] != null)
                                                              TextSpan(
                                                                text: ' (~${bigTier['duration_minutes']}m)',
                                                                style: const TextStyle(color: Color(0xFF64748B), fontWeight: FontWeight.w500),
                                                              ),
                                                          ],
                                                        ),
                                                      ),
                                                    ),
                                                ],
                                              ),
                                            ],
                                          ),
                                        );
                                      }).toList(),
                                    ),
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 24),

                            // Operating Hours Section
                            const Text('OPERATING HOURS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Color(0xFF94A3B8), letterSpacing: 1.2)),
                            const SizedBox(height: 12),
                            FutureBuilder<List<Map<String, dynamic>>>(
                              key: ValueKey('hours-${marker.shopId}-$hoursFetchGen'),
                              future: _fetchShopHours(marker.shopId),
                              builder: (_, snapshot) {
                                if (snapshot.connectionState == ConnectionState.waiting) {
                                  return const _ShopDetailHoursSkeleton();
                                }
                                final hours = snapshot.data ?? [];
                                if (hours.isEmpty) {
                                  return const Padding(
                                    padding: EdgeInsets.symmetric(vertical: 8.0),
                                    child: Text('Hours not set yet.', style: TextStyle(color: Color(0xFF94A3B8), fontSize: 13, fontStyle: FontStyle.italic)),
                                  );
                                }

                                const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                                const displayOrder = [1, 2, 3, 4, 5, 6, 0];
                                final sorted = List<Map<String, dynamic>>.from(hours);
                                sorted.sort((a, b) {
                                  final da = (a['day_of_week'] is num) ? (a['day_of_week'] as num).toInt() : 0;
                                  final db = (b['day_of_week'] is num) ? (b['day_of_week'] as num).toInt() : 0;
                                  return displayOrder.indexOf(da).compareTo(displayOrder.indexOf(db));
                                });
                                final wk = DateTime.now().weekday;
                                final today = wk == 7 ? 0 : wk;

                                String formatTime(dynamic raw) {
                                  if (raw == null) return '--:--';
                                  final s = raw.toString().trim();
                                  if (s.isEmpty) return '--:--';
                                  if (s.length >= 5) return s.substring(0, 5);
                                  return s;
                                }

                                return Container(
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFF1F5F9),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Column(
                                    children: sorted.map((h) {
                                      final dayIdx = (h['day_of_week'] is num) ? (h['day_of_week'] as num).toInt() : 0;
                                      final dayName = dayIdx >= 0 && dayIdx < dayLabels.length
                                          ? dayLabels[dayIdx]
                                          : 'Day';
                                      final isClosed = h['is_closed'] == true;
                                      final openTime = formatTime(h['opening_time']);
                                      final closeTime = formatTime(h['closing_time']);
                                      final isToday = dayIdx == today;

                                      // Check if currently open according to the owner's set hours for today
                                      bool isCurrentlyOpen = false;
                                      if (isToday && !isClosed && openTime != '--:--' && closeTime != '--:--') {
                                        try {
                                          final now = DateTime.now();
                                          final currentMinutes = now.hour * 60 + now.minute;
                                          final openParts = openTime.split(':').map(int.parse).toList();
                                          final closeParts = closeTime.split(':').map(int.parse).toList();
                                          final openMinutes = openParts[0] * 60 + openParts[1];
                                          final closeMinutes = closeParts[0] * 60 + closeParts[1];
                                          isCurrentlyOpen = currentMinutes >= openMinutes && currentMinutes <= closeMinutes;
                                        } catch (_) {}
                                      }

                                      final isTodayClosed = isToday && !isCurrentlyOpen;

                                      return Padding(
                                        padding: const EdgeInsets.symmetric(vertical: 4),
                                        child: Row(
                                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text(
                                              isToday ? '$dayName (today)' : dayName,
                                              style: TextStyle(
                                                fontWeight: FontWeight.bold,
                                                fontSize: 13,
                                                color: isToday
                                                    ? (isTodayClosed ? Colors.red.shade600 : const Color(0xFF0D9488))
                                                    : const Color(0xFF1E293B),
                                              ),
                                            ),
                                            Text(
                                              isClosed
                                                  ? 'Closed'
                                                  : isToday
                                                      ? (isCurrentlyOpen
                                                          ? '$openTime - $closeTime (Open now)'
                                                          : '$openTime - $closeTime (Closed)')
                                                      : '$openTime - $closeTime',
                                              style: TextStyle(
                                                fontSize: 13,
                                                color: (isClosed || isTodayClosed) ? Colors.red.shade600 : const Color(0xFF0D9488),
                                                fontWeight: (isClosed || isToday) ? FontWeight.bold : FontWeight.w600,
                                              ),
                                            ),
                                          ],
                                        ),
                                      );
                                    }).toList(),
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 24),

                            // Details summary card
                            Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: const Color(0xFFF8FAFC),
                                borderRadius: BorderRadius.circular(14),
                                border: Border.all(color: const Color(0xFFE2E8F0)),
                              ),
                              child: Column(
                                children: [
                                  if (marker.shopAddress.isNotEmpty)
                                    Padding(
                                      padding: const EdgeInsets.only(bottom: 10),
                                      child: Row(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          const Icon(LucideIcons.mapPin, size: 16, color: Color(0xFF0D9488)),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: Text(
                                              marker.shopAddress,
                                              style: const TextStyle(
                                                color: Color(0xFF334155),
                                                fontSize: 13,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  if (marker.contactNumber.isNotEmpty)
                                    Padding(
                                      padding: const EdgeInsets.only(bottom: 10),
                                      child: Row(
                                        children: [
                                          const Icon(LucideIcons.phone, size: 16, color: Color(0xFF0D9488)),
                                          const SizedBox(width: 10),
                                          Expanded(
                                            child: Text(
                                              marker.contactNumber,
                                              style: const TextStyle(
                                                color: Color(0xFF334155),
                                                fontSize: 13,
                                                fontWeight: FontWeight.w600,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Row(
                                          children: [
                                            const Icon(LucideIcons.car, size: 16, color: Color(0xFF64748B)),
                                            const SizedBox(width: 8),
                                            Text(
                                              '${marker.washingBays} Washing Bay${marker.washingBays > 1 ? "s" : ""}',
                                              style: const TextStyle(color: Color(0xFF64748B), fontSize: 12, fontWeight: FontWeight.w600),
                                            ),
                                          ],
                                        ),
                                      ),
                                      if (marker.queueCapacity > 0)
                                        Row(
                                          children: [
                                            const Icon(LucideIcons.users, size: 16, color: Color(0xFF64748B)),
                                            const SizedBox(width: 6),
                                            Text(
                                              'Capacity: ${marker.queueCapacity}',
                                              style: const TextStyle(color: Color(0xFF64748B), fontSize: 12, fontWeight: FontWeight.w600),
                                            ),
                                          ],
                                        ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 20),
                          ],
                        ),
                      ),
                    ),

                    // Pinned Action Buttons at Bottom
                    Padding(
                      padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          // Quick Book Suggested Service button
                          FutureBuilder<List<Map<String, dynamic>>>(
                            future: _fetchShopServices(marker.shopId),
                            builder: (ctx, snap) {
                              final svcList = (snap.data ?? [])
                                  .where((service) => service['service_kind'] != 'addon')
                                  .toList();
                              if (svcList.isEmpty) return const SizedBox.shrink();
                              final suggested = svcList.first;
                              final name = suggested['service_name']?.toString() ?? 'Car Wash';
                              final price = suggested['price']?.toString() ?? '';
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: SizedBox(
                                  width: double.infinity,
                                  height: 44,
                                  child: ElevatedButton.icon(
                                    onPressed: !marker.acceptingBookings
                                        ? null
                                        : () async {
                                            final auth = AuthService();
                                            if (await auth.isGuestMode() || !await auth.isAuthenticated()) {
                                              Navigator.pop(sheetContext);
                                              if (!mapContext.mounted) return;
                                              await AuthRequiredSheet.show(
                                                mapContext,
                                                title: 'Sign in to book',
                                                message: 'Create an account or sign in to schedule a car wash at this shop.',
                                              );
                                              return;
                                            }
                                            Navigator.pop(sheetContext);
                                            Navigator.push(
                                              mapContext,
                                              MaterialPageRoute(
                                                builder: (_) => BookingFormScreen(
                                                  shopId: marker.shopId,
                                                  shopName: marker.shopName,
                                                  shopAddress: marker.shopAddress,
                                                  washingBays: marker.washingBays,
                                                  services: svcList,
                                                  acceptingBookings: marker.acceptingBookings,
                                                  cateredVehicles: marker.cateredVehicles,
                                                  initialLat: _lastSyncedLocation?.latitude,
                                                  initialLng: _lastSyncedLocation?.longitude,
                                                  preselectedServiceId: suggested['service_id']?.toString() ?? suggested['id']?.toString(),
                                                ),
                                              ),
                                            );
                                          },
                                    icon: const Icon(LucideIcons.sparkles, size: 16, color: Colors.amber),
                                    label: Text(
                                      '⚡ Quick Book: $name (₱$price)',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.white),
                                    ),
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: const Color(0xFF0F766E),
                                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                                      elevation: 0,
                                    ),
                                  ),
                                ),
                              );
                            },
                          ),
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              Expanded(
                                child: SizedBox(
                                  height: 52,
                                  child: OutlinedButton.icon(
                                    onPressed: () {
                                      Navigator.pop(sheetContext);
                                      _startNavigationFlow(
                                        LatLng(marker.latitude, marker.longitude),
                                        shopId: marker.shopId.isNotEmpty ? marker.shopId : null,
                                        destinationName: marker.shopName,
                                      );
                                    },
                                    icon: const Icon(LucideIcons.navigation, size: 18),
                                    label: const Text(
                                      'Navigate',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(fontWeight: FontWeight.bold),
                                    ),
                                    style: OutlinedButton.styleFrom(
                                      foregroundColor: const Color(0xFF0D9488),
                                      side: const BorderSide(color: Color(0xFF0D9488), width: 2),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      padding: const EdgeInsets.symmetric(horizontal: 10),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: SizedBox(
                                  height: 52,
                                  child: ElevatedButton(
                                    onPressed: !marker.acceptingBookings
                                        ? null
                                        : () async {
                                      final auth = AuthService();
                                      if (await auth.isGuestMode() || !await auth.isAuthenticated()) {
                                        Navigator.pop(sheetContext);
                                        if (!mapContext.mounted) return;
                                        await AuthRequiredSheet.show(
                                          mapContext,
                                          title: 'Sign in to book',
                                          message:
                                              'Create an account or sign in to schedule a car wash at this shop.',
                                        );
                                        return;
                                      }
                                      final services = await _fetchShopServices(marker.shopId);
                                      if (!mapContext.mounted) return;
                                      Navigator.pop(sheetContext);
                                      if (services.isEmpty) {
                                        ScaffoldMessenger.of(mapContext).showSnackBar(
                                          const SnackBar(
                                            content: Text('This shop has no bookable services yet.'),
                                            behavior: SnackBarBehavior.floating,
                                          ),
                                        );
                                        return;
                                      }
                                      Navigator.push(
                                        mapContext,
                                        MaterialPageRoute(
                                          builder: (_) => BookingFormScreen(
                                            shopId: marker.shopId,
                                            shopName: marker.shopName,
                                            shopAddress: marker.shopAddress,
                                            washingBays: marker.washingBays,
                                            services: services,
                                            acceptingBookings: marker.acceptingBookings,
                                            cateredVehicles: marker.cateredVehicles,
                                            initialLat: _lastSyncedLocation?.latitude,
                                            initialLng: _lastSyncedLocation?.longitude,
                                          ),
                                        ),
                                      );
                                    },
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: marker.acceptingBookings
                                          ? const Color(0xFF0D9488)
                                          : const Color(0xFF94A3B8),
                                      foregroundColor: Colors.white,
                                      disabledBackgroundColor: const Color(0xFFCBD5E1),
                                      disabledForegroundColor: Colors.white,
                                      elevation: marker.acceptingBookings ? 6 : 0,
                                      shadowColor: const Color(0xFF0D9488).withOpacity(0.4),
                                      shape: RoundedRectangleBorder(
                                        borderRadius: BorderRadius.circular(14),
                                      ),
                                      padding: const EdgeInsets.symmetric(horizontal: 10),
                                    ),
                                    child: Text(
                                      marker.acceptingBookings ? 'Book Now' : 'Busy',
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontWeight: FontWeight.bold,
                                        fontSize: 15,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildInfoRow(IconData icon, String label, String value, {bool isHighlight = false}) {
    return Row(
      children: [
        Icon(icon, size: 18, color: isHighlight ? const Color(0xFF0D9488) : const Color(0xFF64748B)),
        const SizedBox(width: 12),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 10, fontWeight: FontWeight.bold, letterSpacing: 0.5)),
            Text(value, style: TextStyle(color: isHighlight ? const Color(0xFF0D9488) : const Color(0xFF1E293B), fontSize: 14, fontWeight: isHighlight ? FontWeight.bold : FontWeight.w500)),
          ],
        ),
      ],
    );
  }

  void _showLayerPreview(BuildContext context, _AddOnLayerMarker layer) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (context) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Container(
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(24),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(0.12),
                    blurRadius: 24,
                    offset: const Offset(0, 8),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: layer.color.withOpacity(0.1),
                                shape: BoxShape.circle,
                              ),
                              child: Icon(
                                layer.iconData,
                                color: layer.color,
                                size: 24,
                              ),
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    layer.name,
                                    style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
                                  ),
                                  Text(
                                    layer.categoryLabel,
                                    style: TextStyle(color: layer.color, fontWeight: FontWeight.w600),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        if (layer.photoUrls.isNotEmpty) ...[
                          InfraPhotoCarousel(
                            photoUrls: layer.photoUrls,
                            isRestroom: layer.type == 'public_restroom',
                          ),
                          const SizedBox(height: 16),
                        ],
                        if (layer.address.isNotEmpty)
                          Row(
                            children: [
                              const Icon(LucideIcons.mapPin, size: 16, color: Color(0xFF94A3B8)),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(layer.address, style: const TextStyle(color: Color(0xFF94A3B8))),
                              ),
                            ],
                          ),
                        if (layer.operatingHours.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            decoration: BoxDecoration(
                              color: const Color(0xFF0D9488).withOpacity(0.08),
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: const Color(0xFF0D9488).withOpacity(0.2),
                              ),
                            ),
                            child: Row(
                              children: [
                                const Icon(LucideIcons.clock, size: 15, color: Color(0xFF0D9488)),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    'Hours: ${layer.operatingHours}',
                                    style: const TextStyle(
                                      color: Color(0xFF0F766E),
                                      fontWeight: FontWeight.w700,
                                      fontSize: 13,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                        if (layer.notes.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              const Icon(LucideIcons.info, size: 16, color: Color(0xFF94A3B8)),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(layer.notes, style: const TextStyle(color: Color(0xFF94A3B8))),
                              ),
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                    child: ElevatedButton(
                      onPressed: () {
                        Navigator.pop(context);
                        _startNavigationFlow(
                          LatLng(layer.latitude, layer.longitude),
                          layerId: layer.layerId.isNotEmpty ? layer.layerId : null,
                          destinationName: layer.name,
                        );
                      },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0D9488),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        minimumSize: const Size(double.infinity, 54),
                        elevation: 8,
                        shadowColor: const Color(0xFF0D9488).withOpacity(0.4),
                      ),
                      child: const Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(LucideIcons.navigation, color: Colors.white, size: 20),
                          SizedBox(width: 8),
                          Text('Navigate Now', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 16)),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Future<Map<String, dynamic>> _fetchShopReviews(String shopId) async {
    try {
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/feedbacks/shop/$shopId')),
        headers: BackendConfig.jsonApiHeaders,
      );
      if (response.statusCode == 200) {
        return jsonDecode(response.body);
      }
    } catch (e) {
      debugPrint('Error fetching reviews: $e');
    }
    return {'reviews': []};
  }
  
  Future<List<Map<String, dynamic>>> _fetchShopServices(String shopId) async {
    try {
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/maps/shops/$shopId/services')),
        headers: BackendConfig.jsonApiHeaders,
      );
        if (response.statusCode == 200) {
          final data = jsonDecode(response.body);
          final services = List<Map<String, dynamic>>.from(data['services'] ?? []);
          return services.where((s) => s['is_active'] == true).toList();
        }
    } catch (e) {
      debugPrint('Error fetching services: $e');
    }
    return [];
  }

  Future<List<Map<String, dynamic>>> _fetchShopHours(String shopId) async {
    try {
      final response = await http.get(
        Uri.parse(
          '${BackendConfig.getApiUrl(path: '/maps/shops/$shopId/hours')}?_=${DateTime.now().millisecondsSinceEpoch}',
        ),
        headers: BackendConfig.jsonApiHeaders,
      );
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return List<Map<String, dynamic>>.from(data['hours'] ?? []);
      }
    } catch (e) {
      debugPrint('Error fetching hours: $e');
    }
    return [];
  }

  Future<void> _toggleSaveShop(String shopId) async {
    try {
      if (await AuthService().isGuestMode()) {
        if (!mounted) return;
        await AuthRequiredSheet.show(
          context,
          title: 'Sign in to save shops',
          message: 'Create an account or sign in to bookmark your favorite car wash locations.',
        );
        return;
      }

      final token = await AuthService().getAuthToken();
      if (token == null) {
        if (!mounted) return;
        await AuthRequiredSheet.show(
          context,
          title: 'Sign in to save shops',
          message: 'Create an account or sign in to bookmark your favorite car wash locations.',
        );
        return;
      }

      // We'll use the customers/saved-shops endpoint which we'll add to the backend
      final url = BackendConfig.getApiUrl(path: '/customers/saved-shops/$shopId');
      final response = await http.post(
        Uri.parse(url),
        headers: BackendConfig.authHeaders(token),
      );

      if (response.statusCode == 200 || response.statusCode == 201) {
        if (!mounted) return;
        setState(() {
          // Trigger a map sync to update the bookmark status
          _fetchMapData();
        });
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Saved shops updated!')),
        );
      } else {
        if (!mounted) return;
        String errMsg = 'Failed to update saved shops';
        try {
          final parsed = jsonDecode(response.body);
          if (parsed is Map && parsed['error'] != null) {
            errMsg = parsed['error'].toString();
          }
        } catch (_) {}
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(errMsg), backgroundColor: Colors.red),
        );
      }
    } catch (e) {
      debugPrint('Error saving shop: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Network error while updating saved shops.'),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  double _ratingToStars(dynamic review) {
    if (review is! Map) return 4.0;
    final raw = (review['emoji_rating'] ?? review['rating'] ?? '').toString().trim();
    final numVal = double.tryParse(raw);
    if (numVal != null && numVal >= 1.0 && numVal <= 5.0) return numVal;
    switch (raw) {
      case 'Excellent': return 5.0;
      case 'Good': return 4.0;
      case 'Fair':
      case 'Neutral': return 3.0;
      case 'Poor': return 2.0;
      case 'Very Poor': return 1.0;
      default: return 4.0;
    }
  }

  Map<String, String> _calculateAverageRating(List reviews) {
    if (reviews.isEmpty) return {'stars': '0.0', 'label': 'New Shop', 'display': 'New', 'emoji': '⭐'};
    double sum = 0.0;
    int count = 0;
    for (final r in reviews) {
      final s = _ratingToStars(r);
      if (s > 0) {
        sum += s;
        count++;
      }
    }
    if (count == 0) return {'stars': '0.0', 'label': 'New Shop', 'display': 'New', 'emoji': '⭐'};
    final avg = (sum / count).toStringAsFixed(1);
    return {'stars': avg, 'label': '$avg ★', 'display': avg, 'emoji': '⭐'};
  }

  Widget _buildStarRatingBar(int stars, int count, int total) {
    double progress = total > 0 ? count / total : 0.0;
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        children: [
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('$stars', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF475569))),
              const SizedBox(width: 2),
              const Icon(LucideIcons.star, size: 12, color: Colors.amber),
            ],
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Container(
              height: 8,
              decoration: BoxDecoration(
                color: const Color(0xFFF1F5F9),
                borderRadius: BorderRadius.circular(4),
              ),
              child: FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: progress.clamp(0.0, 1.0),
                child: Container(
                  decoration: BoxDecoration(
                    color: Colors.amber.shade600,
                    borderRadius: BorderRadius.circular(4),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(width: 10),
          SizedBox(
            width: 28,
            child: Text(
              '$count',
              textAlign: TextAlign.right,
              style: const TextStyle(
                fontSize: 11,
                color: Color(0xFF94A3B8),
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildReviewItem(dynamic rawReview) {
    final review = (rawReview is Map) ? Map<String, dynamic>.from(rawReview) : <String, dynamic>{};
    final stars = _ratingToStars(review);
    final date = DateTime.tryParse(review['submitted_at']?.toString() ?? '') ?? DateTime.now();
    final dateStr = '${date.day.toString().padLeft(2, '0')}/${date.month.toString().padLeft(2, '0')}/${date.year}';
    final text = review['review_text']?.toString().trim() ?? '';

    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: List.generate(5, (i) {
                  return Icon(
                    i < stars.round() ? Icons.star_rounded : Icons.star_outline_rounded,
                    size: 16,
                    color: i < stars.round() ? Colors.amber : const Color(0xFFCBD5E1),
                  );
                }),
              ),
              const SizedBox(width: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                decoration: BoxDecoration(
                  color: Colors.amber.shade50,
                  borderRadius: BorderRadius.circular(4),
                  border: Border.all(color: Colors.amber.shade200),
                ),
                child: Text(
                  '${stars.toStringAsFixed(1)} ★',
                  style: TextStyle(
                    fontSize: 10,
                    fontWeight: FontWeight.bold,
                    color: Colors.amber.shade800,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              const Text('Customer', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF334155))),
              const Spacer(),
              Text(dateStr, style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
            ],
          ),
          if (text.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(text, style: const TextStyle(fontSize: 13, color: Color(0xFF334155), height: 1.4)),
          ],
          const SizedBox(height: 8),
          const Divider(height: 1),
        ],
      ),
    );
  }

  void _showAllReviewsModal(BuildContext context, String shopName, List<dynamic> rawReviews) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,
      builder: (modalContext) {
        return _AllReviewsSheet(
          shopName: shopName,
          reviews: rawReviews.map((r) => Map<String, dynamic>.from(r as Map)).toList(),
        );
      },
    );
  }

  Widget _buildCateredVehicleCard(String type) {
    IconData icon;
    String displayType = type;
    final lower = type.toLowerCase();
    if (lower.contains('motor') || lower.contains('bike') || lower.contains('2 wheeler')) {
      icon = LucideIcons.bike;
      displayType = 'Motorcycle';
    } else if (lower.contains('suv') || lower.contains('cuv')) {
      icon = LucideIcons.car;
      displayType = 'SUV / CUV';
    } else if (lower.contains('van') || lower.contains('mpv')) {
      icon = LucideIcons.truck;
      displayType = 'Van / MPV';
    } else if (lower.contains('pickup') || lower.contains('truck')) {
      icon = LucideIcons.truck;
      displayType = 'Pickup / Truck';
    } else {
      icon = LucideIcons.car;
      displayType = 'Sedan / Hatchback';
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
      decoration: BoxDecoration(
        color: const Color(0xFFF0FDFA),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFF0D9488).withOpacity(0.28), width: 1.1),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(5),
            decoration: BoxDecoration(
              color: const Color(0xFF0D9488).withOpacity(0.12),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(icon, size: 14, color: const Color(0xFF0D9488)),
          ),
          const SizedBox(width: 8),
          Text(
            displayType,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: Color(0xFF0F172A),
            ),
          ),
          const SizedBox(width: 6),
          const Icon(LucideIcons.check, size: 12, color: Color(0xFF0D9488)),
        ],
      ),
    );
  }

  Widget _buildRatingBar(String emoji, String label, int count, int total, Color color) {
    double progress = total > 0 ? count / total : 0.0;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(
        children: [
          Text(emoji, style: const TextStyle(fontSize: 16)),
          const SizedBox(width: 8),
          SizedBox(
            width: 72,
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 11,
                color: Color(0xFF94A3B8),
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Container(
              height: 10,
              decoration: BoxDecoration(
                color: const Color(0xFFF1F5F9),
                borderRadius: BorderRadius.circular(5),
              ),
              child: FractionallySizedBox(
                alignment: Alignment.centerLeft,
                widthFactor: progress.clamp(0.0, 1.0),
                child: Container(
                  decoration: BoxDecoration(
                    color: color,
                    borderRadius: BorderRadius.circular(5),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(width: 10),
          SizedBox(
            width: 28,
            child: Text(
              '$count',
              textAlign: TextAlign.right,
              style: const TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.bold,
                color: Color(0xFF475569),
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: Stack(
        children: [
          // Full-screen Map Base Layer
          Positioned.fill(
            child: FlutterMap(
              mapController: _mapController,
              options: MapOptions(
                // Hydrated synchronously from SharedPreferences in initState
                // when a previous fix exists. On first-ever launch this falls
                // back to the regional default.
                initialCenter:
                    MapGeo.sanitizeLatLng(_initialCenter) ?? const LatLng(10.6765, 122.9509),
                initialZoom: MapGeo.sanitizeZoom(_initialZoom) ?? 12.5,
                minZoom: MapGeo.minZoom,
                maxZoom: MapGeo.maxZoom,
                onMapEvent: _handleMapEvent,
                onTap: (_, __) {
                  if (_searchDropdownOpen || _searchFocus.hasFocus) {
                    _searchFocus.unfocus();
                    setState(() => _searchDropdownOpen = false);
                  }
                },
                interactionOptions: const InteractionOptions(
                  flags: InteractiveFlag.all,
                ),
              ),
              children: [
                TileLayer(
                  key: const ValueKey('esri-street-basemap-v1'),
                  urlTemplate: MapTiles.streetUrlTemplate,
                  subdomains: MapTiles.subdomains,
                  userAgentPackageName: MapTiles.userAgentPackageName,
                  // Instant display avoids faded overlap while tiles load (grey wash).
                  tileDisplay: const TileDisplay.instantaneous(),
                  keepBuffer: 1,
                  panBuffer: 1,
                  retinaMode: false,
                  maxNativeZoom: 19,
                  tileProvider: NetworkTileProvider(
                    cachingProvider: kIsWeb
                        ? const DisabledMapCachingProvider()
                        : BuiltInMapCachingProvider.getOrCreateInstance(
                            maxCacheSize: 200 * 1024 * 1024,
                            overrideFreshAge: const Duration(days: 14),
                          ),
                  ),
                ),
                // Route options while customer is choosing
                if (_showRoutePicker && _routeOptions.isNotEmpty)
                  PolylineLayer<Object>(
                    polylines: [
                      for (var i = 0; i < _routeOptions.length; i++)
                        Polyline(
                          points: MapGeo.filterValidPoints(_routeOptions[i].points),
                          strokeWidth: i == (_previewRouteIndex ?? _recommendedRouteIndex) ? 6 : 4,
                          color: i == (_previewRouteIndex ?? _recommendedRouteIndex)
                              ? const Color(0xFF0D9488).withOpacity(0.85)
                              : Colors.white.withOpacity(0.35),
                          borderColor: i == _recommendedRouteIndex
                              ? const Color(0xFF5EEAD4)
                              : Colors.transparent,
                          borderStrokeWidth: i == _recommendedRouteIndex ? 1.5 : 0,
                          strokeCap: StrokeCap.round,
                        ),
                    ],
                  ),
                if (_isNavigating && _routeOptions.length > 1)
                  PolylineLayer<Object>(
                    polylines: [
                      for (var i = 0; i < _routeOptions.length; i++)
                        if (i != _activeRouteIndex)
                          Polyline(
                            points: MapGeo.filterValidPoints(_routeOptions[i].points),
                            strokeWidth: 4,
                            color: Colors.white.withOpacity(0.4),
                            borderColor: const Color(0xFFFBBF24).withOpacity(0.7),
                            borderStrokeWidth: 1.5,
                            strokeCap: StrokeCap.round,
                          ),
                    ],
                  ),
                // Base route line (static, soft)
                if (_isNavigating && _safeRoutePoints.isNotEmpty)
                  PolylineLayer<Object>(
                    polylines: [
                      Polyline(
                        points: _safeRoutePoints,
                        strokeWidth: 8,
                        color: const Color(0xFF0D9488).withOpacity(0.18),
                        borderColor: const Color(0xFF0D9488).withOpacity(0.5),
                        borderStrokeWidth: 2,
                        strokeCap: StrokeCap.round,
                      ),
                    ],
                  ),
                // Flowing animated dashes on top of the route
                if (_isNavigating && _safeRoutePoints.isNotEmpty && _navigationAnimationController != null)
                  AnimatedBuilder(
                    animation: _navigationAnimationController!,
                    builder: (context, child) {
                      return PolylineLayer<Object>(
                        polylines: _buildFlowingDashes(),
                      );
                    },
                  ),
                RepaintBoundary(
                  child: MarkerLayer(
                    // Use the memoized list so panning/zooming doesn't
                    // re-filter `_shopMarkers` and `_layerMarkers` 60×/sec.
                    // The list is only rebuilt when source data, filters,
                    // or zoom buckets change (see _handleMapEvent).
                    markers: _visibleMarkers,
                    rotate: false,
                  ),
                ),
                // User location on top so carwash pins never hide the blue dot.
                if (_currentLocation != null && MapGeo.isValidLatLng(_currentLocation))
                  MarkerLayer(
                    // Map-locked: local "up" = geographic north. Facing cone uses
                    // heading only — never subtract mapRotation here (that was the
                    // double-correction bug when combined with rotate:true).
                    rotate: false,
                    markers: [
                      Marker(
                        point: _currentLocation!,
                        width: _userMarkerSize,
                        height: _userMarkerSize,
                        alignment: _userPinAlignment,
                        rotate: false,
                        child: _UserLocationMarker(
                          heading: _userHeading.isFinite ? _userHeading : 0.0,
                        ),
                      ),
                    ],
                  ),
                const Align(
                  alignment: Alignment.bottomLeft,
                  child: IgnorePointer(
                    child: Padding(
                      padding: EdgeInsets.fromLTRB(8, 0, 8, 8),
                      child: Text(
                        MapTiles.attribution,
                        style: TextStyle(
                          fontSize: 10,
                          color: Color(0xFF334155),
                          height: 1.2,
                          shadows: [
                            Shadow(color: Color(0xFFFFFFFF), blurRadius: 6),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),

              ],
            ),
          ),

          // Floating Top UI Overlay
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              child: Column(
              children: [
                // 1. Header Row (Logo, Notifications, Profile)
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 10, 24, 0),
                  child: Row(
                    children: [
                      GestureDetector(
                        onTap: () async {
                          if (await AuthService().isGuestMode()) {
                            await AuthRequiredSheet.show(
                              context,
                              title: 'Sign in for notifications',
                              message:
                                  'Create an account or sign in to receive booking and queue updates.',
                            );
                            return;
                          }
                          if (!context.mounted) return;
                          await NotificationPanel.show(
                            context,
                            role: 'customer',
                            onCountChanged: (count) {
                              if (mounted) {
                                setState(() {
                                  _unreadNotificationCount = count;
                                  _hasUnreadNotifications = count > 0;
                                });
                              }
                            },
                          );
                          _checkNotifications();
                        },
                        child: Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: const Color(0xFF0F172A).withOpacity(0.95),
                            shape: BoxShape.circle,
                            border: Border.all(color: const Color(0xFF0D9488).withOpacity(0.35), width: 1.2),
                            boxShadow: const [
                              BoxShadow(color: Color(0x33000000), blurRadius: 12, offset: Offset(0, 6)),
                            ],
                          ),
                          child: Stack(
                            clipBehavior: Clip.none,
                            children: [
                              const Icon(LucideIcons.bell, size: 20, color: Color(0xFF0D9488)),
                              if (_hasUnreadNotifications)
                                Positioned(
                                  top: -3,
                                  right: -3,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                                    decoration: BoxDecoration(
                                      color: const Color(0xFFEF4444),
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(color: const Color(0xFF0F172A), width: 1.5),
                                    ),
                                    constraints: const BoxConstraints(minWidth: 14, minHeight: 14),
                                    child: Center(
                                      child: Text(
                                        _unreadNotificationCount > 0
                                            ? (_unreadNotificationCount > 99 ? '99+' : '$_unreadNotificationCount')
                                            : '',
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 8.5,
                                          fontWeight: FontWeight.bold,
                                          height: 1,
                                        ),
                                        textAlign: TextAlign.center,
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                      const Expanded(
                        child: Center(child: WashQueueMapHeaderBrand()),
                      ),
                      GestureDetector(
                        onTap: _navigateToProfile,
                        child: Container(
                          key: ValueKey(_userPhotoUrl),
                          width: 44,
                          height: 44,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(color: const Color(0xFF0D9488), width: 2),
                            boxShadow: [
                              BoxShadow(color: const Color(0xFF0D9488).withOpacity(0.35), blurRadius: 12, offset: const Offset(0, 6)),
                            ],
                            image: DecorationImage(
                              image: (_userPhotoUrl != null && _userPhotoUrl!.isNotEmpty)
                                  ? NetworkImage(_userPhotoUrl!)
                                  : const NetworkImage('https://i.pravatar.cc/150?u=placeholder'),
                              fit: BoxFit.cover,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
                
                const SizedBox(height: 20),

                // 2. Search & Layers Row
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _searchController,
                              focusNode: _searchFocus,
                              textInputAction: TextInputAction.search,
                              cursorColor: const Color(0xFF0D9488),
                              onSubmitted: (_) => _showAllSearchResults(),
                              style: WebTypography.roboto(
                                color: const Color(0xFF0F172A),
                                fontSize: 15,
                                fontWeight: FontWeight.w600,
                              ),
                              decoration: InputDecoration(
                                filled: true,
                                fillColor: Colors.white,
                                hintText: 'Search shops, pee stations, peso vendo...',
                                hintStyle: WebTypography.roboto(
                                  color: const Color(0xFF94A3B8),
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                ),
                                prefixIcon: const Icon(
                                  LucideIcons.search,
                                  size: 20,
                                  color: Color(0xFF0D9488),
                                ),
                                suffixIcon: _searchQuery.isNotEmpty
                                    ? IconButton(
                                        icon: const Icon(
                                          LucideIcons.x,
                                          size: 18,
                                          color: Color(0xFF64748B),
                                        ),
                                        onPressed: () {
                                          _searchController.clear();
                                          _searchFocus.unfocus();
                                          setState(() {
                                            _searchQuery = '';
                                            _searchDropdownOpen = false;
                                          });
                                        },
                                      )
                                    : null,
                                enabledBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(20),
                                  borderSide: BorderSide(
                                    color: const Color(0xFF0D9488)
                                        .withOpacity(_searchFocused ? 0.55 : 0.28),
                                    width: 1.2,
                                  ),
                                ),
                                focusedBorder: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(20),
                                  borderSide: const BorderSide(
                                    color: Color(0xFF0D9488),
                                    width: 1.6,
                                  ),
                                ),
                                border: OutlineInputBorder(
                                  borderRadius: BorderRadius.circular(20),
                                  borderSide: BorderSide(
                                    color: const Color(0xFF0D9488).withOpacity(0.28),
                                    width: 1.2,
                                  ),
                                ),
                                contentPadding:
                                    const EdgeInsets.symmetric(vertical: 15),
                              ),
                            ),
                          ),
                          const SizedBox(width: 12),
                          GestureDetector(
                            onTap: () => _showLayerPicker(context),
                            child: Container(
                              height: 52,
                              width: 52,
                              decoration: BoxDecoration(
                                color: const Color(0xFF0D9488),
                                borderRadius: BorderRadius.circular(15),
                                boxShadow: [
                                  BoxShadow(
                                    color: const Color(0xFF0D9488)
                                        .withOpacity(0.3),
                                    blurRadius: 15,
                                    offset: const Offset(0, 8),
                                  ),
                                ],
                              ),
                              child: const Icon(LucideIcons.layers,
                                  color: Colors.white),
                            ),
                          ),
                        ],
                      ),
                      if (_searchDropdownOpen && _searchQuery.trim().isNotEmpty)
                        _buildSearchSuggestions(),
                      const SizedBox(height: 10),
                      SizedBox(
                        height: 36,
                        child: ListView(
                          scrollDirection: Axis.horizontal,
                          children: [
                            Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: ActionChip(
                                avatar: const Icon(LucideIcons.slidersHorizontal, size: 14, color: Colors.white),
                                label: const Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text('Filters', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Colors.white)),
                                    SizedBox(width: 4),
                                    Icon(LucideIcons.chevronDown, size: 12, color: Colors.white70),
                                  ],
                                ),
                                backgroundColor: const Color(0xFF0D9488),
                                side: const BorderSide(color: Color(0xFF0F766E), width: 1.2),
                                elevation: 2,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                                onPressed: _openFilterChecklistPreferences,
                              ),
                            ),
                            Padding(
                              padding: const EdgeInsets.only(right: 8),
                              child: ActionChip(
                                avatar: const Icon(LucideIcons.sparkles, size: 13, color: Colors.amber),
                                label: const Text('Top 5 Matches', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w800, color: Colors.white)),
                                backgroundColor: const Color(0xFF0F766E),
                                side: const BorderSide(color: Color(0xFF0D9488), width: 1.2),
                                elevation: 2,
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
                                onPressed: _openNearestMatcherDialog,
                              ),
                            ),
                            ..._staticMapFilters.map(_buildMapFilterChip),
                            ..._serviceFilterChips.map(_buildMapFilterChip),
                          ],
                        ),
                      ),
                      _buildNearbyProximityBanner(),
                      if (_activeFilter != 'All' || _isTop5FilterActive)
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Center(
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
                              decoration: BoxDecoration(
                                color: const Color(0xFF0F172A).withValues(alpha: 0.92),
                                borderRadius: BorderRadius.circular(20),
                                border: Border.all(
                                  color: _isTop5FilterActive ? const Color(0xFF14B8A6) : const Color(0xFF2DD4BF),
                                  width: 1.2,
                                ),
                                boxShadow: const [
                                  BoxShadow(color: Colors.black26, blurRadius: 8, offset: Offset(0, 3)),
                                ],
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    _isTop5FilterActive ? LucideIcons.sparkles : LucideIcons.filter,
                                    size: 14,
                                    color: const Color(0xFF2DD4BF),
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    _isTop5FilterActive
                                        ? 'Showing 5 Filtered Car Washes'
                                        : 'Filter active: $_activeFilter',
                                    style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.white),
                                  ),
                                  const SizedBox(width: 10),
                                  InkWell(
                                    onTap: _clearAllFilters,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF0D9488),
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: const [
                                          Icon(LucideIcons.x, size: 12, color: Colors.white),
                                          SizedBox(width: 4),
                                          Text(
                                            'Turn Off Filter',
                                            style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 11),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      if ((_activeFilterPrefs.isCustomFiltered || _activeFilter != 'All') && _getFilteredLocations().where((h) => h.isShop).isEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Center(
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                              decoration: BoxDecoration(
                                color: const Color(0xFF0F172A).withOpacity(0.95),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: const Color(0xFFF43F5E).withOpacity(0.4)),
                                boxShadow: const [
                                  BoxShadow(color: Color(0x33000000), blurRadius: 10, offset: Offset(0, 4)),
                                ],
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(LucideIcons.filterX, size: 15, color: Color(0xFFF43F5E)),
                                  const SizedBox(width: 8),
                                  const Text(
                                    'No car washes match your filters.',
                                    style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 12),
                                  ),
                                  const SizedBox(width: 10),
                                  InkWell(
                                    onTap: _clearAllFilters,
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                      decoration: BoxDecoration(
                                        color: const Color(0xFF0D9488),
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                      child: const Text('Clear Filters', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 11)),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      if (_searchQuery.trim().isNotEmpty && _visibleMarkers.isEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 8),
                          child: Center(
                            child: Container(
                              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                              decoration: BoxDecoration(
                                color: const Color(0xFF0F172A).withOpacity(0.92),
                                borderRadius: BorderRadius.circular(16),
                                border: Border.all(color: Colors.white12),
                                boxShadow: const [
                                  BoxShadow(color: Color(0x33000000), blurRadius: 10, offset: Offset(0, 4)),
                                ],
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(LucideIcons.searchX, size: 15, color: Color(0xFFF87171)),
                                  const SizedBox(width: 8),
                                  Text(
                                    'No locations found for "${_searchQuery.trim()}"',
                                    style: WebTypography.roboto(
                                      color: Colors.white,
                                      fontWeight: FontWeight.w600,
                                      fontSize: 12,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                
                const SizedBox(height: 16),

                if (_loadingRoutes)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(24, 0, 24, 0),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0F172A).withOpacity(0.95),
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: Colors.white12),
                      ),
                      child: const Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Color(0xFF0D9488),
                            ),
                          ),
                          SizedBox(width: 12),
                          Text(
                            'Finding routes…',
                            style: TextStyle(
                              color: Colors.white70,
                              fontWeight: FontWeight.w700,
                              fontSize: 13,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                // Navigation Overlay
                if (_isNavigating)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(24, 0, 24, 0),
                    child: Container(
                      padding: const EdgeInsets.fromLTRB(12, 10, 4, 10),
                      decoration: BoxDecoration(
                        color: const Color(0xFF0F172A).withOpacity(0.95),
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: Colors.white12),
                        boxShadow: const [
                          BoxShadow(color: Colors.black26, blurRadius: 16, offset: Offset(0, 6)),
                        ],
                      ),
                      child: Row(
                        children: [
                          Container(
                            width: 36,
                            height: 36,
                            decoration: BoxDecoration(
                              color: const Color(0xFF0D9488),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            child: const Icon(LucideIcons.navigation, color: Colors.white, size: 18),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Text(
                                  'EN ROUTE',
                                  style: TextStyle(
                                    color: Color(0xFF5EEAD4),
                                    fontSize: 10,
                                    fontWeight: FontWeight.w800,
                                    letterSpacing: 1.2,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '$_eta  ·  $_distance',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 16,
                                    fontWeight: FontWeight.w800,
                                    height: 1.1,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            icon: const Icon(LucideIcons.x, color: Colors.white54, size: 18),
                            onPressed: _stopNavigation,
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
          ),
          
          if (_failCount > 0 && _shopMarkers.isEmpty)
            Positioned(
              left: 16,
              right: 16,
              bottom: 168,
              child: Material(
                color: const Color(0xFF0F172A).withOpacity(0.92),
                borderRadius: BorderRadius.circular(16),
                elevation: 8,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    children: [
                      const Icon(LucideIcons.wifiOff, color: Color(0xFFFBBF24), size: 22),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          kIsWeb
                              ? 'Map data needs the server.\n$_debugMessage\nUse the same URL as this page (localhost or ngrok) with backend running.'
                              : _debugMessage,
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            height: 1.35,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),

          if (_showRoutePicker && _routeOptions.isNotEmpty)
            _buildRoutePickerOverlay(),



          // Show My Location Button
          Positioned(
            bottom: _showRoutePicker ? 210 : 100,
            right: 24,
            child: FloatingActionButton(
              onPressed: _isLocating ? null : _getCurrentLocation,
              backgroundColor: Colors.white,
              mini: true,
              heroTag: 'locate_btn',
              tooltip: 'My Location',
              child: _isLocating
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.2,
                        valueColor: AlwaysStoppedAnimation<Color>(Color(0xFF0D9488)),
                      ),
                    )
                  : const Icon(LucideIcons.locate, color: Color(0xFF0D9488)),
            ),
          ),

          // Compass Reset Button (Only shows when rotated)
          if (_currentRotation != 0)
            Positioned(
              bottom: _showRoutePicker ? 265 : 155,
              right: 24,
              child: FloatingActionButton(
                onPressed: () {
                  _mapController.rotate(0);
                  setState(() => _currentRotation = 0);
                },
                backgroundColor: Colors.white,
                mini: true,
                heroTag: 'compass_btn',
                child: Transform.rotate(
                  angle: -_currentRotation * (math.pi / 180),
                  child: const Icon(LucideIcons.compass, color: Color(0xFF0D9488)),
                ),
              ),
            ),


        ],
      ),
    );
  }

  void _showLayerPicker(BuildContext context) {
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF0F172A),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
      ),
      isScrollControlled: true,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                bottom: MediaQuery.of(context).viewInsets.bottom + 24,
              ),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 32, 24, 24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Center(
                      child: Container(
                        width: 40, height: 4,
                        decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2)),
                      ),
                    ),
                    const SizedBox(height: 24),
                    const Text(
                      'Map Layers',
                      style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: Colors.white),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Toggle visibility for specific service locations.',
                      style: TextStyle(color: Colors.white60),
                    ),
                    const SizedBox(height: 24),
                    _LayerToggle(
                      title: 'Car Wash Businesses',
                      subtitle: 'Full-service shops',
                      icon: LucideIcons.car,
                      value: _showCarWash,
                      onChanged: (val) {
                        setModalState(() => _showCarWash = val);
                        setState(() {
                          _showCarWash = val;
                          _rebuildVisibleMarkers();
                        });
                      },
                    ),
                    _LayerToggle(
                      title: 'Public Pee Stations',
                      subtitle: 'Visibility only',
                      icon: LucideIcons.droplets,
                      value: _showPeeStations,
                      onChanged: (val) {
                        setModalState(() => _showPeeStations = val);
                        setState(() {
                          _showPeeStations = val;
                          _rebuildVisibleMarkers();
                        });
                      },
                    ),
                    _LayerToggle(
                      title: 'Peso Vendo / Self-Service',
                      subtitle: 'Coin-operated carwash',
                      icon: LucideIcons.coins,
                      value: _showPisonet,
                      onChanged: (val) {
                        setModalState(() => _showPisonet = val);
                        setState(() {
                          _showPisonet = val;
                          _rebuildVisibleMarkers();
                        });
                      },
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }
}

class _LayerToggle extends StatelessWidget {
  final String title;
  final String subtitle;
  final IconData icon;
  final bool value;
  final ValueChanged<bool> onChanged;

  const _LayerToggle({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.value,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: () => onChanged(!value),
      borderRadius: BorderRadius.circular(16),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white.withOpacity(0.05),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, color: const Color(0xFF0D9488), size: 24),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.white),
                  ),
                  Text(
                    subtitle,
                    style: const TextStyle(fontSize: 12, color: Colors.white60),
                  ),
                ],
              ),
            ),
            Switch(
              value: value,
              activeColor: const Color(0xFF0D9488),
              onChanged: onChanged,
            ),
          ],
        ),
      ),
    );
  }
}

/// One row inside the search auto-suggest dropdown. Renders a small icon,
/// the place name with highlighted query span, an address subtitle, and
/// distance from the user (when available).
class _SearchSuggestionTile extends StatelessWidget {
  final _MapSearchHit hit;
  final bool isLast;
  final LatLng? currentLocation;
  final bool showDistance;
  final String query;
  final VoidCallback onTap;

  const _SearchSuggestionTile({
    required this.hit,
    required this.isLast,
    required this.currentLocation,
    this.showDistance = true,
    required this.query,
    required this.onTap,
  });

  String _distanceLabel() {
    if (!showDistance) return '';
    if (currentLocation == null) return '';
    if (!currentLocation!.latitude.isFinite || !currentLocation!.longitude.isFinite) return '';
    if (!hit.latitude.isFinite || !hit.longitude.isFinite) return '';
    final km = const Distance().as(
      LengthUnit.Kilometer,
      currentLocation!,
      LatLng(hit.latitude, hit.longitude),
    );
    if (km < 1) return '${(km * 1000).round()} m';
    return '${km.toStringAsFixed(km < 10 ? 1 : 0)} km';
  }

  TextSpan _highlight(String text, String query, TextStyle base) {
    if (query.isEmpty) return TextSpan(text: text, style: base);
    final lower = text.toLowerCase();
    final q = query.toLowerCase();
    final idx = lower.indexOf(q);
    if (idx < 0) return TextSpan(text: text, style: base);
    final highlightStyle = base.copyWith(
      color: const Color(0xFF2DD4BF),
      fontWeight: FontWeight.w800,
    );
    return TextSpan(children: [
      TextSpan(text: text.substring(0, idx), style: base),
      TextSpan(text: text.substring(idx, idx + q.length), style: highlightStyle),
      TextSpan(text: text.substring(idx + q.length), style: base),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final dist = _distanceLabel();
    final accent = hit.accent;
    final shop = hit.shop;
    final matchedService = hit.matchedService;

    return Material(
      color: Colors.transparent,
      child: InkWell(
        // onTapDown fires before TextField unfocus removes the list mid-gesture.
        onTapDown: (_) => onTap(),
        borderRadius: BorderRadius.circular(12),
        child: Container(
          decoration: BoxDecoration(
            border: isLast
                ? null
                : const Border(
                    bottom: BorderSide(color: Color(0x22FFFFFF), width: 0.6),
                  ),
          ),
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: accent.withOpacity(0.18),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: accent.withOpacity(0.4), width: 1),
                ),
                child: Icon(hit.icon, size: 18, color: accent),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    RichText(
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      text: _highlight(
                        hit.title,
                        query,
                        const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                    ),
                    const SizedBox(height: 2),
                    if (matchedService != null) ...[
                      Text(
                        'Service: $matchedService',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Color(0xFF2DD4BF),
                          fontWeight: FontWeight.w600,
                          fontSize: 10,
                        ),
                      ),
                      const SizedBox(height: 2),
                    ] else if (!hit.isShop) ...[
                      Text(
                        hit.categoryLabel,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: accent,
                          fontWeight: FontWeight.w700,
                          fontSize: 10,
                        ),
                      ),
                      const SizedBox(height: 2),
                    ],
                    Text(
                      hit.address.isEmpty ? 'No address' : hit.address,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Color(0xFFCBD5E1),
                        fontWeight: FontWeight.w500,
                        fontSize: 11,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  if (shop != null && shop.isOpen)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: accent,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        'Q: ${shop.queueCount}',
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w800,
                          fontSize: 9,
                        ),
                      ),
                    ),
                  if (dist.isNotEmpty) ...[
                    const SizedBox(height: 2),
                    Text(
                      dist,
                      style: const TextStyle(
                        color: Color(0xFF94A3B8),
                        fontWeight: FontWeight.w700,
                        fontSize: 10,
                      ),
                    ),
                  ],
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Light-theme list row for the full search results bottom sheet.
class _SearchResultListTile extends StatelessWidget {
  final _MapSearchHit hit;
  final LatLng? currentLocation;
  final bool showDistance;
  final VoidCallback onTap;

  const _SearchResultListTile({
    required this.hit,
    required this.currentLocation,
    this.showDistance = true,
    required this.onTap,
  });

  String _distanceLabel() {
    if (!showDistance) return '';
    if (currentLocation == null) return '';
    if (!currentLocation!.latitude.isFinite || !currentLocation!.longitude.isFinite) return '';
    if (!hit.latitude.isFinite || !hit.longitude.isFinite) return '';
    final km = const Distance().as(
      LengthUnit.Kilometer,
      currentLocation!,
      LatLng(hit.latitude, hit.longitude),
    );
    if (km < 1) return '${(km * 1000).round()} m away';
    return '${km.toStringAsFixed(km < 10 ? 1 : 0)} km away';
  }

  @override
  Widget build(BuildContext context) {
    final dist = _distanceLabel();
    final accent = hit.accent;
    final shop = hit.shop;
    final matchedService = hit.matchedService;

    return Material(
      color: const Color(0xFFF8FAFC),
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(14),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: accent.withOpacity(0.15),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(hit.icon, size: 20, color: accent),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      hit.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: WebTypography.roboto(
                        color: const Color(0xFF0F172A),
                        fontWeight: FontWeight.w700,
                        fontSize: 15,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      matchedService != null ? 'Offers: $matchedService' : hit.categoryLabel,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: WebTypography.roboto(
                        color: hit.isShop ? const Color(0xFF0D9488) : accent,
                        fontWeight: FontWeight.w600,
                        fontSize: 12,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      hit.address.isEmpty ? 'No address' : hit.address,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: WebTypography.roboto(
                        color: const Color(0xFF64748B),
                        fontWeight: FontWeight.w500,
                        fontSize: 12,
                      ),
                    ),
                    if (hit.isShop && hit.shop != null && hit.shop!.cateredVehicles.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Row(
                        children: [
                          const Icon(LucideIcons.car, size: 12, color: Color(0xFF0D9488)),
                          const SizedBox(width: 4),
                          Expanded(
                            child: Text(
                              'Caters to: ${hit.shop!.cateredVehicles.join(', ')}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: WebTypography.roboto(
                                color: const Color(0xFF0D9488),
                                fontWeight: FontWeight.w600,
                                fontSize: 11,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                    if (!hit.isShop && hit.operatingHours.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Row(
                        children: [
                          const Icon(LucideIcons.clock, size: 12, color: Color(0xFF0D9488)),
                          const SizedBox(width: 4),
                          Expanded(
                            child: Text(
                              hit.operatingHours,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: WebTypography.roboto(
                                color: const Color(0xFF0D9488),
                                fontWeight: FontWeight.w600,
                                fontSize: 11,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                    if (dist.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        dist,
                        style: WebTypography.roboto(
                          color: const Color(0xFF94A3B8),
                          fontWeight: FontWeight.w600,
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Icon(
                shop == null
                    ? hit.icon
                    : (shop.isOpen ? LucideIcons.checkCircle2 : LucideIcons.clock),
                size: 16,
                color: shop == null
                    ? accent
                    : (shop.isOpen ? const Color(0xFF0D9488) : const Color(0xFF94A3B8)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}


class _UserLocationMarker extends StatefulWidget {
  final double heading;
  const _UserLocationMarker({
    required this.heading,
  });

  @override
  State<_UserLocationMarker> createState() => _UserLocationMarkerState();
}

class _UserLocationMarkerState extends State<_UserLocationMarker> with SingleTickerProviderStateMixin {
  late AnimationController _pulseController;

  @override
  void initState() {
    super.initState();
    _pulseController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 2),
    )..repeat();
  }

  @override
  void dispose() {
    _pulseController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Map-locked marker (rotate: false): local up = geographic north.
    // Positive Transform.rotate is clockwise — matches compass heading.
    final facingRad = facingConeRadians(
      headingDeg: widget.heading,
      mapRotationDeg: 0,
      markerCounterRotated: false,
    );

    return SizedBox(
      width: _ExploreMapScreenState._userMarkerSize,
      height: _ExploreMapScreenState._userMarkerSize,
      child: Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.center,
        children: [
          ScaleTransition(
            scale: Tween(begin: 1.0, end: 2.0).animate(
              CurvedAnimation(parent: _pulseController, curve: Curves.easeOut),
            ),
            child: FadeTransition(
              opacity: Tween(begin: 0.45, end: 0.0).animate(
                CurvedAnimation(parent: _pulseController, curve: Curves.easeOut),
              ),
              child: Container(
                width: 20,
                height: 20,
                decoration: const BoxDecoration(color: Color(0xFF2563EB), shape: BoxShape.circle),
              ),
            ),
          ),
          Transform.rotate(
            angle: facingRad,
            child: Transform.translate(
              // Tip sits just outside the blue dot (rotation stays map-centered).
              offset: const Offset(0, -18),
              child: const Icon(
                Icons.navigation,
                size: 22,
                color: Color(0xFF2563EB),
                shadows: [Shadow(color: Colors.white, blurRadius: 4)],
              ),
            ),
          ),
          Container(
            width: 20,
            height: 20,
            decoration: BoxDecoration(
              color: const Color(0xFF2563EB),
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 3),
              boxShadow: const [
                BoxShadow(color: Color(0x992563EB), blurRadius: 10, offset: Offset(0, 2)),
              ],
            ),
          ),
        ],
      ),
    );
  }
} // _UserLocationMarkerState

/// Soft pulsing bar used as a content placeholder (no spinners).
class _SheetBone extends StatefulWidget {
  final double height;
  final double? width;
  final BorderRadius? borderRadius;

  const _SheetBone({
    required this.height,
    this.width,
    this.borderRadius,
  });

  @override
  State<_SheetBone> createState() => _SheetBoneState();
}

class _SheetBoneState extends State<_SheetBone>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _opacity;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1100),
    )..repeat(reverse: true);
    _opacity = Tween<double>(begin: 0.45, end: 0.9).animate(
      CurvedAnimation(parent: _controller, curve: Curves.easeInOut),
    );
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: _opacity,
      child: Container(
        width: widget.width ?? double.infinity,
        height: widget.height,
        decoration: BoxDecoration(
          color: const Color(0xFFE2E8F0),
          borderRadius: widget.borderRadius ?? BorderRadius.circular(8),
        ),
      ),
    );
  }
}

class _ShopDetailReviewsSkeleton extends StatelessWidget {
  const _ShopDetailReviewsSkeleton();

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const _SheetBone(height: 18, width: 18, borderRadius: BorderRadius.all(Radius.circular(4))),
            const SizedBox(width: 8),
            const Expanded(child: _SheetBone(height: 14)),
            const SizedBox(width: 12),
            _SheetBone(height: 24, width: 88, borderRadius: BorderRadius.circular(20)),
          ],
        ),
        const SizedBox(height: 16),
        const _SheetBone(height: 10, width: 140),
        const SizedBox(height: 12),
        for (var i = 0; i < 5; i++) ...[
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(
              children: [
                const _SheetBone(height: 14, width: 72),
                const SizedBox(width: 10),
                Expanded(
                  child: _SheetBone(
                    height: 8,
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
                const SizedBox(width: 10),
                const _SheetBone(height: 12, width: 24),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _ShopDetailServicesSkeleton extends StatelessWidget {
  const _ShopDetailServicesSkeleton();

  @override
  Widget build(BuildContext context) {
    return Column(
      children: List.generate(3, (i) {
        return Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: const Color(0xFFF1F5F9),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Row(
            children: [
              _SheetBone(height: 16, width: 16, borderRadius: BorderRadius.circular(8)),
              const SizedBox(width: 10),
              const Expanded(child: _SheetBone(height: 14)),
              const SizedBox(width: 12),
              const _SheetBone(height: 14, width: 40),
            ],
          ),
        );
      }),
    );
  }
}

class _ShopDetailHoursSkeleton extends StatelessWidget {
  const _ShopDetailHoursSkeleton();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        children: List.generate(7, (i) {
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 5),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _SheetBone(height: 12, width: i == 0 ? 72 : 40),
                _SheetBone(height: 12, width: i.isEven ? 90 : 56),
              ],
            ),
          );
        }),
      ),
    );
  }
}

class _AllReviewsSheet extends StatefulWidget {
  final String shopName;
  final List<Map<String, dynamic>> reviews;

  const _AllReviewsSheet({
    required this.shopName,
    required this.reviews,
  });

  @override
  State<_AllReviewsSheet> createState() => _AllReviewsSheetState();
}

class _AllReviewsSheetState extends State<_AllReviewsSheet> {
  String _selectedRating = 'All';

  double _ratingToStars(dynamic r) {
    if (r is! Map) return 4.0;
    final raw = (r['emoji_rating'] ?? r['rating'] ?? '').toString().trim();
    final numVal = double.tryParse(raw);
    if (numVal != null && numVal >= 1.0 && numVal <= 5.0) return numVal;
    switch (raw) {
      case 'Excellent': return 5.0;
      case 'Good': return 4.0;
      case 'Fair':
      case 'Neutral': return 3.0;
      case 'Poor': return 2.0;
      case 'Very Poor': return 1.0;
      default: return 4.0;
    }
  }

  List<Map<String, dynamic>> get _filteredReviews {
    if (_selectedRating == 'All') return widget.reviews;
    return widget.reviews.where((r) {
      final stars = _ratingToStars(r);
      switch (_selectedRating) {
        case '5 ★': return stars >= 4.5;
        case '4 ★': return stars >= 3.5 && stars < 4.5;
        case '3 ★': return stars >= 2.5 && stars < 3.5;
        case '2 ★': return stars >= 1.5 && stars < 2.5;
        case '1 ★': return stars < 1.5;
        default: return true;
      }
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    double ratingToStars(dynamic r) {
      if (r is! Map) return 4.0;
      final raw = (r['emoji_rating'] ?? r['rating'] ?? '').toString().trim();
      final numVal = double.tryParse(raw);
      if (numVal != null && numVal >= 1.0 && numVal <= 5.0) return numVal;
      switch (raw) {
        case 'Excellent': return 5.0;
        case 'Good': return 4.0;
        case 'Fair':
        case 'Neutral': return 3.0;
        case 'Poor': return 2.0;
        case 'Very Poor': return 1.0;
        default: return 4.0;
      }
    }

    final filters = [
      {'label': 'All', 'badge': '${widget.reviews.length}'},
      {'label': '5 ★', 'badge': '${widget.reviews.where((r) => ratingToStars(r) >= 4.5).length}'},
      {'label': '4 ★', 'badge': '${widget.reviews.where((r) => ratingToStars(r) >= 3.5 && ratingToStars(r) < 4.5).length}'},
      {'label': '3 ★', 'badge': '${widget.reviews.where((r) => ratingToStars(r) >= 2.5 && ratingToStars(r) < 3.5).length}'},
      {'label': '2 ★', 'badge': '${widget.reviews.where((r) => ratingToStars(r) >= 1.5 && ratingToStars(r) < 2.5).length}'},
      {'label': '1 ★', 'badge': '${widget.reviews.where((r) => ratingToStars(r) < 1.5).length}'},
    ];

    return DraggableScrollableSheet(
      initialChildSize: 0.85,
      minChildSize: 0.5,
      maxChildSize: 0.95,
      builder: (context, scrollController) {
        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
            child: Container(
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(24),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(0.15),
                    blurRadius: 24,
                    offset: const Offset(0, 8),
                  ),
                ],
              ),
              child: Column(
                children: [
                  // Drag Handle & Header
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 14, 12, 10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Center(
                          child: Container(
                            width: 38,
                            height: 4,
                            decoration: BoxDecoration(
                              color: const Color(0xFFCBD5E1),
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      const Icon(LucideIcons.messageSquare, size: 18, color: Color(0xFF0D9488)),
                                      const SizedBox(width: 8),
                                      Text(
                                        'All Reviews (${widget.reviews.length})',
                                        style: const TextStyle(
                                          fontSize: 18,
                                          fontWeight: FontWeight.bold,
                                          color: Color(0xFF0F172A),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    widget.shopName,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      color: Color(0xFF64748B),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              icon: const Icon(Icons.close, color: Color(0xFF64748B)),
                              onPressed: () => Navigator.pop(context),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),

                  // Rating Filter Chips
                  SizedBox(
                    height: 38,
                    child: ListView.separated(
                      padding: const EdgeInsets.symmetric(horizontal: 20),
                      scrollDirection: Axis.horizontal,
                      itemCount: filters.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 8),
                      itemBuilder: (context, idx) {
                        final f = filters[idx];
                        final label = f['label']!;
                        final isSelected = _selectedRating == label;
                        final emoji = f['emoji'];
                        final badge = f['badge'] ?? '0';

                        return GestureDetector(
                          onTap: () => setState(() => _selectedRating = label),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                            decoration: BoxDecoration(
                              color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFF1F5F9),
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(
                                color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFE2E8F0),
                              ),
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                if (emoji != null) ...[
                                  Text(emoji, style: const TextStyle(fontSize: 12)),
                                  const SizedBox(width: 4),
                                ],
                                Text(
                                  label == 'All' ? 'All ($badge)' : '$label ($badge)',
                                  style: TextStyle(
                                    fontSize: 12,
                                    fontWeight: isSelected ? FontWeight.bold : FontWeight.w600,
                                    color: isSelected ? Colors.white : const Color(0xFF475569),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),

                  const SizedBox(height: 12),
                  const Divider(height: 1, color: Color(0xFFF1F5F9)),

                  // Scrollable Review List
                  Expanded(
                    child: _filteredReviews.isEmpty
                        ? Center(
                            child: Padding(
                              padding: const EdgeInsets.all(24.0),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(LucideIcons.messageCircle, size: 40, color: Color(0xFFCBD5E1)),
                                  const SizedBox(height: 10),
                                  Text(
                                    'No ${_selectedRating == "All" ? "" : "${_selectedRating.toLowerCase()} "}reviews found.',
                                    style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 13),
                                  ),
                                ],
                              ),
                            ),
                          )
                        : ListView.separated(
                            controller: scrollController,
                            padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
                            itemCount: _filteredReviews.length,
                            separatorBuilder: (_, __) => const Padding(
                              padding: EdgeInsets.symmetric(vertical: 12),
                              child: Divider(height: 1, color: Color(0xFFF1F5F9)),
                            ),
                            itemBuilder: (context, index) {
                              final review = _filteredReviews[index];
                              return _buildFullReviewCard(review);
                            },
                          ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildFullReviewCard(Map<String, dynamic> review) {
    final stars = _ratingToStars(review);
    final date = DateTime.tryParse(review['submitted_at']?.toString() ?? '') ?? DateTime.now();
    final dateStr = '${date.day.toString().padLeft(2, '0')}/${date.month.toString().padLeft(2, '0')}/${date.year}';
    final text = review['review_text']?.toString().trim() ?? '';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Row(
              mainAxisSize: MainAxisSize.min,
              children: List.generate(5, (i) {
                return Icon(
                  i < stars.round() ? Icons.star_rounded : Icons.star_outline_rounded,
                  size: 18,
                  color: i < stars.round() ? Colors.amber : const Color(0xFFCBD5E1),
                );
              }),
            ),
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
              decoration: BoxDecoration(
                color: Colors.amber.shade50,
                borderRadius: BorderRadius.circular(4),
                border: Border.all(color: Colors.amber.shade200),
              ),
              child: Text(
                '${stars.toStringAsFixed(1)} ★',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.bold,
                  color: Colors.amber.shade800,
                ),
              ),
            ),
            const SizedBox(width: 8),
            const Text(
              'Customer',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF1E293B)),
            ),
            const Spacer(),
            Text(
              dateStr,
              style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
            ),
          ],
        ),
        if (text.isNotEmpty) ...[
          const SizedBox(height: 8),
          Text(
            text,
            style: const TextStyle(fontSize: 13, color: Color(0xFF334155), height: 1.4),
          ),
        ],
      ],
    );
  }}


