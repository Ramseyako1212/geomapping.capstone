import 'package:http/http.dart' as http;
import 'dart:convert';
import '../config/backend_config.dart';
import 'auth_service.dart';

/// Service class for the rewards / loyalty points API.
class RewardsService {
  static final RewardsService _instance = RewardsService._internal();
  factory RewardsService() => _instance;
  RewardsService._internal();

  final AuthService _auth = AuthService();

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

  /// Get the customer's reward balance and transaction history.
  /// Returns:
  ///   { status, rewards: { current_balance, total_points_earned, ... },
  ///     transactions: [...], total_services: int }
  Future<Map<String, dynamic>> getMyRewards() async {
    try {
      final headers = await _authHeaders();
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/rewards/my')),
        headers: headers,
      ).timeout(const Duration(seconds: 10));
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode == 200) {
        return {
          'status': 'success',
          'rewards': body['rewards'] as Map<String, dynamic>? ?? {},
          'transactions': body['transactions'] as List<dynamic>? ?? [],
          'total_services': body['total_services'] ?? 0,
        };
      }
      return {'status': 'error', 'message': body['error'] ?? 'Failed to fetch rewards'};
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  /// Redeem points at a specific shop.
  Future<Map<String, dynamic>> redeemPoints({
    required String shopId,
    required int pointsToRedeem,
  }) async {
    try {
      final headers = await _authHeaders();
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/rewards/redeem')),
        headers: headers,
        body: jsonEncode({'shop_id': shopId, 'points_to_redeem': pointsToRedeem}),
      ).timeout(const Duration(seconds: 10));
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode == 200) {
        return {
          'status': 'success',
          'message': body['message'],
          'new_balance': body['new_balance'],
        };
      }
      return {'status': 'error', 'message': body['error'] ?? 'Failed to redeem points'};
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  // ══════════════════════════════════════════════════════════════════════
  //  OWNER METHODS
  // ══════════════════════════════════════════════════════════════════════

  /// Get points activity summary for the owner's shop.
  /// Returns: { status, today: { points_granted, points_redeemed },
  ///            all_time: { total_granted, total_redeemed },
  ///            recent_transactions: [...] }
  Future<Map<String, dynamic>> getShopRewards() async {
    try {
      final headers = await _authHeaders();
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/rewards/shop')),
        headers: headers,
      ).timeout(const Duration(seconds: 10));
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode == 200) {
        return {
          'status': 'success',
          'today': body['today'] as Map<String, dynamic>? ?? {},
          'all_time': body['all_time'] as Map<String, dynamic>? ?? {},
          'recent_transactions': body['recent_transactions'] as List<dynamic>? ?? [],
        };
      }
      return {'status': 'error', 'message': body['error'] ?? 'Failed to fetch shop rewards'};
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }

  /// Get service history (receipts) for the customer.
  Future<Map<String, dynamic>> getServiceHistory() async {
    try {
      final headers = await _authHeaders();
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/customers/history')),
        headers: headers,
      ).timeout(const Duration(seconds: 10));
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      if (response.statusCode == 200) {
        return {
          'status': 'success',
          'history': body['history'] as List<dynamic>? ?? [],
        };
      }
      return {'status': 'error', 'message': body['error'] ?? 'Failed to fetch history'};
    } catch (e) {
      return {'status': 'error', 'message': 'Connection error: $e'};
    }
  }
}
