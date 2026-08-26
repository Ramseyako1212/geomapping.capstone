import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../services/shop_gallery_service.dart';
import 'map_photo_carousel.dart';

class _GalleryItem {
  final String? photoId;
  final String url;

  const _GalleryItem({required this.url, this.photoId});

  bool get canEdit => photoId != null && photoId!.isNotEmpty;
}

/// Swipeable carwash photos on the map shop preview sheet or owner shop profile (mobile + web).
class ShopGalleryCarousel extends StatefulWidget {
  final String shopId;
  final String? fallbackPhotoUrl;

  /// Preloaded from GET /maps/shops or GET /owner/shop so carousel shows immediately.
  final List<String> initialPhotoUrls;

  /// When true, shows owner CRUD controls (Shop Profile).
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

  List<_GalleryItem> _items = [];
  int _currentIndex = 0;
  bool _loading = true;
  bool _busy = false;

  static const _placeholder =
      'https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&q=80&w=800&h=400';

  List<String> get _photoUrls =>
      _items.map((e) => e.url).where((u) => u.isNotEmpty).toList();

  int get _galleryOnlyCount =>
      _items.where((e) => e.canEdit).length;

  _GalleryItem? get _currentItem =>
      _currentIndex >= 0 && _currentIndex < _items.length ? _items[_currentIndex] : null;

  @override
  void initState() {
    super.initState();
    _items = _mergeInitialItems();
    _loading = _items.isEmpty;
    _loadPhotos();
  }

  @override
  void didUpdateWidget(ShopGalleryCarousel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.shopId != widget.shopId ||
        oldWidget.fallbackPhotoUrl != widget.fallbackPhotoUrl ||
        oldWidget.initialPhotoUrls != widget.initialPhotoUrls) {
      _items = _mergeInitialItems();
      _currentIndex = 0;
      _loadPhotos(force: true);
    }
  }

  List<_GalleryItem> _mergeInitialItems() {
    final seen = <String>{};
    final out = <_GalleryItem>[];

    void add(String? url) {
      if (url == null || url.isEmpty || seen.contains(url)) return;
      seen.add(url);
      out.add(_GalleryItem(url: url));
    }

    add(widget.fallbackPhotoUrl);
    for (final u in widget.initialPhotoUrls) {
      add(u);
    }
    return out;
  }

  List<_GalleryItem> _itemsFromOwnerData({
    required List<GalleryPhotoRecord> records,
    required List<String> photoUrls,
  }) {
    final idByUrl = <String, String>{};
    for (final r in records) {
      idByUrl[r.photoUrl] = r.photoId;
    }

    final seen = <String>{};
    final out = <_GalleryItem>[];

    void add(String? url) {
      if (url == null || url.isEmpty || seen.contains(url)) return;
      seen.add(url);
      out.add(_GalleryItem(url: url, photoId: idByUrl[url]));
    }

    for (final u in photoUrls) {
      add(u);
    }
    if (out.isEmpty) {
      add(widget.fallbackPhotoUrl);
    }
    return out;
  }

  void _applyItems(List<_GalleryItem> items) {
    final safe = items.isNotEmpty
        ? items
        : [
            if (widget.fallbackPhotoUrl != null)
              _GalleryItem(url: widget.fallbackPhotoUrl!)
            else
              const _GalleryItem(url: _placeholder),
          ];
    setState(() {
      _items = safe;
      if (_currentIndex >= _items.length) {
        _currentIndex = _items.isEmpty ? 0 : _items.length - 1;
      }
      _loading = false;
    });
  }

  Future<void> _loadPhotos({bool force = false}) async {
    if (!force && _items.isEmpty) {
      setState(() => _loading = true);
    }

    try {
      if (widget.allowUpload) {
        final data = await _gallery.fetchOwnerGallery();
        if (!mounted) return;
        _applyItems(_itemsFromOwnerData(
          records: data.photos,
          photoUrls: data.photoUrls,
        ));
        return;
      }

      final urls = await _gallery.fetchPhotoUrls(widget.shopId);
      if (!mounted) return;
      _applyItems(urls.map((u) => _GalleryItem(url: u)).toList());
    } catch (_) {
      if (!mounted) return;
      setState(() {
        if (_items.isEmpty) {
          _items = _mergeInitialItems();
          if (_items.isEmpty && widget.fallbackPhotoUrl != null) {
            _items = [_GalleryItem(url: widget.fallbackPhotoUrl!)];
          }
        }
        _loading = false;
      });
    }
  }

  Future<void> _addPhotos() async {
    if (_galleryOnlyCount >= ShopGalleryService.maxPhotos) {
      _toast('Gallery limit is ${ShopGalleryService.maxPhotos} photos.', warn: true);
      return;
    }

    try {
      final images = await _picker.pickMultiImage(imageQuality: 85);
      if (images.isEmpty) return;

      final remaining = ShopGalleryService.maxPhotos - _galleryOnlyCount;
      final toUpload = images.length > remaining ? images.sublist(0, remaining) : images;

      setState(() => _busy = true);

      final files = <({Uint8List bytes, String fileName})>[];
      for (final image in toUpload) {
        files.add((
          bytes: Uint8List.fromList(await image.readAsBytes()),
          fileName: image.name,
        ));
      }

      await _gallery.uploadAndAddPhotos(widget.shopId, files);
      if (!mounted) return;
      await _loadPhotos(force: true);

      final added = toUpload.length;
      _toast(
        added == 1
            ? 'Photo added!'
            : '$added photos added!',
      );
    } catch (e) {
      if (!mounted) return;
      _toast(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _replaceCurrentPhoto() async {
    final item = _currentItem;
    if (item == null || !item.canEdit) {
      _toast('Cover photo is set during shop setup — add gallery photos to replace those.', warn: true);
      return;
    }

    try {
      final image = await _picker.pickImage(source: ImageSource.gallery, imageQuality: 85);
      if (image == null) return;

      setState(() => _busy = true);
      await _gallery.replacePhoto(
        widget.shopId,
        item.photoId!,
        Uint8List.fromList(await image.readAsBytes()),
        image.name,
      );
      if (!mounted) return;
      await _loadPhotos(force: true);
      _toast('Photo updated!');
    } catch (e) {
      if (!mounted) return;
      _toast(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _deletePhoto(_GalleryItem item) async {
    if (!item.canEdit) {
      _toast('This cover photo cannot be removed here.', warn: true);
      return;
    }

    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        title: const Text('Delete photo?'),
        content: const Text('Customers will no longer see this image on the map.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete', style: TextStyle(color: Colors.red, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
    if (confirm != true) return;

    try {
      setState(() => _busy = true);
      await _gallery.deletePhoto(widget.shopId, item.photoId!);
      if (!mounted) return;
      await _loadPhotos(force: true);
      _toast('Photo removed');
    } catch (e) {
      if (!mounted) return;
      _toast(e.toString().replaceFirst('Exception: ', ''), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _toast(String message, {bool error = false, bool warn = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: error
            ? Colors.red
            : warn
                ? const Color(0xFFF59E0B)
                : const Color(0xFF0D9488),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final urls = _photoUrls;
    final photoCount = urls.length;
    final swipeHint = photoCount > 1
        ? 'Swipe to browse $photoCount photos (shown on customer map)'
        : (widget.allowUpload
            ? 'Add photos — customers swipe through them when booking'
            : 'Shop photo');

    if (_loading && urls.isEmpty) {
      return Column(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(16),
            child: SizedBox(
              height: 200,
              width: double.infinity,
              child: ColoredBox(
                color: const Color(0xFFF1F5F9),
                child: Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 56,
                        height: 56,
                        decoration: BoxDecoration(
                          color: const Color(0xFFE2E8F0),
                          borderRadius: BorderRadius.circular(14),
                        ),
                      ),
                      const SizedBox(height: 12),
                      Container(
                        width: 120,
                        height: 10,
                        decoration: BoxDecoration(
                          color: const Color(0xFFE2E8F0),
                          borderRadius: BorderRadius.circular(6),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      );
    }

    final atLimit = _galleryOnlyCount >= ShopGalleryService.maxPhotos;
    final current = _currentItem;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Stack(
          children: [
            MapPhotoCarousel(
              key: ValueKey('gallery-${widget.shopId}-${urls.length}'),
              photoUrls: urls,
              initialPage: _currentIndex.clamp(0, urls.isEmpty ? 0 : urls.length - 1),
              placeholderIcon: LucideIcons.car,
              swipeHint: swipeHint,
              singlePhotoHint: photoCount > 1 ? 'Photo ${_currentIndex + 1} of $photoCount' : 'Shop photo',
              onPageChanged: (i) => setState(() => _currentIndex = i),
            ),
            if (_busy)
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
          if (current != null && !current.canEdit)
            const Padding(
              padding: EdgeInsets.only(top: 4),
              child: Text(
                'Cover photo (from shop setup) — add or edit gallery photos below',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 10, color: Color(0xFF94A3B8), fontStyle: FontStyle.italic),
              ),
            ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: (_busy || current == null || !current.canEdit) ? null : _replaceCurrentPhoto,
                  icon: const Icon(LucideIcons.refreshCw, size: 16),
                  label: const Text('Replace'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFF0D9488),
                    side: const BorderSide(color: Color(0xFF0D9488)),
                    padding: const EdgeInsets.symmetric(vertical: 10),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: (_busy || current == null || !current.canEdit) ? null : () => _deletePhoto(current),
                  icon: const Icon(LucideIcons.trash2, size: 16),
                  label: const Text('Delete'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: const Color(0xFFEF4444),
                    side: const BorderSide(color: Color(0xFFEF4444)),
                    padding: const EdgeInsets.symmetric(vertical: 10),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          if (_items.isNotEmpty) ...[
            const Text(
              'Gallery photos',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF64748B)),
            ),
            const SizedBox(height: 6),
            SizedBox(
              height: 72,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: _items.length,
                separatorBuilder: (_, __) => const SizedBox(width: 8),
                itemBuilder: (context, index) {
                  final item = _items[index];
                  final selected = index == _currentIndex;
                  return GestureDetector(
                    onTap: () => setState(() => _currentIndex = index),
                    child: Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Container(
                          width: 72,
                          height: 72,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(
                              color: selected ? const Color(0xFF0D9488) : const Color(0xFFE2E8F0),
                              width: selected ? 2 : 1,
                            ),
                          ),
                          child: ClipRRect(
                            borderRadius: BorderRadius.circular(9),
                            child: Image.network(
                              item.url,
                              fit: BoxFit.cover,
                              errorBuilder: (_, __, ___) => const ColoredBox(
                                color: Color(0xFFF1F5F9),
                                child: Icon(LucideIcons.image, size: 20, color: Color(0xFF94A3B8)),
                              ),
                            ),
                          ),
                        ),
                        if (item.canEdit)
                          Positioned(
                            top: -6,
                            right: -6,
                            child: Material(
                              color: const Color(0xFFEF4444),
                              shape: const CircleBorder(),
                              child: InkWell(
                                onTap: _busy ? null : () => _deletePhoto(item),
                                customBorder: const CircleBorder(),
                                child: const Padding(
                                  padding: EdgeInsets.all(4),
                                  child: Icon(LucideIcons.x, size: 12, color: Colors.white),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                  );
                },
              ),
            ),
            const SizedBox(height: 10),
          ],
          OutlinedButton.icon(
            onPressed: (_busy || atLimit) ? null : _addPhotos,
            icon: const Icon(LucideIcons.imagePlus, size: 18),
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
