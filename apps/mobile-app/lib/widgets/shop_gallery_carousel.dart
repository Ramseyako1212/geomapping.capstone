import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../services/shop_gallery_service.dart';

/// Swipeable carwash photos on the map shop preview sheet or owner shop profile.
class ShopGalleryCarousel extends StatefulWidget {
  final String shopId;
  final String? fallbackPhotoUrl;

  /// When true, shows the owner-only upload button (Shop Profile). Customers on the map see browse-only.
  final bool allowUpload;

  const ShopGalleryCarousel({
    super.key,
    required this.shopId,
    this.fallbackPhotoUrl,
    this.allowUpload = false,
  });

  @override
  State<ShopGalleryCarousel> createState() => _ShopGalleryCarouselState();
}

class _ShopGalleryCarouselState extends State<ShopGalleryCarousel> {
  final ShopGalleryService _gallery = ShopGalleryService();
  final PageController _pageController = PageController();
  final ImagePicker _picker = ImagePicker();

  List<String> _photos = [];
  int _currentIndex = 0;
  bool _loading = true;
  bool _uploading = false;

  static const _placeholder =
      'https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&q=80&w=800&h=400';

  @override
  void initState() {
    super.initState();
    _loadPhotos();
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  Future<void> _loadPhotos() async {
    setState(() => _loading = true);
    try {
      final urls = await _gallery.fetchPhotoUrls(widget.shopId);
      if (!mounted) return;
      setState(() {
        if (urls.isEmpty && widget.fallbackPhotoUrl != null) {
          _photos = [widget.fallbackPhotoUrl!];
        } else if (urls.isEmpty) {
          _photos = [_placeholder];
        } else {
          _photos = urls;
        }
        _loading = false;
        _currentIndex = 0;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _photos = widget.fallbackPhotoUrl != null
            ? [widget.fallbackPhotoUrl!]
            : [_placeholder];
        _loading = false;
      });
    }
  }

  Future<void> _addPhoto() async {
    try {
      final image = await _picker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 85,
      );
      if (image == null) return;

      setState(() => _uploading = true);
      final bytes = Uint8List.fromList(await image.readAsBytes());
      await _gallery.uploadAndAddPhoto(widget.shopId, bytes, image.name);
      await _loadPhotos();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Photo added! Customers will see it on the map.'),
          backgroundColor: Color(0xFF0D9488),
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
      );
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final subtitle = widget.allowUpload
        ? 'Swipe to preview how photos appear on the customer map'
        : 'Swipe left or right to browse shop photos';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: SizedBox(
            height: 200,
            width: double.infinity,
            child: Stack(
              fit: StackFit.expand,
              children: [
                if (_loading)
                  Container(
                    color: const Color(0xFFF1F5F9),
                    child: const Center(
                      child: CircularProgressIndicator(color: Color(0xFF0D9488)),
                    ),
                  )
                else
                  PageView.builder(
                    controller: _pageController,
                    itemCount: _photos.length,
                    onPageChanged: (i) => setState(() => _currentIndex = i),
                    itemBuilder: (context, index) {
                      return Image.network(
                        _photos[index],
                        fit: BoxFit.cover,
                        errorBuilder: (_, __, ___) => Container(
                          color: Colors.grey[200],
                          child: const Icon(LucideIcons.imageOff, size: 40, color: Colors.grey),
                        ),
                      );
                    },
                  ),
                if (_uploading)
                  Container(
                    color: Colors.black38,
                    child: const Center(
                      child: CircularProgressIndicator(color: Colors.white),
                    ),
                  ),
                if (!_loading && _photos.length > 1)
                  Positioned(
                    left: 8,
                    top: 0,
                    bottom: 0,
                    child: Center(
                      child: _arrowBtn(Icons.chevron_left, () {
                        if (_currentIndex > 0) {
                          _pageController.previousPage(
                            duration: const Duration(milliseconds: 250),
                            curve: Curves.easeOut,
                          );
                        }
                      }),
                    ),
                  ),
                if (!_loading && _photos.length > 1)
                  Positioned(
                    right: 8,
                    top: 0,
                    bottom: 0,
                    child: Center(
                      child: _arrowBtn(Icons.chevron_right, () {
                        if (_currentIndex < _photos.length - 1) {
                          _pageController.nextPage(
                            duration: const Duration(milliseconds: 250),
                            curve: Curves.easeOut,
                          );
                        }
                      }),
                    ),
                  ),
                if (!_loading && _photos.length > 1)
                  Positioned(
                    bottom: 10,
                    left: 0,
                    right: 0,
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: List.generate(_photos.length, (i) {
                        final active = i == _currentIndex;
                        return AnimatedContainer(
                          duration: const Duration(milliseconds: 200),
                          margin: const EdgeInsets.symmetric(horizontal: 3),
                          width: active ? 18 : 6,
                          height: 6,
                          decoration: BoxDecoration(
                            color: active ? Colors.white : Colors.white54,
                            borderRadius: BorderRadius.circular(4),
                          ),
                        );
                      }),
                    ),
                  ),
                if (!_loading)
                  Positioned(
                    top: 8,
                    right: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                      decoration: BoxDecoration(
                        color: Colors.black54,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Text(
                        '${_currentIndex + 1}/${_photos.length}',
                        style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
        if (widget.allowUpload) ...[
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _uploading ? null : _addPhoto,
            icon: const Icon(LucideIcons.camera, size: 18),
            label: const Text('Add photo to shop gallery'),
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFF0D9488),
              side: const BorderSide(color: Color(0xFF0D9488)),
              padding: const EdgeInsets.symmetric(vertical: 12),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
        ],
        const SizedBox(height: 4),
        Text(
          subtitle,
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
        ),
      ],
    );
  }

  Widget _arrowBtn(IconData icon, VoidCallback onTap) {
    return Material(
      color: Colors.black45,
      borderRadius: BorderRadius.circular(20),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(20),
        child: Padding(
          padding: const EdgeInsets.all(6),
          child: Icon(icon, color: Colors.white, size: 22),
        ),
      ),
    );
  }
}
