import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

/// Opens turn-by-turn directions in Google Maps (reliable fallback on PWA).
Future<bool> openExternalDirections({
  LatLng? origin,
  required LatLng destination,
}) {
  final dest = '${destination.latitude},${destination.longitude}';
  final Uri uri;
  if (origin != null) {
    final org = '${origin.latitude},${origin.longitude}';
    uri = Uri.parse(
      'https://www.google.com/maps/dir/?api=1'
      '&origin=$org&destination=$dest&travelmode=driving',
    );
  } else {
    uri = Uri.parse(
      'https://www.google.com/maps/dir/?api=1&destination=$dest&travelmode=driving',
    );
  }
  return launchUrl(
    uri,
    mode: LaunchMode.externalApplication,
    webOnlyWindowName: kIsWeb ? '_blank' : null,
  );
}
