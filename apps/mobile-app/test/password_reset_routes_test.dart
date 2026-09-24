import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/config/backend_config.dart';
import 'package:mobile_app_flutter/utils/app_routes.dart';

void main() {
  test('hash and query reset links map to named routes', () {
    expect(appRouteNameFromSettings('/reset-password?token=abc.def'), '/reset-password');
    expect(appRouteNameFromSettings('/forgot-password'), '/forgot-password');
    expect(webInitialRouteFromFragment('/reset-password?token=abc'), '/reset-password');
    expect(webInitialRouteFromFragment('/login'), '/login');
    expect(webInitialRouteFromFragment('/forgot-password'), '/forgot-password');
    expect(webInitialRouteFromFragment('unknown'), '/');
  });

  test('native and localhost do not send a reset redirect_base', () {
    expect(
      BackendConfig.passwordResetRedirectBase(isWeb: false, pageOrigin: 'http://localhost'),
      isNull,
    );
    expect(
      BackendConfig.passwordResetRedirectBase(
        isWeb: true,
        pageOrigin: 'http://localhost:1234',
      ),
      isNull,
    );
    expect(
      BackendConfig.passwordResetRedirectBase(
        isWeb: true,
        pageOrigin: 'https://matcher-overbook-untwist.ngrok-free.dev',
      ),
      isNull,
    );
    expect(
      BackendConfig.passwordResetRedirectBase(
        isWeb: true,
        pageOrigin: 'https://washqueue.online',
      ),
      'https://washqueue.online',
    );
  });
}
