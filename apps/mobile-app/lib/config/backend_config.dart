import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:nsd/nsd.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Backend Configuration
///
/// Dev default: **ngrok** (`useNgrok = true`) so phone + PWA work on any network
/// without sharing the same Wi‑Fi / LAN IP as your PC.
///
/// Set `useNgrok = false` only when you intentionally want LAN + mDNS.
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

  /// `true` = use [ngrokUrl]/api when no valid [API_BASE_URL] is set.
  /// Production default is Render via [_envApiBaseUrl]; keep false for live deploys.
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

  static String get apiBaseUrl {
    if (kIsWeb) {
      final host = Uri.base.host;
      final origin = Uri.base.origin;

      // PWA served from backend (Render/ngrok/local) — same-origin /api avoids CORS.
      if (host.contains('onrender.com') ||
          host.contains('ngrok-free.dev') ||
          host.contains('ngrok.app')) {
        return '$origin/api';
      }

      // Same backend as the Android app (Render by default).
      if (_envApiBaseUrl.isNotEmpty && !_isPlaceholderApiBase(_envApiBaseUrl)) {
        return _envApiBaseUrl;
      }

      // Local API only when no production URL is configured.
      if (host == 'localhost' || host == '127.0.0.1') {
        return 'http://$host:3001/api';
      }

      if (origin.isNotEmpty) return '$origin/api';
      return '/api';
    }

    // Native mobile: explicit / production API URL (Render by default).
    if (_envApiBaseUrl.isNotEmpty && !_isPlaceholderApiBase(_envApiBaseUrl)) {
      return _envApiBaseUrl;
    }

    if (useNgrok) {
      return ngrokApiBaseUrl;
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
      return base.substring(0, base.length - 4);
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
      return '${base.substring(0, base.length - 4)}/health';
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
    return base.startsWith('https://') || base.contains('onrender.com');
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
