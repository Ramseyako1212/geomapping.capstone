import 'package:http/http.dart' as http;
import '../services/auth_service.dart';

/// Extension on http.Client to automatically add Auth headers
class AuthenticatedClient extends http.BaseClient {
  final http.Client _inner = http.Client();
  final AuthService _auth = AuthService();

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final token = await _auth.getAuthToken();
    
    if (token != null) {
      request.headers['Authorization'] = 'Bearer $token';
    }
    
    request.headers['Content-Type'] = 'application/json';
    
    final response = await _inner.send(request);
    
    // Global 401 handling
    if (response.statusCode == 401) {
      // In a real app, you'd trigger a token refresh here
      // or redirect to login. For now, we clear the stale session.
      await _auth.clearSession();
    }
    
    return response;
  }
}
