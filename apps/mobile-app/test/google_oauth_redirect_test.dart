import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/config/backend_config.dart';
import 'package:mobile_app_flutter/services/google_oauth_url.dart';

void main() {
  group('GoogleOAuthUrl', () {
    test('authorize URL goes to Google accounts, not our intermediate page', () {
      final uri = GoogleOAuthUrl.buildAuthorizeUri(
        clientId: 'test-client.apps.googleusercontent.com',
        redirectUri: 'https://washqueue.online/google-auth-callback.html',
        role: 'customer',
        isRegister: false,
        returnOrigin: 'https://washqueue.online',
      );

      expect(uri.host, 'accounts.google.com');
      expect(uri.path, '/o/oauth2/v2/auth');
      expect(uri.queryParameters['client_id'], 'test-client.apps.googleusercontent.com');
      expect(
        uri.queryParameters['redirect_uri'],
        'https://washqueue.online/google-auth-callback.html',
      );
      expect(uri.queryParameters['prompt'], 'select_account');
      expect(uri.toString().contains('google-sign-in.html'), isFalse);
    });
  });

  group('isSameOriginPwaHost', () {
    test('includes custom domain and Fly/ngrok hosts', () {
      expect(BackendConfig.isSameOriginPwaHost('washqueue.online'), isTrue);
      expect(BackendConfig.isSameOriginPwaHost('www.washqueue.online'), isTrue);
      expect(BackendConfig.isSameOriginPwaHost('washqueue-api.fly.dev'), isTrue);
      expect(
        BackendConfig.isSameOriginPwaHost('matcher-overbook-untwist.ngrok-free.dev'),
        isTrue,
      );
    });

    test('excludes localhost', () {
      expect(BackendConfig.isSameOriginPwaHost('localhost'), isFalse);
      expect(BackendConfig.isSameOriginPwaHost('127.0.0.1'), isFalse);
    });
  });

  group('webGoogleRedirectOrigin', () {
    test('custom-domain PWA uses the same-origin callback', () {
      expect(
        BackendConfig.webGoogleRedirectUri(
          pageOrigin: 'https://washqueue.online',
          apiOrigin: 'https://washqueue-api.fly.dev',
        ),
        'https://washqueue.online/google-auth-callback.html',
      );
    });

    test('Fly.io PWA uses the same-origin callback', () {
      expect(
        BackendConfig.webGoogleRedirectUri(
          pageOrigin: 'https://washqueue-api.fly.dev',
          apiOrigin: 'https://washqueue-api.fly.dev',
        ),
        'https://washqueue-api.fly.dev/google-auth-callback.html',
      );
    });

    test('www custom-domain PWA stays on the same host', () {
      expect(
        BackendConfig.webGoogleRedirectUri(
          pageOrigin: 'https://www.washqueue.online',
          apiOrigin: 'https://washqueue-api.fly.dev',
        ),
        'https://www.washqueue.online/google-auth-callback.html',
      );
    });

    test('local Flutter web still returns to the backend callback', () {
      expect(
        BackendConfig.webGoogleRedirectUri(
          pageOrigin: 'http://localhost:55221',
          apiOrigin: 'http://localhost:3001',
        ),
        'http://localhost:3001/google-auth-callback.html',
      );
    });
  });
}
