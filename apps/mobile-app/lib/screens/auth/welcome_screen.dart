import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../utils/app_messenger.dart';
import '../../utils/responsive.dart';
import '../../utils/web_typography.dart';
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
    // On web/PWA show UI immediately; session check runs in background (slow on ngrok).
    if (kIsWeb) {
      _isChecking = false;
    }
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
        setState(() {
          _isChecking = true;
          _statusMessage = "Securing Location...";
        });
      }

      final hasLocation = await _checkLocation();
      if (!hasLocation) {
        if (mounted && !kIsWeb) setState(() => _isChecking = false);
        return;
      }

      if (!mounted) return;

      if (!kIsWeb) {
        setState(() => _statusMessage = "Verifying System State...");
      }
      final maintenance = await AuthService().checkMaintenanceStatus();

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
        perm = await Geolocator.requestPermission();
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
      Navigator.pushReplacementNamed(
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
      Navigator.pushReplacementNamed(context, '/owner-dashboard');
    } else {
      Navigator.pushReplacementNamed(context, '/user-dashboard');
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
            await Navigator.of(context).pushReplacementNamed('/owner-dashboard');
            break;
          case 'customer':
          default:
            await Navigator.of(context).pushReplacementNamed('/user-dashboard');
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
                      Navigator.pushReplacementNamed(context, '/user-dashboard');
                    },
                    onTestConnection: () => Navigator.pushNamed(context, '/test-connection'),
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

  const _WelcomeBody({
    required this.onGetStarted,
    required this.onGuest,
    required this.onTestConnection,
  });

  @override
  Widget build(BuildContext context) {
    final compact = Responsive.isCompact(context);
    final logo = Responsive.value(context, phone: 72.0, tablet: 96.0, desktop: 110.0);
    final titleSize = Responsive.value(context, phone: 26.0, tablet: 34.0, desktop: 40.0);
    final hPad = Responsive.value(context, phone: 16.0, tablet: 24.0, desktop: 32.0);

    final logoBlock = _LogoBlock(logoSize: logo, titleSize: titleSize);
    final actions = _ActionButtons(
      onGetStarted: onGetStarted,
      onGuest: onGuest,
      onTestConnection: onTestConnection,
      compact: compact,
    );
    final features = _FeaturesBlock(compact: compact);

    final actionsFirst = compact || kIsWeb;

    return LayoutBuilder(
      builder: (context, constraints) {
        return SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(hPad, 12, hPad, 24),
          physics: const AlwaysScrollableScrollPhysics(),
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: constraints.maxHeight),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                logoBlock,
                SizedBox(height: compact ? 16 : 28),
                if (actionsFirst) ...[
                  actions,
                  const SizedBox(height: 20),
                  features,
                ] else ...[
                  features,
                  const SizedBox(height: 28),
                  actions,
                ],
                if (kIsWeb && compact)
                  Padding(
                    padding: const EdgeInsets.only(top: 16),
                    child: Text(
                      'Swipe up if buttons are below the screen',
                      textAlign: TextAlign.center,
                      style: WebTypography.roboto(
                        color: Colors.white54,
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _LogoBlock extends StatelessWidget {
  final double logoSize;
  final double titleSize;

  const _LogoBlock({required this.logoSize, required this.titleSize});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Container(
          width: logoSize,
          height: logoSize,
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(logoSize * 0.28),
            boxShadow: const [
              BoxShadow(
                color: Color(0x33000000),
                blurRadius: 24,
                offset: Offset(0, 8),
              ),
            ],
          ),
          child: Icon(LucideIcons.car, color: const Color(0xFF0D9488), size: logoSize * 0.5),
        ),
        SizedBox(height: logoSize * 0.28),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            'WASHQUEUE',
            style: TextStyle(
              color: Colors.white,
              fontSize: titleSize,
              fontWeight: FontWeight.w900,
              letterSpacing: -0.5,
            ),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Precision Fleet Service',
          textAlign: TextAlign.center,
          style: TextStyle(
            color: Colors.white.withValues(alpha: 0.75),
            fontSize: titleSize * 0.38,
            fontWeight: FontWeight.w600,
            letterSpacing: 2,
          ),
        ),
      ],
    );
  }
}

class _ActionButtons extends StatelessWidget {
  final VoidCallback onGetStarted;
  final VoidCallback onGuest;
  final VoidCallback onTestConnection;
  final bool compact;

  const _ActionButtons({
    required this.onGetStarted,
    required this.onGuest,
    required this.onTestConnection,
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
    );
  }
}

class _FeaturesBlock extends StatelessWidget {
  final bool compact;

  const _FeaturesBlock({required this.compact});

  @override
  Widget build(BuildContext context) {
    if (compact) {
      return Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: const [
          _FeatureChip(icon: LucideIcons.users, label: 'Queue'),
          _FeatureChip(icon: LucideIcons.trendingUp, label: 'Stats'),
          _FeatureChip(icon: LucideIcons.sparkles, label: 'Rewards'),
        ],
      );
    }
    return const Column(
      children: [
        _FeatureItem(
          icon: LucideIcons.users,
          title: 'Queue Management',
          subtitle: 'Real-time status tracking',
        ),
        SizedBox(height: 16),
        _FeatureItem(
          icon: LucideIcons.trendingUp,
          title: 'Performance Stats',
          subtitle: 'Detailed business insights',
        ),
        SizedBox(height: 16),
        _FeatureItem(
          icon: LucideIcons.sparkles,
          title: 'Loyalty Rewards',
          subtitle: 'Earn points every service',
        ),
      ],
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
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: const Color(0x14FFFFFF),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: const Color(0x1FFFFFFF)),
          ),
          child: Icon(icon, color: Colors.white, size: 20),
        ),
        const SizedBox(height: 6),
        Text(
          label,
          style: WebTypography.roboto(
            color: Colors.white,
            fontSize: 10,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }
}

class _FeatureItem extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;

  const _FeatureItem({
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: const Color(0x14FFFFFF),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: const Color(0x1FFFFFFF)),
          ),
          child: Icon(icon, color: Colors.white, size: 22),
        ),
        const SizedBox(width: 16),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: WebTypography.roboto(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                  fontSize: 15,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: WebTypography.roboto(
                  color: const Color(0x99FFFFFF),
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
