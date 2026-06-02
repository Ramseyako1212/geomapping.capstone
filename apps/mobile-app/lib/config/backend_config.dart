import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:nsd/nsd.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Backend Configuration
/// On native: uses `--dart-define=API_BASE_URL=...` if provided, else
/// falls back to ngrok / LAN IP for dev convenience.
/// On web: ALWAYS uses `--dart-define=API_BASE_URL=...` (the only way the
/// browser can reach the backend on a public host).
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

  /// Build-time override (set with `--dart-define=API_BASE_URL=https://your-host/api`).
  /// When non-empty, this wins on every platform.
  static const String _envApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  // Backend Server Configuration (native dev fallbacks only)
  /// Fallback only until mDNS finds the server or you save an IP in Network Configuration.
  static String _currentIp = '';

  /// `true` = API via ngrok — works on any Wi‑Fi; no PC IP setup on the phone.
  /// `false` = same-WiFi LAN (`_currentIp:3001`) — set IP in Network Configuration when WiFi changes.
  static const bool useNgrok = true;
  static const String ngrokUrl = 'https://matcher-overbook-untwist.ngrok-free.dev';

  static String get apiBaseUrl {
    // 1. Build-time override (e.g. --dart-define=API_BASE_URL=https://your-host/api).
    if (_envApiBaseUrl.isNotEmpty) return _envApiBaseUrl;
    // 2. Web/PWA: ngrok when enabled; else same origin (localhost:3001).
    if (kIsWeb) {
      if (useNgrok) return '$ngrokUrl/api';
      final origin = Uri.base.origin;
      if (origin.isNotEmpty) return '$origin/api';
      return '/api';
    }
    // 3. Native: ngrok or LAN (saved IP / mDNS / manual entry in Network Configuration).
    return useNgrok ? '$ngrokUrl/api' : 'http://$lanHost:3001/api';
  }

  static String get currentIp => _currentIp;

  /// Host used for native LAN API calls (never empty — shows placeholder until configured).
  static String get lanHost =>
      _currentIp.isNotEmpty ? _currentIp : 'YOUR_PC_IP';

  // Platform-specific configurations
  static String getApiUrl({String path = ''}) {
    return '$apiBaseUrl$path';
  }

  /// Root health probe (not under `/api`).
  static String get healthCheckUrl {
    final base = apiBaseUrl;
    if (base.endsWith('/api')) {
      return '${base.substring(0, base.length - 4)}/health';
    }
    return '$base/health';
  }

  /// Headers for JSON API calls (includes ngrok bypass when using ngrok-free).
  static Map<String, String> get jsonApiHeaders => {
        'Content-Type': 'application/json',
        if (apiBaseUrl.contains('ngrok')) 'ngrok-skip-browser-warning': 'true',
      };

  static bool isDevelopment = true;

  /// Load custom IP from storage (native only).
  static Future<void> loadConfig() async {
    if (kIsWeb) return;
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

  /// Save custom IP to storage (native only).
  static Future<void> setCustomIp(String ip) async {
    if (kIsWeb) return;
    _currentIp = ip;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('custom_backend_ip', ip);
    print('💾 [Config] Saved custom IP: $ip');
  }

  /// Automatically discover the backend server on the local network (native only).
  /// On web, this is a no-op — the browser can't do mDNS and the API URL must
  /// come from `--dart-define=API_BASE_URL=...` at build time.
  static Future<void> discoverBackend() async {
    if (kIsWeb || useNgrok) {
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
      print('⚠️ [NSD] Using fallback IP: ${lanHost}');
    }
  }

  static void _applyDiscoveredHost(String host) {
    _currentIp = host;
    // Persist so the next launch works even if mDNS is slow or blocked.
    setCustomIp(host);
  }
}
