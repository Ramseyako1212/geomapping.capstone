import 'dart:async';
import 'dart:convert';
import 'dart:html' as html;
import 'dart:typed_data';

import 'package:cross_file/cross_file.dart';

import 'web_picked_image.dart';

/// PWA file picker — must call [input.click] synchronously from a user tap.
Future<XFile?> pickWebImageFile() async {
  final picked = await pickWebImageWithBytes();
  return picked?.toXFile();
}

/// Like [pickWebImageFile] but returns raw bytes so uploads never touch blob URLs.
Future<WebPickedImage?> pickWebImageWithBytes() async {
  final input = html.FileUploadInputElement()
    ..accept = 'image/*'
    ..multiple = false
    ..style.display = 'none';

  html.document.body?.append(input);

  final completer = Completer<WebPickedImage?>();
  var processed = false;
  StreamSubscription<html.Event>? focusSub;
  StreamSubscription<html.Event>? blurSub;
  var sawBlur = false;

  void cleanup() {
    focusSub?.cancel();
    blurSub?.cancel();
    input.remove();
  }

  void finish(WebPickedImage? file) {
    if (completer.isCompleted) return;
    completer.complete(file);
    cleanup();
  }

  void processFile(html.File file) {
    if (processed || completer.isCompleted) return;
    processed = true;
    focusSub?.cancel();
    blurSub?.cancel();

    final reader = html.FileReader();

    reader.onLoad.listen((_) {
      if (completer.isCompleted) return;

      final raw = reader.result;
      Uint8List? bytes;
      var mime = _normalizeMime(file.type);

      if (raw is String && raw.startsWith('data:')) {
        final semi = raw.indexOf(';');
        final comma = raw.indexOf(',');
        if (semi > 5) mime = _normalizeMime(raw.substring(5, semi));
        if (comma >= 0) {
          try {
            bytes = base64Decode(raw.substring(comma + 1));
          } catch (_) {
            bytes = null;
          }
        }
      } else if (raw is ByteBuffer) {
        bytes = raw.asUint8List();
      } else if (raw is Uint8List) {
        bytes = raw;
      }

      if (bytes == null || bytes.isEmpty) {
        finish(null);
        return;
      }

      finish(WebPickedImage(
        bytes: bytes,
        name: file.name.isNotEmpty ? file.name : 'photo.jpg',
        mimeType: mime,
      ));
    });

    reader.onError.listen((_) => finish(null));
    reader.readAsDataUrl(file);
  }

  void tryReadSelection() {
    final files = input.files;
    if (files != null && files.isNotEmpty) {
      processFile(files[0]);
    }
  }

  input.onChange.listen((_) => tryReadSelection());

  // Only treat window focus as "gallery closed" after the user actually left the page.
  blurSub = html.window.onBlur.listen((_) => sawBlur = true);

  focusSub = html.window.onFocus.listen((_) {
    if (!sawBlur) return;
    Future.delayed(const Duration(milliseconds: 700), () {
      if (completer.isCompleted) return;
      tryReadSelection();
      if (!completer.isCompleted) finish(null);
    });
  });

  input.click();

  return completer.future.timeout(
    const Duration(minutes: 2),
    onTimeout: () {
      finish(null);
      return null;
    },
  );
}

String _normalizeMime(String raw) {
  final type = raw.split(';').first.trim().toLowerCase();
  if (type == 'image/jpg') return 'image/jpeg';
  if (type.isNotEmpty && type.startsWith('image/')) return type;
  return 'image/jpeg';
}
