import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:url_launcher/url_launcher.dart';
import '../config/backend_config.dart';

Uri androidApkDownloadPage() {
  final origin = kIsWeb && Uri.base.origin.isNotEmpty
      ? Uri.base.origin
      : BackendConfig.apiOrigin;
  return Uri.parse('$origin/download');
}

Future<bool> openAndroidApkDownload() {
  return launchUrl(
    androidApkDownloadPage(),
    mode: LaunchMode.externalApplication,
    webOnlyWindowName: '_blank',
  );
}
