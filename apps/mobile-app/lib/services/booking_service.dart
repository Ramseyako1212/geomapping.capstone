import 'package:flutter/foundation.dart';
import '../config/backend_config.dart';
import '../utils/api_client.dart';

class BookingService {
  static final BookingService _instance = BookingService._internal();
  factory BookingService() => _instance;
  BookingService._internal();

  Future<Map<String, dynamic>> getShopServices(String shopId) async {
    final url = '/maps/shops/$shopId/services';
    debugPrint('📡 [BookingService] Fetching services from: ${BackendConfig.getApiUrl(path: url)}');
    final response = await ApiClient.get(url);
    debugPrint('📡 [BookingService] Response Status: ${response.statusCode}');
    if (response.isSuccess && response.body != null) {
      return {'status': 'success', 'services': response.body!['services']};
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch services');
  }

  Future<Map<String, dynamic>> createBooking({
    required String shopId,
    required String serviceId,
    required DateTime scheduledDatetime,
    String? vehicleType,
    String? vehicleModel,
    String? vehicleColor,
    String? plateNumber,
    String? notes,
    int pointsToRedeem = 0,
    String? bayId,
  }) async {
    final response = await ApiClient.post(
      '/bookings',
      body: {
        'shop_id': shopId,
        'service_id': serviceId,
        'scheduled_datetime': scheduledDatetime.toUtc().toIso8601String(),
        if (vehicleType != null && vehicleType.isNotEmpty) 'vehicle_type': vehicleType,
        if (vehicleModel != null && vehicleModel.isNotEmpty) 'vehicle_model': vehicleModel,
        if (vehicleColor != null && vehicleColor.isNotEmpty) 'vehicle_color': vehicleColor,
        if (plateNumber != null && plateNumber.isNotEmpty) 'plate_number': plateNumber,
        if (notes != null && notes.isNotEmpty) 'notes': notes,
        if (pointsToRedeem > 0) 'points_to_redeem': pointsToRedeem,
        if (bayId != null && bayId.isNotEmpty) 'bay_id': bayId,
      },
    );
    if (response.statusCode == 201 && response.body != null) {
      return {'status': 'success', 'appointment': response.body!['appointment']};
    }
    return ApiClient.toErrorMap(
      response,
      fallback: response.body?['message']?.toString() ?? 'Failed to create booking',
    );
  }

  Future<Map<String, dynamic>> getMyBookings({String filter = 'all'}) async {
    final response = await ApiClient.get('/bookings/my?status=$filter');
    if (response.isSuccess && response.body != null) {
      final body = response.body!;
      return {
        'status': 'success',
        'appointments': body['appointments'] as List<dynamic>? ?? [],
        'active': body['active'] as List<dynamic>? ?? [],
        'history': body['history'] as List<dynamic>? ?? [],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch bookings');
  }

  Future<Map<String, dynamic>> arriveAtShop(String appointmentId) async {
    final response = await ApiClient.post('/bookings/$appointmentId/arrive');
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'message': response.body!['message'] ?? 'Arrival recorded',
        'appointment': response.body!['appointment'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to record arrival');
  }

  Future<Map<String, dynamic>> cancelBooking(String appointmentId) async {
    final response = await ApiClient.delete('/bookings/$appointmentId');
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'message': response.body!['message'] ?? 'Booking cancelled',
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to cancel booking');
  }

  Future<Map<String, dynamic>> rescheduleBooking({
    required String appointmentId,
    required DateTime scheduledDatetime,
    String? bayId,
  }) async {
    final response = await ApiClient.patch(
      '/bookings/$appointmentId/reschedule',
      body: {
        'scheduled_datetime': scheduledDatetime.toUtc().toIso8601String(),
        if (bayId != null && bayId.isNotEmpty) 'bay_id': bayId,
      },
    );
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'message': response.body!['message'] ?? 'Booking rescheduled',
        'appointment': response.body!['appointment'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to reschedule booking');
  }

  Future<Map<String, dynamic>> getAvailability(
    String shopId,
    DateTime date, {
    String? serviceId,
    String? excludeAppointmentId,
  }) async {
    final dateStr =
        '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
    var path = '/bookings/availability/$shopId?date=$dateStr';
    if (serviceId != null && serviceId.isNotEmpty) {
      path += '&service_id=$serviceId';
    }
    if (excludeAppointmentId != null && excludeAppointmentId.isNotEmpty) {
      path += '&exclude_appointment_id=$excludeAppointmentId';
    }
    final response = await ApiClient.get(path);
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'slots': response.body!['slots'] as List<dynamic>? ?? [],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch availability');
  }

  Future<Map<String, dynamic>> getShopBookings() async {
    final response = await ApiClient.get('/bookings/shop');
    if (response.isSuccess && response.body != null) {
      final body = response.body!;
      return {
        'status': 'success',
        'appointments': body['appointments'],
        'pending': body['pending'],
        'confirmed': body['confirmed'],
        'history': body['history'],
        'counts': body['counts'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch shop bookings');
  }

  Future<Map<String, dynamic>> updateBookingStatus({
    required String appointmentId,
    required String newStatus,
  }) async {
    final response = await ApiClient.patch(
      '/bookings/$appointmentId/status',
      body: {'status': newStatus},
    );
    if (response.isSuccess) {
      return {'status': 'success', 'message': 'Status updated'};
    }
    return ApiClient.toErrorMap(response, fallback: 'Update failed');
  }
}
