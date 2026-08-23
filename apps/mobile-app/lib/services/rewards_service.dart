import '../utils/api_client.dart';

/// Service class for the rewards / loyalty points API.
class RewardsService {
  static final RewardsService _instance = RewardsService._internal();
  factory RewardsService() => _instance;
  RewardsService._internal();

  Future<Map<String, dynamic>> getMyRewards({String? shopId}) async {
    final path = shopId != null && shopId.isNotEmpty
        ? '/rewards/my?shop_id=${Uri.encodeComponent(shopId)}'
        : '/rewards/my';
    final response = await ApiClient.get(
      path,
      timeout: const Duration(seconds: 10),
    );
    if (response.isSuccess && response.body != null) {
      final body = response.body!;
      return {
        'status': 'success',
        'rewards': body['rewards'] as Map<String, dynamic>? ?? {},
        'shop_wallets': body['shop_wallets'] as List<dynamic>? ?? [],
        'shop_wallet': body['shop_wallet'] as Map<String, dynamic>?,
        'shop_rules': body['shop_rules'] as Map<String, dynamic>?,
        'transactions': body['transactions'] as List<dynamic>? ?? [],
        'total_services': body['total_services'] ?? 0,
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch rewards');
  }

  Future<Map<String, dynamic>> redeemPoints({
    required String shopId,
    required int pointsToRedeem,
  }) async {
    final response = await ApiClient.post(
      '/rewards/redeem',
      body: {'shop_id': shopId, 'points_to_redeem': pointsToRedeem},
      timeout: const Duration(seconds: 10),
    );
    if (response.isSuccess && response.body != null) {
      final body = response.body!;
      return {
        'status': 'success',
        'message': body['message'],
        'new_balance': body['new_balance'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to redeem points');
  }

  Future<Map<String, dynamic>> getShopRewards() async {
    final response = await ApiClient.get(
      '/rewards/shop',
      timeout: const Duration(seconds: 10),
    );
    if (response.isSuccess && response.body != null) {
      final body = response.body!;
      return {
        'status': 'success',
        'today': body['today'] as Map<String, dynamic>? ?? {},
        'all_time': body['all_time'] as Map<String, dynamic>? ?? {},
        'recent_transactions': body['recent_transactions'] as List<dynamic>? ?? [],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch shop rewards');
  }

  Future<Map<String, dynamic>> getServiceHistory() async {
    final response = await ApiClient.get(
      '/customers/history',
      timeout: const Duration(seconds: 10),
    );
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'history': response.body!['history'] as List<dynamic>? ?? [],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch history');
  }
}
