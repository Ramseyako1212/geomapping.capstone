import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/config/map_tiles.dart';

void main() {
  test('street basemap is Esri World Street Map, not OSMF volunteer tiles or keyless CARTO', () {
    expect(MapTiles.streetUrlTemplate.contains('tile.openstreetmap.org'), isFalse);
    expect(MapTiles.streetUrlTemplate.contains('basemaps.cartocdn.com'), isFalse);
    expect(MapTiles.streetUrlTemplate.contains('arcgisonline.com'), isTrue);
    expect(MapTiles.streetUrlTemplate.contains('{z}/{y}/{x}'), isTrue);
  });
}
