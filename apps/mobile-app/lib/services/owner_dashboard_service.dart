import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/backend_config.dart';
import 'auth_service.dart';

/// Service for Owner Dashboard API calls:
/// Queue management, Staff management, Shop profile & Settings
class OwnerDashboardService {
  final AuthService _authService = AuthService();

  Future<Map<String, String>> _headers() async {
    final token = await _authService.getAuthToken();
    return {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer $token',
    };
  }

  Map<String, dynamic> _safeDecode(String body) {
    try {
      return jsonDecode(body) as Map<String, dynamic>;
    } catch (_) {
      return {'raw': body};
    }
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Map<String, dynamic>? body,
  }) async {
    try {
      final headers = await _headers();
      final uri = Uri.parse(BackendConfig.getApiUrl(path: path));
      http.Response response;

      switch (method) {
        case 'GET':
          response = await http.get(uri, headers: headers);
          break;
        case 'POST':
          response = await http.post(uri, headers: headers, body: body != null ? jsonEncode(body) : null);
          break;
        case 'PUT':
          response = await http.put(uri, headers: headers, body: body != null ? jsonEncode(body) : null);
          break;
        case 'PATCH':
          response = await http.patch(uri, headers: headers, body: body != null ? jsonEncode(body) : null);
          break;
        case 'DELETE':
          response = await http.delete(uri, headers: headers);
          break;
        default:
          return {'status': 'error', 'message': 'Unknown method'};
      }

      final data = _safeDecode(response.body);
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return {'status': 'success', 'data': data};
      }
      // Pass through 409 conflict data so the UI can show a warning dialog
      if (response.statusCode == 409) {
        return {
          'status': 'conflict',
          'message': data['conflict_warning'] ?? data['error'] ?? 'Conflict detected',
          'code': 409,
          'data': data, // full payload: conflict_warning, conflicting_appointments, etc.
        };
      }
      return {
        'status': 'error',
        'message': data['error'] ?? data['message'] ?? 'Request failed',
        'code': response.statusCode,
      };
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  QUEUE
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getQueue({String? status}) =>
      _request('GET', '/owner/queue${status != null ? '?status=$status' : ''}');

  Future<Map<String, dynamic>> getQueueStats() =>
      _request('GET', '/owner/queue/stats');

  Future<Map<String, dynamic>> addWalkin(Map<String, dynamic> walkin) =>
      _request('POST', '/owner/queue/walkin', body: walkin);

  /// Force add a walk-in even when the backend returned a conflict warning.
  Future<Map<String, dynamic>> addWalkinForce(Map<String, dynamic> walkin) =>
      _request('POST', '/owner/queue/walkin', body: {...walkin, 'force': true});

  Future<Map<String, dynamic>> checkInAppointment(String appointmentId) =>
      _request('POST', '/owner/queue/checkin', body: {'appointment_id': appointmentId});


  /// Update a queue entry's status.
  ///
  /// `pointsToRedeem` is kept on the signature for backwards compatibility,
  /// but the backend now ignores it: the redemption amount is locked by the
  /// customer on the booking form (`appointments.points_to_redeem`) and read
  /// from there at the `served` transition. New callers should not pass it.
  Future<Map<String, dynamic>> updateQueueStatus(
    String queueId,
    String status, {
    String? employeeId,
    @Deprecated('Customer-locked at booking; backend ignores this field.')
    int? pointsToRedeem,
    List<String>? assignedStaffIds,
  }) =>
      _request('PATCH', '/owner/queue/$queueId/status', body: {
        'queue_status': status,
        if (employeeId != null) 'employee_id': employeeId,
        if (assignedStaffIds != null) 'assigned_staff_ids': assignedStaffIds,
      });

  /// Update on-site staff (max 5) while queue entry is `called` (On Site).
  Future<Map<String, dynamic>> updateAssignedStaff(String queueId, List<String> employeeIds) =>
      _request('PATCH', '/owner/queue/$queueId/assigned-staff', body: {
        'assigned_staff_ids': employeeIds,
      });

  Future<Map<String, dynamic>> reorderQueue(String queueId, int newPosition) =>
      _request('PATCH', '/owner/queue/$queueId/reorder', body: {
        'new_position': newPosition,
      });

  Future<Map<String, dynamic>> removeFromQueue(String queueId) =>
      _request('DELETE', '/owner/queue/$queueId');

  Future<Map<String, dynamic>> getCustomerLocationData(String queueId) =>
      _request('GET', '/owner/queue/$queueId/location-data');

  // ═══════════════════════════════════════════════════════════
  //  STAFF
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getStaff({bool activeOnly = false}) =>
      _request('GET', '/owner/staff${activeOnly ? '?active_only=true' : ''}');

  Future<Map<String, dynamic>> getEmployee(String employeeId) =>
      _request('GET', '/owner/staff/$employeeId');

  Future<Map<String, dynamic>> addEmployee(Map<String, dynamic> employee) =>
      _request('POST', '/owner/staff', body: employee);

  Future<Map<String, dynamic>> updateEmployee(String employeeId, Map<String, dynamic> updates) =>
      _request('PUT', '/owner/staff/$employeeId', body: updates);

  Future<Map<String, dynamic>> updateStaffStatus(String employeeId, String status) =>

      _request('PATCH', '/owner/staff/' + employeeId + '/status', body: {'status': status});



  Future<Map<String, dynamic>> deactivateEmployee(String employeeId) =>
      _request('PATCH', '/owner/staff/$employeeId/deactivate');

  Future<Map<String, dynamic>> activateEmployee(String employeeId) =>
      _request('PATCH', '/owner/staff/$employeeId/activate');

  Future<Map<String, dynamic>> deleteEmployee(String employeeId) =>
      _request('DELETE', '/owner/staff/$employeeId');

  // ═══════════════════════════════════════════════════════════
  //  SHOP PROFILE
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getShopProfile() =>
      _request('GET', '/owner/shop');

  Future<Map<String, dynamic>> updateShopProfile(Map<String, dynamic> updates) =>
      _request('PUT', '/owner/shop', body: updates);

  // ═══════════════════════════════════════════════════════════
  //  OPERATING HOURS
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getOperatingHours() =>
      _request('GET', '/owner/shop/hours');

  Future<Map<String, dynamic>> setOperatingHours(List<Map<String, dynamic>> hours) =>
      _request('PUT', '/owner/shop/hours', body: {'hours': hours});

  // ═══════════════════════════════════════════════════════════
  //  SERVICES
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getServices() =>
      _request('GET', '/owner/shop/services');

  Future<Map<String, dynamic>> addService(Map<String, dynamic> service) =>
      _request('POST', '/owner/shop/services', body: service);

  Future<Map<String, dynamic>> updateService(String serviceId, Map<String, dynamic> updates) =>
      _request('PUT', '/owner/shop/services/$serviceId', body: updates);

  Future<Map<String, dynamic>> deleteService(String serviceId) =>
      _request('DELETE', '/owner/shop/services/$serviceId');

  // ═══════════════════════════════════════════════════════════
  //  SETTINGS
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getSettings() =>
      _request('GET', '/owner/shop/settings');

  Future<Map<String, dynamic>> updateSettings(Map<String, dynamic> settings) =>
      _request('PUT', '/owner/shop/settings', body: settings);

  Future<Map<String, dynamic>> getBayStatus() =>
      _request('GET', '/owner/shop/bays/status');

  Future<Map<String, dynamic>> getBayAvailability({
    required String startIso,
    int? durationMinutes,
    String? serviceId,
  }) {
    final params = <String, String>{
      'start': startIso,
      if (durationMinutes != null) 'duration_minutes': '$durationMinutes',
      if (serviceId != null) 'service_id': serviceId,
    };
    final query = params.entries.map((e) => '${e.key}=${Uri.encodeComponent(e.value)}').join('&');
    return _request('GET', '/owner/shop/bays/availability?$query');
  }

  // ═══════════════════════════════════════════════════════════
  //  ANNOUNCEMENTS
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getAnnouncements() =>
      _request('GET', '/owner/shop/announcements');

  Future<Map<String, dynamic>> createAnnouncement(Map<String, dynamic> announcement) =>
      _request('POST', '/owner/shop/announcements', body: announcement);

  Future<Map<String, dynamic>> updateAnnouncement(String id, Map<String, dynamic> updates) =>
      _request('PUT', '/owner/shop/announcements/$id', body: updates);

  Future<Map<String, dynamic>> deleteAnnouncement(String id) =>
      _request('DELETE', '/owner/shop/announcements/$id');

  // ═══════════════════════════════════════════════════════════
  //  DASHBOARD STATISTICS
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getDashboardStats() =>
      _request('GET', '/owner/shop/dashboard-stats');

  // ═══════════════════════════════════════════════════════════
  //  REWARDS
  // ═══════════════════════════════════════════════════════════

  Future<Map<String, dynamic>> getCustomerRewards(String customerId) =>
      _request('GET', '/rewards/customer/$customerId');

  Future<Map<String, dynamic>> getLoyaltyCustomers() =>
      _request('GET', '/rewards/customers');
}

