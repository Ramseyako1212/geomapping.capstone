import 'dart:async';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:http/http.dart' as http;
import 'dart:convert';
import '../config/backend_config.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../utils/secure_storage.dart';
import 'google_auth_platform.dart';
import 'notification_alert_helper.dart';

class AuthService {
  /// Web OAuth client ID — required on Android for `idToken` (not the Android client ID).
  static const String _googleWebClientId =
      '795576483722-kune07tc23bnps6p61d6rivcq1a8fime.apps.googleusercontent.com';

  static final AuthService _instance = AuthService._internal();
  /// Native/mobile only — web uses [GoogleAuthWeb] redirect (no GIS popups).
  GoogleSignIn? _nativeGoogleSignIn;

  factory AuthService() {
    return _instance;
  }

  static const _guestModeKey = 'is_guest_mode';

  Future<void> _saveSession({
    required String token,
    required Map<String, dynamic> user,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await exitGuestMode();
    await SecureTokenStorage.writeToken(token);
    await prefs.setString('user_role', (user['role'] ?? '').toString());
    await prefs.setString('user_id', (user['user_id'] ?? user['id'] ?? '').toString());
    await prefs.setString('user_email', (user['email'] ?? '').toString());
  }

  Future<String?> getAuthToken() async {
    if (await isGuestMode()) return null;
    return SecureTokenStorage.readToken();
  }

  Future<bool> isGuestMode() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_guestModeKey) ?? false;
  }

  Future<bool> isAuthenticated() async {
    if (await isGuestMode()) return false;
    final token = await SecureTokenStorage.readToken();
    return token != null && token.isNotEmpty;
  }

  Future<void> enterGuestMode() async {
    final prefs = await SharedPreferences.getInstance();
    await SecureTokenStorage.deleteToken();
    await prefs.remove('user_role');
    await prefs.remove('user_id');
    await prefs.remove('user_email');
    await prefs.remove('user_name');
    await prefs.setBool(_guestModeKey, true);
    NotificationAlertHelper.resetSession();
  }

  Future<void> exitGuestMode() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_guestModeKey);
  }

  Future<String?> getUserRole() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('user_role');
  }

  Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await SecureTokenStorage.deleteToken();
    await prefs.remove(_guestModeKey);
    await prefs.remove('user_role');
    await prefs.remove('user_id');
    await prefs.remove('user_email');
    await prefs.remove('user_name');
    NotificationAlertHelper.resetSession();
  }

  /// Result of checking the stored JWT against the server.
  static const sessionValid = 'valid';
  static const sessionExpired = 'expired';
  static const sessionNoToken = 'no_token';
  static const sessionGuest = 'guest';
  static const sessionNetworkError = 'network_error';

  /// Validates token via GET /auth/me. Clears session on 401.
  Future<String> validateSession() async {
    if (await isGuestMode()) return sessionGuest;

    final token = await SecureTokenStorage.readToken();
    if (token == null || token.isEmpty) return sessionNoToken;

    try {
      final response = await http
          .get(
            Uri.parse(BackendConfig.getApiUrl(path: '/auth/me')),
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer $token',
            },
          )
          .timeout(const Duration(seconds: 10));

      if (response.statusCode == 200) {
        try {
          final data = jsonDecode(response.body) as Map<String, dynamic>;
          final user = data['user'] as Map<String, dynamic>?;
          if (user != null) {
            final prefs = await SharedPreferences.getInstance();
            await prefs.setString('user_role', (user['role'] ?? '').toString());
            await prefs.setString(
              'user_id',
              (user['user_id'] ?? '').toString(),
            );
            await prefs.setString('user_email', (user['email'] ?? '').toString());
          }
        } catch (_) {}
        return sessionValid;
      }

      if (response.statusCode == 401) {
        await clearSession();
        return sessionExpired;
      }

      return sessionNetworkError;
    } catch (e) {
      print('validateSession error: $e');
      return sessionNetworkError;
    }
  }

  AuthService._internal() {
    const envClientId = String.fromEnvironment('GOOGLE_SERVER_CLIENT_ID');
    final webClientId =
        envClientId.isNotEmpty ? envClientId : _googleWebClientId;

    // Do not construct GoogleSignIn on web — the plugin opens a popup (blocked in PWAs).
    if (!kIsWeb) {
      _nativeGoogleSignIn = GoogleSignIn(
        serverClientId: webClientId,
        scopes: const ['email', 'profile'],
      );
    }
  }

  /// Save user name to local storage
  Future<void> _saveUserName(String name) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('user_name', name);
      print('Saved user name locally: $name');
    } catch (e) {
      print('Error saving user name: $e');
    }
  }

  /// Get full user profile (from server)
  Future<Map<String, dynamic>> getUserProfile() async {
    final token = await getAuthToken();
    if (token == null) return {};
    
    try {
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/profile')),
        headers: {'Authorization': 'Bearer $token'},
      ).timeout(const Duration(seconds: 10));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final profile = (data['profile'] ?? {}) as Map<String, dynamic>;
        
        // Ensure local storage is updated with latest server data to prevent stale photo/name
        final prefs = await SharedPreferences.getInstance();
        if (profile['full_name'] != null) await prefs.setString('user_name', profile['full_name']);
        final photo = profile['photo_url'] ?? profile['profile_image_url'] ?? profile['profile_picture'];
        if (photo != null && photo.toString().isNotEmpty) {
          profile['photo_url'] = photo.toString();
          await prefs.setString('user_photo', photo.toString());
        }
        final email = (profile['email'] ?? prefs.getString('user_email') ?? '').toString();
        if (email.isNotEmpty) {
          profile['email'] = email;
          await prefs.setString('user_email', email);
        }
        
        return profile;
      }
      return {};
    } catch (e) {
      print('Error getting profile: $e');
      return {};
    }
  }

  /// Update user profile data
  Future<Map<String, dynamic>> updateUserProfile(Map<String, dynamic> data) async {
    final token = await getAuthToken();
    if (token == null) return {'status': 'error', 'message': 'Not authenticated'};
    
    try {
      final response = await http.put(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/profile')),
        headers: BackendConfig.authHeaders(token),
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 30));

      if (response.statusCode == 200) {
        final body = response.body.trim();
        if (body.isEmpty || body.startsWith('<')) {
          return {
            'status': 'error',
            'message':
                'Server returned an invalid response. Check ngrok is running (npm run dev:api).',
          };
        }
        final resData = jsonDecode(body) as Map<String, dynamic>;
        if (data.containsKey('full_name')) {
          await _saveUserName(data['full_name'] as String);
        }
        final profile = resData['profile'] as Map<String, dynamic>?;
        final photo = profile?['photo_url'] ??
            profile?['profile_image_url'] ??
            profile?['profile_picture'];
        if (photo != null && photo.toString().isNotEmpty) {
          final prefs = await SharedPreferences.getInstance();
          await prefs.setString('user_photo', photo.toString());
        }
        return {'status': 'success', 'profile': profile};
      } else {
        try {
          final err = jsonDecode(response.body) as Map<String, dynamic>;
          return {
            'status': 'error',
            'message': err['error']?.toString() ?? 'Update failed (${response.statusCode})',
          };
        } catch (_) {
          return {'status': 'error', 'message': 'Update failed (${response.statusCode})'};
        }
      }
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  /// Get current user's email from local session cache.
  Future<String> getUserEmail() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      return prefs.getString('user_email') ?? '';
    } catch (e) {
      print('Error getting user email: $e');
      return '';
    }
  }

  /// Get current user's display name
  Future<String> getUserName() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final localName = prefs.getString('user_name');
      if (localName != null && localName.isNotEmpty) {
        return localName;
      }

      // Priority 2: Google Sign-In user (native only)
      final googleUser = _nativeGoogleSignIn?.currentUser;
      if (googleUser != null && googleUser.displayName != null) {
        return googleUser.displayName!;
      }

      return 'Guest User';
    } catch (e) {
      print('Error getting user name: $e');
      return 'Guest User';
    }
  }

  /// Get current user's contact number/phone
  Future<String?> getUserPhone() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final phone = prefs.getString('contact_number') ?? prefs.getString('user_phone');
      if (phone != null && phone.isNotEmpty) {
        return phone;
      }
      return null;
    } catch (e) {
      print('Error getting user phone: $e');
      return null;
    }
  }

  /// Check system maintenance status
  Future<Map<String, dynamic>> checkMaintenanceStatus() async {
    try {
      final response = await http.get(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/status')),
      ).timeout(const Duration(seconds: 3));

      if (response.statusCode == 503) {
        final data = jsonDecode(response.body);
        if (data['maintenance'] == true) {
          return {
            'isMaintenance': true,
            'message': data['message'] ?? 'System is under maintenance',
          };
        }
      }
      return {'isMaintenance': false};
    } catch (e) {
      print('Maintenance check failed: $e');
      return {'isMaintenance': false};
    }
  }

  /// Reads API error text from either `message` or `error` fields.
  String _apiErrorMessage(dynamic body) {
    if (body is Map) {
      final map = Map<String, dynamic>.from(body);
      return map['message']?.toString() ??
          map['error']?.toString() ??
          'Request failed';
    }
    return 'Request failed';
  }

  Map<String, dynamic>? _tryParseJsonMap(String body) {
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map) {
        return Map<String, dynamic>.from(decoded);
      }
    } catch (_) {}
    return null;
  }

  String _authCheckMessage(Map<String, dynamic>? payload) {
    final fromApi = payload?['message']?.toString().trim();
    if (fromApi != null && fromApi.isNotEmpty) return fromApi;
    return 'Email sign-up is not enabled on the server database yet. '
        'Ask an admin to run the auth_check migration in Supabase.';
  }

  String _registrationErrorMessage(int statusCode, dynamic body) {
    if (statusCode == 503) {
      if (body is Map) {
        return _authCheckMessage(Map<String, dynamic>.from(body));
      }
      return _authCheckMessage(null);
    }
    if (statusCode == 429 && body is Map) {
      final retryAfter = int.tryParse(body['retryAfter']?.toString() ?? '');
      if (retryAfter != null && retryAfter > 0) {
        final mins = (retryAfter / 60).ceil();
        return 'Too many sign-up attempts. Please wait about $mins minute(s), then try again.';
      }
    }
    return _apiErrorMessage(body);
  }

  String _networkErrorMessage(Object error, String endpoint) {
    final text = error.toString().toLowerCase();
    if (text.contains('failed to fetch') ||
        text.contains('clientexception') ||
        text.contains('socketexception') ||
        text.contains('connection refused') ||
        text.contains('network is unreachable') ||
        text.contains('timed out') ||
        text.contains('timeoutexception')) {
      final api = BackendConfig.apiBaseUrl;
      if (api.contains('localhost') || api.contains('127.0.0.1')) {
        return 'Cannot reach the backend at $api. '
            'Start the server: cd packages/backend && npm run dev';
      }
      return 'Request timed out or cannot reach the server ($api). Check your connection and try again.';
    }
    if (endpoint.contains('forgot-password') || endpoint.contains('reset-password')) {
      return 'Password reset error: $error';
    }
    if (endpoint.contains('register')) {
      return 'Registration error: $error';
    }
    return 'Operation error: $error';
  }

  String _loginNetworkErrorMessage(Object error) {
    final text = error.toString().toLowerCase();
    if (text.contains('failed to fetch') ||
        text.contains('clientexception') ||
        text.contains('socketexception') ||
        text.contains('connection refused') ||
        text.contains('timed out')) {
      final api = BackendConfig.apiBaseUrl;
      if (api.contains('localhost') || api.contains('127.0.0.1')) {
        return 'Cannot reach the backend at $api. '
            'Start the server: cd packages/backend && npm run dev';
      }
      return 'Cannot reach the server ($api). Check your connection or use a local backend.';
    }
    return 'Login error: $error';
  }

  /// Register with email and password
  Future<Map<String, dynamic>> registerWithPassword({
    required String email,
    required String password,
    required String role, // 'customer' or 'owner'
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/register')),
        headers: BackendConfig.jsonApiHeaders,
        body: jsonEncode({
          'email': email,
          'password': password,
          'role': role,
        }),
      ).timeout(const Duration(seconds: 45));

      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final token = data['token']?.toString() ?? '';

        // If email verification is required or no session token is returned yet,
        // registration was successful; navigate to /otp-verification.
        if (data['requiresEmailVerification'] == true || token.isEmpty) {
          return {
            'status': 'success',
            'requiresEmailVerification': true,
            'email': data['email'] ?? email,
            'dev_otp_code': data['dev_otp_code'],
            'message': data['message']?.toString() ?? 'Registration successful. Please verify your email.',
            'user': data['user'],
          };
        }

        await _saveSession(
          token: token,
          user: (data['user'] ?? {}) as Map<String, dynamic>,
        );
        return {
          'status': 'success',
          'user': data['user'],
          'token': token,
          'needsProfileSetup': data['needsProfileSetup'] == true,
          'message': data['message']?.toString() ?? 'Registration successful',
        };
      } else {
        final error = _tryParseJsonMap(response.body) ?? {};
        var message = _registrationErrorMessage(response.statusCode, error);
        if (response.statusCode == 409) {
          message = 'This email is already registered. Please log in instead.';
        }
        return {
          'status': 'error',
          'message': message,
          'statusCode': response.statusCode,
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': _networkErrorMessage(e, '/auth/register'),
        'error': e.toString(),
      };
    }
  }

  /// Login with email and password
  Future<Map<String, dynamic>> loginWithPassword({
    required String email,
    required String password,
    String? role,
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/login')),
        headers: BackendConfig.jsonApiHeaders,
        body: jsonEncode({
          'email': email,
          'password': password,
          if (role != null) 'role': role,
        }),
      ).timeout(const Duration(seconds: 45));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        final token = data['token']?.toString() ?? '';
        if (token.isEmpty) {
          return {
            'status': 'error',
            'message': 'Login succeeded but no session token was returned.',
          };
        }
        await _saveSession(
          token: token,
          user: (data['user'] ?? {}) as Map<String, dynamic>,
        );
        return {
          'status': 'success',
          'user': data['user'],
          'token': token,
          'needsProfileSetup': data['needsProfileSetup'] == true,
          'message': data['message']?.toString() ?? 'Login successful',
        };
      } else {
        final error = _tryParseJsonMap(response.body) ?? {};
        return {
          'status': 'error',
          'message': _apiErrorMessage(error),
          'statusCode': response.statusCode,
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': _loginNetworkErrorMessage(e),
        'error': e.toString(),
      };
    }
  }

  /// Verify 6-digit OTP code for email verification
  Future<Map<String, dynamic>> verifyOtp({
    required String email,
    required String otp,
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/verify-otp')),
        headers: BackendConfig.jsonApiHeaders,
        body: jsonEncode({
          'email': email,
          'otp': otp,
        }),
      ).timeout(const Duration(seconds: 30));

      final data = _tryParseJsonMap(response.body) ?? {};
      if (response.statusCode == 200 && data['success'] == true) {
        final token = data['token']?.toString() ?? '';
        if (token.isNotEmpty) {
          await _saveSession(
            token: token,
            user: (data['user'] ?? {}) as Map<String, dynamic>,
          );
        }
        return {
          'status': 'success',
          'user': data['user'],
          'token': token,
          'needsProfileSetup': data['needsProfileSetup'] == true,
          'message': data['message']?.toString() ?? 'Email verified successfully',
        };
      } else {
        return {
          'status': 'error',
          'message': data['error']?.toString() ?? data['message']?.toString() ?? 'OTP verification failed',
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': _loginNetworkErrorMessage(e),
      };
    }
  }

  /// Resend 6-digit OTP verification code to email
  Future<Map<String, dynamic>> resendOtp({
    required String email,
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/send-otp')),
        headers: BackendConfig.jsonApiHeaders,
        body: jsonEncode({
          'email': email,
        }),
      ).timeout(const Duration(seconds: 30));

      final data = _tryParseJsonMap(response.body) ?? {};
      if (response.statusCode == 200 && data['success'] == true) {
        return {
          'status': 'success',
          'dev_otp_code': data['dev_otp_code'],
          'verification_code': data['verification_code'],
          'message': data['message']?.toString() ?? 'OTP code sent',
        };
      } else {
        return {
          'status': 'error',
          'message': data['error']?.toString() ?? data['message']?.toString() ?? 'Failed to send OTP code',
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': _loginNetworkErrorMessage(e),
      };
    }
  }


  /// Create profile after registration
  Future<Map<String, dynamic>> createProfile({
    required String userId,
    required String fullName,
    required String phone,
    required String token,
    required String role,
    String? address,
  }) async {
    try {
      final apiUrl = BackendConfig.getApiUrl(path: '/auth/profile');
      print('createProfile -> PUT $apiUrl');
      print('createProfile payload: full_name=$fullName, phone=$phone, address=$address, role=$role, user_id=$userId');
      final response = await http.put(
        // Use unified profile endpoint to avoid role-specific table mismatch issues
        Uri.parse(apiUrl),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({
          'user_id': userId, // backend mostly uses token but some endpoints might need this
          'full_name': fullName,
          'phone': phone,
          'contact_number': phone,
          if (address != null && address.trim().isNotEmpty) 'address': address.trim(),
        }),
      ).timeout(const Duration(seconds: 15));
      print('createProfile response status: ${response.statusCode}');
      print('createProfile response body: ${response.body}');

      if (response.statusCode == 201 || response.statusCode == 200) {
        await _saveUserName(fullName);
        if (address != null && address.trim().isNotEmpty) {
          try {
            final prefs = await SharedPreferences.getInstance();
            await prefs.setString('user_address', address.trim());
          } catch (_) {}
        }
        return {
          'status': 'success',
          'message': 'Profile created successfully',
        };
      } else {
        Map<String, dynamic> error = {};
        try {
          error = jsonDecode(response.body) as Map<String, dynamic>;
        } catch (_) {
          error = {
            'message': 'Server returned non-JSON response (${response.statusCode})',
            'raw': response.body,
          };
        }
        return {
          'status': 'error',
          'message': error['error'] ?? error['message'] ?? 'Profile creation failed',
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Profile setup error: $e',
      };
    }
  }

  /// Update phone number for current user profile
  Future<Map<String, dynamic>> updatePhoneNumber({
    required String phone,
    required String token,
  }) async {
    try {
      final response = await http.put(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/profile')),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({
          'phone': phone,
          'contact_number': phone,
        }),
      );

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        return {
          'status': 'success',
          'message': data['message'] ?? 'Phone number updated successfully',
          'profile': data['profile'],
        };
      } else {
        Map<String, dynamic> error = {};
        try {
          error = jsonDecode(response.body) as Map<String, dynamic>;
        } catch (_) {
          error = {
            'message': 'Server returned non-JSON response (${response.statusCode})',
            'raw': response.body,
          };
        }
        return {
          'status': 'error',
          'message': error['error'] ?? error['message'] ?? 'Phone update failed',
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Phone update error: $e',
      };
    }
  }

  /// Create customer profile after registration
  @Deprecated('Use createProfile instead')
  Future<Map<String, dynamic>> createCustomerProfile({
    required String userId,
    required String fullName,
    required String phone,
    required String token,
  }) async {
    return createProfile(
      userId: userId,
      fullName: fullName,
      phone: phone,
      token: token,
      role: 'customer',
    );
  }

  String get _webGoogleClientId {
    const envClientId = String.fromEnvironment('GOOGLE_SERVER_CLIENT_ID');
    return envClientId.isNotEmpty ? envClientId : _googleWebClientId;
  }

  /// After PWA redirect from Google, finish login if credentials are in sessionStorage.
  Future<Map<String, dynamic>?> resumePendingGoogleSignIn() async {
    if (!kIsWeb) return null;

    final pending = await GoogleAuthWeb.consumePending();
    if (pending == null) return null;

    if (pending.error != null && pending.error!.isNotEmpty) {
      return {
        'status': 'error',
        'message': _messageForGoogleOAuthError(pending.error!),
      };
    }

    try {
      String? idToken = pending.idToken;
      if ((idToken == null || idToken.isEmpty) &&
          pending.authCode != null &&
          pending.authCode!.isNotEmpty) {
        idToken = await _exchangeGoogleAuthCode(
          pending.authCode!,
          pending.redirectUri ??
              BackendConfig.webGoogleRedirectUri(
                pageOrigin: Uri.base.origin,
                apiOrigin: BackendConfig.apiOrigin,
              ),
        );
      }

      if (idToken == null || idToken.isEmpty) {
        return {
          'status': 'error',
          'message': 'Google sign-in did not complete. Please try again.',
        };
      }

      return await _finishGoogleLogin(
        tokenToVerify: idToken,
        role: pending.role,
      );
    } on TimeoutException {
      return {
        'status': 'error',
        'message': 'Could not reach the server. Check that the backend is running.',
      };
    } catch (e) {
      print('resumePendingGoogleSignIn error: $e');
      return {
        'status': 'error',
        'message': e.toString().replaceFirst('Exception: ', ''),
      };
    }
  }

  Future<String> _exchangeGoogleAuthCode(String code, String redirectUri) async {
    final apiUrl = BackendConfig.getApiUrl(path: '/auth/google-oauth-exchange');
    final response = await http
        .post(
          Uri.parse(apiUrl),
          headers: BackendConfig.jsonApiHeaders,
          body: jsonEncode({
            'code': code,
            'redirect_uri': redirectUri,
          }),
        )
        .timeout(const Duration(seconds: 30));

    if (response.statusCode != 200) {
      Map<String, dynamic> error = {};
      try {
        error = jsonDecode(response.body) as Map<String, dynamic>;
      } catch (_) {}
      throw Exception(
        error['error'] ??
            error['message'] ??
            'Google authorization failed (HTTP ${response.statusCode})',
      );
    }

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    final idToken = data['id_token']?.toString();
    if (idToken == null || idToken.isEmpty) {
      throw Exception('Server did not return a Google ID token');
    }
    return idToken;
  }

  String _messageForGoogleOAuthError(String code) {
    switch (code) {
      case 'access_denied':
        return 'Google sign-in was cancelled.';
      case 'popup_blocked':
      case 'popup_failed_to_open':
        return 'Google sign-in popup was blocked. Allow popups for washqueue.online and try again.';
      case 'popup_failed':
      case 'gis_unavailable':
        return 'Could not open Google sign-in. Hard-refresh (Ctrl+Shift+R) and try again.';
      case 'timeout':
        return 'Google sign-in timed out. Please try again.';
      case 'redirect_uri_mismatch':
        final origin = kIsWeb ? Uri.base.origin : BackendConfig.apiOrigin;
        return 'Google OAuth redirect mismatch. In Google Cloud Console → your Web client → Authorized redirect URIs, add exactly:\n$origin/google-auth-callback.html\n(Also add $origin under Authorized JavaScript origins, without the path.)';
      case 'no_credentials':
        return 'Google sign-in did not return credentials. Please try again.';
      case 'storage_blocked':
        return 'Browser blocked sign-in storage. Turn off private browsing or allow cookies for this site, then try again.';
      default:
        return 'Google sign-in failed ($code). Please try again.';
    }
  }

  String _googleSignInFailureMessage(Object error) {
    final text = error.toString();
    final isPopupIssue = text.contains('popup_closed') ||
        text.contains('popup_failed') ||
        text.contains('popup_blocked');
    if (isPopupIssue) {
      return 'Google sign-in was blocked or closed. Allow popups for this site and try again.';
    }
    if (text.contains('SocketException') || text.contains('Connection refused')) {
      return 'Cannot connect to backend server. Check that the server is running.';
    }
    if (text.contains('sign_in_canceled') || text.contains('CANCELED')) {
      return 'Google sign-in was cancelled.';
    }
    return 'Google sign-in error. Please try again.';
  }

  Future<Map<String, dynamic>> _finishGoogleLogin({
    required String tokenToVerify,
    required String role,
    String? displayName,
  }) async {
    final apiUrl = BackendConfig.getApiUrl(path: '/auth/google-login');
    print('Calling API: $apiUrl');

    final response = await http
        .post(
          Uri.parse(apiUrl),
          headers: BackendConfig.jsonApiHeaders,
          body: jsonEncode({
            'id_token': tokenToVerify,
            'role': role,
          }),
        )
        .timeout(const Duration(seconds: 30));

    print('Backend Response Status: ${response.statusCode}');

    if (response.statusCode == 200 || response.statusCode == 201) {
      final Map<String, dynamic> data;
      try {
        data = jsonDecode(response.body) as Map<String, dynamic>;
      } catch (_) {
        return {
          'status': 'error',
          'message':
              'Server returned an invalid response. Is the backend running and reachable?',
        };
      }

      await _saveSession(
        token: data['token'] ?? '',
        user: (data['user'] ?? {}) as Map<String, dynamic>,
      );

      final name = data['user']?['full_name'] ?? displayName;
      if (name != null) {
        await _saveUserName(name.toString());
      }

      return {
        'status': 'success',
        'user': data['user'],
        'token': data['token'],
        'isNewUser': data['isNewUser'] == true,
        'nextStep': data['nextStep'],
        'message': 'Google Sign-In successful',
      };
    }

    if (response.statusCode == 502 || response.statusCode == 503) {
      return {
        'status': 'error',
        'message':
            'Cannot reach the backend server (${response.statusCode}). Start the backend and check your API URL.',
      };
    }
    if (response.body.trimLeft().startsWith('<')) {
      return {
        'status': 'error',
        'message':
            'Backend returned a web page instead of JSON. Check API URL / ngrok configuration.',
      };
    }
    Map<String, dynamic> error = {};
    try {
      error = jsonDecode(response.body) as Map<String, dynamic>;
    } catch (_) {
      return {
        'status': 'error',
        'message':
            'Google Sign-In failed (HTTP ${response.statusCode}). Check that the backend is running.',
      };
    }
    return {
      'status': 'error',
      'message': error['error'] ?? error['message'] ?? 'Google Sign-In failed',
      'error': error,
    };
  }

  /// Sign in with Google (native: popup/SDK; web/PWA: GIS popup on same page).
  Future<Map<String, dynamic>> signInWithGoogle({
    required String role, // 'customer' or 'owner'
    bool isRegister = false,
  }) async {
    try {
      print('=== Starting Google Sign-In ===');

      // Web/PWA: Google account picker popup — stays on login/register (no extra page).
      if (kIsWeb) {
        final pending = await GoogleAuthWeb.signInWithPopup(
          role: role,
          clientId: _webGoogleClientId,
          isRegister: isRegister,
        );

        if (pending.error == 'redirecting') {
          return {'status': 'redirecting'};
        }
        if (pending.error != null && pending.error!.isNotEmpty) {
          return {
            'status': 'error',
            'message': _messageForGoogleOAuthError(pending.error!),
          };
        }

        String? idToken = pending.idToken;
        if ((idToken == null || idToken.isEmpty) &&
            pending.authCode != null &&
            pending.authCode!.isNotEmpty) {
          idToken = await _exchangeGoogleAuthCode(
            pending.authCode!,
            pending.redirectUri ?? 'postmessage',
          );
        }

        if (idToken == null || idToken.isEmpty) {
          return {
            'status': 'error',
            'message': 'Google sign-in did not complete. Please try again.',
          };
        }

        return await _finishGoogleLogin(
          tokenToVerify: idToken,
          role: role,
        );
      }

      final native = _nativeGoogleSignIn;
      if (native == null) {
        return {
          'status': 'error',
          'message': 'Google Sign-In is not available on this platform.',
        };
      }

      final GoogleSignInAccount? googleUser;
      try {
        googleUser = await native.signIn().timeout(
          const Duration(seconds: 60),
          onTimeout: () => throw TimeoutException('Google account selection timed out'),
        );
      } catch (e) {
        if (e is TimeoutException) rethrow;
        print('Google signIn() error: $e');
        return {
          'status': 'error',
          'message': _googleSignInFailureMessage(e),
        };
      }

      if (googleUser == null) {
        return {
          'status': 'error',
          'message': 'Google Sign-In cancelled',
        };
      }

      final GoogleSignInAuthentication googleAuth;
      try {
        googleAuth = await googleUser.authentication.timeout(
          const Duration(seconds: 30),
          onTimeout: () => throw TimeoutException('Getting auth tokens timed out'),
        );
      } catch (e) {
        if (e is TimeoutException) rethrow;
        return {
          'status': 'error',
          'message': 'Failed to get Google authentication tokens. Please try again.',
        };
      }

      final tokenToVerify = googleAuth.idToken ?? googleAuth.accessToken;
      if (tokenToVerify == null) {
        return {
          'status': 'error',
          'message': 'Failed to get identification token from Google',
        };
      }

      return await _finishGoogleLogin(
        tokenToVerify: tokenToVerify,
        role: role,
        displayName: googleUser.displayName,
      );
    } on TimeoutException catch (e) {
      print('Google Sign-In Timeout: $e');
      return {
        'status': 'error',
        'message':
            'Could not reach the server. Make sure the backend is running and your device can reach it.',
      };
    } catch (e) {
      print('Google Sign-In Exception: $e');
      final errorStr = e.toString();
      return {
        'status': 'error',
        'message': _googleSignInFailureMessage(e),
        'error': errorStr,
      };
    }
  }

  /// Sign out
  Future<void> signOut() async {
    try {
      await _nativeGoogleSignIn?.signOut();
    } catch (e) {
      print('Google Sign-out error: $e');
    }
    await clearSession();
  }

  /// Get current user
  GoogleSignInAccount? getCurrentUser() {
    return _nativeGoogleSignIn?.currentUser;
  }

  Future<Map<String, dynamic>> updateLocation(double lat, double lng) async {
    final token = await getAuthToken();
    if (token == null) return {'status': 'error', 'message': 'No token'};

    try {
      final response = await http.patch(
        Uri.parse(BackendConfig.getApiUrl(path: '/profile/location')),
        headers: {
          ...BackendConfig.jsonApiHeaders,
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({'latitude': lat, 'longitude': lng}),
      );
      return {'status': response.statusCode == 200 ? 'success' : 'error'};
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  /// Removes saved coordinates when GPS is off or the customer leaves the queue.
  Future<void> clearCustomerLocation() async {
    final token = await getAuthToken();
    if (token == null) return;

    try {
      await http.patch(
        Uri.parse(BackendConfig.getApiUrl(path: '/profile/location')),
        headers: {
          ...BackendConfig.jsonApiHeaders,
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({'latitude': null, 'longitude': null}),
      );
    } catch (e) {
      print('[Auth] clearCustomerLocation failed: $e');
    }
  }

  /// Request password reset email (POST /auth/forgot-password)
  Future<Map<String, dynamic>> requestPasswordReset({required String email}) async {
    try {
      final payload = <String, dynamic>{
        'email': email.trim().toLowerCase(),
        'app': 'mobile',
      };
      final redirectBase = BackendConfig.passwordResetRedirectBase();
      if (redirectBase != null) {
        payload['redirect_base'] = redirectBase;
      }
      final response = await http
          .post(
            Uri.parse(BackendConfig.getApiUrl(path: '/auth/forgot-password')),
            headers: BackendConfig.jsonApiHeaders,
            body: jsonEncode(payload),
          )
          .timeout(const Duration(seconds: 35));

      final data = _tryParseJsonMap(response.body) ?? {};
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return {
          'status': 'success',
          'message': data['message']?.toString() ??
              'If account exists, password reset email sent',
          'dev_reset_link': (data['dev_reset_link'] ?? data['reset_link'])?.toString(),
          'warning': data['warning']?.toString(),
        };
      }
      return {
        'status': 'error',
        'message': _apiErrorMessage(data),
      };
    } catch (e) {
      return {
        'status': 'error',
        'message': _networkErrorMessage(e, '/auth/forgot-password'),
      };
    }
  }

  /// Validate reset token (GET /auth/reset-password/:token)
  Future<Map<String, dynamic>> validateResetToken(String token) async {
    try {
      final response = await http
          .get(
            Uri.parse(
              BackendConfig.getApiUrl(
                path: '/auth/reset-password/${Uri.encodeComponent(token)}',
              ),
            ),
            headers: BackendConfig.jsonApiHeaders,
          )
          .timeout(const Duration(seconds: 15));
      final data = _tryParseJsonMap(response.body) ?? {};
      return {
        'status': 'success',
        'valid': data['valid'] == true,
        'error': data['error']?.toString(),
      };
    } catch (e) {
      return {
        'status': 'error',
        'valid': false,
        'message': _networkErrorMessage(e, '/auth/reset-password'),
      };
    }
  }

  /// Complete password reset (POST /auth/reset-password)
  Future<Map<String, dynamic>> resetPassword({
    required String token,
    required String newPassword,
    required String confirmPassword,
  }) async {
    try {
      final response = await http
          .post(
            Uri.parse(BackendConfig.getApiUrl(path: '/auth/reset-password')),
            headers: BackendConfig.jsonApiHeaders,
            body: jsonEncode({
              'token': token,
              'newPassword': newPassword,
              'confirmPassword': confirmPassword,
            }),
          )
          .timeout(const Duration(seconds: 20));

      final data = _tryParseJsonMap(response.body) ?? {};
      if (response.statusCode >= 200 && response.statusCode < 300) {
        return {
          'status': 'success',
          'message': data['message']?.toString() ?? 'Password reset successfully',
        };
      }
      return {
        'status': 'error',
        'message': _apiErrorMessage(data),
      };
    } catch (e) {
      return {
        'status': 'error',
        'message': _networkErrorMessage(e, '/auth/reset-password'),
      };
    }
  }
}


