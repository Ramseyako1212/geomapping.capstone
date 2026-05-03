import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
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

  @override
  void initState() {
    super.initState();
    _initializeApp();
  }

  Future<void> _initializeApp() async {
    try {
      if (!mounted) return;
      setState(() {
        _isChecking = true;
        _statusMessage = "Securing Location...";
      });

      final hasLocation = await _checkLocation();
      if (!hasLocation) {
        if (mounted) {
          setState(() => _isChecking = false);
        }
        return;
      }

      if (!mounted) return;

      // Check maintenance status
      setState(() => _statusMessage = "Verifying System State...");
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

      // Check existing session
      setState(() => _statusMessage = "Establishing Session...");
      await _checkExistingSession();
    } catch (e) {
      debugPrint('Initialization failed: $e');
      if (mounted) {
        setState(() {
          _isChecking = false;
        });
      }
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

  void _showLocError(String title, String msg, {bool openSettings = false}) {
    if (!mounted) return;
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
        content: Text(msg),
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
              // Restart initialization after user returns
              if (mounted) {
                _initializeApp();
              }
            },
            child: const Text('RETRY / SETTINGS', style: TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
  }

  Future<void> _checkExistingSession() async {
    try {
      final token = await AuthService().getAuthToken();

      if (!mounted) return;

      if (token != null && token.isNotEmpty) {
        final role = await AuthService().getUserRole();

        if (!mounted) return;

        debugPrint('[Auth] Session found with role: $role');

        switch (role) {
          case 'owner':
            await Navigator.of(context).pushReplacementNamed('/owner-dashboard');
            break;
          case 'customer':
          default:
            await Navigator.of(context).pushReplacementNamed('/user-dashboard');
        }
      } else {
        debugPrint('[Auth] No existing session found');
        if (mounted) {
          setState(() {
            _isChecking = false;
          });
        }
      }
    } catch (e) {
      debugPrint('Session check error: $e');
      if (mounted) {
        setState(() {
          _isChecking = false;
        });
      }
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
                _statusMessage,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 10,
                  fontWeight: FontWeight.w900,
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
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [
              Color(0xFF065F46), // Deep Emerald Top
              Color(0xFF0D9488), // Brand Teal
              Color(0xFF1E3A8A), // Deep Blue Bottom
            ],
          ),
        ),
        child: SafeArea(
          child: Column(
            children: [
              const Spacer(flex: 2),
              // Logo Section
              Column(
                children: [
                  Container(
                    width: 110,
                    height: 110,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(32),
                      boxShadow: [
                        BoxShadow(
                          color: Colors.black.withOpacity(0.2),
                          blurRadius: 40,
                          offset: const Offset(0, 15),
                        ),
                      ],
                    ),
                    child: const Icon(
                      LucideIcons.car,
                      color: Color(0xFF0D9488),
                      size: 56,
                    ),
                  ),
                  const SizedBox(height: 32),
                  const Text(
                    'WASHQUEUE',
                    style: TextStyle(
                      color: Colors.white,
                      fontSize: 42,
                      fontWeight: FontWeight.w900,
                      letterSpacing: -1.5,
                      fontStyle: FontStyle.italic,
                    ),
                  ),
                  const Text(
                    'Precision Fleet Service',
                    style: TextStyle(
                      color: Colors.white70,
                      fontSize: 16,
                      fontWeight: FontWeight.w500,
                      letterSpacing: 3,
                    ),
                  ),
                ],
              ),

              const Spacer(flex: 1),

              // Features List
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 50),
                child: Column(
                  children: [
                    _FeatureItem(
                      icon: LucideIcons.users,
                      title: 'Queue Management',
                      subtitle: 'Real-time status tracking',
                    ),
                    const SizedBox(height: 24),
                    _FeatureItem(
                      icon: LucideIcons.trendingUp,
                      title: 'Performance Stats',
                      subtitle: 'Detailed business insights',
                    ),
                    const SizedBox(height: 24),
                    _FeatureItem(
                      icon: LucideIcons.sparkles,
                      title: 'Loyalty Rewards',
                      subtitle: 'Earn points every service',
                    ),
                  ],
                ),
              ),

              const Spacer(flex: 2),

              // Action Buttons
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 40),
                child: Column(
                  children: [
                    ElevatedButton(
                      onPressed: () {
                        Navigator.pushNamed(context, '/role-selection');
                      },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.white,
                        foregroundColor: const Color(0xFF0D9488),
                        minimumSize: const Size(double.infinity, 72),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(30),
                        ),
                        elevation: 10,
                        shadowColor: const Color(0xFF0D9488).withOpacity(0.5),
                      ),
                      child: const Text(
                        'GET STARTED',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w900, 
                          letterSpacing: 2,
                        ),
                      ),
                    ),
                    const SizedBox(height: 20),
                    TextButton(
                      onPressed: () {
                        Navigator.pushNamed(context, '/test-connection');
                      },
                      child: const Text(
                        'TEST BACKEND CONNECTION',
                        style: TextStyle(
                          color: Colors.white38,
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                          letterSpacing: 1.5,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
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
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white.withOpacity(0.08),
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: Colors.white.withOpacity(0.1)),
          ),
          child: Icon(icon, color: Colors.white, size: 24),
        ),
        const SizedBox(width: 20),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w900,
                  fontSize: 16,
                  letterSpacing: 0.5,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: TextStyle(
                  color: Colors.white.withOpacity(0.5),
                  fontSize: 13,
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
