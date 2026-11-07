import 'dart:convert';
import 'package:http/http.dart' as http;
import 'auth_service.dart';
import '../config/backend_config.dart';

class FeedbackService {
  final AuthService _authService = AuthService();

  Future<Map<String, dynamic>> submitFeedback({
    required String serviceRecordId,
    required String shopId,
    String? emojiRating,
    int? overallRating,
    String? reviewText,
    Map<String, int>? categoryRatings,
    Map<String, int>? specificRatings,
    List<String>? positiveTags,
    List<String>? issueTags,
    String? vehiclePlate,
    String? vehicleId,
    String? appointmentId,
  }) async {
    try {
      final token = await _authService.getAuthToken();
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/feedbacks')),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({
          'service_record_id': serviceRecordId,
          'shop_id': shopId,
          if (emojiRating != null && emojiRating.isNotEmpty) 'emoji_rating': emojiRating,
          if (overallRating != null && overallRating > 0) 'overall_rating': overallRating,
          if (reviewText != null && reviewText.isNotEmpty) 'review_text': reviewText,
          if (categoryRatings != null && categoryRatings.isNotEmpty) 'category_ratings': categoryRatings,
          if (specificRatings != null && specificRatings.isNotEmpty) 'specific_ratings': specificRatings,
          if (positiveTags != null && positiveTags.isNotEmpty) 'positive_tags': positiveTags,
          if (issueTags != null && issueTags.isNotEmpty) 'issue_tags': issueTags,
          if (vehiclePlate != null && vehiclePlate.isNotEmpty) 'vehicle_plate': vehiclePlate,
          if (vehicleId != null && vehicleId.isNotEmpty) 'vehicle_id': vehicleId,
          if (appointmentId != null && appointmentId.isNotEmpty) 'appointment_id': appointmentId,
        }),
      );

      final body = jsonDecode(response.body);
      if (response.statusCode == 201) {
        // Backend wraps result in { status, data: { ...feedback, analysis } }
        // Return inner data directly so callers get analysis at result['data']['analysis']
        return {'status': 'success', 'data': body['data'] ?? body};
      } else {
        return {'status': 'error', 'message': body['error'] ?? 'Submission failed'};
      }
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  Future<Map<String, dynamic>> reanalyzeShopFeedback() async {
    try {
      final token = await _authService.getAuthToken();
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/feedbacks/reanalyze')),
        headers: {
          'Authorization': 'Bearer $token',
        },
      );

      final data = jsonDecode(response.body);
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return {'status': 'success', 'data': data};
      }
      return {'status': 'error', 'message': data['error'] ?? 'Reanalyze failed'};
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  Future<Map<String, dynamic>> getShopInsights() async {
    try {
      final token = await _authService.getAuthToken();
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/feedbacks/insights')),
        headers: {
          'Authorization': 'Bearer $token',
        },
      );

      final data = jsonDecode(response.body);
      if (response.statusCode == 200) {
        return {'status': 'success', 'data': data};
      } else {
        return {'status': 'error', 'message': data['error'] ?? 'Failed to load insights'};
      }
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }
}
