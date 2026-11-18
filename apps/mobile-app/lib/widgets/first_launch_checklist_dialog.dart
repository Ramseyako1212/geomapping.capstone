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

/// Verified initial Bacolod Carwash Shops to guarantee instant display with 0ms delay
const List<MatcherShopItem> kDefaultBacolodMatcherShops = [
    MatcherShopItem(
      shopId: "6f6fae29-bef9-4602-9dad-45e836f653ea",
      shopName: "AUTO TRUST CAR SEVICES",
      shopAddress: "Brgy, Mabini Highway, Zone 15, Talisay, 6115 Negros Occidental",
      latitude: 10.715747,
      longitude: 122.96104875,
      queueCount: 1,
      queueCapacity: 15,
      washingBays: 3,
      avgRating: "4.5",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Quick Clean Wash","FreshRide Care","GlossGuard","Interior Revive","Complete Auto Detail","Sedan / Hatchback Body Foam Wash & Wax","Sedan Interior Vacuum & Cabin Sanitize","SUV High-Foam Wash & Underchassis Rinse","SUV Complete Care (Wash + Vacuum + Wax)","Van / MPV Full Family Detailing & Wash","Van Deep Interior Shampoo & Odor Neutralizer","Pickup Truck Bed Wash & Heavy-Duty Underwash","Pickup Tough Guard Wash & Ceramic Shine","Motorcycle / Scooter Precision Wash","Motorcycle Deep Clean & Wax Protection","Underwash & Rust Shield Protection (All Vehicles)","Engine Bay Precision Steam Clean (All Vehicles)"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_gallery/6f6fae29-bef9-4602-9dad-45e836f653ea/0c83c7ee-0055-45e7-963f-13c0f32ee764.jpg",
    ),
    MatcherShopItem(
      shopId: "e9f86559-3dae-4b66-bac1-f9aa26a18c08",
      shopName: "DON'S JDM AUTOSPA",
      shopAddress: "4th road, Burgos Ave, Barangay Villamonte, Bacolod, 6100 Negros Occidental",
      latitude: 10.66523012,
      longitude: 122.96352671,
      queueCount: 2,
      queueCapacity: 60,
      washingBays: 6,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Standard Car Wash","Wash & Vacuum","Premium Car Wash","Interior Detailing","SUV Heavy-Duty Mud Wash","Motorcycle Quick Rinse & Chain Lube","Sedan JDM Gloss Foam & Wax","Hatchback City Compact Express Wash","Car Detailing"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_photos/a078cb62-cfa4-4090-aa56-f3d33b9e9bc0/1f24ced6-1bbf-41ae-8048-83a81e1ef5eb.jpg",
    ),
    MatcherShopItem(
      shopId: "e0c682ec-c123-490e-804e-c75319f27600",
      shopName: "AUTO CENTRIC",
      shopAddress: "Circumferential Road, C.L. Montelibano Ave, Bacolod, Negros Occidental",
      latitude: 10.67006882,
      longitude: 122.96956951,
      queueCount: 0,
      queueCapacity: 50,
      washingBays: 5,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Express Car Clean","Interior Cleaning","Complete Auto Detailing","Engine Care","SUV Executive 3-Row Interior Deep Clean","Sedan Daily Commute Express","Van 12-15 Seater Complete Interior Steam & Disinfection","Pickup 4x4 Underchassis Mud Blast & Degrease"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_photos/35249a76-d0d7-4d6c-ae66-8f83afe289d1/9e1b0108-c75f-4735-9e8a-937bad54bcb6.jpg",
    ),
    MatcherShopItem(
      shopId: "9607754f-23ea-45c6-bcba-e91be67aeb35",
      shopName: "SPEEDSHOCK CARWASH & CAFE",
      shopAddress: "MXC3+95H, 45 Burgos Ave, Bacolod, 6100 Negros Occidental",
      latitude: 10.67080692,
      longitude: 122.95282892,
      queueCount: 0,
      queueCapacity: 20,
      washingBays: 2,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Aqua Rush","Clean Cruise","Gloss Guard","Deep Ride Revival Detail","SUV Speed Wash & Tire Armor","Sedan Express Foam & Quick Dry","Motorcycle Big Bike Foam Wash & Exhaust Polish"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_photos/1ad847be-46b2-43ed-8051-20c47492a6a8/fc5e8b44-ae08-443f-92d4-0b8835cdbef6.jpg",
    ),
    MatcherShopItem(
      shopId: "be996fb5-63de-4374-b610-c45c2596bf92",
      shopName: "AUTO DOCS",
      shopAddress: "Senator Jose Locsin St, Silay, Negros Occidental, Silay City",
      latitude: 10.7916587,
      longitude: 122.9764389,
      queueCount: 0,
      queueCapacity: 40,
      washingBays: 4,
      avgRating: "4.5",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["2 WHEELER (MOTORCYCLE)","LEVEL 1 CLEANING","LEVEL 2 CLEANING","DETAILING","SUV All-Terrain Underwash & Rust Shield","Pickup Truck Heavy Bed Rinse & High-Pressure Wash","Sedan Precision Engine Bay Steam Clean"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_photos/31fdbf05-95f0-4e5e-8096-5e71feb714a7/9a754d15-5752-4057-b4ed-fd469460da0f.jpg",
    ),
    MatcherShopItem(
      shopId: "8310959b-0cdd-4c47-b368-3bad5d6054d0",
      shopName: "RVS MOTORSHOP AND CARWASH",
      shopAddress: "146, 138 Dahlia Street, Bacolod, 6100 Negros Occidental",
      latitude: 10.66887297,
      longitude: 122.96672654,
      queueCount: 0,
      queueCapacity: 50,
      washingBays: 5,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Exterior Car Wash","Interior Cleaning & Vacuuming","Car Detailing","Waxing / Buffing","Motorcycle Deep Degrease & Ceramic Wax","Scooter & Underbone Express Shampoo"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_photos/e1b9470c-1043-45cf-a2e9-2bdbe1a370f5/75fd295a-6c2d-48b7-8a7f-d09b7dddc941.jpg",
    ),
    MatcherShopItem(
      shopId: "63c0e0c5-39ab-41d8-a290-2aade2c09992",
      shopName: "EZE CARWASH AND DETAILING SERVICES",
      shopAddress: "Osmeña Ave, Victorias, Negros Occidental, Victorias City",
      latitude: 10.90625387,
      longitude: 123.07797095,
      queueCount: 0,
      queueCapacity: 30,
      washingBays: 3,
      avgRating: "4.5",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["UNDER WASH","BODY WASH","DETAILING","COMBO CLEANING","Van Family Road-Trip Deep Wash & Vacuum","SUV Ceramic Foam & Rain Repel","Sedan Mirror Finish Detailing & Polish"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_gallery/63c0e0c5-39ab-41d8-a290-2aade2c09992/c6cd9d21-7d05-4b84-aa1b-629ce467af95.jpg",
    ),
    MatcherShopItem(
      shopId: "19f70468-4cd3-4828-bde1-f047466d05d1",
      shopName: "BIGBOIZ AUTOSPA CARWASH",
      shopAddress: "RX5F+7X7, Silay, Negros Occidental, Silay City",
      latitude: 10.79122154,
      longitude: 122.9867149,
      queueCount: 0,
      queueCapacity: 40,
      washingBays: 4,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Basic Wash","Interior Cleaning","Engine Cleaning","Full Detailing","SUV Big Boy Master Wash & Undercoat","Pickup Heavy Hauler Exterior & Bed Wash","Sedan Executive Interior Sanitization & Ozone"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_gallery/19f70468-4cd3-4828-bde1-f047466d05d1/ae69fcff-4c41-4597-87dc-e7119ec4d99f.jpg",
    ),
    MatcherShopItem(
      shopId: "b09523db-65ee-454c-94e8-f7f3f6723c21",
      shopName: "Tali's Rental & Carwash",
      shopAddress: "MX84+W6G, Solar Block Ave, Bacolod, 6100 Negros Occidental",
      latitude: 10.66741078,
      longitude: 122.9556138,
      queueCount: 0,
      queueCapacity: 20,
      washingBays: 2,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Shine Wash","Fresh Package","Premium Detailing"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_photos/fde87706-bc06-4029-96e4-dcf3d5a93912/c8ada138-62f3-458e-a010-cc82a915308a.jpg",
    ),
    MatcherShopItem(
      shopId: "d0ac5f14-a28d-4857-a059-495f4aac1452",
      shopName: "PRIME AUTOCARE",
      shopAddress: "22 FY Manalo St, Bacolod, 6100 Negros Occidental",
      latitude: 10.67187819,
      longitude: 122.95552085,
      queueCount: 0,
      queueCapacity: 30,
      washingBays: 3,
      avgRating: "4.5",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["FULL VIP WASH","PREMIUM WASH","STANDARD WASH"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_photos/0cee49d3-fed1-431a-a531-fb2dc7f841f0/0d186b32-0734-48a1-ba01-21253c20f765.jpg",
    ),
    MatcherShopItem(
      shopId: "6e727363-f537-4943-a623-b7b8da4f4a73",
      shopName: "THE UPPER NORTH",
      shopAddress: "QXXF+HRR, Eusebio St, Silay City Heritage Zone, Silay, Negros Occidental, Silay City",
      latitude: 10.79901551,
      longitude: 122.97451038,
      queueCount: 0,
      queueCapacity: 30,
      washingBays: 3,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["WASH/TB","WASH/TB/VACUUM","PREMIUM WASH","DETAILING"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_gallery/6e727363-f537-4943-a623-b7b8da4f4a73/f394c2ff-43b3-462c-a2ca-f237be8565c7.jpg",
    ),
    MatcherShopItem(
      shopId: "15bb8539-8ba4-4200-8037-b8fd966e6349",
      shopName: "DISTRICT 32",
      shopAddress: "22 YLAC Ave, Bacolod, 6100 Negros Occidental",
      latitude: 10.66908926,
      longitude: 122.96588446,
      queueCount: 2,
      queueCapacity: 30,
      washingBays: 3,
      avgRating: "4.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Premium Wash","Basic Wash"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_photos/7ff69a11-5629-44a7-aeb1-e9b315efc2d1/89ad9825-c5c7-46af-8d43-13390659ac07.jpg",
    ),
    MatcherShopItem(
      shopId: "3c140432-398a-493e-b5cb-2620ce752785",
      shopName: "ANTONIO'S CARWASH",
      shopAddress: "Brgy, BS Aquino Dr, Villamonte, Bacolod, 6100 Negros Occidental",
      latitude: 10.67006604,
      longitude: 122.96397929,
      queueCount: 0,
      queueCapacity: 30,
      washingBays: 3,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Basic Wash","Wash & Vacuum","Premium Wash & Wax","Full Detailing"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_gallery/3c140432-398a-493e-b5cb-2620ce752785/787d0f72-77c6-4473-9e29-ab64eb170d85.jpg",
    ),
    MatcherShopItem(
      shopId: "b40608b6-853d-4392-b243-0e559a9638c8",
      shopName: "HQG MOTORPARTS AND CARWASH",
      shopAddress: "118 Boulevard St., National Highway, Enrique B. Magalona, 6118 Negros Occidental, Enrique B. Magalona",
      latitude: 10.87735668,
      longitude: 122.98296811,
      queueCount: 0,
      queueCapacity: 20,
      washingBays: 2,
      avgRating: "4.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["Quick Wash","Wash & Vacuum"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_gallery/b40608b6-853d-4392-b243-0e559a9638c8/fe26e192-61c3-4a3f-8e73-88f787d893f4.jpg",
    ),
    MatcherShopItem(
      shopId: "ab1db564-64a7-4e32-94c1-35744be38a7b",
      shopName: "ROYAL ARSENAL CARWASH",
      shopAddress: "QXRQ+36Q, J.Pitong Ledesma St, Silay, Negros Occidental, Silay City",
      latitude: 10.79045219,
      longitude: 122.98821158,
      queueCount: 0,
      queueCapacity: 20,
      washingBays: 2,
      avgRating: "5.0",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["BASIC WASH","PREMIUM WASH","Detailing"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_gallery/ab1db564-64a7-4e32-94c1-35744be38a7b/cea237bb-137c-44de-b763-ed8f7afea773.jpg",
    ),
    MatcherShopItem(
      shopId: "fdd327ca-b54f-46be-85a3-1f5dce2cc4a2",
      shopName: "WAZZ UP CARWASH",
      shopAddress: "MX84+WPF, Galo St, Bacolod, 6100 Negros Occidental",
      latitude: 10.66740113,
      longitude: 122.95654902,
      queueCount: 0,
      queueCapacity: 30,
      washingBays: 3,
      avgRating: "4.5",
      isOpen: true,
      acceptingBookings: true,
      serviceNames: ["QUICK SHINE WASH","FRESH RIDE PACKAGE","ULTIMATE SHINE DETAILING"],
      cateredVehicles: ["Sedan","SUV","Motorcycle","Van","Pickup"],
      shopPhotoUrl: "https://ljuiiodhdstiotthwxtn.supabase.co/storage/v1/object/public/documents/shop_gallery/fdd327ca-b54f-46be-85a3-1f5dce2cc4a2/3d8b7e6f-8111-4d9d-8b81-e61cf5823dd8.jpg",
    ),
];

class _ShopMatchScore {
  final MatcherShopItem shop;
  final double distanceKm;
  final double score;
  final String matchedTag;
  final String timingBadge;
  final bool isGreenBadge;

  const _ShopMatchScore({
    required this.shop,
    required this.distanceKm,
    required this.score,
    required this.matchedTag,
    required this.timingBadge,
    required this.isGreenBadge,
  });
}

/// Simple, straight-to-the-point 3-question filter checklist
/// showing the top 5 nearest car washes matching user choices.
class FirstLaunchChecklistDialog extends StatefulWidget {
  final List<MatcherShopItem> shops;
  final LatLng? currentLocation;
  final bool currentLocationGranted;
  final bool isFilterActive;
  final ValueChanged<MatcherShopItem>? onShopSelected;
  final VoidCallback? onLocationRequested;
  final VoidCallback? onExploreTap;
  final ValueChanged<List<MatcherShopItem>>? onShowTop5OnMap;
  final VoidCallback? onTurnOffFilter;

  const FirstLaunchChecklistDialog({
    super.key,
    this.shops = const [],
    this.currentLocation,
    this.currentLocationGranted = false,
    this.isFilterActive = false,
    this.onShopSelected,
    this.onLocationRequested,
    this.onExploreTap,
    this.onShowTop5OnMap,
    this.onTurnOffFilter,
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

  List<MatcherShopItem> _shops = [];
  bool _isLoadingShops = false;

  @override
  void initState() {
    super.initState();
    _shops = widget.shops.isNotEmpty
        ? List.from(widget.shops)
        : List.from(kDefaultBacolodMatcherShops);
    _loadPreferences();
    _fetchShopsFromBackend();
  }

  @override
  void didUpdateWidget(covariant FirstLaunchChecklistDialog oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.shops.isNotEmpty) {
      setState(() {
        _shops = List.from(widget.shops);
        _isLoadingShops = false;
      });
    }
  }

  Future<void> _fetchShopsFromBackend() async {
    if (!mounted) return;
    setState(() {
      _isLoadingShops = true;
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
        if (mounted && parsed.isNotEmpty) {
          setState(() {
            _shops = parsed;
            _isLoadingShops = false;
          });
        }
      } else {
        if (mounted) {
          setState(() {
            _isLoadingShops = false;
          });
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isLoadingShops = false;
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

  List<_ShopMatchScore> _getTop5NearestShops() {
    final userLoc = widget.currentLocation ?? const LatLng(10.6765, 122.9510); // Fallback to Bacolod
    final all = _shops.isNotEmpty
        ? _shops
        : (widget.shops.isNotEmpty ? widget.shops : kDefaultBacolodMatcherShops);

    final scored = <_ShopMatchScore>[];

    for (final s in all) {
      final km = _computeDistanceKm(userLoc.latitude, userLoc.longitude, s.latitude, s.longitude);

      double score = 100.0;
      String matchedTag = '✓ Available';

      // 1. Vehicle match
      final caters = s.cateredVehicles.map((e) => e.toLowerCase()).toList();
      final servicesStr = s.serviceNames.join(' ').toLowerCase();

      if (_selectedVehicle == 'Motorcycle') {
        if (servicesStr.contains('motorcycle') || servicesStr.contains('bike') || servicesStr.contains('2 wheeler') || servicesStr.contains('scooter')) {
          score += 65.0;
          matchedTag = '✓ Motorcycle Wash';
        } else if (caters.contains('motorcycle') || caters.contains('bike') || caters.contains('2 wheeler')) {
          score += 35.0;
          matchedTag = '✓ Motorcycle Catered';
        } else {
          score -= 30.0;
        }
      } else if (_selectedVehicle == 'SUV') {
        if (servicesStr.contains('suv') || servicesStr.contains('pickup') || servicesStr.contains('truck') || servicesStr.contains('van')) {
          score += 60.0;
          matchedTag = '✓ SUV & Pickup Wash';
        } else if (caters.contains('suv') || caters.contains('pickup') || caters.contains('van')) {
          score += 35.0;
          matchedTag = '✓ SUV Catered';
        }
      } else { // Car
        if (servicesStr.contains('sedan') || servicesStr.contains('car') || servicesStr.contains('hatchback')) {
          score += 55.0;
          matchedTag = '✓ Sedan / Car Wash';
        } else if (caters.contains('sedan') || caters.contains('car') || caters.contains('hatchback')) {
          score += 35.0;
          matchedTag = '✓ Car Catered';
        }
      }

      // 2. Wash match
      String? matchedWashName;
      if (_selectedWash == 'Quick Wash') {
        for (final sName in s.serviceNames) {
          final l = sName.toLowerCase();
          if (l.contains('quick') || l.contains('express') || l.contains('standard') || l.contains('basic') || l.contains('aqua') || l.contains('foam')) {
            matchedWashName = sName;
            break;
          }
        }
        if (matchedWashName != null) {
          score += 45.0;
          matchedTag = '✓ ' + matchedWashName;
        } else {
          score += 15.0;
        }
      } else if (_selectedWash == 'Full Wash') {
        for (final sName in s.serviceNames) {
          final l = sName.toLowerCase();
          if (l.contains('vacuum') || l.contains('interior') || l.contains('level 1') || l.contains('full') || l.contains('combo') || l.contains('cruise')) {
            matchedWashName = sName;
            break;
          }
        }
        if (matchedWashName != null) {
          score += 45.0;
          matchedTag = '✓ ' + matchedWashName;
        } else {
          score += 15.0;
        }
      } else if (_selectedWash == 'Deep Clean') {
        for (final sName in s.serviceNames) {
          final l = sName.toLowerCase();
          if (l.contains('detail') || l.contains('under') || l.contains('engine') || l.contains('steam') || l.contains('shield') || l.contains('wax') || l.contains('level 2')) {
            matchedWashName = sName;
            break;
          }
        }
        if (matchedWashName != null) {
          score += 45.0;
          matchedTag = '✓ ' + matchedWashName;
        } else {
          score += 15.0;
        }
      }

      // 3. Timing match
      String timingBadge;
      bool isGreenBadge;
      if (_selectedTiming == 'Now') {
        if (s.isOpen) {
          score += 35.0;
          if (s.queueCount == 0) {
            score += 30.0;
            timingBadge = 'No Queue';
            isGreenBadge = true;
          } else {
            score += math.max(0.0, 20.0 - (s.queueCount * 6.0));
            timingBadge = '${s.queueCount} in queue';
            isGreenBadge = s.queueCount <= 1;
          }
        } else {
          score -= 80.0;
          timingBadge = 'Closed';
          isGreenBadge = false;
        }
      } else { // Later Today
        if (s.acceptingBookings) {
          score += 40.0;
          score += math.min(30.0, s.washingBays * 6.0);
          timingBadge = '${s.washingBays} Bays Available';
          isGreenBadge = true;
        } else {
          score -= 40.0;
          timingBadge = 'Walk-in Only';
          isGreenBadge = false;
        }
      }

      // Composite proximity score: deduct 8 points per km
      final finalScore = score - (km * 8.0);

      scored.add(_ShopMatchScore(
        shop: s,
        distanceKm: km,
        score: finalScore,
        matchedTag: matchedTag,
        timingBadge: timingBadge,
        isGreenBadge: isGreenBadge,
      ));
    }

    // Sort descending by match score
    scored.sort((a, b) => b.score.compareTo(a.score));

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
                      if (top5.isEmpty && _isLoadingShops)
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
                                const Text(
                                  'No nearby car washes found matching your criteria.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(color: Color(0xFF64748B), fontSize: 13),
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
                            matchedTag: item.matchedTag,
                            timingBadge: item.timingBadge,
                            isGreenBadge: item.isGreenBadge,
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

              // Bottom Action Buttons: Filter to Top 5 and Turn Off Filter
              Row(
                children: [
                  // Button to turn off filter / show all
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () async {
                        await FirstLaunchChecklistDialog.markDismissed();
                        if (context.mounted) Navigator.pop(context);
                        widget.onTurnOffFilter?.call();
                        widget.onExploreTap?.call();
                      },
                      icon: const Icon(LucideIcons.filterX, size: 14, color: Color(0xFFE11D48)),
                      label: Text(
                        widget.isFilterActive ? 'Turn Off Filter' : 'Show All Shops',
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 12,
                          color: Color(0xFFE11D48),
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
                        side: const BorderSide(color: Color(0xFFFECDD3), width: 1.2),
                        backgroundColor: const Color(0xFFFFF1F2),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  // Button to show the top 5 car washes based on filter
                  Expanded(
                    child: ElevatedButton.icon(
                      onPressed: () async {
                        await FirstLaunchChecklistDialog.markDismissed();
                        if (context.mounted) Navigator.pop(context);
                        if (widget.onShowTop5OnMap != null) {
                          widget.onShowTop5OnMap!(top5.map((e) => e.shop).toList());
                        } else {
                          widget.onExploreTap?.call();
                        }
                      },
                      icon: const Icon(LucideIcons.mapPin, size: 15, color: Colors.white),
                      label: Text(
                        top5.isNotEmpty ? 'Show ${top5.length} on Map' : 'Explore Map',
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 12,
                          color: Colors.white,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0D9488),
                        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                        elevation: 0,
                      ),
                    ),
                  ),
                ],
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
    required String matchedTag,
    required String timingBadge,
    required bool isGreenBadge,
    required VoidCallback onTap,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: rank == 1 ? const Color(0xFF14B8A6) : const Color(0xFFE2E8F0),
          width: rank == 1 ? 1.5 : 1.0,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withOpacity(0.03),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              // Rank Badge
              Container(
                width: 26,
                height: 26,
                decoration: BoxDecoration(
                  color: rank == 1 ? const Color(0xFF0D9488) : const Color(0xFFF1F5F9),
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: rank == 1 ? const Color(0xFF0F766E) : const Color(0xFFCBD5E1),
                  ),
                ),
                alignment: Alignment.center,
                child: Text(
                  '$rank',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w900,
                    color: rank == 1 ? Colors.white : const Color(0xFF475569),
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
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                          decoration: BoxDecoration(
                            color: isGreenBadge ? const Color(0xFFDCFCE7) : const Color(0xFFE0F2FE),
                            borderRadius: BorderRadius.circular(6),
                          ),
                          child: Text(
                            timingBadge,
                            style: TextStyle(
                              fontSize: 9.5,
                              fontWeight: FontWeight.bold,
                              color: isGreenBadge ? const Color(0xFF15803D) : const Color(0xFF0369A1),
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
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  minimumSize: Size.zero,
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  elevation: 0,
                ),
                child: const Text(
                  'Book',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.white),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          // Dynamic Match Highlight Tag
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              color: const Color(0xFFF0FDFA),
              borderRadius: BorderRadius.circular(6),
              border: Border.all(color: const Color(0xFFCCFBF1)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(LucideIcons.checkCheck, size: 12, color: Color(0xFF0D9488)),
                const SizedBox(width: 4),
                Flexible(
                  child: Text(
                    matchedTag,
                    style: const TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w600,
                      color: Color(0xFF0F766E),
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
