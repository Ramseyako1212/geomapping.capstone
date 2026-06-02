import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../services/auth_service.dart';
import '../../services/rewards_service.dart';
import '../../services/booking_service.dart';
import '../../services/location_broadcast_service.dart';
import '../../services/supabase_service.dart';
import '../../config/upload_limits.dart';
import 'package:supabase_flutter/supabase_flutter.dart' show FileOptions;

class UserDashboardScreen extends StatefulWidget {
  const UserDashboardScreen({super.key});

  @override
  State<UserDashboardScreen> createState() => _UserDashboardScreenState();
}

class _UserDashboardScreenState extends State<UserDashboardScreen> {
  final AuthService _authService = AuthService();
  final RewardsService _rewardsService = RewardsService();
  final BookingService _bookingService = BookingService();
  final LocationBroadcastService _locationService = LocationBroadcastService();
  
  String _userName = 'Loading...';
  String _photoUrl = '';
  int _points = 0;
  int _washes = 0;
  Map<String, dynamic>? _activeQueueEntry;
  bool _isQueueLoading = true;

  @override
  void initState() {
    super.initState();
    _loadUserName();
    _loadStats();
    _loadQueueStatus();
  }

  @override
  void dispose() {
    _locationService.stop();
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
          // Find the first booking that is actually in the live queue
          _activeQueueEntry = active.firstWhere(
            (a) => a is Map && a['queue'] != null && ['waiting', 'called', 'in_service'].contains(a['queue']['queue_status']),
            orElse: () => null,
          );
        }
      }
    });

    // ── Auto-manage location broadcasting based on queue_status ──────────
    final q = _activeQueueEntry?['queue'];
    Map<String, dynamic>? queue;
    if (q is List && q.isNotEmpty) queue = q[0] as Map<String, dynamic>?;
    else if (q is Map<String, dynamic>) queue = q;

    final status = queue?['queue_status'] as String?;
    final customerId = _activeQueueEntry?['customer_id'] as String?;

    if ((status == 'called' || status == 'in_service') && customerId != null) {
      // Start broadcasting so owner can see our location on the map
      _locationService.start(customerId);
    } else {
      // Stop broadcasting when served, abandoned, or no active queue
      if (_locationService.isActive) _locationService.stop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: RefreshIndicator(
        onRefresh: () async {
          await Future.wait([_loadStats(), _loadQueueStatus()]);
        },
        color: const Color(0xFF0D9488),
        child: CustomScrollView(
          slivers: [
            _buildSliverAppBar(),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.all(24.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (_activeQueueEntry != null) ...[
                      _buildLiveQueueCard(),
                      const SizedBox(height: 32),
                    ],
                    _buildStatsGrid(),
                    const SizedBox(height: 32),
                    _buildPreferencesSection(),
                    const SizedBox(height: 32),
                    _buildLogoutButton(),
                  ],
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
    final q = _activeQueueEntry?['queue'];
    Map<String, dynamic>? queue;
    if (q is List && q.isNotEmpty) queue = q[0];
    else if (q is Map<String, dynamic>) queue = q;

    if (queue == null) return const Text('Waiting for update...', style: TextStyle(color: Color(0xFF64748B), fontSize: 13));

    final shop = _activeQueueEntry?['shop_profiles'];
    String shopName = 'the carwash';
    if (shop is List && shop.isNotEmpty) shopName = shop[0]['shop_name'] ?? 'the carwash';
    else if (shop is Map) shopName = shop['shop_name'] ?? 'the carwash';

    if (queue['queue_status'] == 'in_service') {
      return const Text('Your car is currently being washed! 🧼', style: TextStyle(color: Color(0xFF0D9488), fontSize: 13, fontWeight: FontWeight.bold));
    }

    return Text(
      'You are currently #${queue['queue_position'] ?? '?'} in line at $shopName.',
      style: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
    );
  }

  Widget _buildSliverAppBar() {
    return SliverAppBar(
      expandedHeight: 280,
      floating: false,
      pinned: true,
      backgroundColor: Colors.white,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(56)),
      ),
      flexibleSpace: FlexibleSpaceBar(
        background: Stack(
          alignment: Alignment.center,
          children: [
            // Decorative Blur Background
            Positioned(
              top: 50,
              child: Container(
                width: 250,
                height: 250,
                decoration: BoxDecoration(
                  color: const Color(0xFFDCEBFF).withOpacity(0.3),
                  shape: BoxShape.circle,
                ),
              ),
            ),
            Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                const SizedBox(height: 40),
                // Avatar
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(32),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(26),
                    child: Container(
                      width: 100,
                      height: 100,
                      color: const Color(0xFF0D9488),
                      child: _photoUrl.isNotEmpty 
                        ? Image.network(
                            _photoUrl,
                            key: ValueKey(_photoUrl), // Add key to force refresh when URL changes
                            fit: BoxFit.cover,
                            errorBuilder: (context, error, stackTrace) => Center(
                              child: Text(
                                _userName.isNotEmpty ? _userName[0].toUpperCase() : 'U',
                                style: const TextStyle(color: Colors.white, fontSize: 40, fontWeight: FontWeight.bold),
                              ),
                            ),
                          )
                        : Center(
                            child: Text(
                              _userName.isNotEmpty ? _userName[0].toUpperCase() : 'U',
                              style: const TextStyle(color: Colors.white, fontSize: 40, fontWeight: FontWeight.bold),
                            ),
                          ),
                    ),
                  ),
                ),
                const SizedBox(height: 20),
                Text(
                  _userName,
                  style: const TextStyle(
                    fontSize: 28,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF0F172A),
                    letterSpacing: -0.5,
                  ),
                ),
                const SizedBox(height: 8),
                const SizedBox(height: 8),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStatsGrid() {
    return Row(
      children: [
        Expanded(child: _StatItem(title: 'WASHES', value: '$_washes', color: const Color(0xFFDDF4E6))),
        const SizedBox(width: 16),
        Expanded(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
            decoration: BoxDecoration(
              color: const Color(0xFFF1E4FF),
              borderRadius: BorderRadius.circular(24),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '$_points',
                  style: const TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF7C3AED),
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
          icon: LucideIcons.mapPin,
          title: 'Saved Locations',
          color: const Color(0xFFDDF4E6),
          onTap: () => _showComingSoon('Saved Locations'),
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

  Widget _buildLogoutButton() {
    return TextButton(
      onPressed: () async {
        await _authService.signOut();
        if (!mounted) return;
        
        Future.microtask(() {
          if (mounted) {
            Navigator.of(context, rootNavigator: true).pushNamedAndRemoveUntil('/', (route) => false);
          }
        });
      },
      style: TextButton.styleFrom(
        minimumSize: const Size(double.infinity, 50),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
        ),
      ),
      child: const Text(
        'END SESSION',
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

  void _showEditProfileModal() {
    final nameCtrl = TextEditingController(text: _userName);
    XFile? pickedFile;
    Uint8List? pickedBytes; // web-safe preview source
    bool isUploading = false;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) => Container(
          padding: EdgeInsets.only(left: 24, right: 24, top: 24, bottom: MediaQuery.of(ctx).viewInsets.bottom + 24),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(32)),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Edit Profile', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
              const SizedBox(height: 24),
              
              // Profile Photo Selector
              Center(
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
                      child: InkWell(
                        onTap: () async {
                          final ImagePicker picker = ImagePicker();
                          final XFile? image = await picker.pickImage(
                            source: ImageSource.gallery,
                            // Removed maxWidth, maxHeight, and imageQuality to prevent
                            // native Android crashes related to ExifInterface desugaring
                          );
                          if (image != null) {
                            // Pre-load bytes so the preview works on Web (no dart:io).
                            final bytes = await image.readAsBytes();
                            setModalState(() {
                              pickedFile = image;
                              pickedBytes = bytes;
                            });
                          }
                        },
                        child: Container(
                          padding: const EdgeInsets.all(8),
                          decoration: const BoxDecoration(
                            color: Color(0xFF0D9488),
                            shape: BoxShape.circle,
                          ),
                          child: const Icon(LucideIcons.camera, size: 20, color: Colors.white),
                        ),
                      ),
                    ),
                  ],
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
                      ScaffoldMessenger.of(ctx).showSnackBar(
                        const SnackBar(
                          content: Text('Full name must be at least 2 characters'),
                          behavior: SnackBarBehavior.floating,
                        ),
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
                          if (!isPhotoWithinLimit(bytes.length)) {
                            throw Exception(photoSizeErrorMessage());
                          }
                          final sb = SupabaseService.clientOrNull;
                          if (sb == null) {
                            throw Exception('Photo upload is not configured on this device.');
                          }
                          final storagePath =
                              'profiles/${DateTime.now().millisecondsSinceEpoch}_${pickedFile!.name}';
                          await sb.storage.from('documents').uploadBinary(
                                storagePath,
                                bytes,
                                fileOptions: const FileOptions(
                                  cacheControl: '3600',
                                  upsert: true,
                                ),
                              );
                          finalPhotoUrl =
                              sb.storage.from('documents').getPublicUrl(storagePath);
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

                      if (!ctx.mounted) return;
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
                        Navigator.pop(ctx);
                        if (mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            SnackBar(
                              content: Text(
                                photoWarning != null
                                    ? 'Name saved. Photo failed: $photoWarning'
                                    : 'Profile updated!',
                              ),
                              backgroundColor: const Color(0xFF0D9488),
                              behavior: SnackBarBehavior.floating,
                            ),
                          );
                        }
                      } else {
                        ScaffoldMessenger.of(ctx).showSnackBar(
                          SnackBar(
                            content: Text(
                              res['message']?.toString() ?? 'Could not save profile',
                            ),
                            behavior: SnackBarBehavior.floating,
                          ),
                        );
                      }
                    } catch (e) {
                      debugPrint('Error updating profile: $e');
                      if (ctx.mounted) {
                        final msg = e.toString().replaceFirst('Exception: ', '');
                        ScaffoldMessenger.of(ctx).showSnackBar(
                          SnackBar(
                            content: Text(msg),
                            behavior: SnackBarBehavior.floating,
                          ),
                        );
                      }
                    } finally {
                      if (ctx.mounted) setModalState(() => isUploading = false);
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
            Text('Customer Feedback', style: TextStyle(fontWeight: FontWeight.w900)),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Your feedback helps us improve!',
              style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF0F172A)),
            ),
            const SizedBox(height: 12),
            const Text(
              'To leave a review for a carwash service:',
              style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
            ),
            const SizedBox(height: 8),
            const Text('1. Go to your "Bookings" tab'),
            const Text('2. Scroll down to "History Logs"'),
            const Text('3. Tap "Leave a Review" on any completed service'),
            const SizedBox(height: 16),
            const Text(
              'For general app feedback, please contact support.',
              style: TextStyle(fontStyle: FontStyle.italic, color: Color(0xFF94A3B8), fontSize: 12),
            ),
          ],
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
