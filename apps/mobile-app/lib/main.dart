import 'package:flutter/material.dart';
import 'screens/auth/welcome_screen.dart';
import 'screens/auth/role_selection_screen.dart';
import 'screens/auth/login_screen.dart';
import 'screens/auth/register_screen.dart';
import 'screens/auth/profile_setup_screen.dart';
import 'screens/auth/connection_test_screen.dart';
import 'screens/customer/customer_main_navigator.dart';
import 'screens/customer/customer_feedback_screen.dart';
import 'screens/owner/employee_management_screen.dart';
import 'owner_dashboard_screen.dart';
import 'services/supabase_service.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SupabaseService.initialize();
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
        primaryColor: const Color(0xFF0D9488),
        fontFamily: 'Poppins',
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
        '/user-dashboard': (context) => const CustomerMainNavigator(),
        '/employee-management': (context) => const EmployeeManagementScreen(),
        '/feedback': (context) => const CustomerFeedbackScreen(),
      },
    );
  }
}
