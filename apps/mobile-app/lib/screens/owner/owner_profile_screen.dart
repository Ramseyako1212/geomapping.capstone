import 'dart:typed_data';

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:lucide_icons/lucide_icons.dart';

import '../../config/upload_limits.dart';
import '../../services/auth_service.dart';
import '../../services/document_upload_service.dart';
import '../../utils/phone_util.dart';
import '../../utils/web_image_picker.dart';
import '../../widgets/philippine_phone_field.dart';

class OwnerProfileScreen extends StatefulWidget {
  const OwnerProfileScreen({super.key});

  @override
  State<OwnerProfileScreen> createState() => _OwnerProfileScreenState();
}

class _OwnerProfileScreenState extends State<OwnerProfileScreen> {
  final AuthService _authService = AuthService();
  final DocumentUploadService _documentUpload = DocumentUploadService();

  Map<String, dynamic> _profile = {};
  bool _isLoading = true;
  String _error = '';

  String get _name => (_profile['full_name'] ?? '').toString().trim();
  String get _email => (_profile['email'] ?? '').toString().trim();
  String get _phone => (_profile['contact_number'] ?? '').toString().trim();
  String get _photoUrl {
    final value = _profile['photo_url'] ??
        _profile['profile_picture'] ??
        _profile['profile_image_url'];
    return (value ?? '').toString().trim();
  }

  String get _status {
    final raw = (_profile['registration_status'] ?? '').toString().trim();
    return raw.isEmpty ? 'active' : raw;
  }

  String get _initials {
    if (_name.isEmpty) return 'O';
    final parts = _name.split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.length == 1) return parts.first[0].toUpperCase();
    return '${parts.first[0]}${parts.last[0]}'.toUpperCase();
  }

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  Future<void> _loadProfile() async {
    setState(() {
      _isLoading = true;
      _error = '';
    });

    final profile = await _authService.getUserProfile();
    final cachedEmail = await _authService.getUserEmail();
    if (!mounted) return;

    if (profile.isEmpty) {
      setState(() {
        _isLoading = false;
        _error = 'Could not load your profile. Pull down to try again.';
        _profile = {
          if (cachedEmail.isNotEmpty) 'email': cachedEmail,
        };
      });
      return;
    }

    if ((profile['email'] ?? '').toString().trim().isEmpty && cachedEmail.isNotEmpty) {
      profile['email'] = cachedEmail;
    }

    setState(() {
      _isLoading = false;
      _profile = profile;
    });
  }

  String _formatPhone(String raw) {
    if (raw.isEmpty) return 'Not set';
    final national = nationalFromStored(raw);
    if (national.length == 10) {
      return '+63 ${national.substring(0, 3)} ${national.substring(3, 6)} ${national.substring(6)}';
    }
    return raw;
  }

  String _statusLabel(String status) {
    switch (status.toLowerCase()) {
      case 'approved':
        return 'Approved';
      case 'pending':
        return 'Pending approval';
      case 'rejected':
        return 'Rejected';
      case 'suspended':
        return 'Suspended';
      default:
        return status[0].toUpperCase() + status.substring(1);
    }
  }

  Color _statusColor(String status) {
    switch (status.toLowerCase()) {
      case 'approved':
        return const Color(0xFF10B981);
      case 'pending':
        return const Color(0xFFF59E0B);
      case 'rejected':
      case 'suspended':
        return const Color(0xFFEF4444);
      default:
        return const Color(0xFF0D9488);
    }
  }

  void _showSnack(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? const Color(0xFFEF4444) : const Color(0xFF10B981),
      ),
    );
  }

  void _pickProfilePhoto({
    required BuildContext ctx,
    required bool Function() isPicking,
    required void Function(bool) onPickingChanged,
    required void Function(XFile file, Uint8List bytes) onPicked,
  }) {
    if (isPicking()) return;

    Future<void> handleWebResult(WebPickedImage? picked) async {
      onPickingChanged(false);
      if (!ctx.mounted) return;
      if (picked == null) return;
      if (!isPhotoWithinLimit(picked.bytes.length)) {
        ScaffoldMessenger.of(ctx).showSnackBar(
          SnackBar(content: Text(photoSizeErrorMessage()), backgroundColor: const Color(0xFFEF4444)),
        );
        return;
      }
      onPicked(picked.toXFile(), picked.bytes);
    }

    Future<void> handleResult(XFile? image) async {
      onPickingChanged(false);
      if (!ctx.mounted) return;
      if (image == null) return;
      try {
        final bytes = await image.readAsBytes();
        if (!ctx.mounted) return;
        if (!isPhotoWithinLimit(bytes.length)) {
          ScaffoldMessenger.of(ctx).showSnackBar(
            SnackBar(content: Text(photoSizeErrorMessage()), backgroundColor: const Color(0xFFEF4444)),
          );
          return;
        }
        onPicked(image, bytes);
      } catch (e) {
        if (!ctx.mounted) return;
        ScaffoldMessenger.of(ctx).showSnackBar(
          SnackBar(
            content: Text('Could not read photo: ${e.toString().replaceFirst('Exception: ', '')}'),
            backgroundColor: const Color(0xFFEF4444),
          ),
        );
      }
    }

    if (kIsWeb) {
      // click() must run before setState, or the PWA gallery never opens.
      final pending = pickWebImageWithBytes();
      onPickingChanged(true);
      pending.then<void>(
        handleWebResult,
        onError: (Object e) {
          onPickingChanged(false);
          if (!ctx.mounted) return;
          ScaffoldMessenger.of(ctx).showSnackBar(
            SnackBar(
              content: Text(e.toString().replaceFirst('Exception: ', '')),
              backgroundColor: const Color(0xFFEF4444),
            ),
          );
        },
      );
      return;
    }

    onPickingChanged(true);
    ImagePicker().pickImage(source: ImageSource.gallery, imageQuality: 85).then(
      handleResult,
      onError: (Object e) {
        onPickingChanged(false);
        if (!ctx.mounted) return;
        ScaffoldMessenger.of(ctx).showSnackBar(
          SnackBar(
            content: Text('Could not pick photo: ${e.toString().replaceFirst('Exception: ', '')}'),
            backgroundColor: const Color(0xFFEF4444),
          ),
        );
      },
    );
  }

  void _showEditProfile() {
    final nameCtrl = TextEditingController(text: _name);
    final phoneCtrl = TextEditingController(text: nationalFromStored(_phone));
    XFile? pickedFile;
    Uint8List? pickedBytes;
    var isUploading = false;
    var isPickingPhoto = false;

    // Full screen, not a bottom sheet: the Android gallery closes a sheet
    // and the chosen photo is thrown away.
    Navigator.of(context, rootNavigator: true).push(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (ctx) => Scaffold(
          backgroundColor: Colors.white,
          appBar: AppBar(
            title: const Text('Edit Profile', style: TextStyle(fontWeight: FontWeight.bold)),
            backgroundColor: Colors.white,
            foregroundColor: const Color(0xFF0F172A),
            elevation: 0,
          ),
          body: StatefulBuilder(
            builder: (ctx, setSheetState) => SingleChildScrollView(
              padding: EdgeInsets.only(
                left: 24,
                right: 24,
                top: 12,
                bottom: MediaQuery.of(ctx).viewInsets.bottom + 24,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                Center(
                  child: GestureDetector(
                    onTap: isPickingPhoto
                        ? null
                        : () => _pickProfilePhoto(
                              ctx: ctx,
                              isPicking: () => isPickingPhoto,
                              onPickingChanged: (v) => setSheetState(() => isPickingPhoto = v),
                              onPicked: (file, bytes) => setSheetState(() {
                                pickedFile = file;
                                pickedBytes = bytes;
                              }),
                            ),
                    child: Stack(
                      children: [
                        CircleAvatar(
                          radius: 44,
                          backgroundColor: const Color(0xFF0D9488),
                          backgroundImage: pickedBytes != null
                              ? MemoryImage(pickedBytes!) as ImageProvider
                              : (_photoUrl.isNotEmpty ? NetworkImage(_photoUrl) : null),
                          child: (pickedBytes == null && _photoUrl.isEmpty)
                              ? Text(_initials, style: const TextStyle(color: Colors.white, fontSize: 28, fontWeight: FontWeight.bold))
                              : null,
                        ),
                        Positioned(
                          bottom: 0,
                          right: 0,
                          child: Container(
                            padding: const EdgeInsets.all(8),
                            decoration: const BoxDecoration(color: Color(0xFF0D9488), shape: BoxShape.circle),
                            child: isPickingPhoto
                                ? const SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                                  )
                                : const Icon(LucideIcons.camera, size: 16, color: Colors.white),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                TextField(
                  controller: nameCtrl,
                  decoration: InputDecoration(
                    labelText: 'Full Name',
                    prefixIcon: const Icon(LucideIcons.user, size: 18),
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  ),
                ),
                const SizedBox(height: 12),
                PhilippinePhoneField(
                  controller: phoneCtrl,
                  label: 'Contact Number (9XXXXXXXXX)',
                  dense: true,
                ),
                const SizedBox(height: 8),
                Text(
                  _email.isEmpty ? 'Email cannot be changed here' : _email,
                  style: const TextStyle(fontSize: 12, color: Color(0xFF64748B)),
                ),
                const SizedBox(height: 20),
                SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    onPressed: isUploading
                        ? null
                        : () async {
                            final name = nameCtrl.text.trim();
                            if (name.length < 2) {
                              ScaffoldMessenger.of(ctx).showSnackBar(
                                const SnackBar(
                                  content: Text('Full name must be at least 2 characters'),
                                  backgroundColor: Color(0xFFEF4444),
                                ),
                              );
                              return;
                            }

                            String? contact;
                            if (phoneCtrl.text.trim().isNotEmpty) {
                              contact = normalizePhilippinePhone(phoneCtrl.text.trim());
                              if (contact == null) {
                                ScaffoldMessenger.of(ctx).showSnackBar(
                                  const SnackBar(
                                    content: Text('Contact must be a Philippine mobile (9XXXXXXXXX)'),
                                    backgroundColor: Color(0xFFEF4444),
                                  ),
                                );
                                return;
                              }
                            }

                            setSheetState(() => isUploading = true);
                            try {
                              String? finalPhotoUrl;
                              String? photoWarning;
                              if (pickedFile != null) {
                                try {
                                  final bytes = pickedBytes ?? await pickedFile!.readAsBytes();
                                  finalPhotoUrl = await _documentUpload.uploadProfilePhoto(
                                    bytes: bytes,
                                    contentType: normalizeUploadContentType(
                                      pickedFile!.name,
                                      mimeType: pickedFile!.mimeType,
                                    ),
                                  );
                                } catch (e) {
                                  photoWarning = e.toString().replaceFirst('Exception: ', '');
                                }
                              }

                              final payload = <String, dynamic>{'full_name': name};
                              if (contact != null) payload['contact_number'] = contact;
                              if (finalPhotoUrl != null) {
                                payload['photo_url'] = finalPhotoUrl;
                                payload['profile_picture'] = finalPhotoUrl;
                                payload['profile_image_url'] = finalPhotoUrl;
                              }

                              final res = await _authService.updateUserProfile(payload);
                              if (!mounted) return;
                              Navigator.pop(ctx);

                              if (res['status'] == 'success') {
                                await _loadProfile();
                                _showSnack(
                                  photoWarning != null
                                      ? 'Name saved. Photo failed: $photoWarning'
                                      : 'Profile updated!',
                                  isError: photoWarning != null,
                                );
                              } else {
                                _showSnack(res['message']?.toString() ?? 'Could not save profile', isError: true);
                              }
                            } catch (e) {
                              if (ctx.mounted) {
                                setSheetState(() => isUploading = false);
                                ScaffoldMessenger.of(ctx).showSnackBar(
                                  SnackBar(
                                    content: Text(e.toString().replaceFirst('Exception: ', '')),
                                    backgroundColor: const Color(0xFFEF4444),
                                  ),
                                );
                              }
                            }
                          },
                    child: isUploading
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                          )
                        : const Text('Save', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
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

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        iconTheme: const IconThemeData(color: Color(0xFF0F172A)),
        title: const Text('My Profile', style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
        actions: [
          IconButton(
            icon: const Icon(LucideIcons.refreshCw, color: Color(0xFF94A3B8)),
            onPressed: _isLoading ? null : _loadProfile,
          ),
        ],
      ),
      body: _isLoading
          ? const Center(child: CircularProgressIndicator(color: Color(0xFF0D9488)))
          : RefreshIndicator(
              onRefresh: _loadProfile,
              color: const Color(0xFF0D9488),
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Container(
                    padding: const EdgeInsets.all(24),
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(colors: [Color(0xFF0D9488), Color(0xFF0F766E)]),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: Column(
                      children: [
                        CircleAvatar(
                          radius: 44,
                          backgroundColor: Colors.white,
                          backgroundImage: _photoUrl.isNotEmpty ? NetworkImage(_photoUrl) : null,
                          child: _photoUrl.isEmpty
                              ? Text(_initials, style: const TextStyle(color: Color(0xFF0D9488), fontSize: 28, fontWeight: FontWeight.bold))
                              : null,
                        ),
                        const SizedBox(height: 14),
                        Text(
                          _name.isEmpty ? 'Owner' : _name,
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Shop Owner',
                          style: TextStyle(color: Colors.white70, fontSize: 13, fontWeight: FontWeight.w600),
                        ),
                        const SizedBox(height: 12),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.18),
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            _statusLabel(_status),
                            style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (_error.isNotEmpty) ...[
                    const SizedBox(height: 16),
                    Text(_error, style: const TextStyle(color: Color(0xFFEF4444), fontSize: 13)),
                  ],
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(20),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Row(
                          children: [
                            Icon(LucideIcons.user, size: 20, color: Color(0xFF0D9488)),
                            SizedBox(width: 8),
                            Text('Account details', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Color(0xFF0F172A))),
                          ],
                        ),
                        const SizedBox(height: 16),
                        _detailRow(LucideIcons.user, 'Full name', _name.isEmpty ? 'Not set' : _name),
                        const SizedBox(height: 14),
                        _detailRow(LucideIcons.mail, 'Email', _email.isEmpty ? 'Not set' : _email),
                        const SizedBox(height: 14),
                        _detailRow(LucideIcons.phone, 'Contact number', _formatPhone(_phone)),
                        const SizedBox(height: 14),
                        _detailRow(LucideIcons.shield, 'Account status', _statusLabel(_status), valueColor: _statusColor(_status)),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),
                  SizedBox(
                    width: double.infinity,
                    height: 52,
                    child: ElevatedButton.icon(
                      icon: const Icon(LucideIcons.edit3, color: Colors.white, size: 18),
                      label: const Text('Edit Profile', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0D9488),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      ),
                      onPressed: _showEditProfile,
                    ),
                  ),
                  const SizedBox(height: 80),
                ],
              ),
            ),
    );
  }

  Widget _detailRow(IconData icon, String label, String value, {Color? valueColor}) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: const Color(0xFF0D9488).withValues(alpha: 0.12),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, size: 18, color: const Color(0xFF0D9488)),
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), fontWeight: FontWeight.w600)),
              const SizedBox(height: 2),
              Text(
                value,
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: valueColor ?? const Color(0xFF0F172A),
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
