import 'dart:convert';
import 'package:http/http.dart' as http;
import 'auth_service.dart';
import '../config/backend_config.dart';

class NotificationService {
  final String _baseUrl = BackendConfig.apiBaseUrl;
  final AuthService _authService = AuthService();

  Future<Map<String, String>?> _authHeaders() async {
    if (await _authService.isGuestMode()) return null;
    final token = await _authService.getAuthToken();
    if (token == null || token.isEmpty) return null;
    return {
      ...BackendConfig.jsonApiHeaders,
      'Authorization': 'Bearer $token',
    };
  }

  Future<Map<String, dynamic>> getNotifications({String? role}) async {
    try {
      final headers = await _authHeaders();
      if (headers == null) {
        return {
          'status': 'success',
          'data': <dynamic>[],
          'code': 'no_auth',
        };
      }

      final activeRole = (role ?? await _authService.getUserRole())?.toLowerCase().trim();
      final queryParams = <String, String>{};
      if (activeRole != null && activeRole.isNotEmpty) {
        queryParams['role'] = activeRole;
      }

      final uri = Uri.parse('$_baseUrl/notifications').replace(
        queryParameters: queryParams.isNotEmpty ? queryParams : null,
      );

      final response = await http
          .get(
            uri,
            headers: headers,
          )
          .timeout(const Duration(seconds: 10));

      if (response.statusCode == 200) {
        final data = json.decode(response.body) as Map<String, dynamic>;
        final list = data['notifications'];
        return {
          'status': 'success',
          'data': list is List ? list : <dynamic>[],
        };
      }
      if (response.statusCode == 401) {
        return {
          'status': 'error',
          'message': 'Session expired',
          'code': 'unauthorized',
        };
      }
      return {
        'status': 'error',
        'message': 'Failed to load notifications (${response.statusCode})',
      };
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  Future<bool> markAsRead(String notificationId, {String? role}) async {
    try {
      final headers = await _authHeaders();
      if (headers == null) return false;

      final activeRole = (role ?? await _authService.getUserRole())?.toLowerCase().trim();
      final queryParams = <String, String>{};
      if (activeRole != null && activeRole.isNotEmpty) {
        queryParams['role'] = activeRole;
      }

      final uri = Uri.parse('$_baseUrl/notifications/$notificationId/read').replace(
        queryParameters: queryParams.isNotEmpty ? queryParams : null,
      );

      final response = await http
          .patch(
            uri,
            headers: headers,
          )
          .timeout(const Duration(seconds: 10));
      return response.statusCode == 200;
    } catch (e) {
      return false;
    }
  }

  Future<bool> markAllAsRead({String? role}) async {
    try {
      final headers = await _authHeaders();
      if (headers == null) return false;

      final activeRole = (role ?? await _authService.getUserRole())?.toLowerCase().trim();
      final queryParams = <String, String>{};
      if (activeRole != null && activeRole.isNotEmpty) {
        queryParams['role'] = activeRole;
      }

      final uri = Uri.parse('$_baseUrl/notifications/read-all').replace(
        queryParameters: queryParams.isNotEmpty ? queryParams : null,
      );

      final response = await http
          .patch(
            uri,
            headers: headers,
          )
          .timeout(const Duration(seconds: 10));
      return response.statusCode == 200;
    } catch (e) {
      return false;
    }
  }
}
