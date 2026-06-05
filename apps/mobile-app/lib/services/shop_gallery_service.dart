import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import '../config/backend_config.dart';
import '../config/upload_limits.dart';
import 'auth_service.dart';
import 'document_upload_service.dart';

class ShopGalleryService {
  static const int maxPhotos = 12;

  final AuthService _auth = AuthService();
  final DocumentUploadService _uploads = DocumentUploadService();

  String _parseError(http.Response response) {
    try {
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      final hint = body['setup_hint']?.toString();
      final err = body['error']?.toString() ?? 'Request failed';
      if (hint != null && hint.isNotEmpty) {
        return '$err\n\n$hint';
      }
      return err;
    } catch (_) {
      return 'Request failed (${response.statusCode})';
    }
  }

  Future<List<String>> fetchPhotoUrls(String shopId) async {
    final response = await http.get(
      Uri.parse(BackendConfig.getApiUrl(path: '/maps/shops/$shopId/photos')),
      headers: BackendConfig.jsonApiHeaders,
    );
    if (response.statusCode != 200) return [];

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    final photos = data['photos'] as List? ?? [];
    return photos
        .map((p) => (p as Map<String, dynamic>)['photo_url']?.toString() ?? '')
        .where((url) => url.isNotEmpty)
        .toList();
  }

  Future<List<String>> uploadAndAddPhotos(
    String shopId,
    List<({Uint8List bytes, String fileName})> files,
  ) async {
    final urls = <String>[];
    for (final file in files) {
      final result = await uploadAndAddPhoto(shopId, file.bytes, file.fileName);
      if (result.photoUrls.isNotEmpty) {
        urls
          ..clear()
          ..addAll(result.photoUrls);
      } else if (result.newUrl != null) {
        urls.add(result.newUrl!);
      }
    }
    return urls;
  }

  Future<({String? newUrl, List<String> photoUrls})> uploadAndAddPhoto(
    String shopId,
    Uint8List bytes,
    String fileName,
  ) async {
    final token = await _auth.getAuthToken();
    if (token == null) {
      throw Exception('Please sign in as the shop owner to add photos');
    }

    if (!isPhotoWithinLimit(bytes.length)) {
      throw Exception(photoSizeErrorMessage());
    }

    final publicUrl = await _uploads.uploadOwnerDocument(
      bytes: bytes,
      contentType: contentTypeForFileName(fileName),
      folder: 'shop_gallery',
      shopId: shopId,
    );

    final response = await http.post(
      Uri.parse(BackendConfig.getApiUrl(path: '/owner/shop/gallery-photos')),
      headers: {
        ...BackendConfig.jsonApiHeaders,
        'Authorization': 'Bearer $token',
      },
      body: jsonEncode({'photo_url': publicUrl}),
    );

    final body = jsonDecode(response.body) as Map<String, dynamic>;
    if (response.statusCode == 201) {
      final photoUrls = (body['photo_urls'] as List?)
              ?.map((e) => e.toString())
              .where((u) => u.isNotEmpty)
              .toList() ??
          [];
      final saved = body['photo'] as Map<String, dynamic>?;
      final newUrl = saved?['photo_url']?.toString() ?? publicUrl;
      return (newUrl: newUrl, photoUrls: photoUrls);
    }
    throw Exception(_parseError(response));
  }

  Future<List<String>> deletePhoto(String shopId, String photoId) async {
    final token = await _auth.getAuthToken();
    if (token == null) {
      throw Exception('Please sign in as the shop owner');
    }

    final response = await http.delete(
      Uri.parse(BackendConfig.getApiUrl(path: '/owner/shop/gallery-photos/$photoId')),
      headers: {
        ...BackendConfig.jsonApiHeaders,
        'Authorization': 'Bearer $token',
      },
    );

    if (response.statusCode == 200) {
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      return (body['photo_urls'] as List?)
              ?.map((e) => e.toString())
              .where((u) => u.isNotEmpty)
              .toList() ??
          [];
    }
    throw Exception(_parseError(response));
  }
}
