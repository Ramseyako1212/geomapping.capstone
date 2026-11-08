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

  static Future<({Map<String, String> headers, bool hadAuth})> _requestHeaders() async {
    final token = await _auth.getAuthToken();
    final hadAuth = token != null && token.isNotEmpty;
    return (
      headers: {
        ...BackendConfig.jsonApiHeaders,
        if (hadAuth) 'Authorization': 'Bearer $token',
      },
      hadAuth: hadAuth,
    );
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
    String? detailMsg;
    final details = response.body?['details'];
    if (details is List && details.isNotEmpty) {
      final items = <String>[];
      for (final d in details) {
        if (d is Map) {
          final m = d['message']?.toString();
          final f = d['field']?.toString();
          if (m != null && m.isNotEmpty) {
            items.add(f != null && f.isNotEmpty ? '$f: $m' : m);
          }
        } else if (d != null) {
          items.add(d.toString());
        }
      }
      if (items.isNotEmpty) {
        detailMsg = items.join(', ');
      }
    }

    return {
      'status': 'error',
      'message': detailMsg ??
          response.errorMessage ??
          response.body?['message']?.toString() ??
          response.body?['error']?.toString() ??
          fallback,
    };
  }

  static Future<ApiResponse> get(
    String path, {
    Duration timeout = const Duration(seconds: 15),
  }) async {
    try {
      final req = await _requestHeaders();
      final response = await http
          .get(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: req.headers,
          )
          .timeout(timeout);
      return _parse(response, hadAuth: req.hadAuth);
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
      final req = await _requestHeaders();
      final response = await http
          .post(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: req.headers,
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(timeout);
      return _parse(response, hadAuth: req.hadAuth);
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
      final req = await _requestHeaders();
      final response = await http
          .patch(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: req.headers,
            body: body != null ? jsonEncode(body) : null,
          )
          .timeout(timeout);
      return _parse(response, hadAuth: req.hadAuth);
    } catch (e) {
      return ApiResponse(statusCode: 0, errorMessage: 'Connection error: $e');
    }
  }

  static Future<ApiResponse> delete(
    String path, {
    Duration timeout = const Duration(seconds: 15),
  }) async {
    try {
      final req = await _requestHeaders();
      final response = await http
          .delete(
            Uri.parse(BackendConfig.getApiUrl(path: path)),
            headers: req.headers,
          )
          .timeout(timeout);
      return _parse(response, hadAuth: req.hadAuth);
    } catch (e) {
      return ApiResponse(statusCode: 0, errorMessage: 'Connection error: $e');
    }
  }

  static Future<ApiResponse> _parse(
    http.Response response, {
    required bool hadAuth,
  }) async {
    Map<String, dynamic>? body;
    try {
      final decoded = jsonDecode(response.body);
      if (decoded is Map<String, dynamic>) body = decoded;
    } catch (_) {}

    if (response.statusCode == 401) {
      // Avoid wiping storage when the call was already unauthenticated (guest / preload).
      if (hadAuth) await _auth.clearSession();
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
