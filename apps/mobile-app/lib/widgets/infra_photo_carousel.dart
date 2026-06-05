import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';

import 'map_photo_carousel.dart';

/// Swipeable photos for public restroom / peso vendo map nodes (customer map sheet + web).
class InfraPhotoCarousel extends StatelessWidget {
  final List<String> photoUrls;
  final bool isRestroom;

  const InfraPhotoCarousel({
    super.key,
    required this.photoUrls,
    this.isRestroom = true,
  });

  @override
  Widget build(BuildContext context) {
    return MapPhotoCarousel(
      photoUrls: photoUrls,
      placeholderIcon: isRestroom ? LucideIcons.droplets : LucideIcons.monitor,
      swipeHint: 'Swipe or use arrows to browse location photos',
      singlePhotoHint: 'Location photo',
    );
  }
}
