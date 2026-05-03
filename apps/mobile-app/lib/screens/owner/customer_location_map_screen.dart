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

class _CustomerLocationMapScreenState extends State<CustomerLocationMapScreen> {
  final OwnerDashboardService _service = OwnerDashboardService();
  final SupabaseClient _sb = Supabase.instance.client;
  
  LatLng? _shopLocation;
  LatLng? _customerLocation;
  double? _distance;
  bool _isLoading = true;
  RealtimeChannel? _channel;

  @override
  void initState() {
    super.initState();
    _fetchInitialData();
  }

  @override
  void dispose() {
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
                            width: 60,
                            height: 60,
                            child: const Icon(LucideIcons.mapPin, color: Color(0xFF0D9488), size: 40),
                          ),
                        if (_customerLocation != null)
                          Marker(
                            point: _customerLocation!,
                            width: 60,
                            height: 60,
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

  Widget _buildCustomerMarker() {
    return Column(
      children: [
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: const Color(0xFF8B5CF6),
            borderRadius: BorderRadius.circular(8),
            boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 4)],
          ),
          child: const Icon(LucideIcons.car, color: Colors.white, size: 20),
        ),
        const Icon(Icons.arrow_drop_down, color: Color(0xFF8B5CF6), size: 20),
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
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 10, offset: Offset(0, 4))],
      ),
      child: Row(
        children: [
          const Icon(LucideIcons.navigation, color: Color(0xFF8B5CF6), size: 24),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'Distance to Shop: $distText',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                ),
                const Text('Live update from customer device', style: TextStyle(fontSize: 11, color: Colors.grey)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
