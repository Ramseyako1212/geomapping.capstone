import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:http/http.dart' as http;
import '../config/backend_config.dart';

/// Supabase Service Singleton
/// Handles all Supabase authentication and database operations
class SupabaseService {
  static final SupabaseService _instance = SupabaseService._internal();

  factory SupabaseService() {
    return _instance;
  }

  SupabaseService._internal();

  /// Initialize Supabase
  /// Should be called in main() before running the app
  static Future<void> initialize() async {
    try {
      final anonKey = BackendConfig.supabaseAnonKey;
      if (anonKey == 'PASTE_YOUR_SUPABASE_ANON_KEY_HERE' || anonKey == 'YOUR_FALLBACK_KEY_FOR_DEV') {
        print('⚠️ [Supabase] WARNING: You are using a placeholder Anon Key.');
        print('⚠️ [Supabase] Go to Supabase Dashboard > Settings > API and copy the "anon public" key.');
      }
      
      await Supabase.initialize(
        url: BackendConfig.supabaseUrl,
        anonKey: anonKey,
        debug: BackendConfig.isDevelopment,
      );
      print('✓ Supabase initialized successfully');
    } catch (e) {
      print('✗ Supabase initialization error: $e');
      rethrow;
    }
  }

  /// Get Supabase client
  SupabaseClient get client => Supabase.instance.client;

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

    // 1. Test Supabase
    try {
      final user = getCurrentUser();
      result['supabase'] = 'connected';
      result['userId'] = user?.id;
    } catch (e) {
      result['supabase'] = 'error: $e';
    }

    // 2. Test Custom API Server
    try {
      final response = await Stream.fromFuture(
        Stream.fromFuture(
          Future(() async {
            final client = http.Client();
            final res = await client.get(Uri.parse(BackendConfig.getApiUrl(path: '/health'))).timeout(const Duration(seconds: 5));
            client.close();
            return res;
          })
        ).first
      ).first;
      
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
      result['message'] = 'Success! Phone can reach your computer\'s API server.';
    } else {
      result['status'] = 'error';
      result['message'] = 'Failed to reach API server. Check Firewall and IP.';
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

  /// Get user role from custom claims or database
  Future<String?> getUserRole(String userId) async {
    try {
      final response = await Supabase.instance.client
          .from('users')
          .select('role')
          .eq('user_id', userId)
          .single();

      return response['role'] as String?;
    } catch (e) {
      print('Error getting user role: $e');
      return null;
    }
  }
}
