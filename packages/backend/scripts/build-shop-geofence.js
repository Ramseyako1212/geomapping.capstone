/**
 * One-shot generator: OSM Nominatim dumps in %TEMP%/wq_geo -> TS/Dart geofence modules.
 * Run: node scripts/build-shop-geofence.js
 */
const fs = require('fs');
const path = require('path');

const dir = path.join(process.env.TEMP || '/tmp', 'wq_geo');
const root = path.resolve(__dirname, '../../..');
const outTs = path.join(root, 'packages/backend/src/utils/shop-geofence.ts');
const outWeb = path.join(root, 'apps/owner-web/src/lib/shop-geofence.ts');
const outDart = path.join(root, 'apps/mobile-app/lib/utils/shop_geofence.dart');

const files = [
  ['bacolod', 'Bacolod City'],
  ['talisay', 'Talisay City'],
  ['silay', 'Silay City'],
  ['victorias', 'Victorias City'],
  ['ebmagalona', 'Enrique B. Magalona'],
  ['murcia', 'Murcia'],
];

function ringFromGeo(geojson) {
  if (!geojson) return null;
  if (geojson.type === 'Polygon') return geojson.coordinates[0];
  if (geojson.type === 'MultiPolygon') {
    let best = null;
    for (const poly of geojson.coordinates) {
      const ring = poly[0];
      if (!best || ring.length > best.length) best = ring;
    }
    return best;
  }
  return null;
}

function simplify(ring, maxPoints = 56) {
  const toPt = ([lng, lat]) => [Number(Number(lng).toFixed(5)), Number(Number(lat).toFixed(5))];
  if (ring.length <= maxPoints) return ring.map(toPt);
  const step = Math.ceil(ring.length / maxPoints);
  const out = [];
  for (let i = 0; i < ring.length - 1; i += step) out.push(toPt(ring[i]));
  const first = out[0];
  const last = out[out.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) out.push([first[0], first[1]]);
  return out;
}

const polygons = [];
for (const [key, label] of files) {
  const raw = JSON.parse(fs.readFileSync(path.join(dir, `${key}.json`), 'utf8'));
  const item = Array.isArray(raw) ? raw[0] : raw;
  const ring = ringFromGeo(item.geojson);
  if (!ring) throw new Error(`No ring for ${key}`);
  const simplified = simplify(ring, 56);
  polygons.push({ name: label, ring: simplified });
  console.log(key, 'vertices', ring.length, '->', simplified.length);
}

const errorMsg =
  'Shop location must be inside Bacolod City or Negros Occidental 3rd District (Silay, Talisay, Victorias, E.B. Magalona, Murcia).';

function buildTs() {
  return `/**
 * Owner shop geofence: Bacolod City + Negros Occidental 3rd District LGUs.
 * Polygons simplified from OpenStreetMap administrative boundaries (Nominatim).
 * Customers are NOT geofenced — enforce only on owner registration / shop location updates.
 */

export const OWNER_SHOP_GEOFENCE_ERROR =
  '${errorMsg}';

/** Closed rings as [longitude, latitude] pairs. */
export const OWNER_SHOP_ZONE_POLYGONS: ReadonlyArray<{
  name: string;
  ring: ReadonlyArray<Readonly<[number, number]>>;
}> = ${JSON.stringify(polygons, null, 2)};

function pointInRing(
  lng: number,
  lat: number,
  ring: ReadonlyArray<Readonly<[number, number]>>,
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersects =
      yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function isOwnerShopLocationAllowed(latitude: number, longitude: number): boolean {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return OWNER_SHOP_ZONE_POLYGONS.some((zone) => pointInRing(lng, lat, zone.ring));
}

export function getOwnerShopZoneName(latitude: number, longitude: number): string | null {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const hit = OWNER_SHOP_ZONE_POLYGONS.find((zone) => pointInRing(lng, lat, zone.ring));
  return hit?.name ?? null;
}
`;
}

fs.writeFileSync(outTs, buildTs());
fs.writeFileSync(outWeb, buildTs());

const dartLines = [
  '/// Owner shop geofence: Bacolod City + Negros Occidental 3rd District LGUs.',
  '/// Polygons simplified from OpenStreetMap administrative boundaries.',
  '/// Customers are NOT geofenced.',
  '',
  'const String kOwnerShopGeofenceError =',
  `    '${errorMsg}';`,
  '',
  'class _ZonePoly {',
  '  const _ZonePoly(this.name, this.ring);',
  '  final String name;',
  '  /// Closed ring as [lng, lat] pairs.',
  '  final List<List<double>> ring;',
  '}',
  '',
  'final List<_ZonePoly> _ownerShopZones = [',
];

for (const p of polygons) {
  dartLines.push(`  _ZonePoly('${p.name}', [`);
  for (const c of p.ring) {
    dartLines.push(`    [${c[0]}, ${c[1]}],`);
  }
  dartLines.push('  ]),');
}

dartLines.push(
  '];',
  '',
  'bool _pointInRing(double lng, double lat, List<List<double>> ring) {',
  '  var inside = false;',
  '  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {',
  '    final xi = ring[i][0];',
  '    final yi = ring[i][1];',
  '    final xj = ring[j][0];',
  '    final yj = ring[j][1];',
  '    final intersects = (yi > lat) != (yj > lat) &&',
  '        lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;',
  '    if (intersects) inside = !inside;',
  '  }',
  '  return inside;',
  '}',
  '',
  'bool isOwnerShopLocationAllowed(double latitude, double longitude) {',
  '  if (!latitude.isFinite || !longitude.isFinite) return false;',
  '  for (final zone in _ownerShopZones) {',
  '    if (_pointInRing(longitude, latitude, zone.ring)) return true;',
  '  }',
  '  return false;',
  '}',
  '',
  'String? getOwnerShopZoneName(double latitude, double longitude) {',
  '  if (!latitude.isFinite || !longitude.isFinite) return null;',
  '  for (final zone in _ownerShopZones) {',
  '    if (_pointInRing(longitude, latitude, zone.ring)) return zone.name;',
  '  }',
  '  return null;',
  '}',
  '',
);

fs.writeFileSync(outDart, dartLines.join('\n'));
console.log('Wrote', outTs);
console.log('Wrote', outWeb);
console.log('Wrote', outDart);

function allowed(lat, lng) {
  return polygons.some((z) => {
    const ring = z.ring;
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      const intersects =
        yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (intersects) inside = !inside;
    }
    return inside;
  });
}

const tests = [
  [10.6765, 122.9509, 'Bacolod downtown'],
  [10.737, 122.966, 'Talisay'],
  [10.854, 122.968, 'Silay'],
  [10.901, 123.078, 'Victorias'],
  [10.8389, 122.9744, 'EB Magalona'],
  [10.605, 123.041, 'Murcia'],
  [10.7202, 122.5621, 'Iloilo'],
  [14.5995, 120.9842, 'Manila'],
];
for (const [lat, lng, label] of tests) {
  console.log(label, allowed(lat, lng) ? 'ALLOW' : 'BLOCK');
}
