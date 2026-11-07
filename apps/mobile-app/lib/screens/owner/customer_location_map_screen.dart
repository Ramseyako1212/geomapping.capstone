import 'dart:async';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../config/live_location_config.dart';
import '../../config/map_tiles.dart';
import '../../services/map_route_service.dart';
import '../../services/owner_dashboard_service.dart';
import '../../utils/map_geo.dart';
import '../../services/supabase_service.dart';
import '../../widgets/map_location_dot.dart';

class _OwnerRouteOption {
  final int index;
  final List<LatLng> points;
  final double distanceMeters;
  final double durationSeconds;

  const _OwnerRouteOption({
    required this.index,
    required this.points,
    required this.distanceMeters,
    required this.durationSeconds,
  });

  String get distanceLabel {
    if (distanceMeters >= 1000) {
      return '${(distanceMeters / 1000).toStringAsFixed(1)} km';
    }
    return '${distanceMeters.round()} m';
  }

  String get durationLabel => '~${(durationSeconds / 60).ceil()} min';
}

class CustomerLocationMapScreen extends StatefulWidget {
  final String queueId;
  final String customerName;

  const CustomerLocationMapScreen({
    super.key,
    required this.queueId,
    required this.customerName,
  });

  @override
  State<CustomerLocationMapScreen> createState() => _CustomerLocationMapScreenState();
}

class _CustomerLocationMapScreenState extends State<CustomerLocationMapScreen>
    with WidgetsBindingObserver {
  static const Color _shopColor = Color(0xFF0D9488);
  static const Color _customerColor = Color(0xFF2563EB);
  static const double _shopMarkerW = 48;
  static const double _shopMarkerH = 54;
  static const double _customerMarkerBox = 40;
  static Duration get _liveMaxAge => LiveLocationConfig.liveMaxAge;

  final OwnerDashboardService _service = OwnerDashboardService();
  final MapRouteService _routeService = MapRouteService();
  final MapController _mapCtrl = MapController();

  SupabaseClient? get _sb => SupabaseService.clientOrNull;

  LatLng? _shopLocation;
  LatLng? _customerLocation;
  List<LatLng> _routePoints = [];
  List<_OwnerRouteOption> _routeAlternatives = [];
  int _recommendedIndex = 0;
  bool _isCustomerNavigating = false;
  double? _routeDistanceMeters;
  double? _routeDurationSeconds;
  bool _usingCustomerRouteData = false;
  LatLng? _lastRouteOrigin;
  int _routeRequestId = 0;
  bool _isLoadingRoute = false;
  bool _isLoading = true;
  bool _isWalkin = false;
  bool _hasCustomerId = false;
  String? _errorMessage;
  DateTime? _lastUpdate;
  DateTime? _lastSeenAt;
  LatLng? _lastSeenLocation;
  DateTime? _lastRealtimeAt;
  RealtimeChannel? _channel;
  Timer? _pollTimer;
  Timer? _routeDebounce;
  Timer? _routeRetryTimer;
  bool _appInForeground = true;
  bool _mapReady = false;
  String? _shopName;
  String _permissionStatus = 'pending'; // 'pending' | 'accepted' | 'rejected'

  bool _isLocationLive(DateTime? updatedAt) {
    if (updatedAt == null) return false;
    return DateTime.now().difference(updatedAt) <= _liveMaxAge;
  }

  bool _hasFreshRealtime() {
    if (_lastRealtimeAt == null) return false;
    return DateTime.now().difference(_lastRealtimeAt!) <= _liveMaxAge;
  }

  LatLng get _mapInitialCenter {
    final c = _customerLocation ?? _shopLocation ?? const LatLng(10.6765, 122.9509);
    return MapGeo.sanitizeLatLng(c) ?? const LatLng(10.6765, 122.9509);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _fetchInitialData();
    _pollTimer = Timer.periodic(
      LiveLocationConfig.ownerPollInterval,
      (_) {
        if (_appInForeground) _pollCustomerLocation();
      },
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final wasForeground = _appInForeground;
    _appInForeground = state == AppLifecycleState.resumed;
    if (!wasForeground && _appInForeground) {
      _pollCustomerLocation();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pollTimer?.cancel();
    _pollTimer = null;
    _routeDebounce?.cancel();
    _routeDebounce = null;
    _routeRetryTimer?.cancel();
    _routeRetryTimer = null;
    _mapReady = false;
    final channel = _channel;
    _channel = null;
    if (channel != null) {
      _sb?.removeChannel(channel);
    }
    _mapCtrl.dispose();
    super.dispose();
  }

  List<LatLng> _coordsToPoints(List<dynamic>? coords) {
    if (coords == null || coords.length < 2) return const [];
    return MapGeo.filterValidPoints(
      coords.map((c) {
        final pair = c as List<dynamic>;
        return LatLng(
          (pair[1] as num).toDouble(),
          (pair[0] as num).toDouble(),
        );
      }),
    );
  }

  void _applyNavigationPayload(Map<String, dynamic>? data) {
    if (data == null) return;

    final isNavigating = data['is_navigating'] == true;
    final recommended = (data['recommended_index'] as num?)?.toInt() ?? 0;
    final altRaw = data['route_alternatives'] as List<dynamic>?;
    final selectedRaw = data['selected_route'] as Map<String, dynamic>?;

    final alternatives = <_OwnerRouteOption>[];
    if (!isNavigating && altRaw != null) {
      for (var i = 0; i < altRaw.length; i++) {
        final row = altRaw[i] as Map<String, dynamic>;
        final points = _coordsToPoints(row['coordinates'] as List<dynamic>?);
        if (points.length < 2) continue;
        alternatives.add(
          _OwnerRouteOption(
            index: (row['index'] as num?)?.toInt() ?? i,
            points: points,
            distanceMeters: (row['distance_m'] as num?)?.toDouble() ?? 0,
            durationSeconds: (row['duration_s'] as num?)?.toDouble() ?? 0,
          ),
        );
      }
    }

    if (!mounted) return;
    setState(() {
      _isCustomerNavigating = isNavigating;
      _recommendedIndex = recommended;
      _routeAlternatives = alternatives;
      _isLoadingRoute = false;

      if (isNavigating && selectedRaw != null) {
        final points = _coordsToPoints(selectedRaw['coordinates'] as List<dynamic>?);
        if (points.length >= 2) {
          _usingCustomerRouteData = true;
          _routePoints = points;
          _routeDistanceMeters = (selectedRaw['distance_m'] as num?)?.toDouble();
          _routeDurationSeconds = (selectedRaw['duration_s'] as num?)?.toDouble();
        }
      } else if (!isNavigating && alternatives.isNotEmpty) {
        _usingCustomerRouteData = true;
        _routePoints = [];
        _routeDistanceMeters = alternatives[recommended.clamp(0, alternatives.length - 1)].distanceMeters;
        _routeDurationSeconds = alternatives[recommended.clamp(0, alternatives.length - 1)].durationSeconds;
      } else if (!isNavigating && alternatives.isEmpty && selectedRaw == null) {
        _usingCustomerRouteData = false;
        _routePoints = [];
        _routeDistanceMeters = null;
        _routeDurationSeconds = null;
      }
    });

    if (_usingCustomerRouteData) {
      _routeRetryTimer?.cancel();
      _routeRetryTimer = null;
    }
  }

  Future<void> _pollCustomerLocation() async {
    if (!mounted || _isWalkin || !_hasCustomerId) return;
    final res = await _service.getCustomerLocationData(widget.queueId);
    if (res['status'] != 'success' || !mounted) return;
    final data = res['data'] as Map<String, dynamic>?;
    _applyNavigationPayload(data);
    final loc = data?['customer_location'] as Map<String, dynamic>?;
    if (loc == null) {
      if (_hasFreshRealtime() && _customerLocation != null) return;
      if (!mounted) return;
      setState(() {
        _customerLocation = null;
        _lastSeenLocation = null;
        _lastSeenAt = null;
        _lastUpdate = null;
        if (!_usingCustomerRouteData) {
          _routePoints = [];
        }
      });
      return;
    }
    _applyLocationPayload(loc);
  }

  void _applyLocationPayload(Map<String, dynamic>? loc, {bool forceLive = false}) {
    if (loc == null) {
      if (_hasFreshRealtime() && _customerLocation != null) return;
      if (!mounted) return;
      setState(() {
        _customerLocation = null;
        _lastSeenLocation = null;
        _lastSeenAt = null;
        _lastUpdate = null;
        if (!_usingCustomerRouteData) {
          _routePoints = [];
        }
      });
      return;
    }
    final lat = double.tryParse(loc['latitude']?.toString() ?? '');
    final lng = double.tryParse(loc['longitude']?.toString() ?? '');
    if (lat == null || lng == null || !MapGeo.isValidCoord(lat, lng)) return;
    DateTime? updatedAt;
    final raw = loc['location_updated_at']?.toString();
    if (raw != null && raw.isNotEmpty) {
      updatedAt = DateTime.tryParse(raw);
    }
    final serverLive = loc['is_live'] == true;
    _setCustomerLocation(
      lat,
      lng,
      updatedAt: updatedAt,
      forceLive: forceLive || serverLive || _hasFreshRealtime(),
    );
  }

  bool _positionMoved(LatLng? previous, double lat, double lng) {
    if (previous == null) return true;
    final moved = const Distance().as(
      LengthUnit.Meter,
      previous,
      LatLng(lat, lng),
    );
    return moved >= 1;
  }

  void _setCustomerLocation(
    double lat,
    double lng, {
    DateTime? updatedAt,
    bool forceLive = false,
  }) {
    if (!mounted) return;
    if (forceLive) {
      _lastRealtimeAt = DateTime.now();
    }
    final at = updatedAt ?? (forceLive ? DateTime.now() : null);
    final live = forceLive || _isLocationLive(at);
    final wasEmpty = _customerLocation == null;
    final moved = _positionMoved(_customerLocation, lat, lng);
    final timestampChanged = at != _lastUpdate;
    if (!wasEmpty && !moved && !timestampChanged && live == (_customerLocation != null)) {
      return;
    }
    setState(() {
      _lastSeenAt = at;
      _lastSeenLocation = LatLng(lat, lng);
      _lastUpdate = at;
      if (live) {
        _customerLocation = LatLng(lat, lng);
      } else {
        _customerLocation = null;
        if (!_usingCustomerRouteData) {
          _routePoints = [];
          _routeAlternatives = [];
          _routeDistanceMeters = null;
          _routeDurationSeconds = null;
        }
      }
    });
    if (live) {
      if (wasEmpty) _scheduleMapCamera();
      _scheduleDrivingRouteFetch();
    } else {
      _scheduleMapCamera(shopOnly: true);
    }
  }

  void _scheduleMapCamera({bool shopOnly = false}) {
    if (!_mapReady) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || !_mapReady) return;
      try {
        if (shopOnly && _shopLocation != null) {
          final center = MapGeo.sanitizeLatLng(_shopLocation!);
          if (center != null) {
            _mapCtrl.move(center, MapGeo.sanitizeZoom(15.0) ?? 15.0);
          }
          return;
        }
        _fitToBounds();
      } catch (e) {
        debugPrint('[TrackingMap] camera move failed: $e');
      }
    });
  }

  void _onMapReady() {
    if (_mapReady) return;
    _mapReady = true;
    _scheduleMapCamera(shopOnly: _customerLocation == null && _shopLocation != null);
  }

  void _scheduleDrivingRouteFetch() {
    if (_usingCustomerRouteData) return;
    _routeDebounce?.cancel();
    _routeDebounce = Timer(const Duration(milliseconds: 350), () {
      if (mounted) _fetchDrivingRoute();
    });
  }

  void _scheduleRouteRetry() {
    _routeRetryTimer?.cancel();
    _routeRetryTimer = Timer(const Duration(seconds: 2), () {
      if (!mounted) return;
      _fetchDrivingRoute(force: true);
    });
  }

  Future<void> _fetchDrivingRoute({bool force = false}) async {
    if (_usingCustomerRouteData) return;
    final shop = _shopLocation;
    final customer = _customerLocation;
    if (shop == null || customer == null) return;

    if (!force && _lastRouteOrigin != null) {
      final moved = const Distance().as(
        LengthUnit.Meter,
        _lastRouteOrigin!,
        customer,
      );
      if (moved < LiveLocationConfig.ownerRouteRefetchMeters && _routePoints.length >= 2) {
        return;
      }
    }

    final requestId = ++_routeRequestId;
    final hadRoute = _routePoints.length >= 2;
    if (mounted && !hadRoute) setState(() => _isLoadingRoute = true);

    final result = await _routeService.fetchDrivingRoute(
      from: customer,
      to: shop,
    );

    if (!mounted || requestId != _routeRequestId) return;

    if (result != null) {
      _routeRetryTimer?.cancel();
      _routeRetryTimer = null;
      setState(() {
        _isLoadingRoute = false;
        _routePoints = result.points;
        _routeDistanceMeters = result.distanceMeters;
        _routeDurationSeconds = result.durationSeconds;
        _lastRouteOrigin = customer;
      });
      return;
    }

    if (!hadRoute) {
      setState(() => _isLoadingRoute = false);
      _scheduleRouteRetry();
    }
  }

  Future<void> _fetchInitialData() async {
    if (!mounted) return;
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    if (_channel != null) {
      await _sb?.removeChannel(_channel!);
      _channel = null;
    }
    if (!mounted) return;

    final res = await _service.getCustomerLocationData(widget.queueId);

    if (res['status'] != 'success') {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = res['message']?.toString() ?? 'Failed to load tracking data';
      });
      return;
    }

    final data = res['data'] as Map<String, dynamic>;
    final shop = data['shop'] as Map<String, dynamic>?;
    final customerId = data['customer_id'] as String?;
    _isWalkin = data['is_walkin'] == true;
    _hasCustomerId = customerId != null && customerId.isNotEmpty;
    _applyNavigationPayload(data);

    if (shop != null) {
      if (shop['shop_name'] != null) {
        _shopName = shop['shop_name'].toString();
      }
      if (shop['latitude'] != null && shop['longitude'] != null) {
        final slat = double.tryParse(shop['latitude'].toString());
        final slng = double.tryParse(shop['longitude'].toString());
        if (slat != null && slng != null && MapGeo.isValidCoord(slat, slng)) {
          _shopLocation = MapGeo.sanitizeLatLng(LatLng(slat, slng));
        }
      }
    }

    final loc = data['customer_location'] as Map<String, dynamic>?;
    if (loc != null && loc['latitude'] != null && loc['longitude'] != null) {
      final lat = double.parse(loc['latitude'].toString());
      final lng = double.parse(loc['longitude'].toString());
      DateTime? updatedAt;
      final raw = loc['location_updated_at']?.toString();
      if (raw != null && raw.isNotEmpty) updatedAt = DateTime.tryParse(raw);
      _lastSeenAt = updatedAt;
      _lastSeenLocation = LatLng(lat, lng);
      _lastUpdate = updatedAt;
      if (loc['is_live'] == true || _isLocationLive(updatedAt)) {
        _customerLocation = LatLng(lat, lng);
      } else {
        _customerLocation = null;
      }
    } else {
      _customerLocation = null;
      _lastSeenAt = null;
      _lastSeenLocation = null;
      _lastUpdate = null;
    }

    if (!mounted) return;
    if (customerId != null && customerId.isNotEmpty) {
      _subscribeToLocation(customerId);
    }

    if (!mounted) return;
    setState(() => _isLoading = false);
    if (_customerLocation != null) {
      if (!_usingCustomerRouteData) {
        await _fetchDrivingRoute();
      }
      if (!mounted) return;
      _scheduleMapCamera();
    } else if (_routePoints.length >= 2 || _routeAlternatives.isNotEmpty) {
      _scheduleMapCamera();
    } else {
      _scheduleMapCamera(shopOnly: _shopLocation != null);
    }
  }

  Future<void> _sendLocationPermissionRequest({bool showFeedback = false}) async {
    if (_channel == null) return;
    try {
      await _channel!.sendBroadcastMessage(
        event: 'location_permission_request',
        payload: {
          'queue_id': widget.queueId,
          'shop_name': _shopName ?? 'Car Wash Shop',
          'timestamp': DateTime.now().toIso8601String(),
        },
      );
      if (mounted) {
        setState(() {
          if (_permissionStatus == 'rejected') {
            _permissionStatus = 'pending';
          }
        });
        if (showFeedback) {
          ScaffoldMessenger.maybeOf(context)?.showSnackBar(
            SnackBar(
              content: Text('Location permission request sent to ${widget.customerName}.'),
              backgroundColor: const Color(0xFF0D9488),
              duration: const Duration(seconds: 2),
            ),
          );
        }
      }
    } catch (e) {
      debugPrint('[TrackingMap] permission request send failed: $e');
    }
  }

  void _subscribeToLocation(String customerId) {
    if (!mounted) return;
    final sb = _sb;
    if (sb == null) {
      if (!mounted) return;
      setState(() {
        _errorMessage =
            'Live tracking requires Supabase. Rebuild with SUPABASE_URL and SUPABASE_ANON_KEY.';
      });
      return;
    }
    final channelName = 'customer-location:$customerId';
    _channel = sb.channel(channelName);

    _channel!
        .onBroadcast(
          event: 'location_update',
          callback: (payload) {
            if (!mounted) return;
            final lat = double.tryParse(payload['latitude']?.toString() ?? '');
            final lng = double.tryParse(payload['longitude']?.toString() ?? '');
            if (lat == null || lng == null) return;
            _permissionStatus = 'accepted';
            _setCustomerLocation(lat, lng, updatedAt: DateTime.now(), forceLive: true);
          },
        )
        .onBroadcast(
          event: 'location_permission_response',
          callback: (payload) {
            if (!mounted) return;
            final status = payload['status']?.toString();
            if (status == 'rejected') {
              setState(() {
                _permissionStatus = 'rejected';
                _customerLocation = null;
                _lastSeenLocation = null;
                _lastSeenAt = null;
                _lastUpdate = null;
              });
            } else if (status == 'accepted') {
              setState(() {
                _permissionStatus = 'accepted';
              });
            }
          },
        )
        .subscribe((status, [error]) {
          if (status == RealtimeSubscribeStatus.subscribed &&
              _customerLocation == null &&
              !_isWalkin) {
            _sendLocationPermissionRequest();
          }
        });
  }

  void _fitToBounds() {
    if (!mounted || !_mapReady) return;
    if (_shopLocation == null && _customerLocation == null && _routeAlternatives.isEmpty) return;

    final fitPoints = <LatLng>[];
    if (_isCustomerNavigating) {
      fitPoints.addAll(MapGeo.filterValidPoints(_routePoints));
    } else {
      for (final route in _routeAlternatives) {
        fitPoints.addAll(route.points);
      }
    }
    if (_shopLocation != null) fitPoints.add(_shopLocation!);
    if (_customerLocation != null) fitPoints.add(_customerLocation!);

    final routeFit = MapGeo.filterValidPoints(fitPoints);
    if (routeFit.length >= 2) {
      _mapCtrl.fitCamera(
        CameraFit.bounds(
          bounds: LatLngBounds.fromPoints(routeFit),
          padding: const EdgeInsets.fromLTRB(60, 140, 60, 160),
        ),
      );
      return;
    }

    if (_shopLocation != null && _customerLocation != null) {
      final bounds = LatLngBounds.fromPoints([_shopLocation!, _customerLocation!]);
      _mapCtrl.fitCamera(
        CameraFit.bounds(
          bounds: bounds,
          padding: const EdgeInsets.fromLTRB(60, 140, 60, 160),
        ),
      );
    } else {
      final target = MapGeo.sanitizeLatLng(_customerLocation ?? _shopLocation!);
      if (target != null) {
        _mapCtrl.move(target, MapGeo.sanitizeZoom(15.0) ?? 15.0);
      }
    }
  }

  List<LatLng> get _polylinePoints {
    if (_isCustomerNavigating) {
      final route = _routePoints;
      if (route.length < 2) return const [];
      final customer = _customerLocation;
      if (customer == null) return route;
      final gap = const Distance().as(LengthUnit.Meter, route.first, customer);
      if (gap > 20) return [customer, ...route];
      return route;
    }
    return const [];
  }

  List<Polyline> get _routePolylines {
    if (_isCustomerNavigating && _polylinePoints.length >= 2) {
      return [
        Polyline(
          points: _polylinePoints,
          color: const Color(0xFF0D9488).withValues(alpha: 0.9),
          strokeWidth: 5,
          borderStrokeWidth: 1.5,
          borderColor: Colors.white.withValues(alpha: 0.7),
        ),
      ];
    }

    if (!_isCustomerNavigating && _routeAlternatives.isNotEmpty) {
      return [
        for (var i = 0; i < _routeAlternatives.length; i++)
          Polyline(
            points: _routeAlternatives[i].points,
            strokeWidth: i == _recommendedIndex ? 5 : 3.5,
            color: i == _recommendedIndex
                ? const Color(0xFF0D9488).withValues(alpha: 0.9)
                : Colors.white.withValues(alpha: 0.45),
            borderStrokeWidth: i == _recommendedIndex ? 1.5 : 0,
            borderColor: i == _recommendedIndex
                ? const Color(0xFF5EEAD4).withValues(alpha: 0.9)
                : Colors.transparent,
          ),
      ];
    }

    if (_polylinePoints.length >= 2) {
      return [
        Polyline(
          points: _polylinePoints,
          color: _customerColor.withValues(alpha: 0.85),
          strokeWidth: 4.5,
          borderStrokeWidth: 1.5,
          borderColor: Colors.white.withValues(alpha: 0.7),
        ),
      ];
    }

    return const [];
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        leading: IconButton(
          icon: const Icon(LucideIcons.arrowLeft),
          onPressed: () => Navigator.of(context).pop(),
        ),
        title: Text('Tracking: ${widget.customerName}'),
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF0F172A),
        elevation: 0,
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(LucideIcons.refreshCw, size: 18),
            onPressed: _isLoading ? null : _fetchInitialData,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : _errorMessage != null
              ? _buildErrorState()
              : Stack(
                  children: [
                    Positioned.fill(
                      child: FlutterMap(
                        mapController: _mapCtrl,
                        options: MapOptions(
                          initialCenter: _mapInitialCenter,
                          initialZoom: MapGeo.sanitizeZoom(15.0) ?? 15.0,
                          minZoom: MapGeo.minZoom,
                          maxZoom: MapGeo.maxZoom,
                          onMapReady: _onMapReady,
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
                            tileDisplay: const TileDisplay.instantaneous(),
                            keepBuffer: 2,
                            panBuffer: 1,
                            retinaMode: false,
                            maxNativeZoom: 19,
                            tileProvider: NetworkTileProvider(
                              cachingProvider: kIsWeb
                                  ? const DisabledMapCachingProvider()
                                  : BuiltInMapCachingProvider.getOrCreateInstance(
                                      maxCacheSize: 80 * 1024 * 1024,
                                    ),
                            ),
                          ),
                        if (_routePolylines.isNotEmpty)
                          PolylineLayer(
                            polylines: _routePolylines,
                          ),
                        MarkerLayer(
                          markers: [
                            if (_shopLocation != null)
                              Marker(
                                point: _shopLocation!,
                                width: _shopMarkerW,
                                height: _shopMarkerH,
                                alignment: Marker.computePixelAlignment(
                                  width: _shopMarkerW,
                                  height: _shopMarkerH,
                                  left: _shopMarkerW / 2,
                                  top: _shopMarkerH - 6,
                                ),
                                child: RepaintBoundary(child: _buildShopMarker()),
                              ),
                            if (_customerLocation != null)
                              Marker(
                                point: _customerLocation!,
                                width: _customerMarkerBox,
                                height: _customerMarkerBox,
                                alignment: Alignment.center,
                                child: RepaintBoundary(child: _buildCustomerMarker()),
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
                    Positioned(
                      top: 20,
                      left: 20,
                      right: 20,
                      child: _buildStatusBanner(),
                    ),
                    if (!_isCustomerNavigating && _routeAlternatives.length > 1)
                      Positioned(
                        left: 20,
                        right: 20,
                        bottom: 24,
                        child: _buildRouteOptionsPanel(),
                      ),
                    Positioned(
                      bottom: 24,
                      right: 20,
                      child: FloatingActionButton(
                        heroTag: 'fit_bounds',
                        mini: true,
                        backgroundColor: Colors.white,
                        onPressed: (_shopLocation == null &&
                                _customerLocation == null &&
                                _routeAlternatives.isEmpty &&
                                _routePoints.length < 2)
                            ? null
                            : _fitToBounds,
                        child: const Icon(LucideIcons.scan, color: Color(0xFF0F172A), size: 18),
                      ),
                    ),
                  ],
                ),
    );
  }

  Widget _buildRouteOptionsPanel() {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [
          BoxShadow(color: Color(0x14000000), blurRadius: 14, offset: Offset(0, 6)),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text(
            'ROUTE OPTIONS',
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w900,
              color: Color(0xFF0D9488),
              letterSpacing: 1.2,
            ),
          ),
          const SizedBox(height: 8),
          ...List.generate(_routeAlternatives.length, (i) {
            final route = _routeAlternatives[i];
            final isFastest = i == _recommendedIndex;
            return Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(
                children: [
                  Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: isFastest
                          ? const Color(0xFF0D9488)
                          : const Color(0xFFE2E8F0),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Icon(
                      isFastest ? LucideIcons.map : LucideIcons.navigation,
                      size: 14,
                      color: isFastest ? Colors.white : const Color(0xFF64748B),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Text(
                              'Route ${i + 1}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w800,
                                fontSize: 12,
                                color: Color(0xFF0F172A),
                              ),
                            ),
                            if (isFastest) ...[
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                                decoration: BoxDecoration(
                                  color: const Color(0xFF0D9488),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: const Text(
                                  'FASTEST',
                                  style: TextStyle(
                                    color: Colors.white,
                                    fontSize: 8,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                        Text(
                          '${route.distanceLabel} • ${route.durationLabel}',
                          style: const TextStyle(
                            fontSize: 10.5,
                            color: Color(0xFF64748B),
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _shopPinLabel() {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
      decoration: BoxDecoration(
        color: _shopColor,
        borderRadius: BorderRadius.circular(6),
        boxShadow: const [
          BoxShadow(color: Color(0x22000000), blurRadius: 3, offset: Offset(0, 1)),
        ],
      ),
      child: const Text(
        'SHOP',
        style: TextStyle(
          fontSize: 7,
          fontWeight: FontWeight.w900,
          color: Colors.white,
          letterSpacing: 0.5,
          height: 1.1,
        ),
      ),
    );
  }

  Widget _buildShopMarker() {
    return SizedBox(
      width: _shopMarkerW,
      height: _shopMarkerH,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          _shopPinLabel(),
          const SizedBox(height: 3),
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
              border: Border.all(color: _shopColor, width: 2),
              boxShadow: [
                BoxShadow(
                  color: _shopColor.withValues(alpha: 0.35),
                  blurRadius: 8,
                  offset: const Offset(0, 2),
                ),
              ],
            ),
            child: Icon(LucideIcons.droplets, color: _shopColor, size: 17),
          ),
        ],
      ),
    );
  }

  Widget _buildCustomerMarker() {
    return MapLocationDot(
      color: _customerColor,
      showPulse: _isLocationLive(_lastUpdate),
      dotSize: 18,
      compact: true,
    );
  }

  Widget _buildStatusBanner() {
    if (_isWalkin) {
      return const _MessageBanner(
        icon: LucideIcons.userX,
        color: Color(0xFFF59E0B),
        title: 'WALK-IN ENTRY',
        body: 'Walk-in customers do not share their live location.',
      );
    }
    if (!_hasCustomerId) {
      return const _MessageBanner(
        icon: LucideIcons.alertCircle,
        color: Color(0xFFEF4444),
        title: 'NO CUSTOMER PROFILE',
        body: 'This booking has no linked customer account, so GPS sharing is unavailable.',
      );
    }
    if (_permissionStatus == 'rejected' && _customerLocation == null) {
      return _MessageBanner(
        icon: LucideIcons.locateOff,
        color: const Color(0xFFEF4444),
        title: 'LOCATION PERMISSION REJECTED',
        body:
            '${widget.customerName} declined the request to share their live location.',
        actionLabel: 'Ask Again',
        onAction: () => _sendLocationPermissionRequest(showFeedback: true),
      );
    }
    if (_customerLocation == null && _lastSeenLocation != null) {
      final ago = _formatAgo(_lastSeenAt);
      return _MessageBanner(
        icon: LucideIcons.locateOff,
        color: const Color(0xFFF59E0B),
        title: 'GPS UNAVAILABLE',
        body:
            'Customer location is off or not updating. Last seen $ago. Live GPS must update within ${LiveLocationConfig.liveMaxAgeSeconds} seconds.',
        actionLabel: 'Ask Permission',
        onAction: () => _sendLocationPermissionRequest(showFeedback: true),
      );
    }
    if (_customerLocation == null) {
      return _MessageBanner(
        icon: LucideIcons.locate,
        color: const Color(0xFF2563EB),
        title: 'WAITING FOR CUSTOMER PERMISSION',
        body:
            'A location permission request has been sent to ${widget.customerName}. Their blue dot appears once they accept.',
        actionLabel: 'Ask Permission',
        onAction: () => _sendLocationPermissionRequest(showFeedback: true),
      );
    }
    return _buildInfoCard();
  }

  Widget _buildErrorState() {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(LucideIcons.alertTriangle, size: 48, color: Color(0xFFEF4444)),
            const SizedBox(height: 16),
            Text(
              _errorMessage ?? 'Failed to load tracking data',
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontWeight: FontWeight.w700,
                color: Color(0xFF0F172A),
              ),
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: _fetchInitialData,
              icon: const Icon(LucideIcons.refreshCw, size: 16),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }

  String _formatAgo(DateTime? t) {
    if (t == null) return '';
    final secs = DateTime.now().difference(t).inSeconds;
    if (secs < 5) return 'just now';
    if (secs < 60) return '${secs}s ago';
    final mins = secs ~/ 60;
    if (mins < 60) return '${mins}m ago';
    return '${mins ~/ 60}h ago';
  }

  Widget _buildInfoCard() {
    final meters = _routeDistanceMeters ??
        (_shopLocation != null && _customerLocation != null
            ? const Distance().as(
                LengthUnit.Meter,
                _shopLocation!,
                _customerLocation!,
              )
            : null);
    final distText = meters != null
        ? (meters > 1000
            ? '${(meters / 1000).toStringAsFixed(1)} km'
            : '${meters.round()} m')
        : '---';
    final etaText = _routeDurationSeconds != null
        ? '~${(_routeDurationSeconds! / 60).ceil()} min drive'
        : (_isLoadingRoute ? 'Calculating route…' : null);
    final live = _isLocationLive(_lastUpdate);
    final ageText = _formatAgo(_lastUpdate);

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [
          BoxShadow(color: Color(0x14000000), blurRadius: 14, offset: Offset(0, 6)),
        ],
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: _customerColor.withValues(alpha: 0.12),
              shape: BoxShape.circle,
            ),
            child: const Icon(LucideIcons.locate, color: _customerColor, size: 18),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Text(
                      distText,
                      style: const TextStyle(
                        fontWeight: FontWeight.w900,
                        fontSize: 16,
                        color: Color(0xFF0F172A),
                        letterSpacing: -0.3,
                      ),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      _isCustomerNavigating
                          ? 'customer route'
                          : (_routeAlternatives.isNotEmpty ? 'route options' : 'to shop by road'),
                      style: const TextStyle(
                        fontSize: 11,
                        color: Color(0xFF94A3B8),
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
                if (_isCustomerNavigating) ...[
                  const SizedBox(height: 2),
                  const Text(
                    'Customer started navigation — showing chosen route only',
                    style: TextStyle(
                      fontSize: 10,
                      color: Color(0xFF0D9488),
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ] else if (_routeAlternatives.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    'Customer is choosing — ${_routeAlternatives.length} available route${_routeAlternatives.length == 1 ? '' : 's'} (fastest highlighted)',
                    style: const TextStyle(
                      fontSize: 10,
                      color: Color(0xFF0D9488),
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ] else if (_usingCustomerRouteData) ...[
                  const SizedBox(height: 2),
                  const Text(
                    'Showing the route the customer chose before navigation',
                    style: TextStyle(
                      fontSize: 10,
                      color: Color(0xFF0D9488),
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
                if (etaText != null) ...[
                  const SizedBox(height: 2),
                  Text(
                    etaText,
                    style: const TextStyle(
                      fontSize: 10.5,
                      color: Color(0xFF64748B),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
                const SizedBox(height: 2),
                Row(
                  children: [
                    Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: live ? const Color(0xFF10B981) : const Color(0xFFF59E0B),
                        shape: BoxShape.circle,
                      ),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      live
                          ? (ageText.isEmpty
                              ? 'Live GPS from customer device'
                              : 'Live GPS • updated $ageText')
                          : 'GPS signal lost',
                      style: TextStyle(
                        fontSize: 10.5,
                        color: live ? const Color(0xFF64748B) : const Color(0xFFF59E0B),
                        fontWeight: live ? FontWeight.w600 : FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _MessageBanner extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String title;
  final String body;
  final String? actionLabel;
  final VoidCallback? onAction;

  const _MessageBanner({
    required this.icon,
    required this.color,
    required this.title,
    required this.body,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color.withValues(alpha: 0.3)),
        boxShadow: const [
          BoxShadow(color: Color(0x14000000), blurRadius: 14, offset: Offset(0, 6)),
        ],
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.12),
              shape: BoxShape.circle,
            ),
            child: Icon(icon, color: color, size: 18),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontWeight: FontWeight.w900,
                    fontSize: 11,
                    color: color,
                    letterSpacing: 0.6,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  body,
                  style: const TextStyle(
                    fontSize: 11.5,
                    color: Color(0xFF475569),
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(width: 10),
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                backgroundColor: color.withValues(alpha: 0.12),
                foregroundColor: color,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
              ),
              child: Text(
                actionLabel!,
                style: const TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
