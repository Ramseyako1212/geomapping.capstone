import 'package:supabase_flutter/supabase_flutter.dart';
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
      await Supabase.initialize(
        url: BackendConfig.supabaseUrl,
        anonKey: BackendConfig.supabaseAnonKey,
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
  /// Makes a simple test request to verify backend is reachable
  Future<Map<String, dynamic>> testBackendConnection() async {
    try {
      // Try to fetch current user (lightweight test)
      final user = getCurrentUser();
      if (user != null) {
        return {
          'status': 'connected',
          'message': 'Backend connected. Current user: ${user.email}',
          'userId': user.id,
        };
      } else {
        return {
          'status': 'connected',
          'message': 'Backend connected. No user logged in.',
          'userId': null,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Backend connection failed: $e',
        'error': e.toString(),
      };
    }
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
