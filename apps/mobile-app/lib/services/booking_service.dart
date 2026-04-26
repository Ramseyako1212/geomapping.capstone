import 'package:http/http.dart' as http;
import 'dart:convert';
import '../config/backend_config.dart';
import 'auth_service.dart';

/// Service class for all booking/appointment API calls.
/// Used by both customer screens and owner screens.
class BookingService {
  static final BookingService _instance = BookingService._internal();
  factory BookingService() => _instance;
  BookingService._internal();

  final AuthService _auth = AuthService();

  // ── Shared helper ──────────────────────────────────────────────────────

  Future<Map<String, String>> _authHeaders() async {
    final token = await _auth.getAuthToken();
    return {
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }

  // ══════════════════════════════════════════════════════════════════════
  //  CUSTOMER METHODS
  // ══════════════════════════════════════════════════════════════════════

  /// Create a new appointment.
  /// Returns { status: 'success', appointment: {...} } or { status: 'error', message: '...' }
  Future<Map<String, dynamic>> createBooking({
    required String shopId,
    required String serviceId,
    required DateTime scheduledDatetime,
    String? vehicleType,
    String? plateNumber,
    String? notes,
  }) async {
    try {
      final headers = await _authHeaders();
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/bookings')),
        headers: headers,
        body: jsonEncode({
          'shop_id': shopId,
          'service_id': serviceId,
          'scheduled_datetime': scheduledDatetime.toIso8601String(),
          if (vehicleType != null && vehicleType.isNotEmpty) 'vehicle_type': vehicleType,
          if (plateNumber != null && plateNumber.isNotEmpty) 'plate_number': plateNumber,
          if (notes != null && notes.isNotEmpty) 'notes': notes,
        }),
      );

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 201) {
        return {'status': 'success', 'appointment': body['appointment']};
      } else {
        return {
          'status': 'error',
          'message': body['error'] ?? body['message'] ?? 'Failed to create booking',
        };
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  /// Get the current customer's appointments.
  /// [filter] can be 'all', 'active', or 'history'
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
        return {
          'status': 'error',
          'message': body['error'] ?? 'Failed to fetch bookings',
        };
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  /// Cancel a booking (customer only).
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
        return {
          'status': 'error',
          'message': body['error'] ?? 'Failed to cancel booking',
        };
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  //  OWNER METHODS
  // ══════════════════════════════════════════════════════════════════════

  /// Get all bookings for the owner's shop.
  /// [filter] can be 'all', 'pending', 'confirmed', or 'history'
  Future<Map<String, dynamic>> getShopBookings({String filter = 'all'}) async {
    try {
      final headers = await _authHeaders();
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/bookings/shop?status=$filter')),
        headers: headers,
      );

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200) {
        return {
          'status': 'success',
          'appointments': body['appointments'] as List<dynamic>,
          'pending': body['pending'] as List<dynamic>,
          'confirmed': body['confirmed'] as List<dynamic>,
          'history': body['history'] as List<dynamic>,
          'counts': body['counts'] as Map<String, dynamic>,
        };
      } else {
        return {
          'status': 'error',
          'message': body['error'] ?? 'Failed to fetch shop bookings',
        };
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  Future<Map<String, dynamic>> updateBookingStatus({
    required String appointmentId,
    required String newStatus,
  }) async {
    try {
      final headers = await _authHeaders();
      final response = await http.patch(
        Uri.parse(BackendConfig.getApiUrl(path: '/bookings/$appointmentId/status')),
        headers: headers,
        body: jsonEncode({'status': newStatus}),
      );

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200) {
        return {'status': 'success', 'appointment': body['appointment']};
      } else {
        return {
          'status': 'error',
          'message': body['error'] ?? 'Failed to update booking',
        };
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  /// Get public services list for a shop.
  Future<Map<String, dynamic>> getShopServices(String shopId) async {
    try {
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/maps/shops/$shopId/services')),
      );

      final body = jsonDecode(response.body) as Map<String, dynamic>;

      if (response.statusCode == 200) {
        return {
          'status': 'success',
          'services': body['services'] as List<dynamic>,
        };
      } else {
        return {
          'status': 'error',
          'message': body['error'] ?? 'Failed to fetch services',
        };
      }
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }
}

