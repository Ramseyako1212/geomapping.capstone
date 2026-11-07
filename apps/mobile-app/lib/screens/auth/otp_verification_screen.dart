import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../utils/auth_navigation.dart';

class OtpVerificationScreen extends StatefulWidget {
  const OtpVerificationScreen({super.key});

  @override
  State<OtpVerificationScreen> createState() => _OtpVerificationScreenState();
}

class _OtpVerificationScreenState extends State<OtpVerificationScreen> {
  final List<TextEditingController> _controllers =
      List.generate(6, (_) => TextEditingController());
  final List<FocusNode> _focusNodes = List.generate(6, (_) => FocusNode());

  final _authService = AuthService();
  bool _isLoading = false;
  String? _errorMessage;
  String? _successMessage;

  String _email = '';
  String _role = 'customer';

  int _resendCountdown = 30;
  Timer? _timer;
  bool _canResend = false;
  bool _hasAutoVerified = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final args = ModalRoute.of(context)?.settings.arguments as Map<String, dynamic>?;
    String? token;
    String? email;
    String? role;

    if (args != null) {
      email = (args['email'] ?? '').toString();
      role = (args['role'] ?? 'customer').toString();
    }

    if (email == null || email.isEmpty) {
      email = Uri.base.queryParameters['email'];
    }
    if (token == null || token.isEmpty) {
      token = Uri.base.queryParameters['token'] ?? Uri.base.queryParameters['code'] ?? Uri.base.queryParameters['otp'];
    }

    if ((email == null || email.isEmpty || token == null || token.isEmpty) && Uri.base.fragment.contains('=')) {
      final frag = Uri.base.fragment;
      final qIndex = frag.indexOf('?');
      if (qIndex >= 0) {
        final qs = Uri.splitQueryString(frag.substring(qIndex + 1));
        email ??= qs['email'];
        token ??= qs['token'] ?? qs['code'] ?? qs['otp'];
        role ??= qs['role'];
      }
    }

    if (email != null && email.trim().isNotEmpty) {
      _email = email.trim();
    }
    if (role != null && role.trim().isNotEmpty) {
      _role = role.trim();
    }

    if (token != null && token.trim().length == 6 && _controllers[0].text.isEmpty) {
      final cleanToken = token.trim();
      for (int i = 0; i < 6; i++) {
        _controllers[i].text = cleanToken[i];
      }
      if (_email.isNotEmpty && !_hasAutoVerified) {
        _hasAutoVerified = true;
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && !_isLoading) {
            _handleVerifyOtp();
          }
        });
      }
    }
    _startResendTimer();
  }

  void _startResendTimer() {
    _timer?.cancel();
    setState(() {
      _resendCountdown = 30;
      _canResend = false;
    });
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (_resendCountdown <= 1) {
        timer.cancel();
        if (mounted) {
          setState(() {
            _canResend = true;
            _resendCountdown = 0;
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _resendCountdown--;
          });
        }
      }
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    for (var c in _controllers) {
      c.dispose();
    }
    for (var f in _focusNodes) {
      f.dispose();
    }
    super.dispose();
  }

  String get _otpCode => _controllers.map((c) => c.text).join();

  Future<void> _handleVerifyOtp() async {
    final code = _otpCode.trim();
    if (code.length != 6) {
      setState(() => _errorMessage = 'Please enter all 6 digits of the OTP code.');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
      _successMessage = null;
    });

    final result = await _authService.verifyOtp(
      email: _email,
      otp: code,
    );

    if (!mounted) return;

    if (result['status'] == 'success') {
      setState(() => _successMessage = 'Email verified successfully!');
      await Future.delayed(const Duration(milliseconds: 600));
      if (!mounted) return;

      final role = (result['user']?['role'] ?? _role).toString().toLowerCase();
      if (result['needsProfileSetup'] == true) {
        navigateAfterAuth(
          context,
          '/profile-setup',
          arguments: {
            'user': result['user'],
            'token': result['token'],
            'role': role,
          },
        );
      } else if (role == 'owner') {
        navigateAfterAuth(context, '/owner-dashboard');
      } else {
        navigateAfterAuth(context, '/user-dashboard');
      }
    } else {
      setState(() => _errorMessage = result['message'] ?? 'OTP verification failed');
    }

    setState(() => _isLoading = false);
  }

  Future<void> _handleResendOtp() async {
    if (!_canResend || _email.isEmpty) return;

    setState(() {
      _isLoading = true;
      _errorMessage = null;
      _successMessage = null;
    });

    final result = await _authService.resendOtp(email: _email);

    if (!mounted) return;

    if (result['status'] == 'success') {
      setState(() => _successMessage = result['message']?.toString() ?? 'A new 6-digit OTP code was sent to $_email');
      final devCode = (result['dev_otp_code'] ?? result['verification_code'])?.toString();
      if (devCode != null && devCode.length == 6) {
        for (int i = 0; i < 6; i++) {
          _controllers[i].text = devCode[i];
        }
      }
      _startResendTimer();
    } else {
      setState(() => _errorMessage = result['message'] ?? 'Failed to resend OTP code');
    }

    setState(() => _isLoading = false);
  }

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
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24.0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text(
                'Verify Your\nEmail',
                style: TextStyle(
                  fontSize: 32,
                  fontWeight: FontWeight.w900,
                  fontStyle: FontStyle.italic,
                  color: Color(0xFF0F172A),
                  height: 1,
                ),
              ),
              const SizedBox(height: 12),
              Text(
                _email.isNotEmpty
                    ? 'We sent a 6-digit OTP code to\n$_email'
                    : 'Enter the 6-digit OTP code sent to your email address to confirm it is legit.',
                style: const TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: Color(0xFF64748B),
                  height: 1.4,
                ),
              ),
              const SizedBox(height: 36),

              if (_errorMessage != null)
                Container(
                  margin: const EdgeInsets.only(bottom: 20),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFEF2F2),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: const Color(0xFFFCA5A5)),
                  ),
                  child: Row(
                    children: [
                      const Icon(LucideIcons.alertCircle, color: Color(0xFFEF4444), size: 20),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          _errorMessage!,
                          style: const TextStyle(
                            color: Color(0xFF991B1B),
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

              if (_successMessage != null)
                Container(
                  margin: const EdgeInsets.only(bottom: 20),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF0FDF4),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: const Color(0xFF86EFAC)),
                  ),
                  child: Row(
                    children: [
                      const Icon(LucideIcons.checkCircle2, color: Color(0xFF16A34A), size: 20),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          _successMessage!,
                          style: const TextStyle(
                            color: Color(0xFF166534),
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

              // 6-digit OTP inputs
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: List.generate(6, (index) {
                  return SizedBox(
                    width: 48,
                    height: 56,
                    child: TextField(
                      controller: _controllers[index],
                      focusNode: _focusNodes[index],
                      keyboardType: TextInputType.number,
                      textAlign: TextAlign.center,
                      maxLength: 1,
                      style: const TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.w900,
                        color: Color(0xFF0F172A),
                      ),
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      decoration: InputDecoration(
                        counterText: '',
                        contentPadding: EdgeInsets.zero,
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                        ),
                        enabledBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: const BorderSide(color: Color(0xFFCBD5E1)),
                        ),
                        focusedBorder: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(14),
                          borderSide: const BorderSide(color: Color(0xFF0D9488), width: 2),
                        ),
                      ),
                      onChanged: (value) {
                        if (value.isNotEmpty && index < 5) {
                          _focusNodes[index + 1].requestFocus();
                        } else if (value.isEmpty && index > 0) {
                          _focusNodes[index - 1].requestFocus();
                        }
                        if (_otpCode.length == 6) {
                          _handleVerifyOtp();
                        }
                      },
                    ),
                  );
                }),
              ),
              const SizedBox(height: 32),

              // Verify CTA Button
              SizedBox(
                width: double.infinity,
                height: 56,
                child: ElevatedButton(
                  onPressed: _isLoading ? null : _handleVerifyOtp,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                    elevation: 0,
                  ),
                  child: _isLoading
                      ? const SizedBox(
                          height: 24,
                          width: 24,
                          child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5),
                        )
                      : const Text(
                          'VERIFY OTP',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.bold,
                            letterSpacing: 1.5,
                          ),
                        ),
                ),
              ),
              const SizedBox(height: 24),

              // Resend Code Button
              Center(
                child: TextButton.icon(
                  onPressed: _canResend && !_isLoading ? _handleResendOtp : null,
                  icon: const Icon(LucideIcons.refreshCw, size: 16),
                  label: Text(
                    _canResend
                        ? 'Resend OTP Code'
                        : 'Resend code in ${_resendCountdown}s',
                    style: TextStyle(
                      color: _canResend ? const Color(0xFF0D9488) : const Color(0xFF94A3B8),
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
