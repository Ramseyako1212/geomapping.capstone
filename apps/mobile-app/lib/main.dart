import 'package:flutter/material.dart';
import 'screens/auth/welcome_screen.dart';
import 'screens/auth/role_selection_screen.dart';
import 'screens/auth/login_screen.dart';
import 'screens/auth/register_screen.dart';
import 'screens/auth/profile_setup_screen.dart';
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

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await SupabaseService.initialize();
  } catch (e) {
    debugPrint('Supabase initialization failed, continuing app startup: $e');
  }
  
  // Start backend discovery in the background
  // We don't 'await' it here to avoid blocking app startup
  BackendConfig.discoverBackend();
  
  runApp(const MyApp());
}

class MyApp extends StatelessWidget {
  const MyApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'WASHQUEUE Fleet',
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0D9488),
          primary: const Color(0xFF0D9488),
          secondary: const Color(0xFF1E3A8A),
          surface: const Color(0xFF0F172A),
          onSurface: Colors.white,
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: const Color(0xFF0F172A),
        fontFamily: 'Inter',
        // Fix for invisible text in TextFields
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
          // Ensure default text in inputs is dark
          bodyLarge: TextStyle(color: Color(0xFF0F172A)),
          bodyMedium: TextStyle(color: Color(0xFF0F172A)),
        ).apply(
          // But keep other text white where appropriate
          displayColor: Colors.white,
          // bodyColor: Colors.white, // Removing this as it overrides input text
        ),
        elevatedButtonTheme: ElevatedButtonThemeData(
          style: ElevatedButton.styleFrom(
            backgroundColor: Colors.white,
            foregroundColor: const Color(0xFF065F46),
            padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 32),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
            textStyle: const TextStyle(fontWeight: FontWeight.w900, letterSpacing: 1.2),
          ),
        ),
      ),
      // Set the Welcome Screen as the starting point
      initialRoute: '/',
      routes: {
        '/': (context) => const WelcomeScreen(),
        '/role-selection': (context) => const RoleSelectionScreen(),
        '/login': (context) => const LoginScreen(),
        '/register': (context) => const RegisterScreen(),
        '/profile-setup': (context) => const ProfileSetupScreen(),
        '/test-connection': (context) => const ConnectionTestScreen(),
        '/owner-dashboard': (context) => const OwnerDashboardScreen(),
        '/owner-shop-registration': (context) => const ShopRegistrationScreen(),
        '/owner-pending-approval': (context) => const PendingApprovalScreen(),
        '/owner-bookings': (context) => const BookingsManagementScreen(),
        '/user-dashboard': (context) => const CustomerMainNavigator(),
        '/employee-management': (context) => const StaffManagementScreen(),
        '/feedback': (context) => const CustomerFeedbackScreen(),
      },
    );
  }
}
