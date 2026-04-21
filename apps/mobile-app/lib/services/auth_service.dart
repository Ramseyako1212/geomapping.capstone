import 'package:http/http.dart' as http;
import 'dart:convert';
import '../config/backend_config.dart';

class AuthService {
  static final AuthService _instance = AuthService._internal();

  factory AuthService() {
    return _instance;
  }

  AuthService._internal();

  /// Register with email and password
  Future<Map<String, dynamic>> registerWithPassword({
    required String email,
    required String password,
    required String role, // 'customer' or 'owner'
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/register')),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'email': email,
          'password': password,
          'role': role,
        }),
      );

      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {
          'status': 'success',
          'user': data['user'],
          'token': data['token'],
          'message': 'Registration successful',
        };
      } else {
        final error = jsonDecode(response.body);
        return {
          'status': 'error',
          'message': error['message'] ?? 'Registration failed',
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Registration error: $e',
        'error': e.toString(),
      };
    }
  }

  /// Login with email and password
  Future<Map<String, dynamic>> loginWithPassword({
    required String email,
    required String password,
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/login')),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'email': email,
          'password': password,
        }),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {
          'status': 'success',
          'user': data['user'],
          'token': data['token'],
          'message': 'Login successful',
        };
      } else {
        final error = jsonDecode(response.body);
        return {
          'status': 'error',
          'message': error['message'] ?? 'Login failed',
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Login error: $e',
        'error': e.toString(),
      };
    }
  }

  /// Create customer profile after registration
  Future<Map<String, dynamic>> createCustomerProfile({
    required String userId,
    required String fullName,
    required String phone,
    required String token,
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/customers/profile')),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({
          'user_id': userId,
          'full_name': fullName,
          'phone': phone,
        }),
      );

      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {
          'status': 'success',
          'profile': data,
          'message': 'Profile created successfully',
        };
      } else {
        final error = jsonDecode(response.body);
        return {
          'status': 'error',
          'message': error['message'] ?? 'Profile creation failed',
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Profile creation error: $e',
        'error': e.toString(),
      };
    }
  }
}
