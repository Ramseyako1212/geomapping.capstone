import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart' show FileOptions;
import '../config/backend_config.dart';
import '../config/upload_limits.dart';
import 'auth_service.dart';
import 'supabase_service.dart';

class ShopGalleryService {
  final AuthService _auth = AuthService();

  Future<List<String>> fetchPhotoUrls(String shopId) async {
    final response = await http.get(
      Uri.parse(BackendConfig.getApiUrl(path: '/maps/shops/$shopId/photos')),
      headers: {'Content-Type': 'application/json'},
    );
    if (response.statusCode != 200) return [];

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    final photos = data['photos'] as List? ?? [];
    return photos
        .map((p) => (p as Map<String, dynamic>)['photo_url']?.toString() ?? '')
        .where((url) => url.isNotEmpty)
        .toList();
  }

  Future<String?> uploadAndAddPhoto(String shopId, Uint8List bytes, String fileName) async {
    final token = await _auth.getAuthToken();
    if (token == null) {
      throw Exception('Please sign in as the shop owner to add photos');
    }

    if (!isPhotoWithinLimit(bytes.length)) {
      throw Exception(photoSizeErrorMessage());
    }

    final sb = SupabaseService.clientOrNull;
    if (sb == null) {
      throw Exception(
        'Photo upload requires Supabase. Rebuild with SUPABASE_URL and SUPABASE_ANON_KEY.',
      );
    }

    final storagePath =
        'shop_gallery/$shopId/${DateTime.now().millisecondsSinceEpoch}_$fileName';

    await sb.storage.from('documents').uploadBinary(
          storagePath,
          bytes,
          fileOptions: const FileOptions(cacheControl: '3600', upsert: false),
        );

    final publicUrl = sb.storage.from('documents').getPublicUrl(storagePath);

    final response = await http.post(
      Uri.parse(BackendConfig.getApiUrl(path: '/owner/shop/gallery-photos')),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
      body: jsonEncode({'photo_url': publicUrl}),
    );

    final body = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode == 201) {
      return publicUrl;
    }
    throw Exception(body['error']?.toString() ?? 'Failed to save photo');
  }
}
