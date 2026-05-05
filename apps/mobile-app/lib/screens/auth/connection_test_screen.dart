import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/supabase_service.dart';
import '../../config/backend_config.dart';

class ConnectionTestScreen extends StatefulWidget {
  const ConnectionTestScreen({super.key});

  @override
  State<ConnectionTestScreen> createState() => _ConnectionTestScreenState();
}

class _ConnectionTestScreenState extends State<ConnectionTestScreen> {
  late Future<Map<String, dynamic>> _connectionTest;
  final TextEditingController _ipController = TextEditingController();

  @override
  void initState() {
    super.initState();
    _ipController.text = BackendConfig.currentIp;
    _connectionTest = SupabaseService().testBackendConnection();
  }

  @override
  void dispose() {
    _ipController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF0F172A),
      appBar: AppBar(
        title: const Text('Network Configuration', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
        backgroundColor: Colors.transparent,
        elevation: 0,
        iconTheme: const IconThemeData(color: Colors.white),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          children: [
            // Current Configuration Card
            Container(
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                color: Colors.white.withOpacity(0.05),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: Colors.white.withOpacity(0.1)),
              ),
              child: Column(
                children: [
                  const Text(
                    'Manual IP Configuration',
                    style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'If automatic discovery fails (e.g. at school), enter your computer\'s IP address manually.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.white70, fontSize: 12),
                  ),
                  const SizedBox(height: 20),
                  TextField(
                    controller: _ipController,
                    style: const TextStyle(color: Colors.white),
                    decoration: InputDecoration(
                      labelText: 'Server IP Address',
                      labelStyle: const TextStyle(color: Color(0xFF0D9488)),
                      hintText: 'e.g. 10.31.205.61',
                      hintStyle: TextStyle(color: Colors.white.withOpacity(0.3)),
                      prefixIcon: const Icon(LucideIcons.server, color: Color(0xFF0D9488)),
                      filled: true,
                      fillColor: Colors.white.withOpacity(0.05),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton.icon(
                    onPressed: () async {
                      await BackendConfig.setCustomIp(_ipController.text.trim());
                      setState(() {
                        _connectionTest = SupabaseService().testBackendConnection();
                      });
                      if (mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('Configuration saved! Testing...'), backgroundColor: Color(0xFF0D9488)),
                        );
                      }
                    },
                    icon: const Icon(LucideIcons.save, size: 18),
                    label: const Text('SAVE & TEST'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      foregroundColor: Colors.white,
                      minimumSize: const Size(double.infinity, 50),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                ],
              ),
            ),

            const SizedBox(height: 32),

            // Connection Status
            FutureBuilder<Map<String, dynamic>>(
              future: _connectionTest,
              builder: (context, snapshot) {
                if (snapshot.connectionState == ConnectionState.waiting) {
                  return const Column(
                    children: [
                      CircularProgressIndicator(color: Color(0xFF0D9488)),
                      SizedBox(height: 16),
                      Text('Probing backend...', style: TextStyle(color: Colors.white70)),
                    ],
                  );
                }

                final result = snapshot.data ?? {};
                final isConnected = result['status'] == 'connected';

                return Column(
                  children: [
                    Icon(
                      isConnected ? LucideIcons.checkCircle : LucideIcons.alertTriangle,
                      color: isConnected ? const Color(0xFF10B981) : const Color(0xFFF59E0B),
                      size: 64,
                    ),
                    const SizedBox(height: 16),
                    Text(
                      isConnected ? 'Connection Successful' : 'Connection Failed',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.bold,
                        color: isConnected ? const Color(0xFF10B981) : const Color(0xFFF59E0B),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Trying: ${BackendConfig.apiBaseUrl}',
                      style: const TextStyle(color: Colors.white30, fontSize: 12, fontFamily: 'monospace'),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      result['message'] ?? 'Unable to reach backend server.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white70),
                    ),
                    if (!isConnected) ...[
                      const SizedBox(height: 24),
                      const Text(
                        'Troubleshooting:',
                        style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold),
                      ),
                      const SizedBox(height: 8),
                      _tip('Ensure your PC and phone are on the same Wi-Fi.'),
                      _tip('Verify your PC\'s IP using "ipconfig" in CMD.'),
                      _tip('Check if port 3001 is allowed in Windows Firewall.'),
                    ],
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _tip(String text) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(LucideIcons.check, size: 14, color: Color(0xFF0D9488)),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: const TextStyle(color: Colors.white60, fontSize: 12))),
        ],
      ),
    );
  }
}
