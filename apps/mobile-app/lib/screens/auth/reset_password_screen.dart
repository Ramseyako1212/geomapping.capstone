import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../services/auth_service.dart';
import '../../utils/responsive.dart';
import '../../widgets/auth_status_view.dart';

class ResetPasswordScreen extends StatefulWidget {
  const ResetPasswordScreen({super.key});

  @override
  State<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends State<ResetPasswordScreen> {
  final _tokenController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();
  final _formKey = GlobalKey<FormState>();
  final _authService = AuthService();

  bool _isLoading = false;
  bool _validating = true;
  bool _tokenValid = false;
  bool _tokenCheckFailed = false;
  bool _success = false;
  bool _obscure = true;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _bootstrapToken());
  }

  Future<void> _bootstrapToken() async {
    String? token;

    final arg = ModalRoute.of(context)?.settings.arguments;
    if (arg is String && arg.trim().isNotEmpty) {
      final raw = arg.trim();
      if (raw.startsWith('http')) {
        token = Uri.tryParse(raw)?.queryParameters['token'];
      } else {
        token = raw;
      }
    }

    token ??= Uri.base.queryParameters['token'];
    if ((token == null || token.isEmpty) && Uri.base.fragment.contains('token=')) {
      final frag = Uri.base.fragment;
      final qIndex = frag.indexOf('?');
      if (qIndex >= 0) {
        token = Uri.splitQueryString(frag.substring(qIndex + 1))['token'];
      }
    }

    if (token != null && token.isNotEmpty) {
      _tokenController.text = token;
      await _validateToken(token);
    } else {
      setState(() {
        _validating = false;
        _tokenValid = false;
      });
    }
  }

  Future<void> _validateToken(String token) async {
    setState(() {
      _validating = true;
      _errorMessage = null;
    });
    final result = await _authService.validateResetToken(token);
    if (!mounted) return;
    setState(() {
      _validating = false;
      _tokenValid = result['valid'] == true;
      _tokenCheckFailed = !_tokenValid;
      if (!_tokenValid) {
        _errorMessage = result['error']?.toString() ??
            result['message']?.toString() ??
            'Reset link is invalid or expired';
      }
    });
  }

  Future<void> _handleSubmit() async {
    if (!_formKey.currentState!.validate()) return;
    final token = _tokenController.text.trim();
    if (token.isEmpty) {
      setState(() => _errorMessage = 'Paste the reset token from your email link');
      return;
    }

    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });

    if (!_tokenValid) {
      await _validateToken(token);
      if (!_tokenValid) {
        setState(() => _isLoading = false);
        return;
      }
    }

    final result = await _authService.resetPassword(
      token: token,
      newPassword: _passwordController.text,
      confirmPassword: _confirmController.text,
    );

    if (!mounted) return;
    setState(() {
      _isLoading = false;
      if (result['status'] == 'success') {
        _success = true;
      } else {
        _errorMessage = result['message']?.toString() ?? 'Reset failed';
      }
    });
  }

  String? _validatePassword(String? value) {
    final v = value ?? '';
    if (v.length < 8) return 'At least 8 characters';
    if (!RegExp(r'[A-Z]').hasMatch(v)) return 'Include 1 uppercase letter';
    if (!RegExp(r'[0-9]').hasMatch(v)) return 'Include 1 number';
    return null;
  }

  @override
  void dispose() {
    _tokenController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  InputDecoration _fieldDecoration({
    required String label,
    String? hint,
    Widget? prefixIcon,
    Widget? suffixIcon,
  }) {
    return InputDecoration(
      labelText: label,
      hintText: hint,
      prefixIcon: prefixIcon,
      suffixIcon: suffixIcon,
      filled: true,
      fillColor: const Color(0xFFF8FAFC),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Color(0xFFE2E8F0)),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Color(0xFF0D9488), width: 1.5),
      ),
    );
  }

  void _goLogin() {
    Navigator.of(context).pushNamedAndRemoveUntil('/login', (r) => false);
  }

  @override
  Widget build(BuildContext context) {
    final showChrome = !_success;

    return Scaffold(
      backgroundColor: Colors.white,
      appBar: showChrome
          ? AppBar(
              backgroundColor: Colors.white,
              elevation: 0,
              centerTitle: true,
              title: const Text(
                'Reset password',
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: 17,
                  color: Color(0xFF0F172A),
                ),
              ),
              leading: IconButton(
                icon: const Icon(LucideIcons.arrowLeft, color: Color(0xFF0F172A)),
                onPressed: _goLogin,
              ),
            )
          : null,
      body: SafeArea(
        child: _validating
            ? const Center(
                child: CircularProgressIndicator(color: Color(0xFF0D9488)),
              )
            : _success
                ? _buildSuccess()
                : _tokenCheckFailed
                    ? _buildInvalidLink()
                    : _buildForm(),
      ),
    );
  }

  Widget _buildSuccess() {
    return AuthStatusView(
      icon: LucideIcons.check,
      title: 'Password updated',
      message: const Text(
        'Your new password is ready.\nYou can sign in now.',
        textAlign: TextAlign.center,
      ),
      primaryAction: ElevatedButton(
        onPressed: _goLogin,
        style: authPrimaryButtonStyle(),
        child: const Text('Back to login', style: authPrimaryButtonTextStyle),
      ),
    );
  }

  Widget _buildInvalidLink() {
    return AuthStatusView(
      icon: LucideIcons.link2Off,
      iconColor: const Color(0xFFDC2626),
      iconBackground: const Color(0xFFFEF2F2),
      title: 'Link expired',
      message: Text(
        _errorMessage ??
            'This reset link is invalid or has expired. Request a new one to continue.',
        textAlign: TextAlign.center,
      ),
      primaryAction: ElevatedButton(
        onPressed: () => Navigator.of(context).pushNamed('/forgot-password'),
        style: authPrimaryButtonStyle(),
        child: const Text('Request a new link', style: authPrimaryButtonTextStyle),
      ),
      secondaryAction: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          TextButton(
            onPressed: () {
              setState(() {
                _tokenController.clear();
                _tokenValid = false;
                _tokenCheckFailed = false;
                _errorMessage = null;
              });
            },
            child: const Text(
              'Enter token manually',
              style: TextStyle(
                color: Color(0xFF0D9488),
                fontWeight: FontWeight.w700,
                fontSize: 14,
              ),
            ),
          ),
          TextButton(
            onPressed: _goLogin,
            child: const Text(
              'Back to login',
              style: TextStyle(
                color: Color(0xFF64748B),
                fontWeight: FontWeight.w600,
                fontSize: 14,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildForm() {
    return LayoutBuilder(
      builder: (context, constraints) {
        return SingleChildScrollView(
          padding: EdgeInsets.symmetric(
            horizontal: Responsive.isNarrow(context) ? 24 : 32,
            vertical: 8,
          ),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SizedBox(height: 8),
                const Text(
                  'Choose a new password',
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF0F172A),
                    letterSpacing: -0.3,
                  ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'Open the link from your email, or paste the token below.',
                  style: TextStyle(
                    color: Color(0xFF64748B),
                    height: 1.5,
                    fontSize: 15,
                  ),
                ),
                const SizedBox(height: 24),
                TextFormField(
                  controller: _tokenController,
                  maxLines: 3,
                  decoration: _fieldDecoration(
                    label: 'Reset token',
                    hint: 'Paste token from email link',
                  ),
                  onChanged: (_) => setState(() => _tokenValid = false),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _passwordController,
                  obscureText: _obscure,
                  validator: _validatePassword,
                  decoration: _fieldDecoration(
                    label: 'New password',
                    prefixIcon: const Icon(
                      LucideIcons.lock,
                      size: 20,
                      color: Color(0xFF94A3B8),
                    ),
                    suffixIcon: IconButton(
                      icon: Icon(
                        _obscure ? LucideIcons.eyeOff : LucideIcons.eye,
                        size: 20,
                        color: const Color(0xFF94A3B8),
                      ),
                      onPressed: () => setState(() => _obscure = !_obscure),
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _confirmController,
                  obscureText: _obscure,
                  validator: (v) {
                    if (v != _passwordController.text) {
                      return 'Passwords do not match';
                    }
                    return null;
                  },
                  decoration: _fieldDecoration(
                    label: 'Confirm password',
                    prefixIcon: const Icon(
                      LucideIcons.lock,
                      size: 20,
                      color: Color(0xFF94A3B8),
                    ),
                  ),
                ),
                if (_errorMessage != null) ...[
                  const SizedBox(height: 14),
                  Text(
                    _errorMessage!,
                    style: const TextStyle(
                      color: Color(0xFFDC2626),
                      fontSize: 13,
                    ),
                  ),
                ],
                const SizedBox(height: 28),
                SizedBox(
                  height: 54,
                  child: ElevatedButton(
                    onPressed: _isLoading ? null : _handleSubmit,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      foregroundColor: Colors.white,
                      elevation: 0,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(16),
                      ),
                    ),
                    child: _isLoading
                        ? const SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Text(
                            'Reset password',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 15,
                            ),
                          ),
                  ),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: () =>
                      Navigator.of(context).pushNamed('/forgot-password'),
                  child: const Text(
                    'Request a new link',
                    style: TextStyle(
                      color: Color(0xFF0D9488),
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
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
