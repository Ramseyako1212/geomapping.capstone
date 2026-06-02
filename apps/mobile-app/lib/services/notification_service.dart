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

  Future<Map<String, dynamic>> getNotifications() async {
    try {
      final headers = await _authHeaders();
      if (headers == null) {
        return {
          'status': 'success',
          'data': <dynamic>[],
          'code': 'no_auth',
        };
      }

      final response = await http
          .get(
            Uri.parse('$_baseUrl/notifications'),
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

  Future<bool> markAsRead(String notificationId) async {
    try {
      final headers = await _authHeaders();
      if (headers == null) return false;

      final response = await http
          .patch(
            Uri.parse('$_baseUrl/notifications/$notificationId/read'),
            headers: headers,
          )
          .timeout(const Duration(seconds: 10));
      return response.statusCode == 200;
    } catch (e) {
      return false;
    }
  }

  Future<bool> markAllAsRead() async {
    try {
      final headers = await _authHeaders();
      if (headers == null) return false;

      final response = await http
          .patch(
            Uri.parse('$_baseUrl/notifications/read-all'),
            headers: headers,
          )
          .timeout(const Duration(seconds: 10));
      return response.statusCode == 200;
    } catch (e) {
      return false;
    }
  }
}
