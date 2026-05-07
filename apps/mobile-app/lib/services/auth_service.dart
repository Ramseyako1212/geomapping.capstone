import 'dart:async';
import 'package:http/http.dart' as http;
import 'dart:convert';
import '../config/backend_config.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AuthService {
  static final AuthService _instance = AuthService._internal();
  late GoogleSignIn _googleSignIn;

  factory AuthService() {
    return _instance;
  }

  Future<void> _saveSession({
    required String token,
    required Map<String, dynamic> user,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('auth_token', token);
    await prefs.setString('user_role', (user['role'] ?? '').toString());
    await prefs.setString('user_id', (user['user_id'] ?? user['id'] ?? '').toString());
    await prefs.setString('user_email', (user['email'] ?? '').toString());
  }

  Future<String?> getAuthToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('auth_token');
  }

  Future<String?> getUserRole() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('user_role');
  }

  Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('auth_token');
    await prefs.remove('user_role');
    await prefs.remove('user_id');
    await prefs.remove('user_email');
    await prefs.remove('user_name');
  }

  AuthService._internal() {
    _googleSignIn = GoogleSignIn(
      // IMPORTANT: Use the WEB client ID here, NOT the Android client ID
      serverClientId: '795576483722-kune07tc23bnps6p61d6rivcq1a8fime.apps.googleusercontent.com', 
      scopes: [
        'email',
        'profile',
      ],
    );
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
        if (profile['photo_url'] != null) await prefs.setString('user_photo', profile['photo_url']);
        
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
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode(data),
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 200) {
        final resData = jsonDecode(response.body);
        if (data.containsKey('full_name')) {
          await _saveUserName(data['full_name']);
        }
        return {'status': 'success', 'profile': resData['profile']};
      } else {
        return {'status': 'error', 'message': 'Update failed (${response.statusCode})'};
      }
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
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

      // Priority 2: Google Sign-In user
      final googleUser = _googleSignIn.currentUser;
      if (googleUser != null && googleUser.displayName != null) {
        return googleUser.displayName!;
      }

      return 'Guest User';
    } catch (e) {
      print('Error getting user name: $e');
      return 'Guest User';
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

  /// Register with email and password
  Future<Map<String, dynamic>> registerWithPassword({
    required String email,
    required String password,
    required String role, // 'customer' or 'owner'
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/register')),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'email': email,
          'password': password,
          'role': role,
        }),
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 201 || response.statusCode == 200) {
        final data = jsonDecode(response.body);
        await _saveSession(
          token: data['token'] ?? '',
          user: (data['user'] ?? {}) as Map<String, dynamic>,
        );
        return {
          'status': 'success',
          'user': data['user'],
          'token': data['token'],
          'message': 'Registration successful',
        };
      } else {
        final error = jsonDecode(response.body);
        return {
          'status': 'error',
          'message': error['message'] ?? 'Registration failed',
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Registration error: $e',
        'error': e.toString(),
      };
    }
  }

  /// Login with email and password
  Future<Map<String, dynamic>> loginWithPassword({
    required String email,
    required String password,
  }) async {
    try {
      final response = await http.post(
        Uri.parse(BackendConfig.getApiUrl(path: '/auth/login')),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'email': email,
          'password': password,
        }),
      ).timeout(const Duration(seconds: 15));

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        await _saveSession(
          token: data['token'] ?? '',
          user: (data['user'] ?? {}) as Map<String, dynamic>,
        );
        return {
          'status': 'success',
          'user': data['user'],
          'token': data['token'],
          'message': 'Login successful',
        };
      } else {
        final error = jsonDecode(response.body);
        return {
          'status': 'error',
          'message': error['message'] ?? 'Login failed',
          'error': error,
        };
      }
    } catch (e) {
      return {
        'status': 'error',
        'message': 'Login error: $e',
        'error': e.toString(),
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
  }) async {
    try {
      final apiUrl = BackendConfig.getApiUrl(path: '/auth/profile');
      print('createProfile -> PUT $apiUrl');
      print('createProfile payload: full_name=$fullName, phone=$phone, role=$role, user_id=$userId');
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
        }),
      ).timeout(const Duration(seconds: 15));
      print('createProfile response status: ${response.statusCode}');
      print('createProfile response body: ${response.body}');

      if (response.statusCode == 201 || response.statusCode == 200) {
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

  /// Sign in with Google
  Future<Map<String, dynamic>> signInWithGoogle({
    required String role, // 'customer' or 'owner'
    bool isRegister = false,
  }) async {
    try {
      print('=== Starting Google Sign-In ===');

      // Step 1: Google Sign-In (user picks account)
      final GoogleSignInAccount? googleUser;
      try {
        googleUser = await _googleSignIn.signIn().timeout(
          const Duration(seconds: 60),
          onTimeout: () => throw TimeoutException('Google account selection timed out'),
        );
      } catch (e) {
        if (e is TimeoutException) rethrow;
        print('Google signIn() error: $e');
        return {
          'status': 'error',
          'message': 'Google Sign-In failed. Please try again.',
        };
      }

      if (googleUser == null) {
        return {
          'status': 'error',
          'message': 'Google Sign-In cancelled',
        };
      }

      print('=== Google Sign-In Success ===');
      print('User Email: ${googleUser.email}');

      // Step 2: Get authentication tokens
      final GoogleSignInAuthentication googleAuth;
      try {
        googleAuth = await googleUser.authentication.timeout(
          const Duration(seconds: 30),
          onTimeout: () => throw TimeoutException('Getting auth tokens timed out'),
        );
      } catch (e) {
        if (e is TimeoutException) rethrow;
        print('authentication error: $e');
        return {
          'status': 'error',
          'message': 'Failed to get Google authentication tokens. Please try again.',
        };
      }

      print('Auth AccessToken: ${googleAuth.accessToken != null ? "present" : "null"}');
      print('Auth IdToken: ${googleAuth.idToken != null ? "present" : "null"}');

      // Use whichever token is available, prioritize idToken
      final tokenToVerify = googleAuth.idToken ?? googleAuth.accessToken;

      if (tokenToVerify == null) {
        return {
          'status': 'error',
          'message': 'Failed to get identification token from Google',
        };
      }

      print('Using token type: ${googleAuth.idToken != null ? "idToken" : "accessToken"}');

      // Step 3: Send token to backend for verification
      final apiUrl = BackendConfig.getApiUrl(path: '/auth/google-login');
      print('Calling API: $apiUrl');
      
      final response = await http.post(
        Uri.parse(apiUrl),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({
          'id_token': tokenToVerify,
          'role': role,
        }),
      ).timeout(const Duration(seconds: 30));

      print('Backend Response Status: ${response.statusCode}');
      print('Backend Response: ${response.body}');

      if (response.statusCode == 200 || response.statusCode == 201) {
        final data = jsonDecode(response.body);
        final isNewUser = data['isNewUser'] == true;

        // (Removed strict Login vs Register flows for smoother UX)

        await _saveSession(
          token: data['token'] ?? '',
          user: (data['user'] ?? {}) as Map<String, dynamic>,
        );

        // Save name if provided by backend or Google
        final name = data['user']['full_name'] ?? googleUser.displayName;
        if (name != null) {
          await _saveUserName(name);
        }

        return {
          'status': 'success',
          'user': data['user'],
          'token': data['token'],
          'isNewUser': data['isNewUser'] == true,
          'nextStep': data['nextStep'],
          'message': 'Google Sign-In successful',
        };
      } else {
        final error = jsonDecode(response.body);
        return {
          'status': 'error',
          'message': error['error'] ?? error['message'] ?? 'Google Sign-In failed',
          'error': error,
        };
      }
    } on TimeoutException catch (e) {
      print('Google Sign-In Timeout: $e');
      return {
        'status': 'error',
        'message': 'Could not reach the server. Make sure your phone is on the same WiFi as your computer and the backend is running.',
      };
    } catch (e) {
      print('Google Sign-In Exception: $e');
      final errorStr = e.toString();
      String userMessage;
      if (errorStr.contains('SocketException') || errorStr.contains('Connection refused')) {
        userMessage = 'Cannot connect to backend server. Check that the server is running.';
      } else if (errorStr.contains('network_error') || errorStr.contains('NetworkError')) {
        userMessage = 'Network error. Please check your internet connection.';
      } else if (errorStr.contains('sign_in_canceled') || errorStr.contains('CANCELED')) {
        userMessage = 'Google Sign-In was cancelled.';
      } else {
        userMessage = 'Google Sign-In error. Please try again.';
      }
      return {
        'status': 'error',
        'message': userMessage,
        'error': errorStr,
      };
    }
  }

  /// Sign out
  Future<void> signOut() async {
    try {
      await _googleSignIn.signOut();
    } catch (e) {
      print('Google Sign-out error: $e');
    }
    await clearSession();
  }

  /// Get current user
  GoogleSignInAccount? getCurrentUser() {
    return _googleSignIn.currentUser;
  }

  Future<Map<String, dynamic>> updateLocation(double lat, double lng) async {
    final token = await getAuthToken();
    if (token == null) return {'status': 'error', 'message': 'No token'};
    
    try {
      final response = await http.patch(
        Uri.parse(BackendConfig.getApiUrl(path: '/profile/location')),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer $token',
        },
        body: jsonEncode({'latitude': lat, 'longitude': lng}),
      );
      return {'status': response.statusCode == 200 ? 'success' : 'error'};
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }
}


