import 'dart:async';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../config/map_tiles.dart';
import '../../services/owner_dashboard_service.dart';
import '../../services/supabase_service.dart';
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
    with SingleTickerProviderStateMixin {
  static const Color _shopColor = Color(0xFF0D9488); // teal
  static const Color _customerColor = Color(0xFF8B5CF6); // violet — live customer pin

  final OwnerDashboardService _service = OwnerDashboardService();
  final MapController _mapCtrl = MapController();

  SupabaseClient? get _sb => SupabaseService.clientOrNull;

  LatLng? _shopLocation;
  LatLng? _customerLocation;
  double? _distance;
  bool _isLoading = true;
  bool _isWalkin = false;
  bool _hasCustomerId = false;
  String? _errorMessage;
  DateTime? _lastUpdate;
  RealtimeChannel? _channel;

  // Pulse animation for the live customer marker.
  late final AnimationController _pulseCtrl;

  @override
  void initState() {
    super.initState();
    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1600),
    )..repeat();
    _fetchInitialData();
  }

  @override
  void dispose() {
    _pulseCtrl.dispose();
    if (_channel != null) {
      _sb?.removeChannel(_channel!);
    }
    super.dispose();
  }

  Future<void> _fetchInitialData() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    // Clean up any prior subscription before re-subscribing (refresh use case).
    if (_channel != null) {
      await _sb?.removeChannel(_channel!);
      _channel = null;
    }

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

    if (shop != null && shop['latitude'] != null && shop['longitude'] != null) {
      _shopLocation = LatLng(
        double.parse(shop['latitude'].toString()),
        double.parse(shop['longitude'].toString()),
      );
    }

    if (customerId != null && customerId.isNotEmpty) {
      _subscribeToLocation(customerId);
    }

    if (mounted) {
      setState(() => _isLoading = false);
      // Centre on the shop while we wait for the first customer ping.
      if (_shopLocation != null && _customerLocation == null) {
        _mapCtrl.move(_shopLocation!, 15.0);
      }
    }
  }

  void _subscribeToLocation(String customerId) {
    final sb = _sb;
    if (sb == null) {
      setState(() {
        _errorMessage = 'Live tracking requires Supabase. Rebuild with SUPABASE_URL and SUPABASE_ANON_KEY.';
      });
      return;
    }
    final channelName = 'customer-location:$customerId';
    _channel = sb.channel(channelName);

    _channel!.onBroadcast(
      event: 'location_update',
      callback: (payload) {
        if (!mounted) return;
        final lat = double.tryParse(payload['latitude']?.toString() ?? '');
        final lng = double.tryParse(payload['longitude']?.toString() ?? '');
        if (lat == null || lng == null) return;
        final wasEmpty = _customerLocation == null;
        setState(() {
          _customerLocation = LatLng(lat, lng);
          _lastUpdate = DateTime.now();
          if (_shopLocation != null) {
            _distance = const Distance().as(
              LengthUnit.Meter,
              _shopLocation!,
              _customerLocation!,
            );
          }
        });
        // First fix: fit both points so the owner immediately sees the route.
        if (wasEmpty) _fitToBounds();
      },
    ).subscribe();
  }

  /// Camera fits to show shop + customer with padding. Falls back gracefully
  /// when only one of them is available.
  void _fitToBounds() {
    if (_shopLocation == null && _customerLocation == null) return;
    if (_shopLocation != null && _customerLocation != null) {
      final bounds = LatLngBounds.fromPoints([_shopLocation!, _customerLocation!]);
      _mapCtrl.fitCamera(
        CameraFit.bounds(
          bounds: bounds,
          padding: const EdgeInsets.fromLTRB(60, 140, 60, 160),
        ),
      );
    } else {
      _mapCtrl.move(_customerLocation ?? _shopLocation!, 15.0);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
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
                    FlutterMap(
                      mapController: _mapCtrl,
                      options: MapOptions(
                        initialCenter: _customerLocation ?? _shopLocation ?? const LatLng(10.3157, 123.8854),
                        initialZoom: 15.0,
                      ),
                      children: [
                        TileLayer(
                          urlTemplate: MapTiles.urlFor('satellite'),
                          subdomains: MapTiles.subdomainsFor('satellite'),
                          userAgentPackageName: 'com.washqueue.app',
                          tileDisplay: const TileDisplay.instantaneous(),
                          retinaMode: false,
                        ),
                        if (_shopLocation != null && _customerLocation != null)
                          PolylineLayer(
                            polylines: [
                              Polyline(
                                points: [_shopLocation!, _customerLocation!],
                                color: const Color(0xFF8B5CF6).withOpacity(0.5),
                                strokeWidth: 4.0,
                              ),
                            ],
                          ),
                        MarkerLayer(
                          markers: [
                            if (_shopLocation != null)
                              Marker(
                                point: _shopLocation!,
                                width: 76,
                                height: 92,
                                alignment: Alignment.bottomCenter,
                                child: _buildShopMarker(),
                              ),
                            if (_customerLocation != null)
                              Marker(
                                point: _customerLocation!,
                                width: 96,
                                height: 108,
                                alignment: Alignment.bottomCenter,
                                child: _buildCustomerMarker(),
                              ),
                          ],
                        ),
                      ],
                    ),
                    Positioned(
                      top: 20,
                      left: 20,
                      right: 20,
                      child: _buildStatusBanner(),
                    ),
                    Positioned(
                      bottom: 24,
                      right: 20,
                      child: Column(
                        children: [
                          FloatingActionButton(
                            heroTag: 'fit_bounds',
                            mini: true,
                            backgroundColor: Colors.white,
                            onPressed:
                                (_shopLocation == null && _customerLocation == null)
                                    ? null
                                    : _fitToBounds,
                            child: const Icon(LucideIcons.scan, color: Color(0xFF0F172A), size: 18),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
    );
  }

  /// Centralised banner: shows distance + last-update time when tracking is
  /// active, or a clear explanation when it cannot start (walk-in, missing
  /// customer_id, or simply waiting for the customer's first GPS ping).
  Widget _buildStatusBanner() {
    if (_isWalkin) {
      return _MessageBanner(
        icon: LucideIcons.userX,
        color: const Color(0xFFF59E0B),
        title: 'WALK-IN ENTRY',
        body: 'Walk-in customers do not share their live location.',
      );
    }
    if (!_hasCustomerId) {
      return _MessageBanner(
        icon: LucideIcons.alertCircle,
        color: const Color(0xFFEF4444),
        title: 'NO CUSTOMER PROFILE',
        body: 'This booking has no linked customer account, so GPS sharing is unavailable.',
      );
    }
    if (_customerLocation == null) {
      return _MessageBanner(
        icon: LucideIcons.satellite,
        color: const Color(0xFF0D9488),
        title: 'WAITING FOR GPS',
        body:
            'Tracking is live. The customer\'s position will appear here as soon as their phone sends the first update.',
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

  Widget _buildShopMarker() {
    return _buildPin(
      color: _shopColor,
      glyph: LucideIcons.droplets,
      label: 'SHOP',
    );
  }

  Widget _buildCustomerMarker() {
    return Stack(
      alignment: Alignment.bottomCenter,
      children: [
        Positioned(
          bottom: 0,
          child: AnimatedBuilder(
            animation: _pulseCtrl,
            builder: (context, _) {
              final t = _pulseCtrl.value;
              final size = 14 + (32 * t);
              final opacity = (1.0 - t).clamp(0.0, 1.0) * 0.45;
              return Container(
                width: size,
                height: size,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: _customerColor.withOpacity(opacity),
                ),
              );
            },
          ),
        ),
        _buildPin(
          color: _customerColor,
          glyph: LucideIcons.user,
          label: 'LIVE',
        ),
      ],
    );
  }

  Widget _buildPin({
    required Color color,
    required IconData glyph,
    required String label,
  }) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: color, width: 1.2),
            boxShadow: const [
              BoxShadow(color: Color(0x22000000), blurRadius: 4, offset: Offset(0, 2)),
            ],
          ),
          child: Text(
            label,
            style: TextStyle(
              fontSize: 9,
              fontWeight: FontWeight.w900,
              color: color,
              letterSpacing: 0.8,
            ),
          ),
        ),
        const SizedBox(height: 2),
        SizedBox(
          width: 64,
          height: 64,
          child: Stack(
            alignment: Alignment.topCenter,
            children: [
              Icon(
                Icons.location_on,
                size: 64,
                color: color,
                shadows: const [
                  Shadow(color: Color(0x55000000), blurRadius: 6, offset: Offset(0, 3)),
                ],
              ),
              Positioned(
                top: 9,
                child: Container(
                  width: 30,
                  height: 30,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                    boxShadow: const [
                      BoxShadow(color: Color(0x22000000), blurRadius: 2, offset: Offset(0, 1)),
                    ],
                  ),
                  child: Icon(glyph, size: 16, color: color),
                ),
              ),
            ],
          ),
        ),
      ],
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
    final distText = _distance != null
        ? (_distance! > 1000
            ? '${(_distance! / 1000).toStringAsFixed(1)} km'
            : '${_distance!.round()} m')
        : '---';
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
              color: _customerColor.withOpacity(0.12),
              shape: BoxShape.circle,
            ),
            child: const Icon(LucideIcons.navigation, color: _customerColor, size: 18),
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
                    const Text(
                      'to shop',
                      style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8), fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
                const SizedBox(height: 2),
                Row(
                  children: [
                    AnimatedBuilder(
                      animation: _pulseCtrl,
                      builder: (context, _) {
                        final t = _pulseCtrl.value;
                        final scale = 0.6 + (0.4 * (1 - (t - 0.5).abs() * 2));
                        return Container(
                          width: 8 * scale,
                          height: 8 * scale,
                          decoration: const BoxDecoration(
                            color: Color(0xFF10B981),
                            shape: BoxShape.circle,
                          ),
                        );
                      },
                    ),
                    const SizedBox(width: 6),
                    Text(
                      ageText.isEmpty
                          ? 'Live update from customer device'
                          : 'Live • last update $ageText',
                      style: const TextStyle(fontSize: 10.5, color: Color(0xFF94A3B8)),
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

/// Compact informational banner used when there's no live customer location
/// to show (walk-in, missing customer profile, or simply waiting for the
/// first GPS ping). Keeps the owner from staring at a blank map with no
/// explanation of what's going on.
class _MessageBanner extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String title;
  final String body;

  const _MessageBanner({
    required this.icon,
    required this.color,
    required this.title,
    required this.body,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
        border: Border.all(color: color.withOpacity(0.3)),
        boxShadow: const [
          BoxShadow(color: Color(0x14000000), blurRadius: 14, offset: Offset(0, 6)),
        ],
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: color.withOpacity(0.12),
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
        ],
      ),
    );
  }
}
