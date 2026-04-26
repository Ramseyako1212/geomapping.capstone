import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:lucide_icons/lucide_icons.dart';
import './screens/customer/booking_form_screen.dart';
import 'package:latlong2/latlong.dart';
import 'package:geolocator/geolocator.dart';
import 'dart:async';
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'config/backend_config.dart';
import 'services/auth_service.dart';
import 'dart:math' as math;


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
  });

  double get queueLoad => queueCapacity > 0 ? queueCount / queueCapacity : 0.0;

  Color get loadColor {
    if (queueLoad >= 0.9 || (queueCapacity > 0 && queueCount >= queueCapacity)) return Colors.red;
    if (queueLoad >= 0.6) return Colors.orange;
    return const Color(0xFF0D9488); // Teal/Success
  }
}

class _AddOnLayerMarker {
  final String name;
  final String type;
  final double latitude;
  final double longitude;
  final String notes;

  const _AddOnLayerMarker({
    required this.name,
    required this.type,
    required this.latitude,
    required this.longitude,
    this.notes = '',
  });
}

class ExploreMapScreen extends StatefulWidget {
  const ExploreMapScreen({super.key});

  @override
  State<ExploreMapScreen> createState() => _ExploreMapScreenState();
}

class _ExploreMapScreenState extends State<ExploreMapScreen> with TickerProviderStateMixin {
  final MapController _mapController = MapController();
  LatLng? _currentLocation;
  final List<_BackendShopMarker> _shopMarkers = [];
  final List<_AddOnLayerMarker> _layerMarkers = [];
  List<LatLng> _routePoints = [];
  bool _isNavigating = false;
  String _eta = '';
  String _distance = '';
  AnimationController? _navigationAnimationController;
  double _currentZoom = 14.0;
  Timer? _syncTimer;
  bool _isSyncing = false;

  @override
  void initState() {
    super.initState();
    _fetchMapData();
    _syncTimer = Timer.periodic(const Duration(seconds: 15), (_) {
      _fetchMapData();
    });
  }

  @override
  void dispose() {
    _syncTimer?.cancel();
    _navigationAnimationController?.dispose();
    super.dispose();
  }

  Future<void> _fetchMapData() async {
    if (_isSyncing) return;
    _isSyncing = true;
    try {
      // 1. Fetch Shops
      final shopResponse = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/maps/shops')),
        headers: {'Content-Type': 'application/json'},
      );
      
      // 2. Fetch Layers
      final layerResponse = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/maps/layers')),
        headers: {'Content-Type': 'application/json'},
      );

      final List<_BackendShopMarker> shops = [];
      if (shopResponse.statusCode == 200) {
        final body = jsonDecode(shopResponse.body);
        final markers = (body['markers'] as List<dynamic>? ?? []);
        for (final item in markers) {
          if (item['latitude'] == null || item['longitude'] == null) continue;
          shops.add(_BackendShopMarker(
            shopName: item['shop_name']?.toString() ?? 'Carwash',
            shopAddress: item['shop_address']?.toString() ?? '',
            latitude: (item['latitude'] as num).toDouble(),
            longitude: (item['longitude'] as num).toDouble(),
            contactNumber: item['contact_number']?.toString() ?? 'N/A',
            ownerName: item['owner_name']?.toString() ?? 'Unknown',
            shopId: item['shop_id']?.toString() ?? '',
            queueCount: item['queue_count'] as int? ?? 0,
            queueCapacity: item['queue_capacity'] as int? ?? 0,
          ));
        }
      }

      final List<_AddOnLayerMarker> layers = [];
      if (layerResponse.statusCode == 200) {
        final body = jsonDecode(layerResponse.body);
        final markers = (body['markers'] as List<dynamic>? ?? []);
        for (final item in markers) {
          layers.add(_AddOnLayerMarker(
            name: item['name']?.toString() ?? '',
            type: item['marker_type']?.toString() ?? '',
            latitude: (item['latitude'] as num).toDouble(),
            longitude: (item['longitude'] as num).toDouble(),
            notes: item['notes']?.toString() ?? '',
          ));
        }
      }

      if (!mounted) return;
      setState(() {
        _shopMarkers.clear();
        _shopMarkers.addAll(shops);
        _layerMarkers.clear();
        _layerMarkers.addAll(layers);
      });
    } catch (e) {
      debugPrint('[Map] Sync error: $e');
    } finally {
      _isSyncing = false;
    }
  }

  Future<void> _fetchRoute(LatLng destination) async {
    if (_currentLocation == null) return;

    try {
      final url = 'https://router.project-osrm.org/route/v1/driving/'
          '${_currentLocation!.longitude},${_currentLocation!.latitude};'
          '${destination.longitude},${destination.latitude}'
          '?overview=full&geometries=geojson';

      final response = await http.get(Uri.parse(url));
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final List<dynamic> coords = data['routes'][0]['geometry']['coordinates'];
        final double distMeters = data['routes'][0]['distance'].toDouble();
        final double durationSeconds = data['routes'][0]['duration'].toDouble();

        setState(() {
          _routePoints = coords.map((c) => LatLng(c[1].toDouble(), c[0].toDouble())).toList();
          _isNavigating = true;
          
          // Calculate ETA and Distance
          if (distMeters >= 1000) {
            _distance = '${(distMeters / 1000).toStringAsFixed(1)} KM';
          } else {
            _distance = '${distMeters.toStringAsFixed(0)} m';
          }
          
          final minutes = (durationSeconds / 60).ceil();
          _eta = '$minutes min';
        });

        // Initialize and start the moving guide animation
        _startNavigationAnimation();

        // Zoom to fit both points
        _fitRoute();
      }
    } catch (e) {
      debugPrint('[Map] Routing error: $e');
    }
  }

  void _startNavigationAnimation() {
    _navigationAnimationController?.dispose();
    // This animation drives the "flowing dash" offset along the route line.
    // 3 seconds per full cycle gives a smooth, soft flowing feel.
    _navigationAnimationController = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 3),
    )..addListener(() {
        if (mounted) setState(() {});
      })..repeat();
  }

  /// Builds a list of short bright Polyline segments that "flow" along the route,
  /// giving the impression of arrows moving from current location toward the shop.
  List<Polyline> _buildFlowingDashes() {
    if (_routePoints.length < 2 || _navigationAnimationController == null) return [];

    final progress = _navigationAnimationController!.value; // 0.0 → 1.0 repeating
    final total = _routePoints.length;
    
    const int numDashes = 6;      // number of dashes on the line at once
    const double dashLength = 0.06;  // fraction of route each dash covers
    const double gap = 1.0 / numDashes; // spacing between dash starts

    final dashes = <Polyline>[];

    for (int d = 0; d < numDashes; d++) {
      // Each dash starts at a different offset, shifted by animation progress
      double start = ((d * gap) + progress) % 1.0;
      double end = (start + dashLength).clamp(0.0, 1.0);

      if (start >= end) continue;

      final startIdx = (start * (total - 1)).floor().clamp(0, total - 1);
      final endIdx = (end * (total - 1)).ceil().clamp(0, total - 1);

      if (startIdx >= endIdx) continue;

      // Fade: dashes near the front are brighter
      final brightness = 0.5 + (0.5 * (1.0 - (d / numDashes)));

      dashes.add(Polyline(
        points: _routePoints.sublist(startIdx, endIdx + 1),
        strokeWidth: 6,
        color: const Color(0xFF0D9488).withOpacity(brightness),
        strokeCap: StrokeCap.round,
      ));
    }

    return dashes;
  }

  /// Builds a zoom-aware shop marker. At low zoom: compact dot only.
  /// At medium zoom: icon + no label. At high zoom: full icon + label pill.
  Marker _buildShopMarker(_BackendShopMarker m) {
    final zoom = _currentZoom;

    if (zoom < 12) {
      // Tiny dot — not crowded at all
      return Marker(
        point: LatLng(m.latitude, m.longitude),
        width: 14,
        height: 14,
        child: GestureDetector(
          onTap: () => _showShopPreview(context, m),
          child: Container(
            decoration: BoxDecoration(
              color: m.loadColor,
              shape: BoxShape.circle,
              border: Border.all(color: Colors.white, width: 2),
              boxShadow: [BoxShadow(color: m.loadColor.withOpacity(0.4), blurRadius: 6)],
            ),
          ),
        ),
      );
    } else if (zoom < 14.5) {
      // Icon only, no label
      return Marker(
        point: LatLng(m.latitude, m.longitude),
        width: 44,
        height: 44,
        child: GestureDetector(
          onTap: () => _showShopPreview(context, m),
          child: Container(
            decoration: BoxDecoration(
              color: Colors.white,
              shape: BoxShape.circle,
              border: Border.all(color: m.loadColor, width: 2.5),
              boxShadow: [BoxShadow(color: m.loadColor.withOpacity(0.3), blurRadius: 10, spreadRadius: 1)],
            ),
            padding: const EdgeInsets.all(8),
            child: Icon(LucideIcons.droplets, color: m.loadColor, size: 20),
          ),
        ),
      );
    } else {
      // Full badge with label — only shown when zoomed in enough
      return Marker(
        point: LatLng(m.latitude, m.longitude),
        width: 130,
        height: 90,
        child: GestureDetector(
          onTap: () => _showShopPreview(context, m),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                  boxShadow: [BoxShadow(color: m.loadColor.withOpacity(0.4), blurRadius: 14, spreadRadius: 2)],
                  border: Border.all(color: m.loadColor, width: 3),
                ),
                padding: const EdgeInsets.all(8),
                child: Icon(LucideIcons.droplets, color: m.loadColor, size: 24),
              ),
              const SizedBox(height: 4),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(
                  color: m.loadColor,
                  borderRadius: BorderRadius.circular(100),
                  boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.15), blurRadius: 6, offset: const Offset(0, 3))],
                ),
                child: Text(
                  m.shopName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w900, letterSpacing: 0.3),
                ),
              ),
            ],
          ),
        ),
      );
    }
  }

  void _fitRoute() {
    if (_routePoints.isEmpty) return;
    
    final bounds = LatLngBounds.fromPoints(_routePoints);
    _mapController.fitCamera(
      CameraFit.bounds(
        bounds: bounds,
        padding: const EdgeInsets.symmetric(vertical: 100, horizontal: 50),
      ),
    );
  }

  void _animatedMapMove(LatLng destLocation, double destZoom) {
    // Create some animations, then use controller.drive() to extract their values
    final latTween = Tween<double>(begin: _mapController.camera.center.latitude, end: destLocation.latitude);
    final lngTween = Tween<double>(begin: _mapController.camera.center.longitude, end: destLocation.longitude);
    final zoomTween = Tween<double>(begin: _mapController.camera.zoom, end: destZoom);

    final controller = AnimationController(duration: const Duration(milliseconds: 1000), vsync: this);
    // The animation determines 'how far' [0,1] along the hypothetical path we are.
    final Animation<double> animation = CurvedAnimation(parent: controller, curve: Curves.fastOutSlowIn);

    controller.addListener(() {
      _mapController.move(
        LatLng(latTween.evaluate(animation), lngTween.evaluate(animation)),
        zoomTween.evaluate(animation),
      );
    });

    animation.addStatusListener((status) {
      if (status == AnimationStatus.completed) {
        controller.dispose();
      } else if (status == AnimationStatus.dismissed) {
        controller.dispose();
      }
    });

    controller.forward();
  }

  Future<void> _getCurrentLocation() async {
    bool serviceEnabled;
    LocationPermission permission;

    serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Location services are disabled. Please enable GPS.')),
        );
      }
      return;
    }

    permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
      if (permission == LocationPermission.denied) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Location permissions are denied.')),
          );
        }
        return;
      }
    }

    if (permission == LocationPermission.deniedForever) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Location permissions are permanently denied. Please check settings.')),
        );
      }
      return;
    }

    try {
      final position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
      );
      
      if (mounted) {
        setState(() {
          _currentLocation = LatLng(position.latitude, position.longitude);
          _showCarWash = true; // Ensure shops are visible
        });
        
        // Smooth cinematic zoom
        _animatedMapMove(_currentLocation!, 15.5);
        
        // Update backend with current location
        _syncLocationToBackend(position.latitude, position.longitude);
        
        // Trigger a fresh fetch to ensure data is current
        _fetchMapData();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error getting location: $e')),
        );
      }
    }
  }

  Future<void> _syncLocationToBackend(double lat, double lng) async {
    final authService = AuthService();
    await authService.updateLocation(lat, lng);
  }


  bool _showCarWash = true;
  bool _showPeeStations = false;
  bool _showPisonet = false;


  String _calculateDistance(_BackendShopMarker marker) {
    if (_currentLocation == null) return 'Distance: --';
    final dist = Geolocator.distanceBetween(
      _currentLocation!.latitude,
      _currentLocation!.longitude,
      marker.latitude,
      marker.longitude,
    );
    if (dist >= 1000) {
      return '${(dist / 1000).toStringAsFixed(1)} KM';
    }
    return '${dist.toStringAsFixed(0)} meters';
  }

  void _showShopPreview(BuildContext context, _BackendShopMarker marker) {

    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isScrollControlled: true,   // allow the sheet to size itself properly
      builder: (context) {
        return SafeArea(
          child: Padding(
            // Horizontal + top margin only; SafeArea handles bottom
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
              // Column: scrollable content + pinned button
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // ── Scrollable content ──────────────────────────────
                  Flexible(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          // Car photo
                          ClipRRect(
                            borderRadius: BorderRadius.circular(16),
                            child: Image.network(
                              'https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&q=80&w=400&h=200',
                              height: 160,
                              width: double.infinity,
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => Container(
                                height: 160,
                                width: double.infinity,
                                color: Colors.grey[200],
                                child: const Icon(LucideIcons.imageOff, color: Colors.grey, size: 40),
                              ),
                            ),
                          ),
                          const SizedBox(height: 16),

                          // Badge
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
                          const SizedBox(height: 8),

                          // Shop name
                          Text(
                            marker.shopName,
                            style: const TextStyle(
                              fontSize: 22,
                              fontWeight: FontWeight.bold,
                              color: Color(0xFF0F172A),
                            ),
                          ),
                          const SizedBox(height: 6),

                          // Rating + Open status
                          Row(
                            children: [
                              const Icon(LucideIcons.star, size: 14, color: Color(0xFFF59E0B)),
                              const SizedBox(width: 4),
                              const Text(
                                '4.8 (120 reviews)',
                                style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
                              ),
                              const Spacer(),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                                decoration: BoxDecoration(
                                  color: marker.loadColor.withOpacity(0.1),
                                  borderRadius: BorderRadius.circular(20),
                                ),
                                child: Text(
                                  'Queue: ${marker.queueCount}/${marker.queueCapacity}',
                                  style: TextStyle(
                                    color: marker.loadColor,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 16),

                          // Details card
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
                                        const Icon(LucideIcons.mapPin, size: 16, color: Color(0xFF64748B)),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Text(
                                            marker.shopAddress,
                                            style: const TextStyle(
                                              color: Color(0xFF475569),
                                              fontSize: 13,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                if (marker.ownerName.isNotEmpty && marker.ownerName != 'Unknown')
                                  Padding(
                                    padding: const EdgeInsets.only(bottom: 10),
                                    child: Row(
                                      children: [
                                        const Icon(LucideIcons.user, size: 16, color: Color(0xFF64748B)),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Text(
                                            'Owner: ${marker.ownerName}',
                                            style: const TextStyle(
                                              color: Color(0xFF475569),
                                              fontSize: 13,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                if (marker.contactNumber.isNotEmpty && marker.contactNumber != 'N/A')
                                  Row(
                                    children: [
                                      const Icon(LucideIcons.phone, size: 16, color: Color(0xFF64748B)),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Text(
                                          marker.contactNumber,
                                          style: const TextStyle(
                                            color: Color(0xFF475569),
                                            fontSize: 13,
                                          ),
                                        ),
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

                  // ── Pinned Action Buttons ──────────────────
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                    child: Row(
                      children: [
                        Expanded(
                          child: ElevatedButton(
                            onPressed: () {
                              Navigator.pop(context);
                              _fetchRoute(LatLng(marker.latitude, marker.longitude));
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.white,
                              foregroundColor: const Color(0xFF0D9488),
                              side: const BorderSide(color: Color(0xFF0D9488), width: 2),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14),
                              ),
                              elevation: 0,
                              minimumSize: const Size(double.infinity, 54),
                            ),
                            child: const Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Icon(LucideIcons.navigation, size: 18),
                                SizedBox(width: 8),
                                Text('Navigate', style: TextStyle(fontWeight: FontWeight.bold)),
                              ],
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: ElevatedButton(
                            onPressed: () {
                              Navigator.pop(context);
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (context) => BookingFormScreen(
                                    shopId: marker.shopId,
                                    shopName: marker.shopName,
                                    services: const [],
                                  ),
                                ),
                              );
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: const Color(0xFF0D9488),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(14),
                              ),
                              elevation: 10,
                              shadowColor: const Color(0xFF0D9488).withOpacity(0.5),
                              minimumSize: const Size(double.infinity, 54),
                            ),
                            child: const Text(
                              'Book Now',
                              style: TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                                fontSize: 16,
                              ),
                            ),
                          ),
                        ),
                      ],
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


  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(180),
        child: SafeArea(
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 20, 24, 0),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: const BoxDecoration(
                        color: Color(0xFFF1F5F9),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(LucideIcons.bell, size: 20, color: Color(0xFF64748B)),
                    ),
                    const Spacer(),
                    const Text(
                      'WashQueue',
                      style: TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF0D9488),
                      ),
                    ),
                    const Spacer(),
                    Container(
                      width: 40,
                      height: 40,
                      decoration: const BoxDecoration(
                        shape: BoxShape.circle,
                        image: DecorationImage(
                          image: NetworkImage('https://i.pravatar.cc/150?u=juan'),
                          fit: BoxFit.cover,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: Row(
                  children: [
                    Expanded(
                      child: Container(
                        decoration: BoxDecoration(
                          color: const Color(0xFFF1F5F9),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: const TextField(
                          style: TextStyle(color: Color(0xFF0F172A)),
                          decoration: InputDecoration(
                            hintText: 'Search premium shops...',
                            hintStyle: TextStyle(color: Color(0xFF94A3B8), fontWeight: FontWeight.bold),
                            prefixIcon: Icon(LucideIcons.search, size: 20, color: Color(0xFF94A3B8)),
                            border: InputBorder.none,
                            contentPadding: EdgeInsets.symmetric(vertical: 15),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Container(
                      decoration: BoxDecoration(
                        color: const Color(0xFF0D9488),
                        borderRadius: BorderRadius.circular(15),
                      ),
                      child: IconButton(
                        icon: const Icon(LucideIcons.layers, color: Colors.white),
                        onPressed: () => _showLayerPicker(context),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
      body: Stack(
        children: [
          FlutterMap(
            mapController: _mapController,
            options: MapOptions(
              initialCenter: const LatLng(10.665, 122.953),
              initialZoom: 14.0,
              onMapEvent: (event) {
                if (event is MapEventMove || event is MapEventScrollWheelZoom) {
                  final newZoom = _mapController.camera.zoom;
                  if ((newZoom - _currentZoom).abs() > 0.2) {
                    setState(() => _currentZoom = newZoom);
                  }
                }
              },
              interactionOptions: const InteractionOptions(
                flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
              ),
            ),
            children: [
              TileLayer(
                urlTemplate: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
                subdomains: const ['a', 'b', 'c', 'd'],
                userAgentPackageName: 'com.example.mobile_app_flutter',
                tileDisplay: const TileDisplay.fadeIn(duration: Duration(milliseconds: 300)),
                keepBuffer: 2,
              ),
              // Base route line (static, soft)
              if (_isNavigating && _routePoints.isNotEmpty)
                PolylineLayer<Object>(
                  polylines: [
                    Polyline(
                      points: _routePoints,
                      strokeWidth: 8,
                      color: const Color(0xFF0D9488).withOpacity(0.18),
                      borderColor: const Color(0xFF0D9488).withOpacity(0.5),
                      borderStrokeWidth: 2,
                      strokeCap: StrokeCap.round,
                    ),
                  ],
                ),
              // Flowing animated dashes on top of the route
              if (_isNavigating && _routePoints.isNotEmpty && _navigationAnimationController != null)
                PolylineLayer<Object>(
                  polylines: _buildFlowingDashes(),
                ),
              if (_currentLocation != null)
                MarkerLayer(
                  markers: [
                    Marker(
                      point: _currentLocation!,
                      width: 40,
                      height: 40,
                      child: Container(
                        decoration: BoxDecoration(
                          color: Colors.blue.withOpacity(0.2),
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          LucideIcons.navigation,
                          color: Colors.blue,
                          size: 24,
                        ),
                      ),
                    ),
                  ],
                ),
              MarkerLayer(
                markers: [
                  if (_showCarWash)
                    ..._shopMarkers.map(
                      (m) => _buildShopMarker(m),
                    ),

                  if (_showPeeStations)
                    ..._layerMarkers.where((l) => l.type == 'public_restroom').map(
                          (l) => Marker(
                            point: LatLng(l.latitude, l.longitude),
                            width: 100,
                            height: 60,
                            child: Column(
                              children: [
                                const Icon(LucideIcons.droplets, color: Colors.blue, size: 24),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(4),
                                    border: Border.all(color: Colors.blue.withOpacity(0.5)),
                                  ),
                                  child: Text(
                                    l.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 8, fontWeight: FontWeight.bold, color: Colors.blue),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),

                  if (_showPisonet)
                    ..._layerMarkers.where((l) => l.type == 'peso_vendo').map(
                          (l) => Marker(
                            point: LatLng(l.latitude, l.longitude),
                            width: 100,
                            height: 60,
                            child: Column(
                              children: [
                                const Icon(LucideIcons.monitor, color: Colors.indigo, size: 24),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                                  decoration: BoxDecoration(
                                    color: Colors.white,
                                    borderRadius: BorderRadius.circular(4),
                                    border: Border.all(color: Colors.indigo.withOpacity(0.5)),
                                  ),
                                  child: Text(
                                    l.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: const TextStyle(fontSize: 8, fontWeight: FontWeight.bold, color: Colors.indigo),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),

                  // No extra markers needed; flow is handled by PolylineLayer above
                ],
                rotate: false,
              ),
            ],
          ),
          
          // Show My Location Button
          Positioned(
            bottom: 100,
            right: 24,
            child: FloatingActionButton(
              onPressed: _getCurrentLocation,
              backgroundColor: Colors.white,
              mini: true,
              child: const Icon(LucideIcons.locate, color: Color(0xFF0D9488)),
            ),
          ),
          
          // Filter Pills
          Positioned(
            top: 16,
            left: 0,
            right: 0,
            child: SizedBox(
              height: 45,
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                scrollDirection: Axis.horizontal,
                children: const [
                  _FilterPill(label: 'All', isActive: true),
                  _FilterPill(label: 'Open now'),
                  _FilterPill(label: 'New'),
                  _FilterPill(label: 'Saved'),
                ],
              ),
            ),
          ),
          
          // Distance Info Bottom
          Positioned(
            bottom: 24,
            right: 24,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(100),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withOpacity(0.1),
                    blurRadius: 20,
                    offset: const Offset(0, 10),
                  ),
                ],
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 8,
                    height: 8,
                    decoration: const BoxDecoration(
                      color: Color(0xFF0D9488),
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    _shopMarkers.isEmpty || _currentLocation == null 
                        ? '-- KM' 
                        : _calculateDistance(_shopMarkers.first),
                    style: const TextStyle(
                      fontWeight: FontWeight.w900,
                      fontSize: 14,
                      color: Color(0xFF0F172A),
                    ),
                  ),

                ],
              ),
            ),
          ),
          
          // Navigation Overlay
          if (_isNavigating)
            Positioned(
              top: 16,
              left: 24,
              right: 24,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                decoration: BoxDecoration(
                  color: const Color(0xFF0F172A).withOpacity(0.95),
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: Colors.white12),
                  boxShadow: [
                    BoxShadow(color: Colors.black45, blurRadius: 30, offset: const Offset(0, 15)),
                  ],
                ),
                child: Row(
                  children: [
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(
                        color: const Color(0xFF0D9488),
                        borderRadius: BorderRadius.circular(16),
                        boxShadow: [BoxShadow(color: const Color(0xFF0D9488).withOpacity(0.4), blurRadius: 15)],
                      ),
                      child: const Icon(LucideIcons.navigation, color: Colors.white, size: 24),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text(
                            'EN ROUTE TO SHOP',
                            style: TextStyle(color: Colors.tealAccent, fontSize: 10, fontStyle: FontStyle.italic, fontWeight: FontWeight.w900, letterSpacing: 2),
                          ),
                          Row(
                            children: [
                              Text(_eta, style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900)),
                              const SizedBox(width: 8),
                              const Text('•', style: TextStyle(color: Colors.white30)),
                              const SizedBox(width: 8),
                              Text(_distance, style: const TextStyle(color: Colors.white70, fontSize: 16, fontWeight: FontWeight.bold)),
                            ],
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      icon: const Icon(LucideIcons.x, color: Colors.white24, size: 20),
                      onPressed: () {
                        setState(() {
                          _isNavigating = false;
                          _routePoints = [];
                          _navigationAnimationController?.stop();
                        });
                      },
                    ),
                  ],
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
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Container(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Map Layers',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Toggle visibility for specific service locations.',
                    style: TextStyle(color: Color(0xFF64748B)),
                  ),
                  const SizedBox(height: 24),
                  _LayerToggle(
                    title: 'Car Wash Businesses',
                    subtitle: 'Primary booking-enabled locations',
                    icon: LucideIcons.car,
                    value: _showCarWash,
                    onChanged: (val) {
                      setModalState(() => _showCarWash = val);
                      setState(() => _showCarWash = val);
                    },
                  ),
                  _LayerToggle(
                    title: 'Public Pee Stations',
                    subtitle: 'Visibility only',
                    icon: LucideIcons.droplets,
                    value: _showPeeStations,
                    onChanged: (val) {
                      setModalState(() => _showPeeStations = val);
                      setState(() => _showPeeStations = val);
                    },
                  ),
                  _LayerToggle(
                    title: 'Pisonet / Self-Service',
                    subtitle: 'Add-on map layers',
                    icon: LucideIcons.monitor,
                    value: _showPisonet,
                    onChanged: (val) {
                      setModalState(() => _showPisonet = val);
                      setState(() => _showPisonet = val);
                    },
                  ),
                  const SizedBox(height: 16),
                ],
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
    return Padding(
      padding: const EdgeInsets.only(bottom: 20),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFFF1F5F9),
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
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    color: Color(0xFF0F172A),
                  ),
                ),
                Text(
                  subtitle,
                  style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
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
    );
  }
}

class _FilterPill extends StatelessWidget {
  final String label;
  final bool isActive;

  const _FilterPill({required this.label, this.isActive = false});

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(right: 8),
      padding: const EdgeInsets.symmetric(horizontal: 20),
      decoration: BoxDecoration(
        color: isActive ? const Color(0xFF0D9488) : Colors.white,
        borderRadius: BorderRadius.circular(100),
        border: Border.all(
          color: isActive ? const Color(0xFF0D9488) : const Color(0xFFE2E8F0),
        ),
        boxShadow: isActive ? [
          BoxShadow(
            color: const Color(0xFF0D9488).withOpacity(0.3),
            blurRadius: 10,
            offset: const Offset(0, 4),
          )
        ] : null,
      ),
      child: Center(
        child: Text(
          label,
          style: TextStyle(
            color: isActive ? Colors.white : const Color(0xFF64748B),
            fontWeight: FontWeight.w900,
          ),
        ),
      ),
    );
  }
}
