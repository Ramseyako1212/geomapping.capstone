import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../services/owner_dashboard_service.dart';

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
  static const Color _customerColor = Color(0xFF8B5CF6); // violet

  final OwnerDashboardService _service = OwnerDashboardService();
  final SupabaseClient _sb = Supabase.instance.client;

  LatLng? _shopLocation;
  LatLng? _customerLocation;
  double? _distance;
  bool _isLoading = true;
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
      _sb.removeChannel(_channel!);
    }
    super.dispose();
  }

  Future<void> _fetchInitialData() async {
    setState(() => _isLoading = true);
    
    // 1. Get shop and customer basic data
    final res = await _service.getCustomerLocationData(widget.queueId);
    
    if (res['status'] == 'success') {
      final data = res['data'];
      final shop = data['shop'];
      final customerId = data['customer_id'];

      if (shop['latitude'] != null && shop['longitude'] != null) {
        _shopLocation = LatLng(
          double.parse(shop['latitude'].toString()),
          double.parse(shop['longitude'].toString()),
        );
      }

      // 2. Subscribe to live updates
      if (customerId != null) {
        _subscribeToLocation(customerId);
      }
    }

    if (mounted) setState(() => _isLoading = false);
  }

  void _subscribeToLocation(String customerId) {
    final channelName = 'customer-location:$customerId';
    _channel = _sb.channel(channelName);
    
    _channel!.onBroadcast(
      event: 'location_update',
      callback: (payload) {
        if (!mounted) return;
        setState(() {
          _customerLocation = LatLng(
            double.parse(payload['latitude'].toString()),
            double.parse(payload['longitude'].toString()),
          );
          
          if (_shopLocation != null) {
            _distance = const Distance().as(
              LengthUnit.Meter,
              _shopLocation!,
              _customerLocation!,
            );
          }
        });
      },
    ).subscribe();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Tracking: ${widget.customerName}'),
        backgroundColor: Colors.white,
        foregroundColor: const Color(0xFF0F172A),
        elevation: 0,
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : Stack(
              children: [
                FlutterMap(
                  options: MapOptions(
                    initialCenter: _customerLocation ?? _shopLocation ?? const LatLng(10.3157, 123.8854),
                    initialZoom: 15.0,
                  ),
                  children: [
                    TileLayer(
                      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                      userAgentPackageName: 'com.example.mobile_app_flutter',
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
                            // Pin tip is at the bottom of the widget, so the
                            // bottom-center anchors to the precise coordinate.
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
                if (_customerLocation != null)
                  Positioned(
                    top: 20,
                    left: 20,
                    right: 20,
                    child: _buildInfoCard(),
                  ),
              ],
            ),
    );
  }

  /// Shop marker — teardrop pin with the shop's brand color and a droplet
  /// glyph (a "wash" cue) inside a white inner circle. Drop shadow gives it
  /// proper lift off the map tiles.
  Widget _buildShopMarker() {
    return _buildPin(
      color: _shopColor,
      glyph: LucideIcons.droplets,
      label: 'SHOP',
    );
  }

  /// Customer marker — animated pulse ring (live feedback) wrapped around a
  /// teardrop pin in the customer accent color, with a person glyph inside.
  Widget _buildCustomerMarker() {
    return Stack(
      alignment: Alignment.bottomCenter,
      children: [
        // Pulsing halo centered on the pin tip (bottom of widget).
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

  /// Reusable teardrop pin layout (caption above, pin below). The pin tip
  /// sits at the bottom of the widget so the marker's `Alignment.bottomCenter`
  /// anchors the tip to the precise geographic location.
  Widget _buildPin({
    required Color color,
    required IconData glyph,
    required String label,
  }) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        // Caption pill — instant role hint above the pin head.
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
        // Teardrop pin with a white inner disc holding the brand glyph.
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

  Widget _buildInfoCard() {
    final distText = _distance != null
        ? (_distance! > 1000
            ? '${(_distance! / 1000).toStringAsFixed(1)} km'
            : '${_distance!.round()} m')
        : '---';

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
                      style: TextStyle(fontSize: 11, color: Color(0xFF64748B), fontWeight: FontWeight.w600),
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
                    const Text(
                      'Live update from customer device',
                      style: TextStyle(fontSize: 10.5, color: Color(0xFF64748B)),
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
