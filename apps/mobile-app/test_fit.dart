import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

void main() {
  final bounds = LatLngBounds.fromPoints([LatLng(0, 0), LatLng(1, 1)]);
  final fit = CameraFit.bounds(bounds: bounds);
  print(fit.toString());
}
