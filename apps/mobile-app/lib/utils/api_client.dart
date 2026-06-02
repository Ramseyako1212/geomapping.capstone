import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/backend_config.dart';
import '../services/auth_service.dart';

/// HTTP response wrapper with centralized 401 → clear session.
class ApiResponse {
  final int statusCode;
  final Map<String, dynamic>? body;
  final bool sessionExpired;
  final String? errorMessage;

  const ApiResponse({
    required this.statusCode,
    this.body,
    this.sessionExpired = false,
    this.errorMessage,
  });

  bool get isSuccess => statusCode >= 200 && statusCode < 300;
}

/// Authenticated API calls for customer services.
class ApiClient {
  static final AuthService _auth = AuthService();

  static Future<Map<String, String>> _headers() async {
    final token = await _auth.getAuthToken();
    return {
      'Content-Type': 'application/json',
      if (token != null && token.isNotEmpty) 'Authorization': 'Bearer $token',
    };
  }

  static Map<String, dynamic> toErrorMap(
    ApiResponse response, {
    String fallback = 'Request failed',
  }) {
    if (response.sessionExpired) {
      return {
        'status': 'error',
        'code': 'session_expired',
        'message': 'Your session expired. Please sign in again.',
      };
    }
    return {
      'status': 'error',
      'message': response.errorMessage ??
          response.body?['error']?.toString() ??
          response.body?['message']?.toString() ??
          fallback,
    };
  }

  static Future<ApiResponse> get(
    String path, {
    Duration timeout = const Duration(seconds: 15),
  }) async {
    try {
      final response = await http
          .get(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: await _headers(),
          )
          .timeout(timeout);
      return _parse(response);
    } catch (e) {
      return ApiResponse(statusCode: 0, errorMessage: 'Connection error: $e');
    }
  }

  static Future<ApiResponse> post(
    String path, {
    Object? body,
    Duration timeout = const Duration(seconds: 15),
  }) async {
    try {
      final response = await http
          .post(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: await _headers(),
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(timeout);
      return _parse(response);
    } catch (e) {
      return ApiResponse(statusCode: 0, errorMessage: 'Connection error: $e');
    }
  }

  static Future<ApiResponse> patch(
    String path, {
    Object? body,
    Duration timeout = const Duration(seconds: 15),
  }) async {
    try {
      final response = await http
          .patch(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: await _headers(),
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(timeout);
      return _parse(response);
    } catch (e) {
      return ApiResponse(statusCode: 0, errorMessage: 'Connection error: $e');
    }
  }

  static Future<ApiResponse> delete(
    String path, {
    Duration timeout = const Duration(seconds: 15),
  }) async {
    try {
      final response = await http
          .delete(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: await _headers(),
          )
          .timeout(timeout);
      return _parse(response);
    } catch (e) {
      return ApiResponse(statusCode: 0, errorMessage: 'Connection error: $e');
    }
  }

  static Future<ApiResponse> _parse(http.Response response) async {
    Map<String, dynamic>? body;
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) body = decoded;
    } catch (_) {}

    if (response.statusCode == 401) {
      await _auth.clearSession();
      return ApiResponse(
        statusCode: 401,
        body: body,
        sessionExpired: true,
        errorMessage: body?['error']?.toString() ?? 'Invalid or expired token',
      );
    }

    return ApiResponse(
      statusCode: response.statusCode,
      body: body,
      errorMessage: body?['error']?.toString() ?? body?['message']?.toString(),
    );
  }
}

/// Whether a service result map indicates the user must sign in again.
bool isSessionExpiredResult(Map<String, dynamic> result) {
  return result['code'] == 'session_expired';
}
