import 'dart:convert';

/// Pure helpers for PWA Google OAuth redirect (no dart:html).
class GoogleOAuthUrl {
  static String encodeState(Map<String, Object?> payload) {
    final json = jsonEncode(payload);
    return base64Url.encode(utf8.encode(json)).replaceAll('=', '');
  }

  static Uri buildAuthorizeUri({
    required String clientId,
    required String redirectUri,
    required String role,
    required bool isRegister,
    required String returnOrigin,
  }) {
    final state = encodeState({
      'role': role,
      'r': isRegister ? 1 : 0,
      'return_origin': returnOrigin,
      'redirect_uri': redirectUri,
    });
    return Uri.https('accounts.google.com', '/o/oauth2/v2/auth', {
      'client_id': clientId,
      'redirect_uri': redirectUri,
      'response_type': 'code',
      'scope': 'openid email profile',
      'state': state,
      'prompt': 'select_account',
      'access_type': 'online',
    });
  }
}
