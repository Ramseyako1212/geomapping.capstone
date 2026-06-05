import 'dart:async';
import 'package:geolocator/geolocator.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../config/live_location_config.dart';
import 'auth_service.dart';
import 'supabase_service.dart';

/// Broadcasts the customer's GPS position to a Supabase Realtime channel
/// so that the owner dashboard can display it on the live map.
class LocationBroadcastService {
  static final LocationBroadcastService _instance =
      LocationBroadcastService._internal();
  factory LocationBroadcastService() => _instance;
  LocationBroadcastService._internal();

  final AuthService _auth = AuthService();
  SupabaseClient? get _sb => SupabaseService.clientOrNull;
  StreamSubscription<Position>? _positionSub;
  Timer? _serviceWatchTimer;
  Timer? _heartbeatTimer;
  Position? _lastPublished;
  DateTime? _lastDbWrite;
  RealtimeChannel? _channel;
  String? _customerId;
  bool _isActive = false;
  bool _channelReady = false;
  Position? _pendingPosition;

  bool get isActive => _isActive;

  Future<void> start(String customerId) async {
    if (_isActive && _customerId == customerId && _channelReady) return;

    final sb = _sb;
    if (sb == null) {
      print('[LocationBroadcast] Supabase not configured — skipping live location');
      return;
    }

    if (_customerId != customerId || !_channelReady) {
      await stop();
    }

    _customerId = customerId;

    final permission = await _checkPermission();
    if (!permission) {
      print('[LocationBroadcast] permission denied – cannot broadcast');
      await _auth.clearCustomerLocation();
      return;
    }

    final channelName = 'customer-location:$customerId';
    _channel = sb.channel(channelName);

    final subscribed = Completer<void>();
    _channel!.subscribe((status, [error]) {
      if (status == RealtimeSubscribeStatus.subscribed) {
        _channelReady = true;
        if (!subscribed.isCompleted) subscribed.complete();
        if (_pendingPosition != null) {
          final pos = _pendingPosition!;
          _pendingPosition = null;
          _publish(pos);
        }
      } else if (status == RealtimeSubscribeStatus.channelError ||
          status == RealtimeSubscribeStatus.timedOut) {
        print('[LocationBroadcast] channel error: $status $error');
        if (!subscribed.isCompleted) subscribed.completeError(error ?? status);
      }
    });

    try {
      await subscribed.future.timeout(const Duration(seconds: 8));
    } catch (e) {
      print('[LocationBroadcast] subscribe timeout: $e');
    }

    Future<void> publish(Position pos) => _publish(pos);

    try {
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.best),
      );
      await publish(pos);
    } catch (_) {
      try {
        final last = await Geolocator.getLastKnownPosition();
        if (last != null) await publish(last);
      } catch (e) {
        print('[LocationBroadcast] no initial position: $e');
      }
    }

    const settings = LocationSettings(
      accuracy: LocationAccuracy.best,
      distanceFilter: 1,
    );

    _positionSub = Geolocator.getPositionStream(locationSettings: settings).listen(
      (pos) => publish(pos),
      onError: (_) async {
        print('[LocationBroadcast] position stream error – clearing location');
        await _auth.clearCustomerLocation();
        await stop();
      },
    );

    _serviceWatchTimer?.cancel();
    _serviceWatchTimer = Timer.periodic(
      LiveLocationConfig.gpsServiceCheckInterval,
      (_) async {
        if (!_isActive) return;
        final enabled = await Geolocator.isLocationServiceEnabled();
        if (!enabled) {
          print('[LocationBroadcast] GPS disabled on device – clearing location');
          await _auth.clearCustomerLocation();
          await stop();
        }
      },
    );

    _heartbeatTimer?.cancel();
    _heartbeatTimer = Timer.periodic(
      LiveLocationConfig.customerHeartbeatInterval,
      (_) => _heartbeatPublish(),
    );

    _isActive = true;
    print('[LocationBroadcast] started for customer $customerId');
  }

  Future<void> _heartbeatPublish() async {
    if (!_isActive || !_channelReady) return;
    if (_lastPublished != null) {
      await _publish(_lastPublished!);
      return;
    }
    try {
      final pos = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium),
      );
      await _publish(pos);
    } catch (_) {
      final last = await Geolocator.getLastKnownPosition();
      if (last != null) await _publish(last);
    }
  }

  Future<void> _publish(Position pos) async {
    _lastPublished = pos;
    if (!_channelReady) {
      _pendingPosition = pos;
      return;
    }
    try {
      await _channel?.sendBroadcastMessage(
        event: 'location_update',
        payload: {
          'latitude': pos.latitude,
          'longitude': pos.longitude,
          'accuracy': pos.accuracy,
        },
      );
    } catch (e) {
      print('[LocationBroadcast] broadcast failed: $e');
    }
    final now = DateTime.now();
    final dbGap = LiveLocationConfig.customerLocationDbWriteInterval;
    if (_lastDbWrite == null || now.difference(_lastDbWrite!) >= dbGap) {
      _lastDbWrite = now;
      await _auth.updateLocation(pos.latitude, pos.longitude);
    }
    print('[LocationBroadcast] sent ${pos.latitude}, ${pos.longitude}');
  }

  Future<void> stop() async {
    await _positionSub?.cancel();
    _positionSub = null;
    _serviceWatchTimer?.cancel();
    _serviceWatchTimer = null;
    _heartbeatTimer?.cancel();
    _heartbeatTimer = null;
    _lastPublished = null;
    _lastDbWrite = null;
    if (_channel != null) {
      await _sb?.removeChannel(_channel!);
      _channel = null;
    }
    _isActive = false;
    _channelReady = false;
    _pendingPosition = null;
    final hadCustomer = _customerId != null;
    _customerId = null;
    if (hadCustomer) {
      await _auth.clearCustomerLocation();
    }
    print('[LocationBroadcast] stopped');
  }

  Future<bool> _checkPermission() async {
    if (!await Geolocator.isLocationServiceEnabled()) {
      await _auth.clearCustomerLocation();
      return false;
    }

    LocationPermission perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) {
      perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied) return false;
    }
    if (perm == LocationPermission.deniedForever) return false;
    return true;
  }
}
