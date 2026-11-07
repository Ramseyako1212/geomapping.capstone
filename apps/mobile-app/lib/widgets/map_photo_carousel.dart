import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

/// Shared swipeable / clickable photo carousel for map preview sheets (mobile + web).
class MapPhotoCarousel extends StatefulWidget {
  final List<String> photoUrls;
  final IconData placeholderIcon;
  final String swipeHint;
  final String singlePhotoHint;
  final ValueChanged<int>? onPageChanged;
  final int initialPage;

  const MapPhotoCarousel({
    super.key,
    required this.photoUrls,
    this.placeholderIcon = LucideIcons.image,
    this.swipeHint = 'Swipe or use arrows to browse photos',
    this.singlePhotoHint = 'Photo',
    this.onPageChanged,
    this.initialPage = 0,
  });

  @override
  State<MapPhotoCarousel> createState() => _MapPhotoCarouselState();
}

class _MapPhotoCarouselState extends State<MapPhotoCarousel> {
  late PageController _pageController;
  late int _currentIndex;

  @override
  void initState() {
    super.initState();
    _currentIndex = widget.initialPage;
    _pageController = PageController(initialPage: widget.initialPage);
  }

  @override
  void didUpdateWidget(MapPhotoCarousel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.photoUrls != widget.photoUrls ||
        oldWidget.initialPage != widget.initialPage) {
      final validPhotos = widget.photoUrls.where((u) => u.isNotEmpty).toList();
      _currentIndex = validPhotos.isEmpty ? 0 : widget.initialPage.clamp(0, validPhotos.length - 1);
      if (_pageController.hasClients) {
        _pageController.jumpToPage(_currentIndex);
      }
    }
  }

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  void _goTo(int index) {
    final validPhotos = widget.photoUrls.where((u) => u.isNotEmpty).toList();
    if (validPhotos.isEmpty || index < 0 || index >= validPhotos.length) return;
    _pageController.animateToPage(
      index,
      duration: const Duration(milliseconds: 280),
      curve: Curves.easeOutCubic,
    );
  }

  @override
  Widget build(BuildContext context) {
    final photos = widget.photoUrls.where((u) => u.isNotEmpty).toList();
    if (photos.isEmpty) return const SizedBox.shrink();

    return LayoutBuilder(
      builder: (context, constraints) {
        final landscape = constraints.maxWidth >= 520;
        final carouselHeight = landscape
            ? (constraints.maxWidth * 0.42).clamp(160.0, 240.0)
            : 200.0;

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: SizedBox(
                height: carouselHeight,
                width: double.infinity,
                child: ScrollConfiguration(
                  behavior: ScrollConfiguration.of(context).copyWith(
                    dragDevices: {
                      PointerDeviceKind.touch,
                      PointerDeviceKind.mouse,
                      PointerDeviceKind.stylus,
                      PointerDeviceKind.trackpad,
                    },
                  ),
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      PageView.builder(
                        controller: _pageController,
                        itemCount: photos.length,
                        onPageChanged: (i) {
                          setState(() => _currentIndex = i);
                          widget.onPageChanged?.call(i);
                        },
                        itemBuilder: (context, index) {
                          return Image.network(
                            photos[index],
                            fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => Container(
                              color: const Color(0xFFF1F5F9),
                              child: Icon(
                                widget.placeholderIcon,
                                size: 40,
                                color: Colors.grey,
                              ),
                            ),
                          );
                        },
                      ),
                      if (photos.length > 1) ...[
                        Positioned(
                          left: 8,
                          top: 0,
                          bottom: 0,
                          child: Center(
                            child: _navButton(
                              Icons.chevron_left,
                              _currentIndex > 0,
                              () => _goTo(_currentIndex - 1),
                            ),
                          ),
                        ),
                        Positioned(
                          right: 8,
                          top: 0,
                          bottom: 0,
                          child: Center(
                            child: _navButton(
                              Icons.chevron_right,
                              _currentIndex < photos.length - 1,
                              () => _goTo(_currentIndex + 1),
                            ),
                          ),
                        ),
                        Positioned(
                          bottom: 10,
                          left: 0,
                          right: 0,
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: List.generate(photos.length, (i) {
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
                              '${_currentIndex + 1}/${photos.length}',
                              style: const TextStyle(
                                color: Colors.white,
                                fontSize: 11,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: 8),
            if (photos.length > 1 || widget.singlePhotoHint.isNotEmpty)
              Text(
                photos.length > 1 ? widget.swipeHint : widget.singlePhotoHint,
                textAlign: TextAlign.center,
                style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
              ),
          ],
        );
      },
    );
  }

  Widget _navButton(IconData icon, bool enabled, VoidCallback onTap) {
    return Material(
      color: enabled ? Colors.black45 : Colors.black26,
      shape: const CircleBorder(),
      child: InkWell(
        onTap: enabled ? onTap : null,
        customBorder: const CircleBorder(),
        child: Padding(
          padding: const EdgeInsets.all(6),
          child: Icon(icon, color: Colors.white, size: 26),
        ),
      ),
    );
  }
}
