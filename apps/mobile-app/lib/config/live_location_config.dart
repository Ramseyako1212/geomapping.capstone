/// Shared live-GPS rules for owner tracking and customer broadcast.
class LiveLocationConfig {
  LiveLocationConfig._();

  /// Coords older than this are treated as GPS off / not sharing.
  static const Duration liveMaxAge = Duration(seconds: 60);

  /// Owner map polls the API while the tracking screen is open (foreground only).
  static const Duration ownerPollInterval = Duration(seconds: 3);

  /// Customer map: shops + layers sync while Explore tab is open (foreground only).
  static const Duration exploreMapSyncInterval = Duration(seconds: 45);

  /// Queue tab: re-check active booking + GPS (foreground only).
  static const Duration queueTrackerSyncInterval = Duration(seconds: 15);

  /// Owner home tab: notification badge poll (foreground only).
  static const Duration ownerNotificationPollInterval = Duration(seconds: 45);

  /// Customer re-sends position on this interval (even when not moving).
  static const Duration customerHeartbeatInterval = Duration(seconds: 4);

  /// Min gap between PATCH /profile/location (realtime broadcast is not throttled).
  static const Duration customerLocationDbWriteInterval = Duration(seconds: 3);

  /// Re-fetch driving route when the customer moves this far from the last route origin.
  static const double ownerRouteRefetchMeters = 40;

  /// How often we check whether device GPS was turned off.
  static const Duration gpsServiceCheckInterval = Duration(seconds: 8);

  static int get liveMaxAgeSeconds => liveMaxAge.inSeconds;
}
