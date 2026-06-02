import 'dart:async';
import 'package:geolocator/geolocator.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'supabase_service.dart';

/// LocationBroadcastService
/// Broadcasts the customer's GPS position to a Supabase Realtime channel
/// so that the owner dashboard can display it on the live map.
///
/// Channel name: customer-location:<customer_id>
/// Event:        location_update
/// Payload:      { latitude, longitude, accuracy }
class LocationBroadcastService {
  static final LocationBroadcastService _instance =
      LocationBroadcastService._internal();
  factory LocationBroadcastService() => _instance;
  LocationBroadcastService._internal();

  SupabaseClient? get _sb => SupabaseService.clientOrNull;
  StreamSubscription<Position>? _positionSub;
  RealtimeChannel? _channel;
  String? _customerId;
  bool _isActive = false;

  bool get isActive => _isActive;

  /// Start broadcasting. Call this when the appointment is moved to
  /// `called` or `in_service` status on the customer's live queue card.
  /// [customerId] is the UUID from customer_profile.customer_id.
  Future<void> start(String customerId) async {
    if (_isActive && _customerId == customerId) return; // already running

    final sb = _sb;
    if (sb == null) {
      print('[LocationBroadcast] Supabase not configured — skipping live location');
      return;
    }

    await stop(); // clean up any existing session

    _customerId = customerId;

    // 1. Check / request permissions
    final permission = await _checkPermission();
    if (!permission) {
      print('[LocationBroadcast] permission denied – cannot broadcast');
      return;
    }

    // 2. Subscribe to Supabase Realtime channel
    final channelName = 'customer-location:$customerId';
    _channel = sb.channel(channelName);
    _channel!.subscribe();

    // 3. Watch GPS position
    const settings = LocationSettings(
      accuracy: LocationAccuracy.best,
      distanceFilter: 5, // only broadcast when moved ≥5 m
    );

    _positionSub = Geolocator.getPositionStream(locationSettings: settings)
        .listen((Position pos) {
      _channel?.sendBroadcastMessage(
        event: 'location_update',
        payload: {
          'latitude': pos.latitude,
          'longitude': pos.longitude,
          'accuracy': pos.accuracy,
        },
      );
      print('[LocationBroadcast] sent ${pos.latitude}, ${pos.longitude}');
    });

    _isActive = true;
    print('[LocationBroadcast] started for customer $customerId');
  }

  /// Stop broadcasting. Call this when the service is completed or cancelled.
  Future<void> stop() async {
    await _positionSub?.cancel();
    _positionSub = null;
    if (_channel != null) {
      await _sb?.removeChannel(_channel!);
      _channel = null;
    }
    _isActive = false;
    _customerId = null;
    print('[LocationBroadcast] stopped');
  }

  Future<bool> _checkPermission() async {
    bool serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) return false;

    LocationPermission perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) {
      perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied) return false;
    }
    if (perm == LocationPermission.deniedForever) return false;
    return true;
  }
}
