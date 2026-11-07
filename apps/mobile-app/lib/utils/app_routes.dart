/// Named routes used by [MaterialApp] for the PWA and native app.
const Set<String> kKnownAppRoutes = {
  '/',
  '/role-selection',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/profile-setup',
  '/otp-verification',
  '/verify-email',
  '/test-connection',
  '/owner-dashboard',
  '/owner-shop-registration',
  '/owner-pending-approval',
  '/owner-bookings',
  '/user-dashboard',
  '/employee-management',
  '/feedback',
};

/// Strip query strings so `/reset-password?token=` maps to the named route.
String appRouteNameFromSettings(String? name) {
  if (name == null || name.trim().isEmpty) return '/';
  var raw = name.trim();
  if (raw.startsWith('#')) raw = raw.substring(1);
  if (!raw.startsWith('/')) raw = '/$raw';
  final parsed = Uri.tryParse(raw);
  if (parsed == null) return '/';
  final path = parsed.path.isEmpty ? '/' : parsed.path;
  final clean = path.startsWith('/') ? path : '/$path';
  if (clean == '/verify-email') return '/otp-verification';
  return clean;
}

/// Flutter web hash: `/#/forgot-password` or `/#/reset-password?token=...`.
String webInitialRouteFromFragment(String fragment) {
  final path = appRouteNameFromSettings(fragment);
  if (kKnownAppRoutes.contains(path)) return path;
  if (path == '/verify-email') return '/otp-verification';
  return '/';
}
