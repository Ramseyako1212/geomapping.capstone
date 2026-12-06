import 'dart:convert';
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../config/backend_config.dart';
import '../utils/api_client.dart';

class BookingService {
  static final BookingService _instance = BookingService._internal();
  factory BookingService() => _instance;
  BookingService._internal();

  Future<Map<String, dynamic>> getShopServices(String shopId) async {
    final url = '/maps/shops/$shopId/services';
    debugPrint('📡 [BookingService] Fetching services from: ${BackendConfig.getApiUrl(path: url)}');
    final response = await ApiClient.get(url);
    debugPrint('📡 [BookingService] Response Status: ${response.statusCode}');
    if (response.isSuccess && response.body != null) {
      return {'status': 'success', 'services': response.body!['services']};
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch services');
  }

  Future<Map<String, dynamic>> createBooking({
    required String shopId,
    String? serviceId,
    List<String>? serviceIds,
    List<Map<String, dynamic>>? vehicles,
    required DateTime scheduledDatetime,
    String? vehicleType,
    String? vehicleSize,
    String? vehicleModel,
    String? vehicleColor,
    String? plateNumber,
    String? notes,
    int pointsToRedeem = 0,
    String? bayId,
    bool policyAccepted = true,
    String policyVersion = 'v1.0',
  }) async {
    final body = <String, dynamic>{
      'shop_id': shopId,
      'scheduled_datetime': scheduledDatetime.toUtc().toIso8601String(),
      if (serviceId != null && serviceId.isNotEmpty) 'service_id': serviceId,
      if (serviceIds != null && serviceIds.isNotEmpty) 'service_ids': serviceIds,
      if (vehicles != null && vehicles.isNotEmpty) 'vehicles': vehicles,
      if (vehicleType != null && vehicleType.isNotEmpty) 'vehicle_type': vehicleType,
      if (vehicleSize != null && vehicleSize.isNotEmpty) 'vehicle_size': vehicleSize,
      if (vehicleModel != null && vehicleModel.isNotEmpty) 'vehicle_model': vehicleModel,
      if (vehicleColor != null && vehicleColor.isNotEmpty) 'vehicle_color': vehicleColor,
      if (plateNumber != null && plateNumber.isNotEmpty) 'plate_number': plateNumber,
      if (notes != null && notes.isNotEmpty) 'notes': notes,
      if (pointsToRedeem > 0) 'points_to_redeem': pointsToRedeem,
      if (bayId != null && bayId.isNotEmpty) 'bay_id': bayId,
      'policy_accepted': policyAccepted,
      'policy_version': policyVersion,
    };
    final response = await ApiClient.post('/bookings', body: body);
    if (response.statusCode == 201 && response.body != null) {
      return {
        'status': 'success',
        'appointment': response.body!['appointment'],
        'group_booking_id': response.body!['group_booking_id'],
        'appointments': response.body!['appointments'],
        'total_price': response.body!['total_price'],
        'total_duration': response.body!['total_duration'],
        'vehicles': response.body!['vehicles'],
      };
    }
    return {
      ...ApiClient.toErrorMap(
        response,
        fallback: response.body?['message']?.toString() ??
            response.body?['error']?.toString() ?? 'Failed to create booking',
      ),
      if (response.body?['code'] != null) 'code': response.body!['code'],
    };
  }

  Future<List<Map<String, dynamic>>> getSavedVehicles() async {
    try {
      final response = await ApiClient.get('/customers/vehicles');
      if (response.isSuccess && response.body != null && response.body!['vehicles'] is List) {
        final list = List<Map<String, dynamic>>.from(response.body!['vehicles']);
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('customer_saved_vehicles', jsonEncode(list));
        return list;
      }
    } catch (e) {
      debugPrint('[BookingService] Failed to fetch vehicles from API: $e');
    }
    try {
      final prefs = await SharedPreferences.getInstance();
      final cached = prefs.getString('customer_saved_vehicles');
      if (cached != null) {
        final list = jsonDecode(cached);
        if (list is List) return List<Map<String, dynamic>>.from(list);
      }
    } catch (_) {}
    return [];
  }

  Future<Map<String, dynamic>> saveVehicle(Map<String, dynamic> vehicle) async {
    // 1. Optimistically persist locally so the user is never blocked
    try {
      final prefs = await SharedPreferences.getInstance();
      final cached = prefs.getString('customer_saved_vehicles');
      List<Map<String, dynamic>> currentList = [];
      if (cached != null) {
        final decoded = jsonDecode(cached);
        if (decoded is List) currentList = List<Map<String, dynamic>>.from(decoded);
      }
      final cleanPlate = vehicle['plate_number']?.toString().trim().toUpperCase() ?? '';
      final existingIdx = currentList.indexWhere(
        (v) =>
            (vehicle['id'] != null && v['id'] == vehicle['id']) ||
            (cleanPlate.isNotEmpty && v['plate_number']?.toString().toUpperCase() == cleanPlate),
      );
      final record = Map<String, dynamic>.from(vehicle);
      record['id'] ??= 'veh_${DateTime.now().millisecondsSinceEpoch}';
      if (existingIdx >= 0) {
        currentList[existingIdx] = record;
      } else {
        currentList.add(record);
      }
      await prefs.setString('customer_saved_vehicles', jsonEncode(currentList));
    } catch (_) {}

    // 2. Synchronize to backend
    try {
      final response = await ApiClient.post('/customers/vehicles', body: vehicle);
      if (response.isSuccess && response.body != null) {
        final updatedList = response.body!['vehicles'] is List
            ? List<Map<String, dynamic>>.from(response.body!['vehicles'])
            : <Map<String, dynamic>>[];
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('customer_saved_vehicles', jsonEncode(updatedList));
        return {
          'status': 'success',
          'vehicle': response.body!['vehicle'],
          'vehicles': updatedList,
        };
      }
      // If server responded with error, the local vehicle is already saved
      final prefs = await SharedPreferences.getInstance();
      final cached = prefs.getString('customer_saved_vehicles');
      if (cached != null) {
        final localList = jsonDecode(cached);
        if (localList is List) {
          return {
            'status': 'success',
            'vehicle': vehicle,
            'vehicles': List<Map<String, dynamic>>.from(localList),
            'note': 'saved_locally',
          };
        }
      }
      return ApiClient.toErrorMap(response, fallback: 'Failed to save vehicle');
    } catch (e) {
      final prefs = await SharedPreferences.getInstance();
      final cached = prefs.getString('customer_saved_vehicles');
      if (cached != null) {
        final localList = jsonDecode(cached);
        if (localList is List) {
          return {
            'status': 'success',
            'vehicle': vehicle,
            'vehicles': List<Map<String, dynamic>>.from(localList),
            'note': 'saved_locally',
          };
        }
      }
      return {'status': 'error', 'message': e.toString()};
    }
  }

  Future<Map<String, dynamic>> deleteVehicle(String identifier) async {
    try {
      final response = await ApiClient.delete('/customers/vehicles/${Uri.encodeComponent(identifier)}');
      if (response.isSuccess && response.body != null) {
        final updatedList = response.body!['vehicles'] is List
            ? List<Map<String, dynamic>>.from(response.body!['vehicles'])
            : <Map<String, dynamic>>[];
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('customer_saved_vehicles', jsonEncode(updatedList));
        return {'status': 'success', 'vehicles': updatedList};
      }
      return ApiClient.toErrorMap(response, fallback: 'Failed to delete vehicle');
    } catch (e) {
      return {'status': 'error', 'message': e.toString()};
    }
  }

  Future<Map<String, dynamic>> getMyBookings({String filter = 'all'}) async {
    final response = await ApiClient.get('/bookings/my?status=$filter');
    if (response.isSuccess && response.body != null) {
      final body = response.body!;
      return {
        'status': 'success',
        'appointments': body['appointments'] as List<dynamic>? ?? [],
        'active': body['active'] as List<dynamic>? ?? [],
        'history': body['history'] as List<dynamic>? ?? [],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch bookings');
  }

  Future<Map<String, dynamic>> arriveAtShop(String appointmentId) async {
    final response = await ApiClient.post('/bookings/$appointmentId/arrive');
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'message': response.body!['message'] ?? 'Arrival recorded',
        'appointment': response.body!['appointment'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to record arrival');
  }

  Future<Map<String, dynamic>> cancelBooking(String appointmentId) async {
    final response = await ApiClient.delete('/bookings/$appointmentId');
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'message': response.body!['message'] ?? 'Booking cancelled',
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to cancel booking');
  }

  Future<Map<String, dynamic>> rescheduleBooking({
    required String appointmentId,
    required DateTime scheduledDatetime,
    String? bayId,
  }) async {
    final response = await ApiClient.patch(
      '/bookings/$appointmentId/reschedule',
      body: {
        'scheduled_datetime': scheduledDatetime.toUtc().toIso8601String(),
        if (bayId != null && bayId.isNotEmpty) 'bay_id': bayId,
      },
    );
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'message': response.body!['message'] ?? 'Booking rescheduled',
        'appointment': response.body!['appointment'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to reschedule booking');
  }

  Future<Map<String, dynamic>> getBookingRecommendations({
    double? lat,
    double? lng,
    List<Map<String, dynamic>>? vehicles,
    List<String>? desiredServices,
    String? date,
  }) async {
    final body = <String, dynamic>{
      if (lat != null) 'user_lat': lat,
      if (lng != null) 'user_lng': lng,
      if (vehicles != null && vehicles.isNotEmpty) 'vehicles': vehicles,
      if (desiredServices != null && desiredServices.isNotEmpty) 'desired_services': desiredServices,
      if (date != null && date.isNotEmpty) 'date': date,
    };
    final response = await ApiClient.post('/bookings/recommendations', body: body);
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'recommended_shops': response.body!['recommended_shops'] as List<dynamic>? ?? [],
        'total_matched_shops': response.body!['total_matched_shops'] ?? 0,
        'summary': response.body!['summary'] ?? {},
      };
    }
    return _fallbackBookingRecommendations(
      lat: lat,
      lng: lng,
      vehicles: vehicles,
      desiredServices: desiredServices,
    );
  }

  Future<Map<String, dynamic>> getGlobalServiceCatalog() async {
    final response = await ApiClient.get('/bookings/recommendations/catalog');
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'services': response.body!['services'] as List<dynamic>? ?? [],
        'vehicle_size_guidance': response.body!['vehicle_size_guidance'] as Map<String, dynamic>? ?? {},
      };
    }
    return _fallbackGlobalServiceCatalog();
  }

  static double _haversineKm(double lat1, double lng1, double lat2, double lng2) {
    const r = 6371.0;
    final dLat = (lat2 - lat1) * math.pi / 180.0;
    final dLng = (lng2 - lng1) * math.pi / 180.0;
    final a = math.sin(dLat / 2) * math.sin(dLat / 2) +
        math.cos(lat1 * math.pi / 180.0) *
            math.cos(lat2 * math.pi / 180.0) *
            math.sin(dLng / 2) *
            math.sin(dLng / 2);
    final c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a));
    return r * c;
  }

  static double _servicePriceForSize(Map<String, dynamic> svc, String size) {
    final norm = size.trim().toLowerCase();
    final tiers = svc['tier_pricing'] as Map<String, dynamic>? ?? {};
    if (norm.contains('small') || norm == 's' || norm == 'sm') {
      final p = svc['price_small'] ?? tiers['Small'];
      if (p != null && (num.tryParse(p.toString()) ?? 0) > 0) {
        return num.parse(p.toString()).toDouble();
      }
    } else if (norm.contains('big') || norm.contains('large') || norm == 'l' || norm == 'lg') {
      final p = svc['price_big'] ?? tiers['Big'];
      if (p != null && (num.tryParse(p.toString()) ?? 0) > 0) {
        return num.parse(p.toString()).toDouble();
      }
    } else {
      final p = svc['price_medium'] ?? tiers['Medium'];
      if (p != null && (num.tryParse(p.toString()) ?? 0) > 0) {
        return num.parse(p.toString()).toDouble();
      }
    }
    return (num.tryParse((svc['base_price'] ?? 150).toString()) ?? 150).toDouble();
  }

  static int _serviceDurationForSize(Map<String, dynamic> svc, String size) {
    final norm = size.trim().toLowerCase();
    final tiers = svc['tier_duration'] as Map<String, dynamic>? ?? {};
    if (norm.contains('small') || norm == 's' || norm == 'sm') {
      final d = svc['duration_small_minutes'] ?? tiers['Small'];
      if (d != null && (int.tryParse(d.toString()) ?? 0) > 0) {
        return int.parse(d.toString());
      }
    } else if (norm.contains('big') || norm.contains('large') || norm == 'l' || norm == 'lg') {
      final d = svc['duration_big_minutes'] ?? tiers['Big'];
      if (d != null && (int.tryParse(d.toString()) ?? 0) > 0) {
        return int.parse(d.toString());
      }
    } else {
      final d = svc['duration_medium_minutes'] ?? tiers['Medium'];
      if (d != null && (int.tryParse(d.toString()) ?? 0) > 0) {
        return int.parse(d.toString());
      }
    }
    return int.tryParse((svc['estimated_duration_minutes'] ?? 30).toString()) ?? 30;
  }

  Future<Map<String, dynamic>> _fallbackBookingRecommendations({
    double? lat,
    double? lng,
    List<Map<String, dynamic>>? vehicles,
    List<String>? desiredServices,
  }) async {
    final shopsRes = await ApiClient.get('/maps/shops');
    if (!shopsRes.isSuccess || shopsRes.body == null) {
      return ApiClient.toErrorMap(shopsRes, fallback: 'Failed to fetch recommendations');
    }

    final rawMarkers = (shopsRes.body!['markers'] ?? shopsRes.body!['shops'] ?? []) as List<dynamic>;
    final shopMaps = rawMarkers
        .whereType<Map>()
        .map((m) => Map<String, dynamic>.from(m))
        .where((s) => (s['shop_id'] ?? s['id'])?.toString().isNotEmpty == true)
        .toList();

    final servicesByShop = await Future.wait(
      shopMaps.map((s) async {
        final id = (s['shop_id'] ?? s['id']).toString();
        final res = await getShopServices(id);
        final list = (res['services'] as List?)
                ?.whereType<Map>()
                .map((m) => Map<String, dynamic>.from(m))
                .toList() ??
            <Map<String, dynamic>>[];
        return MapEntry(id, list);
      }),
    );
    final serviceMap = Map<String, List<Map<String, dynamic>>>.fromEntries(servicesByShop);

    final vehicleList = (vehicles != null && vehicles.isNotEmpty)
        ? vehicles
        : <Map<String, dynamic>>[
            {'vehicle_size': 'Medium', 'vehicle_type': 'Sedan'}
          ];
    final desired = (desiredServices ?? const <String>[])
        .map((s) => s.trim().toLowerCase())
        .where((s) => s.isNotEmpty)
        .toList();

    final recommended = <Map<String, dynamic>>[];
    for (final s in shopMaps) {
      final shopId = (s['shop_id'] ?? s['id']).toString();
      final availableServices = serviceMap[shopId] ?? const <Map<String, dynamic>>[];
      final shopServices = availableServices
          .where((service) => service['service_kind'] != 'addon')
          .toList();
      if (shopServices.isEmpty) continue;

      final sLat = num.tryParse((s['latitude'] ?? '').toString())?.toDouble();
      final sLng = num.tryParse((s['longitude'] ?? '').toString())?.toDouble();
      double? distKm;
      String? distFormatted;
      if (lat != null && lng != null && sLat != null && sLng != null) {
        distKm = _haversineKm(lat, lng, sLat, sLng);
        distFormatted = distKm < 1.0
            ? '${(distKm * 1000).round()} m'
            : '${distKm.toStringAsFixed(1)} km';
      }

      final matchedServices = <Map<String, dynamic>>[];
      if (desired.isEmpty) {
        matchedServices.addAll(shopServices);
      } else {
        for (final q in desired) {
          final match = shopServices.firstWhere(
            (svc) {
              final name = (svc['service_name'] ?? '').toString().toLowerCase();
              return name.contains(q) || q.contains(name);
            },
            orElse: () => <String, dynamic>{},
          );
          if (match.isNotEmpty) {
            matchedServices.add(match);
          }
        }
        if (matchedServices.isEmpty) {
          matchedServices.add(shopServices.first);
        }
      }

      final targetServices = desired.isNotEmpty ? matchedServices : <Map<String, dynamic>>[shopServices.first];
      double totalPrice = 0.0;
      int totalDuration = 0;
      for (final v in vehicleList) {
        final vSize = (v['vehicle_size'] ?? 'Medium').toString();
        for (final svc in targetServices) {
          totalPrice += _servicePriceForSize(svc, vSize);
          totalDuration += _serviceDurationForSize(svc, vSize);
        }
      }

      final bays = math.max(1, int.tryParse((s['washing_bays'] ?? 1).toString()) ?? 1);
      final manualStatus = (s['manual_status'] ?? 'open').toString().toLowerCase();
      final isOpen = s['is_open'] == true && manualStatus != 'closed';
      final acceptingBookings = s['accepting_bookings'] != false && manualStatus != 'busy';
      final avgRatingNum = num.tryParse((s['avg_rating'] ?? '').toString())?.toDouble();

      final badges = <String>[];
      if (desired.isEmpty || matchedServices.length >= desired.length) {
        badges.add('All Services Matched');
      }
      if (bays >= 2) {
        badges.add('$bays Washing Bays');
      }

      final reasons = <String>[
        if (distFormatted != null) '$distFormatted from your location',
        '${shopServices.length} active car wash service${shopServices.length == 1 ? '' : 's'} available',
      ];

      recommended.add({
        'shop_id': shopId,
        'shop_name': (s['shop_name'] ?? s['name'] ?? 'Car Wash').toString(),
        'address': (s['address'] ?? '').toString(),
        'latitude': sLat,
        'longitude': sLng,
        'distance_km': distKm,
        'distance_formatted': distFormatted,
        'is_open': isOpen,
        'manual_status': manualStatus,
        'accepting_bookings': acceptingBookings,
        'washing_bays': bays,
        'avg_rating': avgRatingNum != null ? avgRatingNum.toStringAsFixed(1) : 'New',
        'total_price': totalPrice,
        'estimated_duration_minutes': totalDuration > 0 ? totalDuration : 30,
        'match_status': (desired.isEmpty || matchedServices.length >= desired.length)
            ? 'full_match'
            : 'partial_match',
        'badges': badges,
        'recommendation_reasons': reasons,
        'services': shopServices,
        'available_services': availableServices,
      });
    }

    recommended.sort((a, b) {
      final aOpen = a['is_open'] == true ? 1 : 0;
      final bOpen = b['is_open'] == true ? 1 : 0;
      if (aOpen != bOpen) return bOpen.compareTo(aOpen);
      final aDist = (a['distance_km'] as double?) ?? 99999.0;
      final bDist = (b['distance_km'] as double?) ?? 99999.0;
      if ((aDist - bDist).abs() > 0.2) return aDist.compareTo(bDist);
      final aPrice = (a['total_price'] as double?) ?? 0.0;
      final bPrice = (b['total_price'] as double?) ?? 0.0;
      return aPrice.compareTo(bPrice);
    });

    if (recommended.isNotEmpty) {
      if (recommended.first['distance_km'] != null) {
        (recommended.first['badges'] as List<String>).insert(0, 'Nearest Match');
      }
      var cheapestIdx = 0;
      for (var i = 1; i < recommended.length; i++) {
        if ((recommended[i]['total_price'] as double) <
            (recommended[cheapestIdx]['total_price'] as double)) {
          cheapestIdx = i;
        }
      }
      final cheapestBadges = recommended[cheapestIdx]['badges'] as List<String>;
      if (!cheapestBadges.contains('Best Value')) {
        cheapestBadges.insert(0, 'Best Value');
      }
    }

    return {
      'status': 'success',
      'recommended_shops': recommended,
      'total_matched_shops': recommended.length,
      'summary': {
        'total_shops_evaluated': shopMaps.length,
        'vehicles_count': vehicleList.length,
      },
    };
  }

  Future<Map<String, dynamic>> _fallbackGlobalServiceCatalog() async {
    const guidance = <String, dynamic>{
      'Small': {
        'label': 'Hatchback / Compact / Motorcycle',
        'recommendation_tip': 'Best for compact city cars and motorcycles with fast turnaround.',
        'examples': ['Toyota Wigo', 'Honda Brio', 'Mitsubishi Mirage', 'Motorcycle'],
      },
      'Medium': {
        'label': 'Sedan / Compact Crossover',
        'recommendation_tip': 'Standard tier for most 4-door sedans and subcompact crossovers.',
        'examples': ['Toyota Vios', 'Honda City', 'Nissan Almera', 'Toyota Raize'],
      },
      'Big': {
        'label': 'SUV / Pickup / Van',
        'recommendation_tip': 'Recommended for 7-seater SUVs, pickup trucks, and family vans.',
        'examples': ['Toyota Fortuner', 'Ford Ranger', 'Mitsubishi Montero', 'Toyota Hiace'],
      },
    };

    final shopsRes = await ApiClient.get('/maps/shops');
    final catalog = <Map<String, dynamic>>[];
    if (shopsRes.isSuccess && shopsRes.body != null) {
      final rawMarkers = (shopsRes.body!['markers'] ?? shopsRes.body!['shops'] ?? []) as List<dynamic>;
      final seenNames = <String>{};
      for (final raw in rawMarkers.whereType<Map>()) {
        final names = (raw['service_names'] as List?)?.map((e) => e.toString().trim()).where((e) => e.isNotEmpty) ?? const <String>[];
        for (final n in names) {
          if (seenNames.add(n.toLowerCase())) {
            catalog.add({'service_name': n});
          }
        }
      }
    }
    return {
      'status': 'success',
      'services': catalog,
      'vehicle_size_guidance': guidance,
    };
  }

  Future<Map<String, dynamic>> getAvailability(
    String shopId,
    DateTime date, {
    String? serviceId,
    String? vehicleSize,
    int? durationMinutes,
    String? excludeAppointmentId,
  }) async {
    final dateStr =
        '${date.year}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
    var path = '/bookings/availability/$shopId?date=$dateStr';
    if (durationMinutes != null && durationMinutes > 0) {
      path += '&duration_minutes=$durationMinutes';
    } else {
      if (serviceId != null && serviceId.isNotEmpty) {
        path += '&service_id=$serviceId';
      }
      if (vehicleSize != null && vehicleSize.isNotEmpty) {
        path += '&vehicle_size=$vehicleSize';
      }
    }
    if (excludeAppointmentId != null && excludeAppointmentId.isNotEmpty) {
      path += '&exclude_appointment_id=$excludeAppointmentId';
    }
    final response = await ApiClient.get(path);
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'slots': response.body!['slots'] as List<dynamic>? ?? [],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch availability');
  }

  Future<Map<String, dynamic>> getShopBookings() async {
    final response = await ApiClient.get('/bookings/shop');
    if (response.isSuccess && response.body != null) {
      final body = response.body!;
      return {
        'status': 'success',
        'appointments': body['appointments'],
        'pending': body['pending'],
        'confirmed': body['confirmed'],
        'history': body['history'],
        'counts': body['counts'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to fetch shop bookings');
  }

  Future<Map<String, dynamic>> updateBookingStatus({
    required String appointmentId,
    required String newStatus,
  }) async {
    final response = await ApiClient.patch(
      '/bookings/$appointmentId/status',
      body: {'status': newStatus},
    );
    if (response.isSuccess) {
      return {'status': 'success', 'message': 'Status updated'};
    }
    return ApiClient.toErrorMap(response, fallback: 'Update failed');
  }

  Future<Map<String, dynamic>> updateArrivalStatus({
    required String appointmentId,
    required String arrivalStatus,
    String? reason,
    String? lateReason,
    String? comments,
    String? lateComments,
    String? estimatedArrival,
    String? estimatedArrivalTime,
    String? contactPreference,
    String? personContacted,
  }) async {
    final finalReason = reason ?? lateReason;
    final finalComments = comments ?? lateComments;
    final finalEstArrival = estimatedArrival ?? estimatedArrivalTime;
    final body = <String, dynamic>{
      'arrival_status': arrivalStatus,
      if (finalReason != null && finalReason.isNotEmpty) 'late_reason': finalReason,
      if (finalComments != null && finalComments.isNotEmpty) 'late_comments': finalComments,
      if (finalEstArrival != null && finalEstArrival.isNotEmpty)
        'estimated_arrival_time': finalEstArrival,
      if (contactPreference != null && contactPreference.isNotEmpty)
        'contact_preference': contactPreference,
      if (personContacted != null && personContacted.isNotEmpty)
        'person_contacted': personContacted,
    };
    final response = await ApiClient.patch(
      '/bookings/$appointmentId/arrival-status',
      body: body,
    );
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'message': response.body!['message'] ?? 'Arrival status updated',
        'arrival_status': response.body!['arrival_status'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to update arrival status');
  }

  Future<Map<String, dynamic>> approveLatenessException({
    required String appointmentId,
    required int additionalMinutes,
    required String reason,
  }) async {
    final body = <String, dynamic>{
      'additional_minutes': additionalMinutes,
      'reason': reason,
    };
    final response = await ApiClient.post(
      '/bookings/$appointmentId/approve-lateness-exception',
      body: body,
    );
    if (response.isSuccess && response.body != null) {
      return {
        'status': 'success',
        'message': response.body!['message'] ?? 'Exception approved',
        'extended_grace_ends_at': response.body!['extended_grace_ends_at'],
        'grace_exception': response.body!['grace_exception'],
      };
    }
    return ApiClient.toErrorMap(response, fallback: 'Failed to approve exception');
  }
}
