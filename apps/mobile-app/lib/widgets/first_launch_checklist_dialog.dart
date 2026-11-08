import 'dart:convert';
import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../config/backend_config.dart';

/// Representation of a shop item for the nearest matcher checklist
class MatcherShopItem {
  final String shopId;
  final String shopName;
  final String shopAddress;
  final double latitude;
  final double longitude;
  final int queueCount;
  final int queueCapacity;
  final int washingBays;
  final String avgRating;
  final bool isOpen;
  final bool acceptingBookings;
  final List<String> serviceNames;
  final List<String> cateredVehicles;
  final String? shopPhotoUrl;

  const MatcherShopItem({
    required this.shopId,
    required this.shopName,
    required this.shopAddress,
    required this.latitude,
    required this.longitude,
    this.queueCount = 0,
    this.queueCapacity = 0,
    this.washingBays = 1,
    this.avgRating = '4.8',
    this.isOpen = true,
    this.acceptingBookings = true,
    this.serviceNames = const [],
    this.cateredVehicles = const ['Sedan', 'SUV', 'Motorcycle'],
    this.shopPhotoUrl,
  });
}

/// Simple, straight-to-the-point 3-question filter checklist
/// showing the top 5 nearest car washes matching user choices.
class FirstLaunchChecklistDialog extends StatefulWidget {
  final List<MatcherShopItem> shops;
  final LatLng? currentLocation;
  final bool currentLocationGranted;
  final ValueChanged<MatcherShopItem>? onShopSelected;
  final VoidCallback? onLocationRequested;
  final VoidCallback? onExploreTap;

  const FirstLaunchChecklistDialog({
    super.key,
    this.shops = const [],
    this.currentLocation,
    this.currentLocationGranted = false,
    this.onShopSelected,
    this.onLocationRequested,
    this.onExploreTap,
  });

  static const String keyDismissed = 'pref_carwash_matcher_dismissed_v2';
  static const String keyVehicle = 'pref_matcher_vehicle';
  static const String keyService = 'pref_matcher_service';
  static const String keyTiming = 'pref_matcher_timing';

  static Future<bool> shouldShowChecklist() async {
    final prefs = await SharedPreferences.getInstance();
    return !(prefs.getBool(keyDismissed) ?? false);
  }

  static Future<void> markDismissed() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(keyDismissed, true);
  }

  @override
  State<FirstLaunchChecklistDialog> createState() => _FirstLaunchChecklistDialogState();
}

class _FirstLaunchChecklistDialogState extends State<FirstLaunchChecklistDialog> {
  // 3 Simple choices
  String _selectedVehicle = 'Car'; // 'Car', 'SUV', 'Motorcycle'
  String _selectedWash = 'Quick Wash'; // 'Quick Wash', 'Full Wash', 'Deep Clean'
  String _selectedTiming = 'Now'; // 'Now', 'Later Today'

  bool _loading = true;
  List<MatcherShopItem> _shops = [];
  bool _isLoadingShops = false;
  String _loadError = '';

  @override
  void initState() {
    super.initState();
    _shops = List.from(widget.shops);
    _loadPreferences();
    if (_shops.isEmpty) {
      _fetchShopsFromBackend();
    }
  }

  Future<void> _fetchShopsFromBackend() async {
    if (!mounted) return;
    setState(() {
      _isLoadingShops = true;
      _loadError = '';
    });
    try {
      final shopsUrl = BackendConfig.getApiUrl(path: '/maps/shops');
      final res = await http.get(Uri.parse(shopsUrl), headers: BackendConfig.jsonApiHeaders).timeout(const Duration(seconds: 10));
      if (res.statusCode == 200) {
        final body = jsonDecode(res.body);
        final markers = (body['markers'] as List<dynamic>? ?? []);
        final parsed = <MatcherShopItem>[];
        for (final s in markers) {
          final lat = (s['latitude'] as num?)?.toDouble();
          final lng = (s['longitude'] as num?)?.toDouble();
          if (lat == null || lng == null) continue;
          final caters = (s['catered_vehicles'] as List<dynamic>? ?? [])
              .map((e) => e.toString())
              .toList();
          final services = (s['service_names'] as List<dynamic>? ?? [])
              .map((e) => e.toString())
              .toList();
          parsed.add(MatcherShopItem(
            shopId: s['shop_id']?.toString() ?? '',
            shopName: s['shop_name']?.toString() ?? 'Carwash',
            shopAddress: s['shop_address']?.toString() ?? '',
            latitude: lat,
            longitude: lng,
            queueCount: (s['queue_count'] as num?)?.toInt() ?? 0,
            queueCapacity: (s['queue_capacity'] as num?)?.toInt() ?? 0,
            washingBays: (s['washing_bays'] as num?)?.toInt() ?? 1,
            avgRating: s['avg_rating']?.toString() ?? '4.8',
            isOpen: s['is_open'] == true,
            acceptingBookings: s['accepting_bookings'] != false,
            serviceNames: services,
            cateredVehicles: caters.isNotEmpty ? caters : const ['Sedan', 'SUV', 'Motorcycle'],
            shopPhotoUrl: s['shop_photo_url']?.toString(),
          ));
        }
        if (mounted) {
          setState(() {
            _shops = parsed;
            _isLoadingShops = false;
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _isLoadingShops = false;
            _loadError = 'Failed to load shops (${res.statusCode})';
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoadingShops = false;
          _loadError = 'Connection timeout';
        });
      }
    }
  }

  Future<void> _loadPreferences() async {
    final prefs = await SharedPreferences.getInstance();
    setState(() {
      _selectedVehicle = prefs.getString(FirstLaunchChecklistDialog.keyVehicle) ?? 'Car';
      _selectedWash = prefs.getString(FirstLaunchChecklistDialog.keyService) ?? 'Quick Wash';
      _selectedTiming = prefs.getString(FirstLaunchChecklistDialog.keyTiming) ?? 'Now';
      _loading = false;
    });
  }

  Future<void> _savePreference(String key, String val) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(key, val);
  }

  double _computeDistanceKm(double lat1, double lon1, double lat2, double lon2) {
    const p = 0.017453292519943295; // Math.PI / 180
    final a = 0.5 -
        math.cos((lat2 - lat1) * p) / 2 +
        math.cos(lat1 * p) * math.cos(lat2 * p) * (1 - math.cos((lon2 - lon1) * p)) / 2;
    return 12742 * math.asin(math.sqrt(a)); // 2 * R * asin...
  }

  List<({MatcherShopItem shop, double distanceKm, int score})> _getTop5NearestShops() {
    final userLoc = widget.currentLocation ?? const LatLng(10.6765, 122.9510); // Fallback to Bacolod
    final all = _shops.isNotEmpty ? _shops : widget.shops;

    final scored = <({MatcherShopItem shop, double distanceKm, int score})>[];

    for (final s in all) {
      final km = _computeDistanceKm(userLoc.latitude, userLoc.longitude, s.latitude, s.longitude);

      int matchScore = 100;

      // 1. Vehicle match
      final caters = s.cateredVehicles.map((e) => e.toLowerCase()).toList();
      if (_selectedVehicle == 'Car' && (caters.contains('sedan') || caters.contains('hatchback') || caters.contains('car'))) {
        matchScore += 30;
      } else if (_selectedVehicle == 'SUV' && (caters.contains('suv') || caters.contains('pickup') || caters.contains('van'))) {
        matchScore += 30;
      } else if (_selectedVehicle == 'Motorcycle' && (caters.contains('motorcycle') || caters.contains('bike') || caters.contains('2 wheeler'))) {
        matchScore += 30;
      }

      // 2. Wash match
      final servicesStr = s.serviceNames.join(' ').toLowerCase();
      if (_selectedWash == 'Quick Wash' && (servicesStr.contains('body') || servicesStr.contains('foam') || servicesStr.contains('wash'))) {
        matchScore += 25;
      } else if (_selectedWash == 'Full Wash' && (servicesStr.contains('interior') || servicesStr.contains('vacuum') || servicesStr.contains('detail'))) {
        matchScore += 25;
      } else if (_selectedWash == 'Deep Clean' && (servicesStr.contains('under') || servicesStr.contains('engine') || servicesStr.contains('wax') || servicesStr.contains('ceramic'))) {
        matchScore += 25;
      }

      // 3. Timing match
      if (_selectedTiming == 'Now') {
        if (s.isOpen) matchScore += 20;
        if (s.queueCount == 0) matchScore += 15;
        if (s.queueCount > 3) matchScore -= 10;
      }

      scored.add((shop: s, distanceKm: km, score: matchScore));
    }

    // Sort primarily by distance, prioritizing match score
    scored.sort((a, b) {
      // Prioritize proximity while keeping matching relevant
      final distDiff = a.distanceKm.compareTo(b.distanceKm);
      if ((a.distanceKm - b.distanceKm).abs() < 1.0) {
        return b.score.compareTo(a.score);
      }
      return distDiff;
    });

    return scored.take(5).toList();
  }

  @override
  Widget build(BuildContext context) {
    final top5 = _getTop5NearestShops();

    return Dialog(
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480, maxHeight: 680),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Header
              Row(
                children: [
                  Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(
                      color: const Color(0xFFCCFBF1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(LucideIcons.sparkles, color: Color(0xFF0D9488), size: 20),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: const [
                        Text(
                          'Find Your Best Wash',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF0F172A),
                            letterSpacing: -0.3,
                          ),
                        ),
                        SizedBox(height: 2),
                        Text(
                          '3 quick questions to match 5 nearest car washes',
                          style: TextStyle(
                            fontSize: 11.5,
                            fontWeight: FontWeight.w500,
                            color: Color(0xFF64748B),
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(LucideIcons.x, size: 20, color: Color(0xFF94A3B8)),
                    splashRadius: 20,
                    onPressed: () async {
                      await FirstLaunchChecklistDialog.markDismissed();
                      if (context.mounted) Navigator.pop(context);
                    },
                  ),
                ],
              ),
              const SizedBox(height: 12),
              const Divider(height: 1, color: Color(0xFFE2E8F0)),
              const SizedBox(height: 12),

              // Scrollable 3 Questions + Top 5 Results
              Flexible(
                child: SingleChildScrollView(
                  physics: const BouncingScrollPhysics(),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // Question 1: What are you driving?
                      _buildQuestionHeader(
                        number: '1',
                        icon: LucideIcons.car,
                        title: 'What are you driving?',
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          _buildChoiceChip(
                            label: 'Car',
                            sublabel: 'Sedan/Hatch',
                            icon: LucideIcons.car,
                            isSelected: _selectedVehicle == 'Car',
                            onTap: () {
                              setState(() => _selectedVehicle = 'Car');
                              _savePreference(FirstLaunchChecklistDialog.keyVehicle, 'Car');
                            },
                          ),
                          const SizedBox(width: 8),
                          _buildChoiceChip(
                            label: 'SUV',
                            sublabel: 'Pickup / Van',
                            icon: LucideIcons.truck,
                            isSelected: _selectedVehicle == 'SUV',
                            onTap: () {
                              setState(() => _selectedVehicle = 'SUV');
                              _savePreference(FirstLaunchChecklistDialog.keyVehicle, 'SUV');
                            },
                          ),
                          const SizedBox(width: 8),
                          _buildChoiceChip(
                            label: 'Motorcycle',
                            sublabel: '2-Wheeler',
                            icon: LucideIcons.bike,
                            isSelected: _selectedVehicle == 'Motorcycle',
                            onTap: () {
                              setState(() => _selectedVehicle = 'Motorcycle');
                              _savePreference(FirstLaunchChecklistDialog.keyVehicle, 'Motorcycle');
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),

                      // Question 2: What wash do you need?
                      _buildQuestionHeader(
                        number: '2',
                        icon: LucideIcons.sprayCan,
                        title: 'What wash do you need?',
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          _buildChoiceChip(
                            label: 'Quick Wash',
                            sublabel: 'Body & Foam',
                            icon: LucideIcons.droplet,
                            isSelected: _selectedWash == 'Quick Wash',
                            onTap: () {
                              setState(() => _selectedWash = 'Quick Wash');
                              _savePreference(FirstLaunchChecklistDialog.keyService, 'Quick Wash');
                            },
                          ),
                          const SizedBox(width: 8),
                          _buildChoiceChip(
                            label: 'Full Wash',
                            sublabel: 'Body + Vacuum',
                            icon: LucideIcons.sparkles,
                            isSelected: _selectedWash == 'Full Wash',
                            onTap: () {
                              setState(() => _selectedWash = 'Full Wash');
                              _savePreference(FirstLaunchChecklistDialog.keyService, 'Full Wash');
                            },
                          ),
                          const SizedBox(width: 8),
                          _buildChoiceChip(
                            label: 'Deep Clean',
                            sublabel: 'Under / Engine',
                            icon: LucideIcons.shieldCheck,
                            isSelected: _selectedWash == 'Deep Clean',
                            onTap: () {
                              setState(() => _selectedWash = 'Deep Clean');
                              _savePreference(FirstLaunchChecklistDialog.keyService, 'Deep Clean');
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),

                      // Question 3: When do you want it?
                      _buildQuestionHeader(
                        number: '3',
                        icon: LucideIcons.clock,
                        title: 'When do you want it?',
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          _buildChoiceChip(
                            label: 'Now',
                            sublabel: 'Shortest Queue',
                            icon: LucideIcons.zap,
                            isSelected: _selectedTiming == 'Now',
                            onTap: () {
                              setState(() => _selectedTiming = 'Now');
                              _savePreference(FirstLaunchChecklistDialog.keyTiming, 'Now');
                            },
                          ),
                          const SizedBox(width: 8),
                          _buildChoiceChip(
                            label: 'Later Today',
                            sublabel: 'Schedule Slot',
                            icon: LucideIcons.calendar,
                            isSelected: _selectedTiming == 'Later Today',
                            onTap: () {
                              setState(() => _selectedTiming = 'Later Today');
                              _savePreference(FirstLaunchChecklistDialog.keyTiming, 'Later Today');
                            },
                          ),
                        ],
                      ),
                      const SizedBox(height: 18),

                      // Live Dynamic Section: Top 5 Nearest
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF0FDFA),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFF99F6E4)),
                        ),
                        child: Row(
                          children: [
                            const Icon(LucideIcons.navigation, size: 16, color: Color(0xFF0D9488)),
                            const SizedBox(width: 8),
                            const Expanded(
                              child: Text(
                                'TOP 5 NEAREST CAR WASHES',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w900,
                                  color: Color(0xFF0F766E),
                                  letterSpacing: 0.5,
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: const Color(0xFF0D9488),
                                borderRadius: BorderRadius.circular(20),
                              ),
                              child: Text(
                                '${top5.length} Matches',
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.bold,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 10),

                      // Shop Cards List
                      if (_isLoadingShops)
                        Container(
                          padding: const EdgeInsets.symmetric(vertical: 24, horizontal: 16),
                          child: Center(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: const [
                                SizedBox(
                                  width: 26,
                                  height: 26,
                                  child: CircularProgressIndicator(strokeWidth: 2.5, color: Color(0xFF0D9488)),
                                ),
                                SizedBox(height: 12),
                                Text(
                                  'Finding nearest car washes in Bacolod...',
                                  style: TextStyle(color: Color(0xFF0F766E), fontSize: 13, fontWeight: FontWeight.w600),
                                ),
                              ],
                            ),
                          ),
                        )
                      else if (top5.isEmpty)
                        Container(
                          padding: const EdgeInsets.all(20),
                          child: Center(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                const Icon(LucideIcons.mapPinOff, size: 28, color: Color(0xFF94A3B8)),
                                const SizedBox(height: 8),
                                Text(
                                  _loadError.isNotEmpty ? _loadError : 'No nearby car washes found matching your criteria.',
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(color: Color(0xFF64748B), fontSize: 13),
                                ),
                                const SizedBox(height: 10),
                                TextButton.icon(
                                  onPressed: _fetchShopsFromBackend,
                                  icon: const Icon(LucideIcons.refreshCw, size: 14, color: Color(0xFF0D9488)),
                                  label: const Text('Reload Nearest Shops', style: TextStyle(color: Color(0xFF0D9488), fontWeight: FontWeight.bold)),
                                ),
                              ],
                            ),
                          ),
                        )
                      else
                        ...List.generate(top5.length, (idx) {
                          final item = top5[idx];
                          final s = item.shop;
                          final distStr = '${item.distanceKm.toStringAsFixed(1)} km away';
                          return _buildShopMatchCard(
                            rank: idx + 1,
                            shop: s,
                            distStr: distStr,
                            onTap: () async {
                              await FirstLaunchChecklistDialog.markDismissed();
                              if (context.mounted) Navigator.pop(context);
                              widget.onShopSelected?.call(s);
                            },
                          );
                        }),
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 12),
              const Divider(height: 1, color: Color(0xFFE2E8F0)),
              const SizedBox(height: 10),

              // Bottom Button: Explore Map
              SizedBox(
                width: double.infinity,
                child: ElevatedButton.icon(
                  onPressed: () async {
                    await FirstLaunchChecklistDialog.markDismissed();
                    if (context.mounted) Navigator.pop(context);
                    widget.onExploreTap?.call();
                  },
                  icon: const Icon(LucideIcons.map, size: 16, color: Colors.white),
                  label: const Text(
                    'Explore Map & All Shops',
                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Colors.white),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF0D9488),
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    elevation: 0,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildQuestionHeader({required String number, required IconData icon, required String title}) {
    return Row(
      children: [
        Container(
          width: 20,
          height: 20,
          decoration: const BoxDecoration(
            color: Color(0xFF0D9488),
            shape: BoxShape.circle,
          ),
          alignment: Alignment.center,
          child: Text(
            number,
            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.bold, color: Colors.white),
          ),
        ),
        const SizedBox(width: 8),
        Icon(icon, size: 15, color: const Color(0xFF0D9488)),
        const SizedBox(width: 6),
        Text(
          title,
          style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w800, color: Color(0xFF0F172A)),
        ),
      ],
    );
  }

  Widget _buildChoiceChip({
    required String label,
    required String sublabel,
    required IconData icon,
    required bool isSelected,
    required VoidCallback onTap,
  }) {
    return Expanded(
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
          decoration: BoxDecoration(
            color: isSelected ? const Color(0xFF0D9488) : const Color(0xFFF8FAFC),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(
              color: isSelected ? const Color(0xFF0F766E) : const Color(0xFFCBD5E1),
              width: isSelected ? 1.5 : 1.0,
            ),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 16, color: isSelected ? Colors.white : const Color(0xFF64748B)),
              const SizedBox(height: 3),
              Text(
                label,
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w800,
                  color: isSelected ? Colors.white : const Color(0xFF1E293B),
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              Text(
                sublabel,
                style: TextStyle(
                  fontSize: 9.5,
                  fontWeight: FontWeight.w500,
                  color: isSelected ? Colors.white70 : const Color(0xFF64748B),
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildShopMatchCard({
    required int rank,
    required MatcherShopItem shop,
    required String distStr,
    required VoidCallback onTap,
  }) {
    final hasNoQueue = shop.queueCount == 0;
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: const Color(0xFFE2E8F0)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.02),
            blurRadius: 4,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          // Rank Badge
          Container(
            width: 26,
            height: 26,
            decoration: BoxDecoration(
              color: rank == 1 ? const Color(0xFFFEF3C7) : const Color(0xFFF1F5F9),
              shape: BoxShape.circle,
              border: Border.all(
                color: rank == 1 ? const Color(0xFFFDE68A) : const Color(0xFFE2E8F0),
              ),
            ),
            alignment: Alignment.center,
            child: Text(
              '$rank',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w900,
                color: rank == 1 ? const Color(0xFFB45309) : const Color(0xFF64748B),
              ),
            ),
          ),
          const SizedBox(width: 10),

          // Shop Info
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  shop.shopName,
                  style: const TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w800,
                    color: Color(0xFF0F172A),
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 3),
                Row(
                  children: [
                    Text(
                      distStr,
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.bold,
                        color: Color(0xFF0D9488),
                      ),
                    ),
                    const Text(' · ', style: TextStyle(color: Color(0xFF94A3B8))),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                      decoration: BoxDecoration(
                        color: hasNoQueue ? const Color(0xFFDCFCE7) : const Color(0xFFE0F2FE),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        hasNoQueue ? 'No Queue' : '${shop.queueCount} in queue',
                        style: TextStyle(
                          fontSize: 9.5,
                          fontWeight: FontWeight.bold,
                          color: hasNoQueue ? const Color(0xFF15803D) : const Color(0xFF0369A1),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),

          // Book / Select Button
          ElevatedButton(
            onPressed: onTap,
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF0D9488),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              elevation: 0,
            ),
            child: const Text(
              'Book',
              style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.bold, color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }
}
