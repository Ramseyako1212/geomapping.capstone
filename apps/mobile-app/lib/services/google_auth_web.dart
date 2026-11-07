import 'dart:async';
import 'dart:js_interop';
import 'package:web/web.dart' as web;

import '../config/backend_config.dart';
import 'google_auth_web_stub.dart' show GoogleAuthPending;

@JS('WashQueueGoogleAuth')
external _WashQueueGoogleAuthBridge? get _washQueueGoogleAuthBridge;

extension type _WashQueueGoogleAuthBridge(JSObject _) implements JSObject {
  external void signIn(
    String clientId,
    JSFunction onSuccess,
    JSFunction onError,
  );
}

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
    final host = web.window.location.hostname;
    final pageOrigin = host == 'www.washqueue.online'
        ? 'https://washqueue.online'
        : web.window.location.origin;
    return BackendConfig.webGoogleRedirectUri(
      pageOrigin: pageOrigin,
      apiOrigin: BackendConfig.apiOrigin,
    );
  }

  static Future<void> _ensureBridgeLoaded() async {
    if (_washQueueGoogleAuthBridge != null) return;

    final existing = web.document.querySelector('script[data-wq-bridge="1"]');
    if (existing != null) {
      await Future<void>.delayed(const Duration(milliseconds: 50));
      if (_washQueueGoogleAuthBridge != null) return;
    }

    final completer = Completer<void>();
    final script = web.document.createElement('script') as web.HTMLScriptElement
      ..src = '/google-auth-bridge.js'
      ..async = true
      ..setAttribute('data-wq-bridge', '1');
    script.onload = ((web.Event _) {
      if (!completer.isCompleted) completer.complete();
    }).toJS;
    script.onerror = ((web.Event _) {
      if (!completer.isCompleted) {
        completer.completeError(
          StateError('Could not load Google auth bridge'),
        );
      }
    }).toJS;
    web.document.head?.append(script);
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
      final bridge = _washQueueGoogleAuthBridge;
      if (bridge == null) {
        throw StateError('WashQueueGoogleAuth missing');
      }

      bridge.signIn(
        clientId,
        ((JSAny? token) {
          final value = token != null ? (token as JSString).toDart : '';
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
        }).toJS,
        ((JSAny? code) {
          final err = code != null ? (code as JSString).toDart : 'popup_failed';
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
        }).toJS,
      );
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
    final storage = web.window.sessionStorage;
    storage.setItem(_roleKey, role);
    storage.setItem(_registerKey, isRegister ? '1' : '0');
    storage.removeItem(_pendingKey);
    storage.removeItem(_idTokenKey);
    storage.removeItem(_codeKey);
    storage.removeItem(_errorKey);
    storage.removeItem(_nonceKey);
    storage.removeItem(_redirectUriKey);

    final host = web.window.location.hostname;
    final origin = host == 'www.washqueue.online'
        ? 'https://washqueue.online'
        : web.window.location.origin;
    final uri = Uri.parse('$origin/google-sign-in.html').replace(
      queryParameters: {
        'role': role,
        'client_id': clientId,
        if (isRegister) 'register': '1',
        'auto': '1',
      },
    );
    web.window.location.assign(uri.toString());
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
    final storage = web.window.sessionStorage;
    if (storage.getItem(_pendingKey) != '1') return null;

    final role = storage.getItem(_roleKey) ?? 'customer';
    final isRegister = storage.getItem(_registerKey) == '1';
    final error = storage.getItem(_errorKey);
    final idToken = storage.getItem(_idTokenKey);
    final code = storage.getItem(_codeKey);
    final redirectUriStored = storage.getItem(_redirectUriKey) ?? redirectUri();

    storage.removeItem(_pendingKey);
    storage.removeItem(_roleKey);
    storage.removeItem(_registerKey);
    storage.removeItem(_idTokenKey);
    storage.removeItem(_codeKey);
    storage.removeItem(_redirectUriKey);
    storage.removeItem(_errorKey);
    storage.removeItem(_nonceKey);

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
