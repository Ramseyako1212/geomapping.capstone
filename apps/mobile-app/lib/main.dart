import 'dart:async';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'screens/auth/welcome_screen.dart';
import 'screens/auth/role_selection_screen.dart';
import 'screens/auth/login_screen.dart';
import 'screens/auth/register_screen.dart';
import 'screens/auth/forgot_password_screen.dart';
import 'screens/auth/reset_password_screen.dart';
import 'screens/auth/profile_setup_screen.dart';
import 'screens/auth/otp_verification_screen.dart';
import 'screens/auth/connection_test_screen.dart';
import 'screens/customer/customer_main_navigator.dart';
import 'screens/customer/customer_feedback_screen.dart';
import 'screens/owner/staff_management_screen.dart';
import 'screens/owner/shop_registration_screen.dart';
import 'screens/owner/pending_approval_screen.dart';
import 'screens/owner/bookings_management_screen.dart';
import 'owner_dashboard_screen.dart';
import 'services/supabase_service.dart';
import 'config/backend_config.dart';
import 'utils/app_messenger.dart';
import 'utils/web_typography.dart';
import 'utils/app_routes.dart';
import 'services/local_notification_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await WebTypography.ensureLoaded();
  try {
    await SupabaseService.initialize();
  } catch (e) {
    debugPrint('Supabase initialization failed, continuing app startup: $e');
  }

  BackendConfig.discoverBackend();
  runApp(const MyApp());
  unawaited(LocalNotificationService().init());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      scaffoldMessengerKey: AppMessenger.key,
      title: 'WASHQUEUE Fleet',
      builder: (context, child) {
        final mq = MediaQuery.of(context);
        return MediaQuery(
          data: mq.copyWith(
            textScaler: mq.textScaler.clamp(maxScaleFactor: 1.1),
          ),
          child: child ?? const SizedBox.shrink(),
        );
      },
      theme: WebTypography.theme(ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0D9488),
          primary: const Color(0xFF0D9488),
          secondary: const Color(0xFF1E3A8A),
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: const Color(0xFFF8FAFC),
        fontFamily: kIsWeb ? null : 'Inter',
        appBarTheme: const AppBarTheme(
          backgroundColor: Colors.white,
          foregroundColor: Color(0xFF0F172A),
          elevation: 0,
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: Colors.white,
          labelStyle: const TextStyle(color: Color(0xFF64748B)),
          hintStyle: const TextStyle(color: Color(0xFF94A3B8)),
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: const BorderSide(color: Color(0xFF0D9488), width: 2),
          ),
        ),
        textTheme: const TextTheme(
          bodyLarge: TextStyle(color: Color(0xFF0F172A)),
          bodyMedium: TextStyle(color: Color(0xFF0F172A)),
        ),
        elevatedButtonTheme: ElevatedButtonThemeData(
          style: ElevatedButton.styleFrom(
            backgroundColor: const Color(0xFF0D9488),
            foregroundColor: Colors.white,
            alignment: Alignment.center,
            padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 24),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
            textStyle: const TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1.2, height: 1.2),
          ),
        ),
      )),
      initialRoute: kIsWeb ? webInitialRouteFromFragment(Uri.base.fragment) : '/',
      onGenerateRoute: (settings) {
        final path = appRouteNameFromSettings(settings.name);
        final builder = _appRoutes[path];
        if (builder == null) return null;
        return MaterialPageRoute<void>(
          builder: builder,
          settings: settings,
        );
      },
      routes: _appRoutes,
    );
  }
}

final Map<String, WidgetBuilder> _appRoutes = {
  '/': (context) => const WelcomeScreen(),
  '/role-selection': (context) => const RoleSelectionScreen(),
  '/login': (context) => const LoginScreen(),
  '/register': (context) => const RegisterScreen(),
  '/forgot-password': (context) => const ForgotPasswordScreen(),
  '/reset-password': (context) => const ResetPasswordScreen(),
  '/profile-setup': (context) => const ProfileSetupScreen(),
  '/otp-verification': (context) => const OtpVerificationScreen(),
  '/verify-email': (context) => const OtpVerificationScreen(),
  '/test-connection': (context) => const ConnectionTestScreen(),
  '/owner-dashboard': (context) => const OwnerDashboardScreen(),
  '/owner-shop-registration': (context) => const ShopRegistrationScreen(),
  '/owner-pending-approval': (context) => const PendingApprovalScreen(),
  '/owner-bookings': (context) => const BookingsManagementScreen(),
  '/user-dashboard': (context) => const CustomerMainNavigator(),
  '/employee-management': (context) => const StaffManagementScreen(),
  '/feedback': (context) => const CustomerFeedbackScreen(),
};
