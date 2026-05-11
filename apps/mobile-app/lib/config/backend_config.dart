import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:nsd/nsd.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Backend Configuration
/// On native: uses `--dart-define=API_BASE_URL=...` if provided, else
/// falls back to ngrok / LAN IP for dev convenience.
/// On web: ALWAYS uses `--dart-define=API_BASE_URL=...` (the only way the
/// browser can reach the backend on a public host).
class BackendConfig {
  // Supabase Configuration
  static const String supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://ljuiiodhdstiotthwxtn.supabase.co',
  );
  static const String supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxqdWlpb2RoZHN0aW90dGh3eHRuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzYyMjg3NzEsImV4cCI6MjA5MTgwNDc3MX0.PD6M-sDwfbRum_RtzBgUsPoEc5WLFMLWYstSDncdR7w',
  );

  /// Build-time override (set with `--dart-define=API_BASE_URL=https://your-host/api`).
  /// When non-empty, this wins on every platform.
  static const String _envApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  // Backend Server Configuration (native dev fallbacks only)
  static String _currentIp = '192.168.1.4'; // PC backend IP (Update this if your WiFi changes)

  // Use persistent Ngrok URL to avoid IP troubles
  static const bool useNgrok = true;
  static const String ngrokUrl = 'https://matcher-overbook-untwist.ngrok-free.dev';

  static String get apiBaseUrl {
    // 1. Build-time override always wins (required for PWA / production).
    if (_envApiBaseUrl.isNotEmpty) return _envApiBaseUrl;
    // 2. Web has no LAN/mDNS — fall back to ngrok if defined, else fail loudly.
    if (kIsWeb) return useNgrok ? '$ngrokUrl/api' : '';
    // 3. Native dev fallback (ngrok or LAN).
    return useNgrok ? '$ngrokUrl/api' : 'http://$_currentIp:3001/api';
  }

  static String get currentIp => _currentIp;

  // Platform-specific configurations
  static String getApiUrl({String path = ''}) {
    return '$apiBaseUrl$path';
  }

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
      if (savedIp == '192.168.79.237') {
        print('💾 [Config] Ignoring old cached IP and using current IP: $_currentIp');
        await prefs.remove('custom_backend_ip');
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
    if (kIsWeb) {
      print('🌐 [Config] Web build — skipping mDNS discovery. Using apiBaseUrl=$apiBaseUrl');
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
              _currentIp = host;
              found = true;
              print('✅ [NSD] SUCCESS! Connected to Capstone Server at $_currentIp:$port');
            } else {
              print('⚠️ [NSD] Found hostname ($host), attempting connection...');
              _currentIp = host;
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
      print('⚠️ [NSD] Using fallback IP: $_currentIp');
    }
  }
}
