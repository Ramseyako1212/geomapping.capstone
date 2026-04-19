import 'package:flutter/material.dart';
import 'screens/auth/welcome_screen.dart';
import 'screens/auth/role_selection_screen.dart';
import 'screens/customer/customer_main_navigator.dart';
import 'screens/customer/customer_feedback_screen.dart';
import 'screens/owner/employee_management_screen.dart';
import 'owner_dashboard_screen.dart';

void main() => runApp(const MyApp());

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
        '/owner-dashboard': (context) => const OwnerDashboardScreen(),
        '/user-dashboard': (context) => const CustomerMainNavigator(),
        '/employee-management': (context) => const EmployeeManagementScreen(),
        '/feedback': (context) => const CustomerFeedbackScreen(),
      },
    );
  }
}
