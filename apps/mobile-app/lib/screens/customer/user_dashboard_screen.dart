import 'dart:typed_data';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:image_picker/image_picker.dart';
import '../../config/upload_limits.dart';
import '../../services/auth_service.dart';
import '../../services/rewards_service.dart';
import '../../services/booking_service.dart';
import '../../services/document_upload_service.dart';
import '../../utils/queue_helpers.dart';
import '../../utils/web_image_picker.dart';
import '../../utils/responsive.dart';

class UserDashboardScreen extends StatefulWidget {
  const UserDashboardScreen({super.key});

  @override
  State<UserDashboardScreen> createState() => _UserDashboardScreenState();
}

class _UserDashboardScreenState extends State<UserDashboardScreen> {
  final AuthService _authService = AuthService();
  final RewardsService _rewardsService = RewardsService();
  final BookingService _bookingService = BookingService();
  final DocumentUploadService _documentUpload = DocumentUploadService();
  
  String _userName = 'Loading...';
  String _photoUrl = '';
  int _points = 0;
  int _washes = 0;
  Map<String, dynamic>? _activeQueueEntry;
  bool _isQueueLoading = true;

  @override
  void initState() {
    super.initState();
    _bootstrap();
  }

  Future<void> _bootstrap() async {
    await _loadUserName();
    await Future.wait([_loadStats(), _loadQueueStatus()]);
  }

  @override
  void dispose() {
    super.dispose();
  }

  Future<void> _loadUserName() async {
    final user = await _authService.getUserProfile();
    if (mounted) {
      setState(() {
        _userName = user['full_name'] ?? 'User';
        _photoUrl = user['photo_url'] ?? '';
      });
    }
  }

  Future<void> _loadStats() async {
    final res = await _rewardsService.getMyRewards();
    if (!mounted) return;
    if (res['status'] == 'success') {
      final rewards = res['rewards'] as Map<String, dynamic>?;
      setState(() {
        _points = int.tryParse(rewards?['current_balance']?.toString() ?? '0') ?? 0;
        _washes = int.tryParse(res['total_services']?.toString() ?? '0') ?? 0;
      });
    }
  }

  Future<void> _loadQueueStatus() async {
    setState(() => _isQueueLoading = true);
    final res = await _bookingService.getMyBookings(filter: 'active');
    if (!mounted) return;
    
    setState(() {
      _isQueueLoading = false;
      if (res['status'] == 'success' && res['active'] is List) {
        final List<dynamic> active = res['active'];
        if (active.isNotEmpty) {
          Map<String, dynamic>? found;
          for (final a in active) {
            if (QueueHelpers.appointmentInLiveQueue(a)) {
              found = Map<String, dynamic>.from(a as Map);
              break;
            }
          }
          _activeQueueEntry = found;
        }
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final pad = Responsive.pagePadding(context, vertical: 20);
    final bottomSafe = MediaQuery.paddingOf(context).bottom;

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: RefreshIndicator(
        onRefresh: () async {
          await Future.wait([_loadStats(), _loadQueueStatus()]);
        },
        color: const Color(0xFF0D9488),
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            _buildSliverAppBar(context),
            SliverToBoxAdapter(
              child: Responsive.constrainedContent(
                context: context,
                child: Padding(
                  padding: pad.copyWith(bottom: pad.bottom + bottomSafe + 16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (_activeQueueEntry != null) ...[
                        _buildLiveQueueCard(),
                        const SizedBox(height: 28),
                      ],
                      _buildStatsGrid(context),
                      const SizedBox(height: 28),
                      _buildPreferencesSection(),
                      const SizedBox(height: 24),
                      _buildLogoutButton(),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildLiveQueueCard() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white, 
        borderRadius: BorderRadius.circular(24),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: const [
          BoxShadow(color: Color(0x1A000000), blurRadius: 10, offset: Offset(0, 4)),
        ],
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: const Color(0xFF0D9488).withOpacity(0.1),
              borderRadius: BorderRadius.circular(16),
            ),
            child: const Icon(LucideIcons.activity, color: Color(0xFF0D9488)),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Live Queue Active', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Color(0xFF0F172A))),
                const SizedBox(height: 4),
                _buildQueueStatusText(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildQueueStatusText() {
    final queue = QueueHelpers.queueMap(_activeQueueEntry?['queue']);

    if (queue == null) return const Text('Waiting for update...', style: TextStyle(color: Color(0xFF64748B), fontSize: 13));

    final shop = _activeQueueEntry?['shop_profiles'];
    String shopName = 'the carwash';
    if (shop is List && shop.isNotEmpty) shopName = shop[0]['shop_name'] ?? 'the carwash';
    else if (shop is Map) shopName = shop['shop_name'] ?? 'the carwash';

    if (queue['queue_status'] == 'in_service') {
      return const Text('Your car is currently being washed!', style: TextStyle(color: Color(0xFF0D9488), fontSize: 13, fontWeight: FontWeight.bold));
    }
    if (queue['queue_status'] == 'drying') {
      return const Text('Drying & Detailing in progress', style: TextStyle(color: Color(0xFF0284C7), fontSize: 13, fontWeight: FontWeight.bold));
    }
    if (queue['queue_status'] == 'called') {
      return const Text('You have arrived — service will begin shortly', style: TextStyle(color: Color(0xFF7C3AED), fontSize: 13, fontWeight: FontWeight.bold));
    }

    return Text(
      'You are currently #${queue['queue_position'] ?? '?'} in line at $shopName.',
      style: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
    );
  }

  Widget _buildSliverAppBar(BuildContext context) {
    final w = MediaQuery.sizeOf(context).width;
    final compact = Responsive.isCompactHeight(context) || Responsive.isNarrow(context);
    final expandedHeight = compact ? 220.0 : 260.0;
    final avatarSize = Responsive.isNarrow(context) ? 84.0 : 100.0;
    final titleSize = Responsive.displayTitleSize(context, base: 26);
    final circleSize = (w * 0.55).clamp(160.0, 220.0);

    return SliverAppBar(
      expandedHeight: expandedHeight,
      floating: false,
      pinned: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(40)),
      ),
      flexibleSpace: FlexibleSpaceBar(
        background: ClipRect(
          child: Stack(
            clipBehavior: Clip.hardEdge,
            alignment: Alignment.center,
            children: [
              Positioned(
                top: compact ? 24 : 40,
                child: IgnorePointer(
                  child: Container(
                    width: circleSize,
                    height: circleSize,
                    decoration: BoxDecoration(
                      color: const Color(0xFFDCEBFF).withValues(alpha: 0.35),
                      shape: BoxShape.circle,
                    ),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    SizedBox(height: compact ? 28 : 36),
                    Container(
                      padding: const EdgeInsets.all(5),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(28),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(23),
                        child: Container(
                          width: avatarSize,
                          height: avatarSize,
                          color: const Color(0xFF0D9488),
                          child: _photoUrl.isNotEmpty
                              ? Image.network(
                                  _photoUrl,
                                  key: ValueKey(_photoUrl),
                                  fit: BoxFit.cover,
                                  errorBuilder: (context, error, stackTrace) =>
                                      Center(
                                    child: Text(
                                      _userName.isNotEmpty
                                          ? _userName[0].toUpperCase()
                                          : 'U',
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontSize: avatarSize * 0.36,
                                        fontWeight: FontWeight.bold,
                                      ),
                                    ),
                                  ),
                                )
                              : Center(
                                  child: Text(
                                    _userName.isNotEmpty
                                        ? _userName[0].toUpperCase()
                                        : 'U',
                                    style: TextStyle(
                                      color: Colors.white,
                                      fontSize: avatarSize * 0.36,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    Text(
                      _userName,
                      textAlign: TextAlign.center,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: titleSize,
                        fontWeight: FontWeight.w900,
                        color: const Color(0xFF0F172A),
                        letterSpacing: -0.4,
                        height: 1.15,
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildStatsGrid(BuildContext context) {
    final gap = Responsive.isNarrow(context) ? 10.0 : 16.0;
    return Row(
      children: [
        Expanded(
          child: _StatItem(
            title: 'WASHES',
            value: '$_washes',
            color: const Color(0xFFDDF4E6),
          ),
        ),
        SizedBox(width: gap),
        Expanded(
          child: Container(
            padding: EdgeInsets.symmetric(
              horizontal: Responsive.isNarrow(context) ? 14 : 20,
              vertical: Responsive.isNarrow(context) ? 18 : 24,
            ),
            decoration: BoxDecoration(
              color: const Color(0xFFF1E4FF),
              borderRadius: BorderRadius.circular(24),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    '$_points',
                    style: const TextStyle(
                      fontSize: 24,
                      fontWeight: FontWeight.w900,
                      color: Color(0xFF7C3AED),
                    ),
                  ),
                ),
                const SizedBox(height: 4),
                const Text(
                  'POINTS',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF9F67FF),
                    letterSpacing: 1,
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }


  Widget _buildPreferencesSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'PREFERENCES',
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w900,
            letterSpacing: 1.5,
            color: Color(0xFF94A3B8),
          ),
        ),
        const SizedBox(height: 16),
        _PreferenceTile(
          icon: LucideIcons.user,
          title: 'Account Details',
          color: const Color(0xFFDCEBFF),
          onTap: () => _showAccountDetails(),
        ),
        _PreferenceTile(
          icon: LucideIcons.bell,
          title: 'Push Notifications',
          color: const Color(0xFFF1E4FF),
          onTap: () => _showComingSoon('Notification Settings'),
        ),
        _PreferenceTile(
          icon: LucideIcons.messageSquare,
          title: 'Share Feedback',
          color: const Color(0xFFFFEEEE),
          onTap: () => _showFeedbackGuide(),
        ),
        _PreferenceTile(
          icon: LucideIcons.helpCircle,
          title: 'Support & Help',
          color: const Color(0xFFF8ECD9),
          onTap: () => _showSupportDialog(),
        ),
      ],
    );
  }

  Future<void> _confirmLogout() async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Log Out'),
        content: const Text('Are you sure you want to log out?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            child: const Text('Log Out', style: TextStyle(color: Colors.white)),
          ),
        ],
      ),
    );
    if (confirm != true || !mounted) return;

    await _authService.signOut();
    if (!mounted) return;

    Future.microtask(() {
      if (mounted) {
        Navigator.of(context, rootNavigator: true)
            .pushNamedAndRemoveUntil('/', (route) => false);
      }
    });
  }

  Widget _buildLogoutButton() {
    return TextButton(
      onPressed: _confirmLogout,
      style: TextButton.styleFrom(
        minimumSize: const Size(double.infinity, 50),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
        ),
      ),
      child: const Text(
        'LOG OUT',
        style: TextStyle(
          color: Color(0xFFEF4444),
          fontWeight: FontWeight.w900,
          letterSpacing: 1,
          fontSize: 12,
        ),
      ),
    );
  }

  void _showAccountDetails() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => Container(
        padding: const EdgeInsets.all(24),
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Center(child: Container(width: 40, height: 4, decoration: BoxDecoration(color: const Color(0xFFE2E8F0), borderRadius: BorderRadius.circular(2)))),
            const SizedBox(height: 24),
            Row(
              children: [
                Container(
                  width: 60, height: 60,
                  decoration: BoxDecoration(
                    color: const Color(0xFF0D9488),
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: _photoUrl.isNotEmpty 
                    ? ClipRRect(
                        borderRadius: BorderRadius.circular(16), 
                        child: Image.network(
                          _photoUrl, 
                          key: ValueKey(_photoUrl),
                          fit: BoxFit.cover
                        )
                      )
                    : Center(child: Text(_userName.isNotEmpty ? _userName[0].toUpperCase() : 'U', style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold))),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(_userName, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: Color(0xFF0F172A))),
                      const Text('Verified Account', style: TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold, fontSize: 12)),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 32),
            _detailRow('User Role', 'Customer'),
            const SizedBox(height: 32),
            SizedBox(
              width: double.infinity,
              height: 56,
              child: ElevatedButton(
                onPressed: () {
                  Navigator.pop(context);
                  _showEditProfileModal();
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF0F172A),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                ),
                child: const Text('EDIT PROFILE', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900)),
              ),
            ),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }

  /// Web browsers block file dialogs unless [pickWebImageFile] runs in the same tap turn.
  void _pickProfilePhotoForEdit({
    required BuildContext ctx,
    required void Function(void Function()) setModalState,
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
          SnackBar(
            content: Text(photoSizeErrorMessage()),
            behavior: SnackBarBehavior.floating,
          ),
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
            SnackBar(
              content: Text(photoSizeErrorMessage()),
              behavior: SnackBarBehavior.floating,
            ),
          );
          return;
        }
        onPicked(image, bytes);
      } catch (e) {
        if (!ctx.mounted) return;
        ScaffoldMessenger.of(ctx).showSnackBar(
          SnackBar(
            content: Text(
              'Could not read photo: ${e.toString().replaceFirst('Exception: ', '')}',
            ),
            behavior: SnackBarBehavior.floating,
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
              behavior: SnackBarBehavior.floating,
            ),
          );
        },
      );
      return;
    }

    onPickingChanged(true);
    ImagePicker()
        .pickImage(source: ImageSource.gallery, imageQuality: 85)
        .then(handleResult);
  }

  void _showProfileSnack(BuildContext ctx, String message, {bool isError = false}) {
    if (!ctx.mounted) return;
    ScaffoldMessenger.of(ctx).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? const Color(0xFFEF4444) : const Color(0xFF0D9488),
        behavior: SnackBarBehavior.floating,
        duration: const Duration(seconds: 4),
      ),
    );
  }

  void _showEditProfileModal() {
    final nameCtrl = TextEditingController(text: _userName);
    XFile? pickedFile;
    Uint8List? pickedBytes; // web-safe preview source
    bool isUploading = false;
    bool isPickingPhoto = false;

    Widget buildEditor(BuildContext hostCtx, void Function() onClose) {
      return StatefulBuilder(
        builder: (context, setModalState) => Container(
          padding: EdgeInsets.only(
            left: 24,
            right: 24,
            top: 24,
            bottom: MediaQuery.of(hostCtx).viewInsets.bottom + 24,
          ),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(
              top: const Radius.circular(32),
              bottom: kIsWeb ? const Radius.circular(32) : Radius.zero,
            ),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Edit Profile', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
              const SizedBox(height: 24),
              
              // Profile Photo Selector — tap avatar or camera (PWA needs sync file input on tap).
              Center(
                child: GestureDetector(
                  onTap: isPickingPhoto
                      ? null
                      : () => _pickProfilePhotoForEdit(
                            ctx: hostCtx,
                            setModalState: setModalState,
                            isPicking: () => isPickingPhoto,
                            onPickingChanged: (v) =>
                                setModalState(() => isPickingPhoto = v),
                            onPicked: (file, bytes) => setModalState(() {
                              pickedFile = file;
                              pickedBytes = bytes;
                            }),
                          ),
                  child: Stack(
                  children: [
                    CircleAvatar(
                      radius: 50,
                      backgroundColor: const Color(0xFFF1F5F9),
                      backgroundImage: pickedBytes != null
                        ? MemoryImage(pickedBytes!) as ImageProvider
                        : (_photoUrl != null && _photoUrl!.isNotEmpty
                            ? NetworkImage(_photoUrl!)
                            : null),
                      key: ValueKey(pickedFile?.path ?? _photoUrl),
                      child: (pickedFile == null && (_photoUrl == null || _photoUrl!.isEmpty))
                        ? const Icon(LucideIcons.user, size: 40, color: Color(0xFF94A3B8))
                        : null,
                    ),
                    Positioned(
                      bottom: 0,
                      right: 0,
                      child: Container(
                        padding: const EdgeInsets.all(8),
                        decoration: const BoxDecoration(
                          color: Color(0xFF0D9488),
                          shape: BoxShape.circle,
                        ),
                        child: isPickingPhoto
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : const Icon(LucideIcons.camera, size: 20, color: Colors.white),
                      ),
                    ),
                  ],
                ),
                ),
              ),
              if (kIsWeb)
                const Padding(
                  padding: EdgeInsets.only(top: 8),
                  child: Text(
                    'Tap the photo to choose from your gallery',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 11, color: Color(0xFF94A3B8)),
                  ),
                ),
              const SizedBox(height: 24),

              TextField(
                controller: nameCtrl,
                decoration: InputDecoration(
                  labelText: 'Full Name',
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
                  prefixIcon: const Icon(LucideIcons.user, size: 20),
                ),
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                height: 56,
                child: ElevatedButton(
                  onPressed: isUploading ? null : () async {
                    final name = nameCtrl.text.trim();
                    if (name.length < 2) {
                      _showProfileSnack(
                        hostCtx,
                        'Full name must be at least 2 characters',
                        isError: true,
                      );
                      return;
                    }

                    setModalState(() => isUploading = true);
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
                      if (finalPhotoUrl != null) {
                        payload['photo_url'] = finalPhotoUrl;
                        payload['profile_picture'] = finalPhotoUrl;
                        payload['profile_image_url'] = finalPhotoUrl;
                      }

                      final res = await _authService.updateUserProfile(payload);

                      if (!hostCtx.mounted) return;
                      if (res['status'] == 'success') {
                        final profile = res['profile'] as Map<String, dynamic>?;
                        setState(() {
                          _userName = profile?['full_name']?.toString() ?? name;
                          final updatedPhoto = profile?['photo_url'] ??
                              profile?['profile_image_url'] ??
                              profile?['profile_picture'];
                          if (updatedPhoto != null &&
                              updatedPhoto.toString().isNotEmpty) {
                            _photoUrl = updatedPhoto.toString();
                          } else if (finalPhotoUrl != null) {
                            _photoUrl = finalPhotoUrl;
                          }
                        });
                        onClose();
                        _showProfileSnack(
                          this.context,
                          photoWarning != null
                              ? 'Name saved. Photo failed: $photoWarning'
                              : 'Profile updated!',
                        );
                      } else {
                        _showProfileSnack(
                          hostCtx,
                          res['message']?.toString() ?? 'Could not save profile',
                          isError: true,
                        );
                      }
                    } catch (e) {
                      debugPrint('Error updating profile: $e');
                      if (hostCtx.mounted) {
                        final msg = e.toString().replaceFirst('Exception: ', '');
                        _showProfileSnack(hostCtx, msg, isError: true);
                      }
                    } finally {
                      if (hostCtx.mounted) setModalState(() => isUploading = false);
                    }
                  },
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  child: isUploading 
                    ? const CircularProgressIndicator(color: Colors.white)
                    : const Text('SAVE CHANGES', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w900)),
                ),
              ),
            ],
          ),
        ),
      );
    }

    // Full screen on the app and the PWA. A bottom sheet is dismissed when the
    // gallery opens, so the photo never comes back.
    Navigator.of(context, rootNavigator: true).push(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (pageCtx) => Scaffold(
          backgroundColor: Colors.white,
          appBar: AppBar(
            title: const Text('Edit Profile', style: TextStyle(fontWeight: FontWeight.w900)),
            backgroundColor: Colors.white,
            foregroundColor: const Color(0xFF0F172A),
            elevation: 0,
          ),
          body: SingleChildScrollView(
            child: buildEditor(pageCtx, () => Navigator.pop(pageCtx)),
          ),
        ),
      ),
    );
  }

  Widget _detailRow(String label, String value) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontSize: 10, color: Color(0xFF94A3B8), fontWeight: FontWeight.bold)),
        Text(value, style: const TextStyle(fontSize: 16, color: Color(0xFF0F172A), fontWeight: FontWeight.bold)),
      ],
    );
  }

  void _showComingSoon(String feature) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('$feature feature coming soon!'),
        behavior: SnackBarBehavior.floating,
        backgroundColor: const Color(0xFF0D9488),
      ),
    );
  }

  void _showFeedbackGuide() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: const Row(
          children: [
            Icon(LucideIcons.messageSquare, color: Color(0xFF0D9488)),
            SizedBox(width: 12),
            Expanded(
              child: Text(
                'Customer Feedback',
                style: TextStyle(fontWeight: FontWeight.w900),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        content: const SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Your feedback helps us improve!',
                style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
              ),
              SizedBox(height: 12),
              Text(
                'To leave a review for a carwash service:',
                style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
              ),
              SizedBox(height: 8),
              Text('1. Go to your "Bookings" tab'),
              Text('2. Scroll down to "History Logs"'),
              Text('3. Tap "Leave a Review" on any completed service'),
              SizedBox(height: 16),
              Text(
                'For general app feedback, please contact support.',
                style: TextStyle(fontStyle: FontStyle.italic, color: Color(0xFF94A3B8), fontSize: 12),
              ),
            ],
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Understood')),
        ],
      ),
    );
  }

  void _showSupportDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
        title: const Text('Support & Help', style: TextStyle(fontWeight: FontWeight.w900)),
        content: const Text('Need help? Contact us at support@washqueue.com or visit our website.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Got it')),
        ],
      ),
    );
  }

}

class _StatItem extends StatelessWidget {
  final String title;
  final String value;
  final Color color;

  const _StatItem({required this.title, required this.value, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 20),
      decoration: BoxDecoration(
        color: color.withOpacity(0.3),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: color),
      ),
        child: Column(
          children: [
            Text(
              value,
              style: const TextStyle(
                fontSize: 24,
                fontWeight: FontWeight.w900,
                color: Color(0xFF0F172A),
              ),
            ),
            const SizedBox(height: 4),
            Text(
              title,
              style: const TextStyle(
                fontSize: 10,
                fontWeight: FontWeight.w900,
                color: Color(0xFF64748B),
                letterSpacing: 0.5,
              ),
            ),
          ],
        ),
    );
  }
}

class _PreferenceTile extends StatelessWidget {
  final VoidCallback? onTap;
  final IconData icon;
  final String title;
  final Color color;

  const _PreferenceTile({
    required this.icon, 
    required this.title, 
    required this.color,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: const Color(0xFFE2E8F0)),
          ),
          child: Row(
            children: [
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: color.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: const Color(0xFF0D9488), size: 20),
              ),
              const SizedBox(width: 16),
              Text(
                title,
                style: const TextStyle(
                  fontWeight: FontWeight.w900,
                  fontSize: 14,
                  color: Color(0xFF0F172A),
                ),
              ),
              const Spacer(),
              const Icon(LucideIcons.chevronRight, size: 20, color: Color(0xFFCBD5E1)),
            ],
          ),
        ),
      ),
    );
  }
}
