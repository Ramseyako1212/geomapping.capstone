import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:nsd/nsd.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Backend Configuration
///
/// Dev default: local / ngrok. Production default: Fly.io (`useNgrok = false`).
class BackendConfig {
  // Supabase Configuration (anon key is safe for client apps; override via --dart-define if needed)
  static const String supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://ljuiiodhdstiotthwxtn.supabase.co',
  );
  static const String supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue:
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxqdWlpb2RoZHN0aW90dGh3eHRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYyMjg3NzEsImV4cCI6MjA5MTgwNDc3MX0.PD6M-sDwfbRum_RtzBgUsPoEc5WLFMLWYstSDncdR7w',
  );

  /// Production / explicit API host. Override with --dart-define=API_BASE_URL=...
  static const String _envApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://geomapping-capstone.onrender.com/api',
  );

  /// Match `npm run dev:ngrok` in the repo root package.json (local tunnel only).
  static const String ngrokUrl = String.fromEnvironment(
    'NGROK_URL',
    defaultValue: 'https://matcher-overbook-untwist.ngrok-free.dev',
  );

  /// `true` = use [ngrokUrl]/api for a local tunnel. Production Fly deploys use false.
  static const bool useNgrok = false;

  static String get ngrokApiBaseUrl => '$ngrokUrl/api';

  /// README/example values accidentally passed to --dart-define must not win.
  static bool _isPlaceholderApiBase(String url) {
    final lower = url.toLowerCase();
    return lower.contains('your-api-url') ||
        lower.contains('your-public-api') ||
        lower.contains('your-host') ||
        lower.contains('example.com') ||
        lower.contains('your_api');
  }

  static bool _isLocalOrLanApiBase(String url) {
    final lower = url.toLowerCase();
    if (lower.contains('localhost') ||
        lower.contains('127.0.0.1') ||
        lower.contains('0.0.0.0')) {
      return true;
    }
    final host = Uri.tryParse(url)?.host ?? '';
    if (host.isEmpty) return false;
    if (host.startsWith('192.168.') ||
        host.startsWith('10.') ||
        host.startsWith('172.')) {
      return true;
    }
    final parts = host.split('.');
    if (parts.length == 4 && parts[0] == '172') {
      final second = int.tryParse(parts[1]) ?? 0;
      if (second >= 16 && second <= 31) return true;
    }
    return false;
  }

  // Backend Server Configuration (native LAN mode only)
  static String _currentIp = '';

  static bool _isLocalWebHost(String host) {
    return host == 'localhost' ||
        host == '127.0.0.1' ||
        host == '::1' ||
        host == '[::1]';
  }

  /// Hosts where the Flutter PWA is served by this same backend.
  static bool isSameOriginPwaHost(String host) {
    if (host.contains('fly.dev')) return true;
    if (host.contains('vercel.app')) return true;
    if (host.contains('onrender.com')) return true;
    if (host.contains('ngrok-free.dev') || host.contains('ngrok.app')) {
      return true;
    }
    if (host == 'washqueue.online' || host.endsWith('.washqueue.online')) {
      return true;
    }
    return false;
  }

  /// Google OAuth `redirect_uri` origin for Flutter web (code-exchange fallback).
  /// Production PWA Google sign-in uses GIS id_tokens on the page origin.
  static String webGoogleRedirectOrigin({
    required String pageOrigin,
    required String apiOrigin,
  }) {
    bool isLocal(String origin) =>
        origin.contains('localhost') || origin.contains('127.0.0.1');
    if (isLocal(pageOrigin)) {
      return isLocal(apiOrigin) && apiOrigin.isNotEmpty ? apiOrigin : pageOrigin;
    }
    if (pageOrigin.isNotEmpty) return pageOrigin;
    return apiOrigin;
  }

  static String webGoogleRedirectUri({
    required String pageOrigin,
    required String apiOrigin,
  }) =>
      '${webGoogleRedirectOrigin(pageOrigin: pageOrigin, apiOrigin: apiOrigin)}/google-auth-callback.html';

  /// Origin for forgot-password emails. Native / localhost / ngrok omit this
  /// so production mail always deep-links to https://washqueue.online.
  static String? passwordResetRedirectBase({
    bool isWeb = kIsWeb,
    String pageOrigin = '',
  }) {
    if (!isWeb) return null;
    final origin = pageOrigin.isNotEmpty ? pageOrigin : Uri.base.origin;
    final parsed = Uri.tryParse(origin);
    if (parsed == null || parsed.host.isEmpty) return null;
    if (parsed.scheme != 'http' && parsed.scheme != 'https') return null;
    final host = parsed.host.toLowerCase();
    if (_isLocalWebHost(host)) return null;
    if (host.contains('ngrok')) return null;
    return parsed.origin;
  }

  static String get apiBaseUrl {
    if (kIsWeb) {
      final host = Uri.base.host;
      final origin = Uri.base.origin;

      // PWA is served by this same backend — same-origin /api avoids CORS
      // and keeps Google OAuth redirect_uri on the host the user opened.
      if (isSameOriginPwaHost(host)) {
        return '$origin/api';
      }

      // Local PWA / `flutter run -d chrome` must use the local API, not Fly.
      // The production default in [_envApiBaseUrl] would otherwise win and
      // Google sign-in would look like "backend is not running".
      if (_isLocalWebHost(host)) {
        final port = Uri.base.hasPort ? Uri.base.port : 80;
        if (port == 3001) return '$origin/api';
        return 'http://$host:3001/api';
      }

      if (useNgrok) {
        return ngrokApiBaseUrl;
      }

      // Same backend as the Android app (Fly.io by default).
      if (_envApiBaseUrl.isNotEmpty && !_isPlaceholderApiBase(_envApiBaseUrl)) {
        return _envApiBaseUrl;
      }

      if (origin.isNotEmpty) return '$origin/api';
      return '/api';
    }

    // Native mobile: ngrok demo mode wins so a shared APK/PWA hits the tunnel.
    if (useNgrok) {
      return ngrokApiBaseUrl;
    }

    // Explicit / production API URL (Fly.io by default).
    if (_envApiBaseUrl.isNotEmpty && !_isPlaceholderApiBase(_envApiBaseUrl)) {
      return _envApiBaseUrl;
    }

    return 'http://$lanHost:3001/api';
  }

  static String get currentIp => _currentIp;

  static String get lanHost =>
      _currentIp.isNotEmpty ? _currentIp : 'YOUR_PC_IP';

  static String getApiUrl({String path = ''}) {
    return '$apiBaseUrl$path';
  }

  /// API host without `/api` — used as the Google OAuth redirect origin.
  static String get apiOrigin {
    final base = apiBaseUrl;
    if (base.endsWith('/api')) {
      final origin = base.substring(0, base.length - 4);
      if (origin.isNotEmpty) return origin;
    }
    final parsed = Uri.tryParse(base);
    if (parsed != null && parsed.hasScheme && parsed.host.isNotEmpty) {
      return parsed.origin;
    }
    if (kIsWeb && Uri.base.origin.isNotEmpty) return Uri.base.origin;
    return '';
  }

  static String get healthCheckUrl {
    final base = apiBaseUrl;
    if (base.endsWith('/api')) {
      final origin = base.substring(0, base.length - 4);
      if (origin.isEmpty) return '/health';
      return '$origin/health';
    }
    return '$base/health';
  }

  static Map<String, String> get jsonApiHeaders => {
        'Content-Type': 'application/json',
        if (apiBaseUrl.contains('ngrok')) 'ngrok-skip-browser-warning': 'true',
      };

  static Map<String, String> authHeaders(String token) => {
        ...jsonApiHeaders,
        'Authorization': 'Bearer $token',
      };

  static bool isDevelopment = true;

  static bool get _skipLanDiscovery {
    if (kIsWeb || useNgrok) return true;
    final base = apiBaseUrl.toLowerCase();
    return base.startsWith('https://') || base.contains('fly.dev');
  }

  static Future<void> loadConfig() async {
    if (_skipLanDiscovery) return;
    final prefs = await SharedPreferences.getInstance();
    final savedIp = prefs.getString('custom_backend_ip');
    if (savedIp != null && savedIp.isNotEmpty) {
      if (savedIp.startsWith('169.254')) {
        print('💾 [Config] Ignoring saved APIPA IP: $savedIp');
        return;
      }
      _currentIp = savedIp;
      print('💾 [Config] Loaded saved IP: $_currentIp');
    }
  }

  static Future<void> setCustomIp(String ip) async {
    if (_skipLanDiscovery) return;
    _currentIp = ip;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('custom_backend_ip', ip);
    print('💾 [Config] Saved custom IP: $ip');
  }

  static Future<void> discoverBackend() async {
    if (_skipLanDiscovery) {
      print('🌐 [Config] Using apiBaseUrl=$apiBaseUrl (mDNS skipped)');
      return;
    }

    await loadConfig();

    print('🔍 [NSD] Starting discovery for _http._tcp services...');
    try {
      final discovery = await startDiscovery('_http._tcp');
      bool found = false;

      discovery.addListener(() {
        print('🔍 [NSD] Services available: ${discovery.services.length}');
        for (final service in discovery.services) {
          final name = service.name ?? 'Unknown';
          final host = service.host;
          final port = service.port;

          print('🔍 [NSD] Found service: "$name" at $host:$port');

          if (name.contains('Capstone') && host != null && !found) {
            final isIp = RegExp(r'^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$').hasMatch(host);

            if (isIp) {
              if (host.startsWith('169.254')) {
                print('⚠️ [NSD] Ignoring APIPA address: $host');
                continue;
              }
              _applyDiscoveredHost(host);
              found = true;
              print('✅ [NSD] SUCCESS! Connected to Capstone Server at $_currentIp:$port');
            } else {
              print('⚠️ [NSD] Found hostname ($host), attempting connection...');
              _applyDiscoveredHost(host);
              found = true;
            }
          } else {
            print('  ℹ️ Skipping: Not a Capstone service');
          }
        }
      });

      int seconds = 0;
      while (seconds < 8 && !found) {
        await Future.delayed(const Duration(seconds: 1));
        final serviceCount = discovery.services.length;
        print('🔍 [NSD] Searching... (${seconds + 1}s, found $serviceCount services)');
        seconds++;
      }

      if (!found) {
        print('⚠️ [NSD] Backend not found via mDNS, using fallback IP: $_currentIp');
      }

      await stopDiscovery(discovery);
    } catch (e) {
      print('❌ [NSD] Discovery Error: $e');
      print('⚠️ [NSD] Using fallback IP: $lanHost');
    }
  }

  static void _applyDiscoveredHost(String host) {
    _currentIp = host;
    setCustomIp(host);
  }
}
