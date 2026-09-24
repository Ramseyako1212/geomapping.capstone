import 'package:flutter/foundation.dart' show kIsWeb, kDebugMode;
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../utils/apk_download.dart';
import '../../utils/app_messenger.dart';
import '../../utils/auth_navigation.dart';
import '../../utils/responsive.dart';
import '../../utils/web_typography.dart';
import '../../widgets/washqueue_brand.dart';
import '../../widgets/web_cta_button.dart';
import 'package:geolocator/geolocator.dart';
import './maintenance_screen.dart';

class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  bool _isChecking = true;
  String _statusMessage = "Synchronizing Nodes...";
  bool _sessionExpiredNotice = false;

  @override
  void initState() {
    super.initState();
    // Show the welcome buttons immediately. Permission prompts behind a
    // full-screen spinner made the installed APK look frozen.
    _isChecking = false;
    _initializeApp();
  }

  Future<void> _initializeApp() async {
    try {
      if (!mounted) return;

      if (kIsWeb) {
        final oauthDone = await _resumeGoogleOAuthIfNeeded();
        if (!mounted) return;
        if (oauthDone) return;
      }

      if (!kIsWeb) {
        await _checkLocation().timeout(
          const Duration(seconds: 8),
          onTimeout: () => false,
        );
      }

      if (!mounted) return;

      final maintenance = await AuthService().checkMaintenanceStatus().timeout(
        const Duration(seconds: 8),
        onTimeout: () => <String, dynamic>{'isMaintenance': false},
      );

      if (!mounted) return;

      if (maintenance['isMaintenance'] == true) {
        await Navigator.of(context).pushReplacement(
          MaterialPageRoute(
            builder: (_) => MaintenanceScreen(message: maintenance['message']),
          ),
        );
        return;
      }

      if (!mounted) return;

      if (!kIsWeb) {
        setState(() => _statusMessage = "Establishing Session...");
      }
      await _checkExistingSession();
    } catch (e) {
      debugPrint('Initialization failed: $e');
      if (mounted && !kIsWeb) setState(() => _isChecking = false);
    }
  }

  Future<bool> _checkLocation() async {
    try {
      bool enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled) {
        if (mounted) {
          _showLocError('GPS Disabled', 'Please turn on your GPS/Location to use the app.');
        }
        return false;
      }

      LocationPermission perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) {
        perm = await Geolocator.requestPermission().timeout(
          const Duration(seconds: 8),
          onTimeout: () => LocationPermission.denied,
        );
        if (perm == LocationPermission.denied) {
          if (mounted) {
            _showLocError('Permission Denied', 'We need location access to find car wash shops near you.');
          }
          return false;
        }
      }

      if (perm == LocationPermission.deniedForever) {
        if (mounted) {
          _showLocError('Permission Locked', 'Please enable location in your phone settings to continue.', openSettings: true);
        }
        return false;
      }

      return true;
    } catch (e) {
      debugPrint('Location check error: $e');
      return false;
    }
  }

  /// Returns true when Google redirect sign-in finished (success or handled error).
  Future<bool> _resumeGoogleOAuthIfNeeded() async {
    final result = await AuthService().resumePendingGoogleSignIn();
    if (!mounted || result == null) return false;

    if (result['status'] == 'success') {
      _navigateAfterGoogleSignIn(result);
      return true;
    }

    if (result['status'] == 'error') {
      AppMessenger.showAlert(
        title: 'Google sign-in',
        body: result['message']?.toString() ?? 'Sign-in failed',
      );
      await Navigator.of(context).pushNamed('/login');
    }
    return false;
  }

  void _navigateAfterGoogleSignIn(Map<String, dynamic> result) {
    final isNewUser = result['isNewUser'] == true;
    final user = (result['user'] ?? {}) as Map<String, dynamic>;
    final role = user['role']?.toString().toLowerCase() ?? 'customer';

    if (isNewUser) {
      navigateAfterAuth(
        context,
        '/profile-setup',
        arguments: {
          'user': user,
          'token': result['token'],
          'role': role,
        },
      );
      return;
    }

    if (role == 'owner') {
      navigateAfterAuth(context, '/owner-dashboard');
    } else {
      navigateAfterAuth(context, '/user-dashboard');
    }
  }

  void _showLocError(String title, String msg, {bool openSettings = false}) {
    if (!mounted) return;
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
        content: Text(msg, style: const TextStyle(color: Color(0xFF334155))),
        actions: [
          TextButton(
            onPressed: () async {
              if (!mounted) return;
              Navigator.pop(ctx);
              if (openSettings) {
                await Geolocator.openAppSettings();
              } else if (title.contains('GPS')) {
                await Geolocator.openLocationSettings();
              }
              if (mounted) _initializeApp();
            },
            child: const Text('RETRY / SETTINGS', style: TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  Future<void> _checkExistingSession() async {
    try {
      final auth = AuthService();

      if (await auth.isGuestMode()) {
        if (mounted) setState(() => _isChecking = false);
        return;
      }

      final session = await auth.validateSession();
      if (!mounted) return;

      if (session == AuthService.sessionValid) {
        final role = await auth.getUserRole();
        if (!mounted) return;
        switch (role) {
          case 'owner':
            navigateAfterAuth(context, '/owner-dashboard');
            break;
          case 'customer':
          default:
            navigateAfterAuth(context, '/user-dashboard');
        }
        return;
      }

      if (session == AuthService.sessionExpired) {
        if (mounted) {
          setState(() {
            _isChecking = false;
            _sessionExpiredNotice = true;
          });
        }
        return;
      }

      if (mounted) setState(() => _isChecking = false);
    } catch (e) {
      debugPrint('Session check error: $e');
      if (mounted) setState(() => _isChecking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isChecking) {
      return Scaffold(
        backgroundColor: const Color(0xFF0D9488),
        body: Center(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const CircularProgressIndicator(color: Colors.white),
              const SizedBox(height: 24),
              Text(
                'Loading…',
                style: WebTypography.roboto(
                  color: Colors.white,
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 2,
                ),
              ),
            ],
          ),
        ),
      );
    }

    return Scaffold(
      body: Container(
        width: double.infinity,
        height: double.infinity,
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              Color(0xFF065F46),
              Color(0xFF0D9488),
              Color(0xFF1E3A8A),
            ],
          ),
        ),
        child: SafeArea(
          child: SizedBox(
            width: double.infinity,
            child: Responsive.constrainedContent(
            context: context,
            maxWidth: Responsive.isDesktop(context) ? 560 : 480,
            child: Column(
              children: [
                if (_sessionExpiredNotice)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                    child: Material(
                      color: const Color(0x33FFFFFF),
                      borderRadius: BorderRadius.circular(12),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Text(
                          'Your previous session expired. Please sign in again.',
                          textAlign: TextAlign.center,
                          style: WebTypography.roboto(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ),
                  ),
                Expanded(
                  child: _WelcomeBody(
                    onGetStarted: () => Navigator.pushNamed(context, '/role-selection'),
                    onGuest: () async {
                      await AuthService().enterGuestMode();
                      if (!context.mounted) return;
                      navigateAfterAuth(context, '/user-dashboard');
                    },
                    onTestConnection: () => Navigator.pushNamed(context, '/test-connection'),
                    onDownloadApp: () async {
                      final ok = await openAndroidApkDownload();
                      if (!context.mounted) return;
                      if (!ok) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(
                            content: Text('Could not start the download. Try again.'),
                            behavior: SnackBarBehavior.floating,
                          ),
                        );
                      }
                    },
                  ),
                ),
              ],
            ),
          ),
          ),
        ),
      ),
    );
  }
}

class _WelcomeBody extends StatelessWidget {
  final VoidCallback onGetStarted;
  final VoidCallback onGuest;
  final VoidCallback onTestConnection;
  final VoidCallback? onDownloadApp;

  const _WelcomeBody({
    required this.onGetStarted,
    required this.onGuest,
    required this.onTestConnection,
    this.onDownloadApp,
  });

  @override
  Widget build(BuildContext context) {
    final compact = Responsive.isCompact(context);
    final narrow = Responsive.isNarrow(context);
    final logo = Responsive.value(
      context,
      phone: narrow ? 132.0 : 148.0,
      tablet: 168.0,
      desktop: 180.0,
    );
    final hPad = Responsive.value(context, phone: 28.0, tablet: 36.0, desktop: 40.0);

    return LayoutBuilder(
      builder: (context, constraints) {
        return Padding(
          padding: EdgeInsets.fromLTRB(hPad, 12, hPad, compact ? 20 : 28),
          child: Column(
            children: [
              // Hero: logo + actions vertically centered as one composition
              Expanded(
                child: Center(
                  child: SingleChildScrollView(
                    physics: const BouncingScrollPhysics(),
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        maxWidth: 400,
                        minHeight: constraints.maxHeight * 0.55,
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.center,
                        children: [
                          WashQueueLogoMark(size: logo, showShadow: false),
                          SizedBox(height: compact ? 20 : 28),
                          Text(
                            'WASHQUEUE',
                            textAlign: TextAlign.center,
                            style: WebTypography.roboto(
                              color: Colors.white,
                              fontSize: compact ? 22 : 26,
                              fontWeight: FontWeight.w900,
                              letterSpacing: 3.5,
                            ),
                          ),
                          SizedBox(height: compact ? 10 : 12),
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 300),
                            child: Text(
                              'Find a car wash nearby. Join the queue. Arrive when it\'s your turn.',
                              textAlign: TextAlign.center,
                              style: WebTypography.roboto(
                                color: const Color(0xE6FFFFFF),
                                fontSize: compact ? 14 : 15.5,
                                fontWeight: FontWeight.w500,
                                height: 1.45,
                              ),
                            ),
                          ),
                          SizedBox(height: compact ? 28 : 36),
                          _ActionButtons(
                            onGetStarted: onGetStarted,
                            onGuest: onGuest,
                            onTestConnection: onTestConnection,
                            onDownloadApp: onDownloadApp,
                            compact: compact,
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              // Feature row anchored to the bottom, evenly spaced
              Padding(
                padding: EdgeInsets.only(top: compact ? 8 : 12),
                child: _FeaturesBlock(compact: true),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _ActionButtons extends StatelessWidget {
  final VoidCallback onGetStarted;
  final VoidCallback onGuest;
  final VoidCallback onTestConnection;
  final VoidCallback? onDownloadApp;
  final bool compact;

  const _ActionButtons({
    required this.onGetStarted,
    required this.onGuest,
    required this.onTestConnection,
    this.onDownloadApp,
    required this.compact,
  });

  @override
  Widget build(BuildContext context) {
    final btnH = compact ? 52.0 : 64.0;
    final primarySize = compact ? 15.0 : 17.0;
    final guestSize = compact ? 12.0 : 14.0;

    if (kIsWeb) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          WebCtaButton(
            label: 'GET STARTED',
            onPressed: onGetStarted,
            backgroundColor: Colors.white,
            textColor: const Color(0xFF0D9488),
            height: btnH,
            fontSize: primarySize,
          ),
          const SizedBox(height: 10),
          WebCtaButton(
            label: 'CONTINUE AS GUEST',
            onPressed: onGuest,
            backgroundColor: const Color(0x331E3A8A),
            textColor: Colors.white,
            borderColor: Colors.white70,
            height: btnH - 8,
            fontSize: guestSize,
          ),
          if (onDownloadApp != null) ...[
            const SizedBox(height: 10),
            WebCtaButton(
              label: 'DOWNLOAD ANDROID APP',
              onPressed: onDownloadApp!,
              backgroundColor: const Color(0xFF0F766E),
              textColor: Colors.white,
              borderColor: Colors.white54,
              height: btnH - 8,
              fontSize: guestSize,
            ),
          ],
          if (kDebugMode) ...[
            const SizedBox(height: 8),
            TextButton(
              onPressed: onTestConnection,
              child: Text(
                'TEST BACKEND CONNECTION',
                style: WebTypography.roboto(
                  color: const Color(0xB3FFFFFF),
                  fontSize: 10,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 1,
                ),
              ),
            ),
          ],
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ElevatedButton(
          onPressed: onGetStarted,
          style: ElevatedButton.styleFrom(
            backgroundColor: Colors.white,
            foregroundColor: const Color(0xFF0D9488),
            minimumSize: Size(double.infinity, btnH),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
            elevation: 6,
          ),
          child: Text(
            'GET STARTED',
            style: TextStyle(
              fontSize: primarySize,
              fontWeight: FontWeight.w900,
              letterSpacing: 1.5,
              color: const Color(0xFF0D9488),
            ),
          ),
        ),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: onGuest,
          style: OutlinedButton.styleFrom(
            foregroundColor: Colors.white,
            side: const BorderSide(color: Colors.white70, width: 2),
            minimumSize: Size(double.infinity, btnH - 8),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(28)),
          ),
          child: Text(
            'CONTINUE AS GUEST',
            style: TextStyle(
              fontSize: guestSize,
              fontWeight: FontWeight.w900,
              letterSpacing: 1.2,
              color: Colors.white,
            ),
          ),
        ),
        if (kDebugMode) ...[
          const SizedBox(height: 8),
          TextButton(
            onPressed: onTestConnection,
            child: const Text(
              'TEST BACKEND CONNECTION',
              style: TextStyle(
                color: Color(0xB3FFFFFF),
                fontSize: 10,
                fontWeight: FontWeight.w800,
                letterSpacing: 1,
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _FeaturesBlock extends StatelessWidget {
  final bool compact;

  const _FeaturesBlock({required this.compact});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Row(
        children: const [
          Expanded(child: _FeatureChip(icon: LucideIcons.users, label: 'Queue')),
          Expanded(child: _FeatureChip(icon: LucideIcons.trendingUp, label: 'Stats')),
          Expanded(child: _FeatureChip(icon: LucideIcons.sparkles, label: 'Rewards')),
        ],
      ),
    );
  }
}

class _FeatureChip extends StatelessWidget {
  final IconData icon;
  final String label;

  const _FeatureChip({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 52,
          height: 52,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: const Color(0x1AFFFFFF),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: const Color(0x33FFFFFF)),
          ),
          child: Icon(icon, color: Colors.white, size: 22),
        ),
        const SizedBox(height: 8),
        Text(
          label,
          textAlign: TextAlign.center,
          style: WebTypography.roboto(
            color: Colors.white,
            fontSize: 11,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.3,
          ),
        ),
      ],
    );
  }
}
