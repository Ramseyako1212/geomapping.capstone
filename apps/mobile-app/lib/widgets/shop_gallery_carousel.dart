import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../services/shop_gallery_service.dart';
import 'map_photo_carousel.dart';

/// Swipeable carwash photos on the map shop preview sheet or owner shop profile (mobile + web).
class ShopGalleryCarousel extends StatefulWidget {
  final String shopId;
  final String? fallbackPhotoUrl;

  /// Preloaded from GET /maps/shops or GET /owner/shop so carousel shows immediately.
  final List<String> initialPhotoUrls;

  /// When true, shows the owner-only upload controls (Shop Profile).
  final bool allowUpload;

  const ShopGalleryCarousel({
    super.key,
    required this.shopId,
    this.fallbackPhotoUrl,
    this.initialPhotoUrls = const [],
    this.allowUpload = false,
  });

  @override
  State<ShopGalleryCarousel> createState() => _ShopGalleryCarouselState();
}

class _ShopGalleryCarouselState extends State<ShopGalleryCarousel> {
  final ShopGalleryService _gallery = ShopGalleryService();
  final ImagePicker _picker = ImagePicker();

  List<String> _photos = [];
  bool _loading = true;
  bool _uploading = false;

  static const _placeholder =
      'https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&q=80&w=800&h=400';

  int get _galleryOnlyCount {
    final cover = widget.fallbackPhotoUrl;
    if (cover == null || cover.isEmpty) return _photos.length;
    return _photos.where((u) => u != cover).length;
  }

  @override
  void initState() {
    super.initState();
    _photos = _mergeInitialPhotos();
    _loading = _photos.isEmpty;
    _loadPhotos();
  }

  @override
  void didUpdateWidget(ShopGalleryCarousel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.shopId != widget.shopId ||
        oldWidget.fallbackPhotoUrl != widget.fallbackPhotoUrl ||
        oldWidget.initialPhotoUrls != widget.initialPhotoUrls) {
      _photos = _mergeInitialPhotos();
      _loadPhotos(force: true);
    }
  }

  List<String> _mergeInitialPhotos() {
    final seen = <String>{};
    final out = <String>[];
    void add(String? url) {
      if (url == null || url.isEmpty || seen.contains(url)) return;
      seen.add(url);
      out.add(url);
    }

    add(widget.fallbackPhotoUrl);
    for (final u in widget.initialPhotoUrls) {
      add(u);
    }
    return out;
  }

  void _applyPhotoUrls(List<String> urls) {
    final merged = _mergeAllPhotos(urls);
    setState(() {
      _photos = merged.isNotEmpty
          ? merged
          : (widget.fallbackPhotoUrl != null
              ? [widget.fallbackPhotoUrl!]
              : [_placeholder]);
      _loading = false;
    });
  }

  List<String> _mergeAllPhotos(List<String> fetched) {
    final seen = <String>{};
    final out = <String>[];

    void add(String? url) {
      if (url == null || url.isEmpty || seen.contains(url)) return;
      seen.add(url);
      out.add(url);
    }

    add(widget.fallbackPhotoUrl);
    for (final u in widget.initialPhotoUrls) {
      add(u);
    }
    for (final u in fetched) {
      add(u);
    }
    for (final u in _photos) {
      add(u);
    }
    return out;
  }

  Future<void> _loadPhotos({bool force = false}) async {
    if (!force && _photos.isEmpty) {
      setState(() => _loading = true);
    }

    try {
      final urls = await _gallery.fetchPhotoUrls(widget.shopId);
      if (!mounted) return;
      _applyPhotoUrls(urls);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        if (_photos.isEmpty) {
          _photos = widget.fallbackPhotoUrl != null
              ? [widget.fallbackPhotoUrl!]
              : [_placeholder];
        }
        _loading = false;
      });
    }
  }

  Future<void> _addPhotos() async {
    if (_galleryOnlyCount >= ShopGalleryService.maxPhotos) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Gallery limit is ${ShopGalleryService.maxPhotos} photos.'),
          backgroundColor: const Color(0xFFF59E0B),
        ),
      );
      return;
    }

    try {
      final images = await _picker.pickMultiImage(imageQuality: 85);
      if (images.isEmpty) return;

      final remaining = ShopGalleryService.maxPhotos - _galleryOnlyCount;
      final toUpload = images.length > remaining ? images.sublist(0, remaining) : images;

      setState(() => _uploading = true);

      final files = <({Uint8List bytes, String fileName})>[];
      for (final image in toUpload) {
        files.add((
          bytes: Uint8List.fromList(await image.readAsBytes()),
          fileName: image.name,
        ));
      }

      final urls = await _gallery.uploadAndAddPhotos(widget.shopId, files);
      if (!mounted) return;
      if (urls.isNotEmpty) {
        _applyPhotoUrls(urls);
      } else {
        await _loadPhotos(force: true);
      }

      if (!mounted) return;
      final added = toUpload.length;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            added == 1
                ? 'Photo added! Customers can swipe through photos on the map.'
                : '$added photos added! Customers can swipe through them on the map.',
          ),
          backgroundColor: const Color(0xFF0D9488),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e.toString().replaceFirst('Exception: ', '')),
          duration: const Duration(seconds: 6),
        ),
      );
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final photoCount = _photos.length;
    final swipeHint = photoCount > 1
        ? 'Swipe to browse $photoCount photos (shown on customer map)'
        : (widget.allowUpload
            ? 'Add more photos — customers swipe through them when booking'
            : 'Shop photo');

    if (_loading && _photos.isEmpty) {
      return Column(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: const SizedBox(
              height: 200,
              width: double.infinity,
              child: ColoredBox(
                color: Color(0xFFF1F5F9),
                child: Center(
                  child: CircularProgressIndicator(color: Color(0xFF0D9488)),
                ),
              ),
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Loading photos…',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
          ),
        ],
      );
    }

    final atLimit = _galleryOnlyCount >= ShopGalleryService.maxPhotos;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Stack(
          children: [
            MapPhotoCarousel(
              key: ValueKey('gallery-${widget.shopId}-${_photos.length}'),
              photoUrls: _photos,
              placeholderIcon: LucideIcons.car,
              swipeHint: swipeHint,
              singlePhotoHint: photoCount > 1 ? 'Photo 1 of $photoCount' : 'Shop photo',
            ),
            if (_uploading)
              Positioned.fill(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: const ColoredBox(
                    color: Color(0x66000000),
                    child: Center(
                      child: CircularProgressIndicator(color: Colors.white),
                    ),
                  ),
                ),
              ),
          ],
        ),
        if (widget.allowUpload) ...[
          const SizedBox(height: 8),
          Text(
            '${photoCount > 0 ? photoCount : 1} photo${photoCount == 1 ? '' : 's'} in carousel · '
            '$_galleryOnlyCount / ${ShopGalleryService.maxPhotos} gallery slots used',
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
          ),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: (_uploading || atLimit) ? null : _addPhotos,
            icon: Icon(LucideIcons.imagePlus, size: 18),
            label: Text(
              atLimit
                  ? 'Gallery full (${ShopGalleryService.maxPhotos} max)'
                  : 'Add photos (select multiple)',
            ),
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFF0D9488),
              side: const BorderSide(color: Color(0xFF0D9488)),
              padding: const EdgeInsets.symmetric(vertical: 12),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
        ],
      ],
    );
  }
}
