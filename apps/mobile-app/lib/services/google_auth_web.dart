import 'dart:async';
import 'dart:html' as html;
import 'dart:js' as js;
import 'dart:js_util' as js_util;

import '../config/backend_config.dart';
import 'google_auth_web_stub.dart' show GoogleAuthPending;

/// PWA Google sign-in via GIS popup on the login page (JS bridge).
/// Falls back to full-page Google OAuth if the popup path fails.
class GoogleAuthWeb {
  static const _roleKey = 'google_oauth_role';
  static const _registerKey = 'google_oauth_is_register';
  static const _pendingKey = 'google_oauth_pending';
  static const _idTokenKey = 'google_id_token';
  static const _codeKey = 'google_oauth_code';
  static const _redirectUriKey = 'google_oauth_redirect_uri';
  static const _errorKey = 'google_oauth_error';
  static const _nonceKey = 'google_oauth_nonce';

  static String redirectUri() {
    final host = html.window.location.hostname;
    final pageOrigin = host == 'www.washqueue.online'
        ? 'https://washqueue.online'
        : html.window.location.origin;
    return BackendConfig.webGoogleRedirectUri(
      pageOrigin: pageOrigin,
      apiOrigin: BackendConfig.apiOrigin,
    );
  }

  static Future<void> _ensureBridgeLoaded() async {
    if (js.context.hasProperty('WashQueueGoogleAuth')) return;

    final existing = html.document.querySelector('script[data-wq-bridge="1"]');
    if (existing != null) {
      await Future<void>.delayed(const Duration(milliseconds: 50));
      if (js.context.hasProperty('WashQueueGoogleAuth')) return;
    }

    final completer = Completer<void>();
    final script = html.ScriptElement()
      ..src = '/google-auth-bridge.js'
      ..async = true
      ..setAttribute('data-wq-bridge', '1');
    script.onLoad.listen((_) {
      if (!completer.isCompleted) completer.complete();
    });
    script.onError.listen((_) {
      if (!completer.isCompleted) {
        completer.completeError(
          StateError('Could not load Google auth bridge'),
        );
      }
    });
    html.document.head!.append(script);
    await completer.future.timeout(const Duration(seconds: 15));
  }

  /// Opens Google's account picker; stays on login/register when possible.
  static Future<GoogleAuthPending> signInWithPopup({
    required String role,
    required String clientId,
    bool isRegister = false,
  }) async {
    try {
      await _ensureBridgeLoaded();
    } catch (_) {
      _startFullPageGoogleRedirect(
        role: role,
        clientId: clientId,
        isRegister: isRegister,
      );
      return GoogleAuthPending(
        role: role,
        isRegister: isRegister,
        error: 'redirecting',
      );
    }

    final completer = Completer<GoogleAuthPending>();

    void finish(GoogleAuthPending pending) {
      if (!completer.isCompleted) completer.complete(pending);
    }

    try {
      final bridge = js.context['WashQueueGoogleAuth'];
      if (bridge == null) {
        throw StateError('WashQueueGoogleAuth missing');
      }

      js_util.callMethod(bridge, 'signIn', [
        clientId,
        js.allowInterop((token) {
          final value = token?.toString() ?? '';
          if (value.isEmpty) {
            finish(
              GoogleAuthPending(
                role: role,
                isRegister: isRegister,
                error: 'no_credentials',
              ),
            );
            return;
          }
          finish(
            GoogleAuthPending(
              idToken: value,
              role: role,
              isRegister: isRegister,
            ),
          );
        }),
        js.allowInterop((code) {
          final err = code?.toString() ?? 'popup_failed';
          // Popup blocked / GIS down → full-page Google (no WashQueue intermediate page).
          if (err == 'popup_blocked' ||
              err == 'popup_failed_to_open' ||
              err == 'gis_unavailable' ||
              err == 'popup_failed') {
            _startFullPageGoogleRedirect(
              role: role,
              clientId: clientId,
              isRegister: isRegister,
            );
            finish(
              GoogleAuthPending(
                role: role,
                isRegister: isRegister,
                error: 'redirecting',
              ),
            );
            return;
          }
          finish(
            GoogleAuthPending(role: role, isRegister: isRegister, error: err),
          );
        }),
      ]);
    } catch (_) {
      _startFullPageGoogleRedirect(
        role: role,
        clientId: clientId,
        isRegister: isRegister,
      );
      finish(
        GoogleAuthPending(
          role: role,
          isRegister: isRegister,
          error: 'redirecting',
        ),
      );
    }

    return completer.future.timeout(
      const Duration(seconds: 120),
      onTimeout: () => GoogleAuthPending(
        role: role,
        isRegister: isRegister,
        error: 'timeout',
      ),
    );
  }

  /// Full-page GIS helper (uses Authorized JavaScript origins — no redirect URI).
  static void _startFullPageGoogleRedirect({
    required String role,
    required String clientId,
    bool isRegister = false,
  }) {
    final storage = html.window.sessionStorage;
    storage[_roleKey] = role;
    storage[_registerKey] = isRegister ? '1' : '0';
    storage.remove(_pendingKey);
    storage.remove(_idTokenKey);
    storage.remove(_codeKey);
    storage.remove(_errorKey);
    storage.remove(_nonceKey);
    storage.remove(_redirectUriKey);

    final host = html.window.location.hostname;
    final origin = host == 'www.washqueue.online'
        ? 'https://washqueue.online'
        : html.window.location.origin;
    final uri = Uri.parse('$origin/google-sign-in.html').replace(
      queryParameters: {
        'role': role,
        'client_id': clientId,
        if (isRegister) 'register': '1',
        'auto': '1',
      },
    );
    html.window.location.assign(uri.toString());
  }

  static void startRedirectSignIn({
    required String role,
    required String clientId,
    bool isRegister = false,
    String? redirectUri,
  }) {
    _startFullPageGoogleRedirect(
      role: role,
      clientId: clientId,
      isRegister: isRegister,
    );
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
}
