import 'dart:convert';
import 'dart:html' as html;
import 'dart:math';

import 'google_auth_web_stub.dart';

/// PWA-safe Google OAuth via full-page redirect (no popup).
/// Uses OpenID `id_token` (same credential the Android app sends to `/auth/google-login`).
class GoogleAuthWeb {
  static const _roleKey = 'google_oauth_role';
  static const _registerKey = 'google_oauth_is_register';
  static const _pendingKey = 'google_oauth_pending';
  static const _idTokenKey = 'google_id_token';
  static const _codeKey = 'google_oauth_code';
  static const _redirectUriKey = 'google_oauth_redirect_uri';
  static const _errorKey = 'google_oauth_error';
  static const _nonceKey = 'google_oauth_nonce';

  static String _redirectOverride = '';

  static String redirectUri() {
    if (_redirectOverride.isNotEmpty) return _redirectOverride;
    return '${html.window.location.origin}/google-auth-callback.html';
  }

  /// Navigates away from the app to Google; returns when user lands back on `/`.
  static void startRedirectSignIn({
    required String role,
    required String clientId,
    bool isRegister = false,
    String? redirectUri,
  }) {
    final storage = html.window.sessionStorage;
    storage[_roleKey] = role;
    storage[_registerKey] = isRegister ? '1' : '0';
    storage.remove(_pendingKey);
    storage.remove(_idTokenKey);
    storage.remove(_codeKey);
    storage.remove(_redirectUriKey);
    storage.remove(_errorKey);

    final nonce = _randomNonce();
    storage[_nonceKey] = nonce;

    final redirect = (redirectUri != null && redirectUri.isNotEmpty)
        ? redirectUri
        : GoogleAuthWeb.redirectUri();
    _redirectOverride = redirect;

    final returnOrigin = html.window.location.origin;
    final state = base64Url.encode(
      utf8.encode(
        jsonEncode({
          'role': role,
          'n': nonce,
          'return_origin': returnOrigin,
          'r': isRegister ? 1 : 0,
        }),
      ),
    );

    // Implicit OpenID token — same id_token the mobile app posts to the API.
    // Does not need GOOGLE_CLIENT_SECRET on the server.
    final uri = Uri.https('accounts.google.com', '/o/oauth2/v2/auth', {
      'client_id': clientId,
      'redirect_uri': redirect,
      'response_type': 'id_token',
      'response_mode': 'fragment',
      'scope': 'openid email profile',
      'nonce': nonce,
      'prompt': 'select_account',
      'state': state,
    });

    // Full-page navigation — never window.open (popups are blocked in PWAs).
    html.window.location.assign(uri.toString());
  }

  static Future<GoogleAuthPending?> consumePending() async {
    final storage = html.window.sessionStorage;
    if (storage[_pendingKey] != '1') return null;

    final role = storage[_roleKey] ?? 'customer';
    final isRegister = storage[_registerKey] == '1';
    final error = storage[_errorKey];
    final idToken = storage[_idTokenKey];
    final code = storage[_codeKey];
    final redirectUriStored = storage[_redirectUriKey] ?? redirectUri();

    storage.remove(_pendingKey);
    storage.remove(_roleKey);
    storage.remove(_registerKey);
    storage.remove(_idTokenKey);
    storage.remove(_codeKey);
    storage.remove(_redirectUriKey);
    storage.remove(_errorKey);
    storage.remove(_nonceKey);

    if (error != null && error.isNotEmpty) {
      return GoogleAuthPending(role: role, isRegister: isRegister, error: error);
    }

    if ((idToken != null && idToken.isNotEmpty) ||
        (code != null && code.isNotEmpty)) {
      return GoogleAuthPending(
        idToken: idToken,
        authCode: code,
        redirectUri: redirectUriStored,
        role: role,
        isRegister: isRegister,
      );
    }

    return null;
  }

  static String _randomNonce() {
    final rand = Random.secure();
    final bytes = List<int>.generate(16, (_) => rand.nextInt(256));
    return base64Url.encode(bytes);
  }
}
