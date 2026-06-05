import 'dart:typed_data';

import 'package:cross_file/cross_file.dart';

/// In-memory image picked on web (avoids revoked blob URLs).
class WebPickedImage {
  const WebPickedImage({
    required this.bytes,
    required this.name,
    required this.mimeType,
  });

  final Uint8List bytes;
  final String name;
  final String mimeType;

  XFile toXFile() => XFile.fromData(bytes, name: name, mimeType: mimeType);
}
