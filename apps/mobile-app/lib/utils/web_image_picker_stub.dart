import 'package:cross_file/cross_file.dart';

/// Non-web platforms: no HTML file input fallback.
Future<XFile?> pickWebImageFile() async => null;
