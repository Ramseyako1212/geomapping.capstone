import 'dart:async';
import 'package:geolocator/geolocator.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../config/live_location_config.dart';
import 'auth_service.dart';
import 'supabase_service.dart';

/// Broadcasts the customer's GPS position to a Supabase Realtime channel
/// so that the owner dashboard can display it on the live map — only after
/// the customer explicitly grants location-sharing permission.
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

  bool _hasCustomerConsent = false;
  void Function(Map<String, dynamic> payload)? _onPermissionRequest;

  bool get isActive => _isActive;
  bool get hasCustomerConsent => _hasCustomerConsent;

  void setCustomerConsent(bool allowed) {
    _hasCustomerConsent = allowed;
  }

  /// Subscribes to `customer-location:$customerId` so the customer can receive
  /// live `location_permission_request` events from the shop owner even before
  /// GPS broadcasting starts.
  Future<void> listenForPermissionRequests(
    String customerId,
    void Function(Map<String, dynamic> payload) onRequest,
  ) async {
    _onPermissionRequest = onRequest;
    final sb = _sb;
    if (sb == null || customerId.isEmpty) return;

    if (_customerId == customerId && _channel != null && _channelReady) {
      return;
    }

    if (_channel != null && _customerId != customerId) {
      await _sb?.removeChannel(_channel!);
      _channel = null;
      _channelReady = false;
    }

    _customerId = customerId;
    final channelName = 'customer-location:$customerId';
    _channel = sb.channel(channelName);

    final subscribed = Completer<void>();
    _channel!
        .onBroadcast(
          event: 'location_permission_request',
          callback: (payload) {
            _onPermissionRequest?.call(payload);
          },
        )
        .subscribe((status, [error]) {
          if (status == RealtimeSubscribeStatus.subscribed) {
            _channelReady = true;
            if (!subscribed.isCompleted) subscribed.complete();
            if (_pendingPosition != null && _hasCustomerConsent) {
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
  }

  /// Sends the customer's Accept / Reject response over the Realtime channel
  /// so the owner's map screen updates immediately.
  Future<void> sendPermissionResponse(String status) async {
    if (_channel == null || !_channelReady) return;
    try {
      await _channel!.sendBroadcastMessage(
        event: 'location_permission_response',
        payload: {
          'status': status,
          'customer_id': _customerId,
          'timestamp': DateTime.now().toIso8601String(),
        },
      );
    } catch (e) {
      print('[LocationBroadcast] permission response send failed: $e');
    }
  }

  Future<void> start(String customerId) async {
    if (!_hasCustomerConsent) {
      print('[LocationBroadcast] waiting for customer consent before starting');
      return;
    }
    if (_isActive && _customerId == customerId && _channelReady) return;

    final sb = _sb;
    if (sb == null) {
      print('[LocationBroadcast] Supabase not configured — skipping live location');
      return;
    }

    if (_customerId != customerId) {
      await stop();
    }

    _customerId = customerId;

    final permission = await _checkPermission();
    if (!permission) {
      print('[LocationBroadcast] permission denied – cannot broadcast');
      await _auth.clearCustomerLocation();
      return;
    }

    if (_channel == null || !_channelReady) {
      final channelName = 'customer-location:$customerId';
      if (_channel != null) {
        await _sb?.removeChannel(_channel!);
      }
      _channel = sb.channel(channelName);

      final subscribed = Completer<void>();
      _channel!
          .onBroadcast(
            event: 'location_permission_request',
            callback: (payload) {
              _onPermissionRequest?.call(payload);
            },
          )
          .subscribe((status, [error]) {
            if (status == RealtimeSubscribeStatus.subscribed) {
              _channelReady = true;
              if (!subscribed.isCompleted) subscribed.complete();
              if (_pendingPosition != null && _hasCustomerConsent) {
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

    await _positionSub?.cancel();
    _positionSub = Geolocator.getPositionStream(locationSettings: settings).listen(
      (pos) => publish(pos),
      onError: (_) async {
        print('[LocationBroadcast] position stream error – clearing location');
        await _auth.clearCustomerLocation();
        await stop(keepChannelForRequests: true);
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
          await stop(keepChannelForRequests: true);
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
    if (!_isActive || !_channelReady || !_hasCustomerConsent) return;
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
    if (!_hasCustomerConsent) return;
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

  Future<void> stop({bool keepChannelForRequests = false}) async {
    await _positionSub?.cancel();
    _positionSub = null;
    _serviceWatchTimer?.cancel();
    _serviceWatchTimer = null;
    _heartbeatTimer?.cancel();
    _heartbeatTimer = null;
    _lastPublished = null;
    _lastDbWrite = null;
    if (!keepChannelForRequests && _channel != null) {
      await _sb?.removeChannel(_channel!);
      _channel = null;
      _channelReady = false;
    }
    _isActive = false;
    _pendingPosition = null;
    final hadCustomer = _customerId != null;
    if (!keepChannelForRequests) {
      _customerId = null;
      _hasCustomerConsent = false;
    }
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
