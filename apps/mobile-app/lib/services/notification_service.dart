import 'dart:convert';
import 'package:http/http.dart' as http;
import 'auth_service.dart';
import '../config/backend_config.dart';

class NotificationService {
  final String _baseUrl = BackendConfig.apiBaseUrl;
  final AuthService _authService = AuthService();


  Future<Map<String, dynamic>> getNotifications() async {
    try {
      final token = await _authService.getAuthToken();
      final response = await http.get(
        Uri.parse('$_baseUrl/notifications'),
        headers: {
          'Authorization': 'Bearer $token',
        },
      ).timeout(const Duration(seconds: 10));

      if (response.statusCode == 200) {
        final data = json.decode(response.body);
        return {'status': 'success', 'data': data['notifications']};
      } else {
        return {'status': 'error', 'message': 'Failed to load notifications'};
      }
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  Future<bool> markAsRead(String notificationId) async {
    try {
      final token = await _authService.getAuthToken();
      final response = await http.patch(
        Uri.parse('$_baseUrl/notifications/$notificationId/read'),
        headers: {
          'Authorization': 'Bearer $token',
        },
      ).timeout(const Duration(seconds: 10));
      return response.statusCode == 200;
    } catch (e) {
      return false;
    }
  }

  Future<bool> markAllAsRead() async {
    try {
      final token = await _authService.getAuthToken();
      final response = await http.patch(
        Uri.parse('$_baseUrl/notifications/read-all'),
        headers: {
          'Authorization': 'Bearer $token',
        },
      ).timeout(const Duration(seconds: 10));
      return response.statusCode == 200;
    } catch (e) {
      return false;
    }
  }
}
