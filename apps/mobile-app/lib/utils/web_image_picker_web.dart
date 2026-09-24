import 'dart:async';
import 'dart:html' as html;
import 'dart:typed_data';

import 'package:cross_file/cross_file.dart';

import 'web_picked_image.dart';

/// PWA file picker. Call this directly from a tap handler.
Future<XFile?> pickWebImageFile() {
  return pickWebImageWithBytes().then((picked) => picked?.toXFile());
}

/// Like [pickWebImageFile] but returns raw bytes so uploads never touch blob URLs.
///
/// Not `async`: an async function body runs in a later microtask, and installed
/// PWAs (especially iOS Safari) then ignore [input.click].
Future<WebPickedImage?> pickWebImageWithBytes() {
  final input = html.FileUploadInputElement()
    ..accept = 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif'
    ..multiple = false;

  // display:none inputs do not open the gallery on iOS PWAs.
  input.style
    ..position = 'fixed'
    ..left = '0'
    ..top = '0'
    ..width = '48px'
    ..height = '48px'
    ..opacity = '0'
    ..border = '0'
    ..padding = '0'
    ..margin = '0'
    ..zIndex = '2147483646';

  html.document.body?.append(input);

  final completer = Completer<WebPickedImage?>();
  var settled = false;
  var reading = false;
  var sawBlur = false;
  StreamSubscription<html.Event>? changeSub;
  StreamSubscription<html.Event>? focusSub;
  StreamSubscription<html.Event>? blurSub;
  Timer? cancelTimer;

  void cleanup() {
    cancelTimer?.cancel();
    changeSub?.cancel();
    focusSub?.cancel();
    blurSub?.cancel();
    input.remove();
  }

  void finish(WebPickedImage? file) {
    if (settled) return;
    settled = true;
    cleanup();
    if (!completer.isCompleted) completer.complete(file);
  }

  void fail(Object error) {
    if (settled) return;
    settled = true;
    cleanup();
    if (!completer.isCompleted) completer.completeError(error);
  }

  void processFile(html.File file) {
    if (reading || settled) return;
    reading = true;
    cancelTimer?.cancel();

    final mime = _mimeForFile(file);
    if (mime == null) {
      fail(Exception(
        'Please choose a JPG, PNG, WebP, or GIF photo. iPhone HEIC photos should be saved as JPEG.',
      ));
      return;
    }

    final reader = html.FileReader();
    reader.onLoad.listen((_) {
      if (settled) return;
      final raw = reader.result;
      Uint8List? bytes;
      if (raw is ByteBuffer) {
        bytes = raw.asUint8List();
      } else if (raw is Uint8List) {
        bytes = raw;
      }
      if (bytes == null || bytes.isEmpty) {
        fail(Exception('Could not read that photo. Please try another image.'));
        return;
      }
      finish(WebPickedImage(
        bytes: bytes,
        name: file.name.isNotEmpty ? file.name : 'photo.jpg',
        mimeType: mime,
      ));
    });
    reader.onError.listen((_) {
      fail(Exception('Could not read that photo. Please try another image.'));
    });
    reader.readAsArrayBuffer(file);
  }

  changeSub = input.onChange.listen((_) {
    final files = input.files;
    if (files != null && files.isNotEmpty) processFile(files[0]);
  });

  blurSub = html.window.onBlur.listen((_) => sawBlur = true);
  focusSub = html.window.onFocus.listen((_) {
    if (!sawBlur || settled || reading) return;
    cancelTimer?.cancel();
    // Give onChange time to start. Do not cancel while the file is still being read.
    cancelTimer = Timer(const Duration(milliseconds: 1500), () {
      if (settled || reading) return;
      final files = input.files;
      if (files != null && files.isNotEmpty) {
        processFile(files[0]);
        return;
      }
      finish(null);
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

String? _mimeForFile(html.File file) {
  final fromType = _normalizeMime(file.type);
  if (fromType != null) return fromType;
  final name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.heic') || name.endsWith('.heif')) return null;
  if (file.type.toLowerCase().contains('heic') || file.type.toLowerCase().contains('heif')) {
    return null;
  }
  // Some mobile browsers leave the type empty for a normal camera JPEG.
  if (file.type.trim().isEmpty) return 'image/jpeg';
  return null;
}

String? _normalizeMime(String raw) {
  final type = raw.split(';').first.trim().toLowerCase();
  if (type == 'image/jpg') return 'image/jpeg';
  if (type == 'image/jpeg' || type == 'image/png' || type == 'image/webp' || type == 'image/gif') {
    return type;
  }
  return null;
}
