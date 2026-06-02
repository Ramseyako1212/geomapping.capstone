import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:http/http.dart' as http;
import '../config/backend_config.dart';

/// Supabase Service Singleton
/// Handles all Supabase authentication and database operations
class SupabaseService {
  static final SupabaseService _instance = SupabaseService._internal();
  static bool _initialized = false;

  factory SupabaseService() {
    return _instance;
  }

  SupabaseService._internal();

  /// True after [initialize] succeeds. Use before any `Supabase.instance` access.
  static bool get isInitialized => _initialized;

  /// Safe client access — returns null if Supabase was not configured at startup.
  static SupabaseClient? get clientOrNull =>
      _initialized ? Supabase.instance.client : null;

  /// Initialize Supabase
  /// Should be called in main() before running the app
  static Future<void> initialize() async {
    try {
      final anonKey = BackendConfig.supabaseAnonKey;
      if (anonKey.isEmpty || BackendConfig.supabaseUrl.isEmpty) {
        print('ℹ️ Supabase skipped (not configured for this build).');
        _initialized = false;
        return;
      }
      
      await Supabase.initialize(
        url: BackendConfig.supabaseUrl,
        anonKey: anonKey,
        debug: BackendConfig.isDevelopment,
      );
      _initialized = true;
      print('✓ Supabase initialized successfully');
    } catch (e) {
      _initialized = false;
      print('✗ Supabase initialization error: $e');
      rethrow;
    }
  }

  /// Get Supabase client
  SupabaseClient get client {
    if (!_initialized) {
      throw StateError(
        'Supabase is not initialized. Pass --dart-define=SUPABASE_URL=... '
        'and --dart-define=SUPABASE_ANON_KEY=... when running the app.',
      );
    }
    return Supabase.instance.client;
  }

  /// Get current user
  User? getCurrentUser() {
    return Supabase.instance.client.auth.currentUser;
  }

  /// Test backend connectivity
  /// Makes a simple test request to verify both Supabase and Custom API are reachable
  Future<Map<String, dynamic>> testBackendConnection() async {
    Map<String, dynamic> result = {
      'supabase': 'pending',
      'api_server': 'pending',
      'status': 'error',
      'message': '',
    };

    // 1. Test Supabase client init (storage / realtime)
    if (isInitialized) {
      result['supabase'] = 'connected';
    } else {
      result['supabase'] = 'not configured';
    }

    // 2. Test Custom API Server
    try {
      final response = await http
          .get(
            Uri.parse(BackendConfig.healthCheckUrl),
            headers: BackendConfig.jsonApiHeaders,
          )
          .timeout(const Duration(seconds: 5));

      if (response.statusCode == 200) {
        result['api_server'] = 'connected';
      } else {
        result['api_server'] = 'error: HTTP ${response.statusCode}';
      }
    } catch (e) {
      result['api_server'] = 'error: $e';
    }

    // Determine final status
    if (result['api_server'] == 'connected') {
      result['status'] = 'connected';
      result['message'] = kIsWeb
          ? 'Success! This browser can reach the API at ${BackendConfig.apiBaseUrl}.'
          : 'Success! Phone can reach your computer\'s API server.';
    } else {
      result['status'] = 'error';
      result['message'] = BackendConfig.useNgrok
          ? 'Failed to reach API via ngrok. On your PC run: npm run dev:api'
          : kIsWeb
              ? 'Failed to reach API. Start the backend and open the PWA from the same host (e.g. http://localhost:3001).'
              : 'Failed to reach API server. Check firewall, Wi‑Fi, and IP settings.';
    }

    return result;
  }

  /// Login with email and password
  Future<Map<String, dynamic>> loginWithPassword(
    String email,
    String password,
  ) async {
    try {
      final response = await Supabase.instance.client.auth
          .signInWithPassword(email: email, password: password);
      return {
        'status': 'success',
        'user': response.user,
        'message': 'Login successful',
      };
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Login failed: $e',
        'error': e.toString(),
      };
    }
  }

  /// Logout
  Future<Map<String, dynamic>> logout() async {
    try {
      await Supabase.instance.client.auth.signOut();
      return {
        'status': 'success',
        'message': 'Logout successful',
      };
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Logout failed: $e',
        'error': e.toString(),
      };
    }
  }

  /// Check if user is authenticated
  bool isAuthenticated() {
    return getCurrentUser() != null;
  }

  /// Deprecated: do not query users table with anon key. Use AuthService.getUserRole().
  @Deprecated('Use AuthService.getUserRole() which reads from secure session')
  Future<String?> getUserRole(String userId) async {
    print('⚠️ [Supabase] Direct users query disabled for security. Use AuthService.');
    return null;
  }
}
