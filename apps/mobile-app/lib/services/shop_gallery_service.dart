import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import '../config/backend_config.dart';
import '../config/upload_limits.dart';
import 'auth_service.dart';
import 'document_upload_service.dart';

class GalleryPhotoRecord {
  final String photoId;
  final String photoUrl;
  final String? createdAt;

  const GalleryPhotoRecord({
    required this.photoId,
    required this.photoUrl,
    this.createdAt,
  });

  factory GalleryPhotoRecord.fromJson(Map<String, dynamic> json) {
    return GalleryPhotoRecord(
      photoId: json['photo_id']?.toString() ?? '',
      photoUrl: json['photo_url']?.toString() ?? '',
      createdAt: json['created_at']?.toString(),
    );
  }
}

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

  Future<Map<String, String>> _authHeaders() async {
    final token = await _auth.getAuthToken();
    if (token == null) {
      throw Exception('Please sign in as the shop owner');
    }
    return {
      ...BackendConfig.jsonApiHeaders,
      'Authorization': 'Bearer $token',
    };
  }

  /// Owner CRUD: list gallery rows with ids (GET /owner/shop/gallery-photos).
  Future<({List<GalleryPhotoRecord> photos, List<String> photoUrls, String? coverPhotoUrl})> fetchOwnerGallery() async {
    final headers = await _authHeaders();
    final response = await http.get(
      Uri.parse(BackendConfig.getApiUrl(path: '/owner/shop/gallery-photos')),
      headers: headers,
    );

    if (response.statusCode != 200) {
      throw Exception(_parseError(response));
    }

    final data = jsonDecode(response.body) as Map<String, dynamic>;
    final raw = data['photos'] as List? ?? [];
    final photos = raw
        .whereType<Map>()
        .map((e) => GalleryPhotoRecord.fromJson(Map<String, dynamic>.from(e)))
        .where((p) => p.photoId.isNotEmpty && p.photoUrl.isNotEmpty)
        .toList();
    final urls = (data['photo_urls'] as List?)
            ?.map((e) => e.toString())
            .where((u) => u.isNotEmpty)
            .toList() ??
        photos.map((p) => p.photoUrl).toList();
    final cover = data['shop_photo_url']?.toString();
    return (photos: photos, photoUrls: urls, coverPhotoUrl: cover);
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

  Future<({String photoUrl, List<String> photoUrls})> replacePhoto(
    String shopId,
    String photoId,
    Uint8List bytes,
    String fileName,
  ) async {
    if (!isPhotoWithinLimit(bytes.length)) {
      throw Exception(photoSizeErrorMessage());
    }

    final publicUrl = await _uploads.uploadOwnerDocument(
      bytes: bytes,
      contentType: contentTypeForFileName(fileName),
      folder: 'shop_gallery',
      shopId: shopId,
    );

    final headers = await _authHeaders();
    final response = await http.put(
      Uri.parse(BackendConfig.getApiUrl(path: '/owner/shop/gallery-photos/$photoId')),
      headers: headers,
      body: jsonEncode({'photo_url': publicUrl}),
    );

    if (response.statusCode == 200) {
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      final photoUrls = (body['photo_urls'] as List?)
              ?.map((e) => e.toString())
              .where((u) => u.isNotEmpty)
              .toList() ??
          [];
      final saved = body['photo'] as Map<String, dynamic>?;
      return (
        photoUrl: saved?['photo_url']?.toString() ?? publicUrl,
        photoUrls: photoUrls,
      );
    }
    throw Exception(_parseError(response));
  }

  Future<List<String>> deletePhoto(String shopId, String photoId) async {
    final headers = await _authHeaders();

    final response = await http.delete(
      Uri.parse(BackendConfig.getApiUrl(path: '/owner/shop/gallery-photos/$photoId')),
      headers: headers,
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

  Future<String> updateShopCoverPhoto(
    String shopId,
    Uint8List bytes,
    String fileName,
  ) async {
    if (!isPhotoWithinLimit(bytes.length)) {
      throw Exception(photoSizeErrorMessage());
    }

    final publicUrl = await _uploads.uploadOwnerDocument(
      bytes: bytes,
      contentType: contentTypeForFileName(fileName),
      folder: 'shop_photos',
      shopId: shopId,
    );

    final headers = await _authHeaders();
    final response = await http.put(
      Uri.parse(BackendConfig.getApiUrl(path: '/owner/shop')),
      headers: headers,
      body: jsonEncode({'shop_photo_url': publicUrl}),
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return publicUrl;
    }
    throw Exception(_parseError(response));
  }

  Future<void> deleteShopCoverPhoto(String shopId) async {
    final headers = await _authHeaders();
    final response = await http.put(
      Uri.parse(BackendConfig.getApiUrl(path: '/owner/shop')),
      headers: headers,
      body: jsonEncode({'shop_photo_url': null}),
    );

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return;
    }
    throw Exception(_parseError(response));
  }
}
