import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/backend_config.dart';
import 'auth_service.dart';

class OwnerRegistrationService {
  final AuthService _authService = AuthService();

  Future<Map<String, dynamic>> getRegistrationStatus() async {
    try {
      final token = await _authService.getAuthToken();
      if (token == null || token.isEmpty) {
        return {
          'status': 'error',
          'message': 'Missing auth token',
        };
      }

      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/owners/shop-registration')),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        return {
          'status': 'success',
          'data': data,
        };
      }

      final errorBody = _safeDecode(response.body);
      return {
        'status': 'error',
        'message': errorBody['error'] ?? errorBody['message'] ?? 'Failed to fetch registration status',
        'code': response.statusCode,
        'error': errorBody,
      };
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Registration status error: $e',
      };
    }
  }

  Future<Map<String, dynamic>> submitShopRegistration({
    required String shopName,
    required String shopAddress,
    required String contactNumber,
    required double latitude,
    required double longitude,
    required String businessPermitUrl,
    required String personalIdType,
    required String personalIdFrontUrl,
    required String personalIdBackUrl,
    String? shopPhotoUrl,
  }) async {
    try {
      final token = await _authService.getAuthToken();
      if (token == null || token.isEmpty) {
        return {
          'status': 'error',
          'message': 'Missing auth token',
        };
      }

      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/owners/shop-registration')),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({
          'shop_name': shopName.trim(),
          'shop_address': shopAddress.trim(),
          'contact_number': contactNumber.trim(),
          'latitude': latitude,
          'longitude': longitude,
          'business_permit_url': businessPermitUrl.trim(),
          'personal_id_type': personalIdType.trim(),
          'personal_id_front_url': personalIdFrontUrl.trim(),
          'personal_id_back_url': personalIdBackUrl.trim(),
          if (shopPhotoUrl != null) 'shop_photo_url': shopPhotoUrl.trim(),
        }),
      );

      final body = _safeDecode(response.body);
      if (response.statusCode == 200 || response.statusCode == 201) {
        return {
          'status': 'success',
          'data': body,
        };
      }

      return {
        'status': 'error',
        'message': body['error'] ?? body['message'] ?? 'Shop registration failed',
        'code': response.statusCode,
        'error': body,
      };
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Shop registration error: $e',
      };
    }
  }

  Map<String, dynamic> _safeDecode(String body) {
    try {
      return jsonDecode(body) as Map<String, dynamic>;
    } catch (_) {
      return {'raw': body};
    }
  }
}

