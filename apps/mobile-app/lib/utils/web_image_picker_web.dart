import 'dart:async';
import 'dart:html' as html;
import 'dart:typed_data';

import 'package:cross_file/cross_file.dart';

/// PWA fallback when [ImagePicker] fails or returns nothing on web.
Future<XFile?> pickWebImageFile() async {
  final input = html.FileUploadInputElement()
    ..accept = 'image/jpeg,image/png,image/webp,image/gif'
    ..multiple = false;

  final completer = Completer<XFile?>();

  void finish(XFile? file) {
    if (!completer.isCompleted) completer.complete(file);
  }

  input.onChange.listen((_) {
    final files = input.files;
    if (files == null || files.isEmpty) {
      finish(null);
      return;
    }

    final file = files[0];
    final reader = html.FileReader();

    reader.onLoadEnd.listen((_) {
      final result = reader.result;
      if (result is ByteBuffer) {
        finish(XFile.fromData(
          result.asUint8List(),
          name: file.name.isNotEmpty ? file.name : 'upload.jpg',
          mimeType: file.type.isNotEmpty ? file.type : 'image/jpeg',
        ));
      } else {
        finish(null);
      }
    });

    reader.onError.listen((_) => finish(null));
    reader.readAsArrayBuffer(file);
  });

  input.click();

  return completer.future.timeout(
    const Duration(minutes: 5),
    onTimeout: () => null,
  );
}
