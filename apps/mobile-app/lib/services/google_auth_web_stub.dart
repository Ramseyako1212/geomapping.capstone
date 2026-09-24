/// Non-web stub — Google web popup/redirect is web-only.
class GoogleAuthWeb {
  static String redirectUri() => '';

  static void startRedirectSignIn({
    required String role,
    required String clientId,
    bool isRegister = false,
    String? redirectUri,
  }) {
    throw UnsupportedError('Google web sign-in is only available on web');
  }

  static Future<GoogleAuthPending> signInWithPopup({
    required String role,
    required String clientId,
    bool isRegister = false,
  }) {
    throw UnsupportedError('Google web sign-in is only available on web');
  }

  static Future<GoogleAuthPending?> consumePending() async => null;
}

class GoogleAuthPending {
  final String? idToken;
  final String? authCode;
  final String? redirectUri;
  final String role;
  final bool isRegister;
  final String? error;

  const GoogleAuthPending({
    this.idToken,
    this.authCode,
    this.redirectUri,
    required this.role,
    this.isRegister = false,
    this.error,
  });

  bool get hasCredentials =>
      (idToken != null && idToken!.isNotEmpty) ||
      (authCode != null && authCode!.isNotEmpty);
}
