import 'package:http/http.dart' as http;
import 'dart:convert';
import 'package:flutter/foundation.dart';
import '../config/backend_config.dart';
import 'auth_service.dart';

class BookingService {
  static final BookingService _instance = BookingService._internal();
  factory BookingService() => _instance;
  BookingService._internal();

  final AuthService _auth = AuthService();

  Future<Map<String, String>> _authHeaders() async {
    final token = await _auth.getAuthToken();
    return {
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }

  Future<Map<String, dynamic>> getShopServices(String shopId) async {
    try {
      final url = BackendConfig.getApiUrl(path: '/maps/shops/$shopId/services');
      debugPrint('📡 [BookingService] Fetching services from: $url');
      final headers = await _authHeaders();
      final response = await http.get(
        Uri.parse(url),
        headers: headers,
      );
      debugPrint('📡 [BookingService] Response Status: ${response.statusCode}');
      debugPrint('📡 [BookingService] Response Body: ${response.body}');
      
      final body = jsonDecode(response.body);
      if (response.statusCode == 200) {
        return {'status': 'success', 'services': body['services']};
      }
      return {'status': 'error', 'message': body['error'] ?? 'Failed to fetch services'};
    } catch (e) {
      debugPrint('❌ [BookingService] Error: $e');
      return {'status': 'error', 'message': e.toString()};
    }
  }

  Future<Map<String, dynamic>> createBooking({
    required String shopId,
    required String serviceId,
    required DateTime scheduledDatetime,
    String? vehicleType,
    String? plateNumber,
    String? notes,
    int pointsToRedeem = 0,
  }) async {
    try {
      final headers = await _authHeaders();
      final response = await http.post(Uri.parse(BackendConfig.getApiUrl(path: '/bookings')),
        headers: headers,
        body: jsonEncode({
          'shop_id': shopId,
          'service_id': serviceId,
          'scheduled_datetime': scheduledDatetime.toIso8601String(),
          if (vehicleType != null && vehicleType.isNotEmpty) 'vehicle_type': vehicleType,
          if (plateNumber != null && plateNumber.isNotEmpty) 'plate_number': plateNumber,
          if (notes != null && notes.isNotEmpty) 'notes': notes,
          if (pointsToRedeem > 0) 'points_to_redeem': pointsToRedeem,
        }),
      );
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode == 201) {
        return {'status': 'success', 'appointment': body['appointment']};
      } else {
        return {'status': 'error', 'message': body['error'] ?? body['message'] ?? 'Failed to create booking'};
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  Future<Map<String, dynamic>> getMyBookings({String filter = 'all'}) async {
    try {
      final headers = await _authHeaders();
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/bookings/my?status=$filter')),
        headers: headers,
      );
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode == 200) {
        return {
          'status': 'success',
          'appointments': body['appointments'] as List<dynamic>,
          'active': body['active'] as List<dynamic>,
          'history': body['history'] as List<dynamic>,
        };
      } else {
        return {'status': 'error', 'message': body['error'] ?? 'Failed to fetch bookings'};
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  Future<Map<String, dynamic>> cancelBooking(String appointmentId) async {
    try {
      final headers = await _authHeaders();
      final response = await http.delete(
        Uri.parse(BackendConfig.getApiUrl(path: '/bookings/$appointmentId')),
        headers: headers,
      );
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode == 200) {
        return {'status': 'success', 'message': body['message'] ?? 'Booking cancelled'};
      } else {
        return {'status': 'error', 'message': body['error'] ?? 'Failed to cancel booking'};
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  Future<Map<String, dynamic>> getAvailability(String shopId, DateTime date) async {
    try {
      final headers = await _authHeaders();
      final dateStr = "${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}";
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/bookings/availability/$shopId?date=$dateStr')),
        headers: headers,
      );
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode == 200) {
        return {'status': 'success', 'slots': body['slots'] as List<dynamic>};
      } else {
        return {'status': 'error', 'message': body['error'] ?? 'Failed to fetch availability'};
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  Future<Map<String, dynamic>> getShopBookings() async {
    try {
      final headers = await _authHeaders();
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/bookings/shop')),
        headers: headers,
      );
      final body = jsonDecode(response.body);
      if (response.statusCode == 200) {
        return {
          'status': 'success',
          'appointments': body['appointments'],
          'pending': body['pending'],
          'confirmed': body['confirmed'],
          'history': body['history'],
          'counts': body['counts'],
        };
      }
      return {'status': 'error', 'message': body['error'] ?? 'Failed to fetch shop bookings'};
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  Future<Map<String, dynamic>> updateBookingStatus({required String appointmentId, required String newStatus}) async {
    try {
      final headers = await _authHeaders();
      final response = await http.patch(
        Uri.parse(BackendConfig.getApiUrl(path: '/bookings/$appointmentId/status')),
        headers: headers,
        body: jsonEncode({'status': newStatus}),
      );
      final body = jsonDecode(response.body);
      if (response.statusCode == 200) {
        return {'status': 'success', 'message': 'Status updated'};
      }
      return {'status': 'error', 'message': body['error'] ?? 'Update failed'};
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }
}
