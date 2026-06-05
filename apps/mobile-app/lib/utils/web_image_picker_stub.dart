import 'package:cross_file/cross_file.dart';

import 'web_picked_image.dart';

/// Non-web platforms: no HTML file input fallback.
Future<XFile?> pickWebImageFile() async => null;

Future<WebPickedImage?> pickWebImageWithBytes() async => null;
