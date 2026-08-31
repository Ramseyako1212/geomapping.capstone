import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../widgets/web_cta_button.dart';

class RoleSelectionScreen extends StatefulWidget {
  const RoleSelectionScreen({super.key});

  @override
  State<RoleSelectionScreen> createState() => _RoleSelectionScreenState();
}

class _RoleSelectionScreenState extends State<RoleSelectionScreen> {
  String? selectedRole;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        leading: IconButton(
          icon: const Icon(LucideIcons.arrowLeft, color: Color(0xFF0F172A)),
          onPressed: () => Navigator.pop(context),
        ),
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: const Text(
          'SELECT ROLE',
          style: TextStyle(
            color: Color(0xFF0F172A),
            fontSize: 14,
            fontWeight: FontWeight.w900,
            letterSpacing: 2,
          ),
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 8, 24, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'CHOOSE YOUR\nIDENTITY',
                style: TextStyle(
                  fontSize: 32,
                  fontStyle: FontStyle.italic,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF0F172A),
                  height: 1,
                ),
              ),
              const SizedBox(height: 8),
              const Text(
                'HELP US PERSONALIZE YOUR FLEET EXPERIENCE',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.bold,
                  letterSpacing: 1,
                  color: Color(0xFF64748B),
                ),
              ),
              const SizedBox(height: 40),
              _RoleCard(
                title: 'BUSINESS OWNER',
                description: 'Manage car wash stations, view stats, and handle queues.',
                icon: LucideIcons.briefcase,
                isSelected: selectedRole == 'owner',
                onTap: () => setState(() => selectedRole = 'owner'),
              ),
              const SizedBox(height: 16),
              _RoleCard(
                title: 'CONSUMER',
                description: 'Park your cars, track services, and earn loyalty points.',
                icon: LucideIcons.user,
                isSelected: selectedRole == 'customer',
                onTap: () => setState(() => selectedRole = 'customer'),
              ),
              const Spacer(),
              WebCtaButton(
                label: selectedRole == null
                    ? 'SELECT A ROLE'
                    : 'SIGN UP AS ${selectedRole!.toUpperCase()}',
                onPressed: selectedRole == null
                    ? null
                    : () {
                        Navigator.pushNamed(
                          context,
                          '/register',
                          arguments: selectedRole,
                        );
                      },
                backgroundColor: const Color(0xFF0D9488),
                textColor: Colors.white,
                height: 56,
                fontSize: 14,
                wrapLabel: true,
              ),
              const SizedBox(height: 12),
              WebCtaButton(
                label: 'ALREADY HAVE AN ACCOUNT? SIGN IN',
                onPressed: () => Navigator.pushNamed(
                  context,
                  '/login',
                  arguments: selectedRole ?? 'customer',
                ),
                backgroundColor: Colors.white,
                textColor: const Color(0xFF0D9488),
                borderColor: const Color(0xFF0D9488),
                height: 56,
                fontSize: 13,
                wrapLabel: true,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RoleCard extends StatelessWidget {
  final String title;
  final String description;
  final IconData icon;
  final bool isSelected;
  final VoidCallback onTap;

  const _RoleCard({
    required this.title,
    required this.description,
    required this.icon,
    required this.isSelected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(24),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: const EdgeInsets.all(24),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0xFFDDF4E6).withOpacity(0.5) : Colors.white,
          borderRadius: BorderRadius.circular(24),
          border: Border.all(
            color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFE2E8F0),
            width: isSelected ? 2 : 1,
          ),
          boxShadow: [
            if (isSelected)
              BoxShadow(
                color: const Color(0xFF0D9488).withOpacity(0.1),
                blurRadius: 20,
                offset: const Offset(0, 10),
              ),
          ],
        ),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFF1F5F9),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Icon(
                icon,
                color: isSelected ? Colors.white : const Color(0xFF64748B),
                size: 24,
              ),
            ),
            const SizedBox(width: 20),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w900,
                      color: isSelected ? const Color(0xFF0D9488) : const Color(0xFF0F172A),
                      letterSpacing: 1,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    description,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w500,
                      color: isSelected ? const Color(0xFF0D9488).withOpacity(0.7) : const Color(0xFF94A3B8),
                      height: 1.4,
                    ),
                  ),
                ],
              ),
            ),
            if (isSelected)
              const Icon(LucideIcons.checkCircle, color: Color(0xFF0D9488), size: 20),
          ],
        ),
      ),
    );
  }
}
