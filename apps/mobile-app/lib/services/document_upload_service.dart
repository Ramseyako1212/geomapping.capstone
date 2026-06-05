import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/backend_config.dart';
import '../config/upload_limits.dart';
import 'auth_service.dart';

/// Upload images through the API (service role) — never direct Supabase from clients.
class DocumentUploadService {
  final AuthService _auth = AuthService();

  Future<String> _postBase64({
    required String path,
    required List<int> bytes,
    required String contentType,
    required Map<String, dynamic> bodyExtra,
  }) async {
    final token = await _auth.getAuthToken();
    if (token == null || token.isEmpty) {
      throw Exception('Missing auth token. Please sign in again.');
    }

    if (!isPhotoWithinLimit(bytes.length)) {
      throw Exception(photoSizeErrorMessage());
    }

    final response = await http
        .post(
          Uri.parse(BackendConfig.getApiUrl(path: path)),
          headers: BackendConfig.authHeaders(token),
          body: jsonEncode({
            'image_data': base64Encode(bytes),
            'content_type': contentType,
            ...bodyExtra,
          }),
        )
        .timeout(const Duration(seconds: 120));

    Map<String, dynamic> decoded = {};
    try {
      decoded = jsonDecode(response.body) as Map<String, dynamic>;
    } catch (_) {}

    if (response.statusCode == 200) {
      final url = decoded['document_url'] ?? decoded['photo_url'];
      if (url != null) return url.toString();
    }

    throw Exception(
      decoded['error']?.toString() ??
          decoded['message']?.toString() ??
          'Upload failed (${response.statusCode})',
    );
  }

  Future<String> uploadOwnerDocument({
    required List<int> bytes,
    required String contentType,
    required String folder,
    String? shopId,
  }) {
    return _postBase64(
      path: '/owners/upload-document',
      bytes: bytes,
      contentType: contentType,
      bodyExtra: {
        'folder': folder,
        if (shopId != null) 'shop_id': shopId,
      },
    );
  }

  Future<String> uploadProfilePhoto({
    required List<int> bytes,
    required String contentType,
  }) {
    return _postBase64(
      path: '/auth/upload-profile-photo',
      bytes: bytes,
      contentType: contentType,
      bodyExtra: const {},
    );
  }
}

String contentTypeForFileName(String name, {String? mimeType}) {
  if (mimeType != null && mimeType.isNotEmpty) {
    final normalized = mimeType.split(';').first.trim().toLowerCase();
    if (normalized == 'image/jpg') return 'image/jpeg';
    if (normalized.startsWith('image/')) return normalized;
  }
  final lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

/// Validates MIME before profile/gallery upload (backend allows jpeg, png, webp, gif).
String normalizeUploadContentType(String name, {String? mimeType}) {
  final type = contentTypeForFileName(name, mimeType: mimeType);
  const allowed = {'image/jpeg', 'image/png', 'image/webp', 'image/gif'};
  if (allowed.contains(type)) return type;
  throw Exception('Please choose a JPG, PNG, WebP, or GIF photo.');
}
