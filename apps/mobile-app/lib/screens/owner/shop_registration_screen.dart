import 'dart:typed_data';

import 'package:flutter/foundation.dart' show defaultTargetPlatform, kIsWeb, TargetPlatform;
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:image_picker/image_picker.dart';
import '../../services/document_upload_service.dart';
import '../../services/owner_registration_service.dart';
import '../../utils/web_image_picker.dart';
import '../../utils/validators.dart';
import '../../utils/phone_util.dart';
import '../../utils/shop_geofence.dart';
import '../../utils/web_typography.dart';
import '../../widgets/philippine_phone_field.dart';
import '../../widgets/web_cta_button.dart';
import 'package:geolocator/geolocator.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../../config/map_tiles.dart';
import '../../utils/map_geo.dart';
import '../../utils/responsive.dart';

class ShopRegistrationScreen extends StatefulWidget {
  const ShopRegistrationScreen({super.key});

  @override
  State<ShopRegistrationScreen> createState() => _ShopRegistrationScreenState();
}

class _ShopRegistrationScreenState extends State<ShopRegistrationScreen> {
  final _formKey = GlobalKey<FormState>();
  final _shopNameController = TextEditingController();
  final _shopAddressController = TextEditingController();
  final _streetAddressController = TextEditingController();
  final _contactNumberController = TextEditingController(); // Removed +63 default
  final _latitudeController = TextEditingController();
  final _longitudeController = TextEditingController();

  final MapController _mapCtrl = MapController();
  bool _mapReady = false;
  
  final _service = OwnerRegistrationService();
  final _documentUpload = DocumentUploadService();
  static final ImagePicker _picker = ImagePicker();

  XFile? _businessPermitFile;
  XFile? _idFrontFile;
  XFile? _idBackFile;
  XFile? _shopPhotoFile;

  Uint8List? _businessPermitBytes;
  Uint8List? _idFrontBytes;
  Uint8List? _idBackBytes;
  Uint8List? _shopPhotoBytes;
  
  String? _idType; // Changed to nullable to show hint
  final List<String> _idTypes = [
    "Driver's License",
    "National ID",
    "Passport",
    "Postal ID",
    "Voter's ID",
    "UMID"
  ];

  bool _isSubmitting = false;
  bool _isPickerActive = false;
  String? _errorMessage;
  String? _lostDataPickingType; // Track which field was being picked

  // Add this to help manage background tasks
  bool _isPrefillLoading = true;
  int _rejectionCount = 0;
  List<String> _rejectionFields = [];
  List<String> _requiredFixes = [];
  String? _rejectionMessage;
  String? _existingBusinessPermitUrl;
  String? _existingIdFrontUrl;
  String? _existingIdBackUrl;
  String? _existingShopPhotoUrl;

  @override
  void initState() {
    super.initState();
    _latitudeController.addListener(_onCoordsChanged);
    _longitudeController.addListener(_onCoordsChanged);
    _checkLostData();
    _loadLatestRegistrationDraft();
  }

  void _onCoordsChanged() {
    if (mounted) {
      setState(() {});
      final lat = double.tryParse(_latitudeController.text.trim());
      final lng = double.tryParse(_longitudeController.text.trim());
      if (_mapReady && lat != null && lng != null && MapGeo.isValidCoord(lat, lng)) {
        final center = _mapCtrl.camera.center;
        final dLat = (center.latitude - lat).abs();
        final dLng = (center.longitude - lng).abs();
        if (dLat > 0.0001 || dLng > 0.0001) {
          _mapCtrl.move(LatLng(lat, lng), _mapCtrl.camera.zoom);
        }
      }
    }
  }

  LatLng? get _selectedLocation {
    final lat = double.tryParse(_latitudeController.text.trim());
    final lng = double.tryParse(_longitudeController.text.trim());
    if (lat == null || lng == null) return null;
    if (!MapGeo.isValidCoord(lat, lng)) return null;
    return LatLng(lat, lng);
  }

  LatLng get _mapInitialCenter {
    final loc = _selectedLocation;
    if (loc != null) return loc;
    return const LatLng(10.6765, 122.9509);
  }

  void _onLocationPicked(LatLng point, {bool moveCamera = false}) {
    final clean = MapGeo.sanitizeLatLng(point) ?? point;
    final lat = clean.latitude;
    final lng = clean.longitude;
    final allowed = isOwnerShopLocationAllowed(lat, lng);
    final zone = getOwnerShopZoneName(lat, lng);

    setState(() {
      _latitudeController.text = lat.toStringAsFixed(6);
      _longitudeController.text = lng.toStringAsFixed(6);
      if (allowed && zone != null) {
        _shopAddressController.text = zone;
      }
      _errorMessage = allowed ? null : kOwnerShopGeofenceError;
    });

    if (moveCamera && _mapReady) {
      _mapCtrl.move(clean, _mapCtrl.camera.zoom);
    }
  }

  void _zoomIn() {
    if (!_mapReady) return;
    final nextZoom = (_mapCtrl.camera.zoom + 1.0).clamp(MapGeo.minZoom, MapGeo.maxZoom);
    _mapCtrl.move(_mapCtrl.camera.center, nextZoom);
  }

  void _zoomOut() {
    if (!_mapReady) return;
    final nextZoom = (_mapCtrl.camera.zoom - 1.0).clamp(MapGeo.minZoom, MapGeo.maxZoom);
    _mapCtrl.move(_mapCtrl.camera.center, nextZoom);
  }

  void _recenterOnSelected() {
    if (!_mapReady) return;
    final target = _selectedLocation ?? const LatLng(10.6765, 122.9509);
    _mapCtrl.move(target, 15.0);
  }

  /// null = coords empty/incomplete, true = inside, false = outside
  bool? get _locationAllowed {
    final lat = double.tryParse(_latitudeController.text.trim());
    final lng = double.tryParse(_longitudeController.text.trim());
    if (lat == null || lng == null) return null;
    return isOwnerShopLocationAllowed(lat, lng);
  }

  String? get _locationZoneName {
    final lat = double.tryParse(_latitudeController.text.trim());
    final lng = double.tryParse(_longitudeController.text.trim());
    if (lat == null || lng == null) return null;
    return getOwnerShopZoneName(lat, lng);
  }

  bool get _canSubmit {
    if (_isSubmitting) return false;
    if (_rejectionCount >= 3) return false;
    return _locationAllowed == true;
  }

  Future<void> _loadLatestRegistrationDraft() async {
    setState(() => _isPrefillLoading = true);
    final result = await _service.getRegistrationStatus();
    if (!mounted) return;

    if (result['status'] != 'success') {
      setState(() => _isPrefillLoading = false);
      return;
    }

    final data = result['data'] as Map<String, dynamic>;
    final ownerStatus = (data['owner_registration_status'] ?? '').toString().toLowerCase();
    final latest = data['latest_shop_registration'] as Map<String, dynamic>?;
    final latestStatus = (latest?['status'] ?? '').toString().toLowerCase();

    if (ownerStatus == 'approved' || latestStatus == 'approved') {
      Navigator.pushReplacementNamed(context, '/owner-dashboard');
      return;
    }

    // For rejected applications, allow applicant to resume account creation/edit and resubmit
    _rejectionCount = (data['rejection_count'] as num?)?.toInt() ?? 0;
    if (_rejectionCount >= 3) {
      _errorMessage = 'Application Permanently Rejected: Maximum 3 of 3 rejections reached. This registration cannot be edited or resubmitted.';
    } else {
      _errorMessage = null;
    }

    // Only redirect to pending screen if a shop registration was actually submitted and is pending.
    if (latest != null && latestStatus == 'pending') {
      Navigator.pushReplacementNamed(context, '/owner-pending-approval');
      return;
    }

    if (latest == null) {
      setState(() => _isPrefillLoading = false);
      return;
    }

    // Preserve exact casing from the saved draft (do not force lower/upper).
    // under_review (Return) may prefill and resubmit.
    _shopNameController.text = (latest['shop_name'] ?? '').toString();
    final rawAddr = (latest['shop_address'] ?? '').toString().trim();
    final matchedTown = matchThirdDistrictPlace(rawAddr);
    if (matchedTown != null) {
      _shopAddressController.text = matchedTown;
      if (rawAddr.contains(',')) {
        final parts = rawAddr.split(',');
        parts.removeWhere((p) => p.trim().toLowerCase() == matchedTown.toLowerCase());
        _streetAddressController.text = parts.join(',').trim();
      } else if (rawAddr.toLowerCase() != matchedTown.toLowerCase()) {
        _streetAddressController.text = rawAddr;
      }
    } else {
      _streetAddressController.text = rawAddr;
    }
    // Field already shows +63 prefix — only load national 9XXXXXXXXX digits.
    _contactNumberController.text = nationalFromStored(latest['contact_number']?.toString());
    _latitudeController.text = (latest['latitude'] ?? '').toString();
    _longitudeController.text = (latest['longitude'] ?? '').toString();
    _idType = latest['personal_id_type']?.toString();

    _existingBusinessPermitUrl = latest['business_permit_url']?.toString();
    _existingIdFrontUrl = latest['personal_id_front_url']?.toString();
    _existingIdBackUrl = latest['personal_id_back_url']?.toString();
    _existingShopPhotoUrl = latest['shop_photo_url']?.toString();

    final parsed = _service.parseReviewNotes(latest['review_notes']);
    _rejectionFields = (parsed['fields'] as List).map((e) => e.toString()).toList();
    _requiredFixes = (parsed['required_fixes'] as List).map((e) => e.toString()).toList();
    _rejectionMessage = (parsed['message'] ?? parsed['raw_text'])?.toString();

    setState(() => _isPrefillLoading = false);
  }

  String _firstMissingFileType() {
    if (_businessPermitFile == null && (_existingBusinessPermitUrl == null || _existingBusinessPermitUrl!.isEmpty)) return 'permit';
    if (_idFrontFile == null && (_existingIdFrontUrl == null || _existingIdFrontUrl!.isEmpty)) return 'idFront';
    if (_idBackFile == null && (_existingIdBackUrl == null || _existingIdBackUrl!.isEmpty)) return 'idBack';
    return 'shopPhoto';
  }

  Future<void> _checkLostData() async {
    // image_picker.retrieveLostData() is Android-only; safe no-op elsewhere.
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    
    try {
      final LostDataResponse response = await _picker.retrieveLostData();
      if (response.isEmpty) return;
      
      if (response.file != null && mounted) {
        final bytes = await response.file!.readAsBytes();
        final safe = XFile.fromData(
          bytes,
          name: response.file!.name,
          mimeType: response.file!.mimeType ?? contentTypeForFileName(response.file!.name),
        );
        final targetType = _lostDataPickingType ?? _firstMissingFileType();
        setState(() {
          _assignPickedFile(targetType, safe, bytes);
        });
        debugPrint('Successfully recovered lost image for $targetType');
      }
    } catch (e) {
      debugPrint('Error retrieving lost data: $e');
    }
  }

  @override
  void dispose() {
    _mapCtrl.dispose();
    _latitudeController.removeListener(_onCoordsChanged);
    _longitudeController.removeListener(_onCoordsChanged);
    _shopNameController.dispose();
    _shopAddressController.dispose();
    _streetAddressController.dispose();
    _contactNumberController.dispose();
    _latitudeController.dispose();
    _longitudeController.dispose();
    super.dispose();
  }

  void _assignPickedFile(String type, XFile file, Uint8List bytes) {
    switch (type) {
      case 'permit':
        _businessPermitFile = file;
        _businessPermitBytes = bytes;
        break;
      case 'idFront':
        _idFrontFile = file;
        _idFrontBytes = bytes;
        break;
      case 'idBack':
        _idBackFile = file;
        _idBackBytes = bytes;
        break;
      case 'shopPhoto':
        _shopPhotoFile = file;
        _shopPhotoBytes = bytes;
        break;
    }
    _errorMessage = null;
  }

  Future<void> _handlePickedImage(String type, XFile? image, {Uint8List? bytes}) async {
    try {
      if (image != null && bytes != null && mounted) {
        setState(() => _assignPickedFile(type, image, bytes));
      }
    } catch (e) {
      if (!mounted) return;
      final msg = e.toString().contains('already_active')
          ? 'Photo picker was reset. Please try picking the photo again.'
          : 'Failed to pick image: $e';
      setState(() => _errorMessage = msg);
    } finally {
      if (mounted) setState(() => _isPickerActive = false);
    }
  }

  void _pickImage(String type) {
    // If previous picker call was interrupted or stuck, reset flag on user re-tap
    if (_isPickerActive) {
      _isPickerActive = false;
    }
    _isPickerActive = true;
    _lostDataPickingType = type;

    // Web: call picker synchronously from tap — no setState/await before click().
    if (kIsWeb) {
      pickWebImageWithBytes().then((picked) {
        if (!mounted) return;
        if (picked == null) {
          setState(() => _isPickerActive = false);
          return;
        }
        _handlePickedImage(type, picked.toXFile(), bytes: picked.bytes);
      }, onError: (Object e) {
        if (!mounted) return;
        setState(() {
          _isPickerActive = false;
          _errorMessage = e.toString().replaceFirst('Exception: ', '');
        });
      });
      return;
    }

    setState(() => _isPickerActive = true);

    () async {
      try {
        final image = await _picker.pickImage(
          source: ImageSource.gallery,
          imageQuality: 85,
        );
        if (image == null) {
          if (mounted) setState(() => _isPickerActive = false);
          return;
        }
        final bytes = await image.readAsBytes();
        final safe = XFile.fromData(
          bytes,
          name: image.name,
          mimeType: image.mimeType ?? contentTypeForFileName(image.name),
        );
        await _handlePickedImage(type, safe, bytes: bytes);
      } catch (e) {
        if (!mounted) return;
        setState(() {
          _errorMessage = 'Failed to pick image: $e';
          _isPickerActive = false;
        });
      } finally {
        if (mounted && _isPickerActive) {
          setState(() => _isPickerActive = false);
        }
      }
    }();
  }

  Future<String> _uploadImageViaApi(
    XFile file,
    String folder, {
    Uint8List? cachedBytes,
  }) async {
    final fileBytes = cachedBytes ?? await file.readAsBytes();
    return _documentUpload.uploadOwnerDocument(
      bytes: fileBytes,
      contentType: contentTypeForFileName(file.name, mimeType: file.mimeType),
      folder: folder,
    );
  }

  Future<void> _useCurrentLocation() async {
    setState(() => _isSubmitting = true);
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        if (!mounted) return;
        setState(() => _errorMessage = 'Location services are disabled. Please enable GPS or select your shop location directly on the map.');
        return;
      }

      LocationPermission permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
        if (permission == LocationPermission.denied) {
          if (!mounted) return;
          setState(() => _errorMessage = 'Location permission was denied. You can select your shop location directly on the map.');
          return;
        }
      }

      if (permission == LocationPermission.deniedForever) {
        if (!mounted) return;
        setState(() => _errorMessage = 'Location permissions are permanently denied. You can select your shop location directly on the map.');
        return;
      }

      final position = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high),
      );
      if (!mounted) return;

      final point = LatLng(position.latitude, position.longitude);
      _onLocationPicked(point);

      if (_mapReady) {
        _mapCtrl.move(point, 16.0);
      }

      final allowed = isOwnerShopLocationAllowed(position.latitude, position.longitude);
      final zone = getOwnerShopZoneName(position.latitude, position.longitude);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              allowed
                  ? 'Location captured${zone != null ? ' ($zone)' : ''} — inside service area.'
                  : kOwnerShopGeofenceError,
            ),
            backgroundColor: allowed ? null : const Color(0xFFB91C1C),
          ),
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _errorMessage = 'Could not get location: $e. You can select your shop location directly on the map.');
    } finally {
      if (mounted) {
        setState(() => _isSubmitting = false);
      }
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) {
      setState(() {
        _errorMessage = 'Please fix the errors in the form.';
      });
      return;
    }

    if (_locationAllowed != true) {
      setState(() {
        _errorMessage = kOwnerShopGeofenceError;
      });
      return;
    }

    if (_idType == null) {
      setState(() {
        _errorMessage = 'Please select a Personal ID Type.';
      });
      return;
    }

    if ((_businessPermitFile == null && (_existingBusinessPermitUrl == null || _existingBusinessPermitUrl!.isEmpty)) ||
        (_idFrontFile == null && (_existingIdFrontUrl == null || _existingIdFrontUrl!.isEmpty)) ||
        (_idBackFile == null && (_existingIdBackUrl == null || _existingIdBackUrl!.isEmpty))) {
      setState(() {
        _errorMessage = 'Please upload all required documents (Business Permit, ID Front, and ID Back).';
      });
      return;
    }

    final shopName = _shopNameController.text.trim();
    final isResubmit = _existingBusinessPermitUrl != null ||
        _existingIdFrontUrl != null ||
        _existingIdBackUrl != null;
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(isResubmit ? 'Resubmit Application' : 'Submit Shop Registration'),
        content: Text(
          isResubmit
              ? 'Resubmit "$shopName" for admin review?'
              : 'Submit "$shopName" for admin review? You will not be able to operate until approved.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          ElevatedButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: ElevatedButton.styleFrom(backgroundColor: const Color(0xFF0D9488)),
            child: Text(
              isResubmit ? 'Resubmit' : 'Submit',
              style: const TextStyle(color: Colors.white),
            ),
          ),
        ],
      ),
    );
    if (proceed != true || !mounted) return;

    setState(() {
      _isSubmitting = true;
      _errorMessage = null;
    });

    final lat = double.tryParse(_latitudeController.text.trim());
    final lng = double.tryParse(_longitudeController.text.trim());
    if (lat == null || lng == null) {
      setState(() {
        _isSubmitting = false;
        _errorMessage = 'Please select your shop location on the map.';
      });
      return;
    }

    if (!isOwnerShopLocationAllowed(lat, lng)) {
      setState(() {
        _isSubmitting = false;
        _errorMessage = kOwnerShopGeofenceError;
      });
      return;
    }

    try {
      // 1. Upload files through API (service role) — required for PWA/web
      final permitUrl = _businessPermitFile != null
          ? await _uploadImageViaApi(
              _businessPermitFile!,
              'business_permits',
              cachedBytes: _businessPermitBytes,
            )
          : _existingBusinessPermitUrl!;
      final idFrontUrl = _idFrontFile != null
          ? await _uploadImageViaApi(
              _idFrontFile!,
              'personal_ids',
              cachedBytes: _idFrontBytes,
            )
          : _existingIdFrontUrl!;
      final idBackUrl = _idBackFile != null
          ? await _uploadImageViaApi(
              _idBackFile!,
              'personal_ids',
              cachedBytes: _idBackBytes,
            )
          : _existingIdBackUrl!;
      String? shopPhotoUrl = _existingShopPhotoUrl;
      if (_shopPhotoFile != null) {
        shopPhotoUrl = await _uploadImageViaApi(
          _shopPhotoFile!,
          'shop_photos',
          cachedBytes: _shopPhotoBytes,
        );
      }

      // 2. Submit form
      final finalPhone = normalizePhilippinePhone(_contactNumberController.text.trim());
      if (finalPhone == null) {
        setState(() {
          _isSubmitting = false;
          _errorMessage = 'Invalid contact number. Use 10-digit mobile (9XXXXXXXXX).';
        });
        return;
      }

      final town = _shopAddressController.text.trim();
      final street = _streetAddressController.text.trim();
      final fullShopAddress = street.isNotEmpty
          ? (town.isNotEmpty ? '$street, $town' : street)
          : town;

      final result = await _service.submitShopRegistration(
        shopName: _shopNameController.text.trim(),
        shopAddress: fullShopAddress,
        contactNumber: finalPhone,
        latitude: lat,
        longitude: lng,
        businessPermitUrl: permitUrl,
        personalIdType: _idType!,
        personalIdFrontUrl: idFrontUrl,
        personalIdBackUrl: idBackUrl,
        shopPhotoUrl: shopPhotoUrl,
      );

      if (!mounted) return;

      if (result['status'] == 'success') {
        Navigator.pushReplacementNamed(context, '/owner-pending-approval');
        return;
      }

      setState(() {
        _isSubmitting = false;
        _errorMessage = result['message']?.toString() ?? 'Failed to submit shop registration.';
      });
    } catch (e) {
      setState(() {
        _isSubmitting = false;
        _errorMessage = 'An error occurred during submission: $e';
      });
    }
  }

  bool _isFlagged(String code) => _rejectionFields.contains(code);

  InputDecoration _inputDecoration(String hint, IconData icon, {bool flagged = false}) {
    final borderColor = flagged ? const Color(0xFFDC2626) : const Color(0xFFE2E8F0);
    return InputDecoration(
      hintText: hint,
      prefixIcon: Icon(icon, color: flagged ? const Color(0xFFDC2626) : null),
      filled: flagged,
      fillColor: flagged ? const Color(0xFFFEF2F2) : null,
      helperText: flagged ? 'Admin asked you to update this' : null,
      helperStyle: const TextStyle(color: Color(0xFFB91C1C), fontWeight: FontWeight.w600),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: borderColor),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: borderColor, width: flagged ? 2 : 1),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: flagged ? const Color(0xFFDC2626) : const Color(0xFF0D9488), width: 2),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: const BorderSide(color: Colors.red, width: 2),
      ),
    );
  }

  Widget _buildFilePicker(String label, String type, XFile? currentFile, {bool required = true}) {
    final existingUrl = switch (type) {
      'permit' => _existingBusinessPermitUrl,
      'idFront' => _existingIdFrontUrl,
      'idBack' => _existingIdBackUrl,
      'shopPhoto' => _existingShopPhotoUrl,
      _ => null,
    };
    final hasExisting = existingUrl != null && existingUrl.isNotEmpty;
    final flaggedCode = switch (type) {
      'permit' => 'business_permit_url',
      'idFront' => 'personal_id_front_url',
      'idBack' => 'personal_id_back_url',
      'shopPhoto' => 'shop_photo_url',
      _ => '',
    };
    final flagged = _isFlagged(flaggedCode);
    final uploaded = currentFile != null || hasExisting;
    final fileName = currentFile?.name.trim() ?? '';
    final statusLabel = currentFile != null
        ? (fileName.isNotEmpty ? fileName : 'Photo uploaded')
        : hasExisting
            ? 'Current file uploaded'
            : 'Tap to upload photo';
    final statusHint = uploaded ? 'Tap to replace' : null;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Text(
          required ? '$label *' : label,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontWeight: FontWeight.bold,
            fontSize: 13,
            color: flagged ? const Color(0xFFB91C1C) : const Color(0xFF475569),
          ),
        ),
        if (flagged) ...[
          const SizedBox(height: 4),
          Text(
            'Needs a new photo',
            textAlign: TextAlign.center,
            style: WebTypography.roboto(
              color: const Color(0xFFDC2626),
              fontSize: 12,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
        const SizedBox(height: 8),
        InkWell(
          onTap: () => _pickImage(type),
          borderRadius: BorderRadius.circular(14),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
            decoration: BoxDecoration(
              border: Border.all(
                color: flagged
                    ? const Color(0xFFDC2626)
                    : uploaded
                        ? const Color(0xFF0D9488)
                        : const Color(0xFFE2E8F0),
                width: 2,
              ),
              borderRadius: BorderRadius.circular(14),
              color: flagged
                  ? const Color(0xFFFEF2F2)
                  : uploaded
                      ? const Color(0xFFF0FDFA)
                      : Colors.white,
            ),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(
                  uploaded ? LucideIcons.checkCircle : LucideIcons.uploadCloud,
                  color: flagged
                      ? const Color(0xFFDC2626)
                      : uploaded
                          ? const Color(0xFF0D9488)
                          : const Color(0xFF94A3B8),
                  size: 26,
                ),
                const SizedBox(height: 8),
                Text(
                  statusLabel,
                  textAlign: TextAlign.center,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: uploaded ? const Color(0xFF0F172A) : const Color(0xFF94A3B8),
                    fontWeight: uploaded ? FontWeight.w700 : FontWeight.w500,
                  ),
                ),
                if (statusHint != null) ...[
                  const SizedBox(height: 2),
                  Text(
                    statusHint,
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Color(0xFF64748B), fontSize: 12),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_isPrefillLoading) {
      return const Scaffold(
        backgroundColor: Color(0xFFF8FAFC),
        body: Center(
          child: CircularProgressIndicator(color: Color(0xFF0D9488)),
        ),
      );
    }

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      appBar: AppBar(
        automaticallyImplyLeading: false,
        backgroundColor: Colors.white,
        elevation: 0,
        centerTitle: true,
        title: const Text(
          'Shop Registration',
          style: TextStyle(color: Color(0xFF0F172A), fontWeight: FontWeight.bold),
        ),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (_rejectionCount > 0) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(14),
                    margin: const EdgeInsets.only(bottom: 16),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(color: const Color(0xFFFCA5A5)),
                    ),
                    child: Row(
                      children: [
                        const Icon(LucideIcons.alertTriangle, color: Color(0xFFDC2626), size: 22),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            _rejectionCount >= 3
                                ? 'Application Permanently Rejected: Maximum 3 of 3 rejections reached. This registration cannot be edited or resubmitted.'
                                : 'Application Needs Revision (Attempt $_rejectionCount of 3): You have ${3 - _rejectionCount} resubmission attempt(s) remaining. Please update your details and resubmit.',
                            style: const TextStyle(fontSize: 12.5, fontWeight: FontWeight.bold, color: Color(0xFF991B1B)),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                if (_rejectionFields.isNotEmpty || _requiredFixes.isNotEmpty || (_rejectionMessage != null && _rejectionMessage!.isNotEmpty)) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(16),
                    margin: const EdgeInsets.only(bottom: 16),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: const Color(0xFFFECACA)),
                    ),
                    child: Column(
                      children: [
                        const Icon(LucideIcons.alertTriangle, color: Color(0xFFDC2626), size: 28),
                        const SizedBox(height: 8),
                        Text(
                          'Admin requested changes',
                          textAlign: TextAlign.center,
                          style: WebTypography.roboto(
                            color: const Color(0xFF991B1B),
                            fontSize: 16,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          _rejectionMessage?.isNotEmpty == true
                              ? _rejectionMessage!
                              : 'Update the highlighted items below, then resubmit for review.',
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: Color(0xFF7F1D1D), height: 1.4),
                        ),
                        if (_requiredFixes.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          ..._requiredFixes.map(
                            (line) => Padding(
                              padding: const EdgeInsets.only(bottom: 4),
                              child: Text(
                                '• $line',
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: Color(0xFF7F1D1D), fontWeight: FontWeight.w600),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
                const Text(
                  'Complete your shop details and verification documents to continue.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Color(0xFF64748B)),
                ),
                const SizedBox(height: 20),
                
                // --- Basic Info ---
                const Text('BASIC INFORMATION', textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF94A3B8), letterSpacing: 1)),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _shopNameController,
                  textCapitalization: TextCapitalization.none,
                  decoration: _inputDecoration('Shop name', LucideIcons.store, flagged: _isFlagged('shop_name')),
                  validator: (v) => (v == null || v.trim().length < 3) ? 'Shop name must be at least 3 characters' : null,
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  value: kThirdDistrictPlaces.contains(_shopAddressController.text.trim())
                      ? _shopAddressController.text.trim()
                      : null,
                  isExpanded: true,
                  icon: const Icon(LucideIcons.chevronDown, color: Color(0xFF94A3B8)),
                  decoration: _inputDecoration(
                    'Select a place in the 3rd District',
                    LucideIcons.mapPin,
                    flagged: _isFlagged('shop_address'),
                  ),
                  items: kThirdDistrictPlaces
                      .map((place) => DropdownMenuItem(value: place, child: Text(place)))
                      .toList(),
                  onChanged: _isSubmitting
                      ? null
                      : (value) {
                          setState(() => _shopAddressController.text = value ?? '');
                        },
                  validator: (value) =>
                      (value == null || value.trim().isEmpty) ? 'Select a place in the 3rd District' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _streetAddressController,
                  textCapitalization: TextCapitalization.words,
                  decoration: _inputDecoration(
                    'Street / Specific address (e.g. 123 Lacson St, Brgy. Zone 1)',
                    LucideIcons.home,
                    flagged: _isFlagged('shop_address'),
                  ),
                  validator: (v) => (v == null || v.trim().length < 3) ? 'Enter your specific street address' : null,
                ),
                const SizedBox(height: 12),
                PhilippinePhoneField(
                  controller: _contactNumberController,
                  validator: AppValidators.validatePhone,
                  decoration: _inputDecoration('9XXXXXXXXX', LucideIcons.phone, flagged: _isFlagged('contact_number')),
                ),
                const SizedBox(height: 16),

                // --- Location Map Picker ---
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    const Icon(LucideIcons.mapPin, size: 16, color: Color(0xFF0D9488)),
                    const SizedBox(width: 6),
                    Text(
                      'SHOP LOCATION (MAP) *',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        fontSize: 12,
                        color: _isFlagged('latitude_longitude')
                            ? const Color(0xFFDC2626)
                            : const Color(0xFF0D9488),
                        letterSpacing: 1,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'Click or tap on the map to set your shop location. You can drag the pin or click "Use My Current Location" to adjust.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Color(0xFF64748B), fontSize: 12, height: 1.35),
                ),
                const SizedBox(height: 10),
                _buildLocationPickerMap(),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        controller: _latitudeController,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                        decoration: _inputDecoration('Latitude', LucideIcons.navigation, flagged: _isFlagged('latitude_longitude')),
                        validator: (v) {
                          if (v == null || v.trim().isEmpty) return 'Select on map';
                          final lat = double.tryParse(v.trim());
                          final lng = double.tryParse(_longitudeController.text.trim());
                          if (lat == null) return 'Invalid';
                          if (lng != null && !isOwnerShopLocationAllowed(lat, lng)) {
                            return 'Outside zone';
                          }
                          return null;
                        },
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextFormField(
                        controller: _longitudeController,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                        decoration: _inputDecoration('Longitude', LucideIcons.navigation2, flagged: _isFlagged('latitude_longitude')),
                        validator: (v) {
                          if (v == null || v.trim().isEmpty) return 'Select on map';
                          final lng = double.tryParse(v.trim());
                          final lat = double.tryParse(_latitudeController.text.trim());
                          if (lng == null) return 'Invalid';
                          if (lat != null && !isOwnerShopLocationAllowed(lat, lng)) {
                            return 'Outside zone';
                          }
                          return null;
                        },
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                _buildGeofenceStatusBanner(),
                const SizedBox(height: 8),
                const Text(
                  'Shops can only register inside Bacolod City or Negros Occidental 3rd District (Silay, Talisay, Victorias, E.B. Magalona, Murcia).',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Color(0xFF64748B), fontSize: 12, height: 1.35),
                ),
                const SizedBox(height: 12),
                Align(
                  alignment: Alignment.center,
                  child: TextButton.icon(
                    onPressed: _isSubmitting ? null : _useCurrentLocation,
                    icon: const Icon(LucideIcons.locateFixed, size: 18),
                    label: const Text('USE MY CURRENT LOCATION'),
                    style: TextButton.styleFrom(
                      foregroundColor: const Color(0xFF0D9488),
                      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
                    ),
                  ),
                ),
                const SizedBox(height: 24),

                // --- Shop Photo ---
                const Text('SHOP PHOTO', textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF94A3B8), letterSpacing: 1)),
                const SizedBox(height: 8),
                const Text(
                  'Upload a photo of your shop so customers can recognize it on the map.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
                ),
                const SizedBox(height: 12),
                _buildFilePicker('Shop Photo (Optional)', 'shopPhoto', _shopPhotoFile, required: false),
                const SizedBox(height: 24),
                
                // --- Verification Documents ---
                const Text('VERIFICATION DOCUMENTS', textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF94A3B8), letterSpacing: 1)),
                const SizedBox(height: 16),
                
                _buildFilePicker('Business Permit', 'permit', _businessPermitFile),
                const SizedBox(height: 16),
                
                Text(
                  'Personal ID Type *',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 13,
                    color: _isFlagged('personal_id_front_url') || _isFlagged('personal_id_back_url')
                        ? const Color(0xFFB91C1C)
                        : const Color(0xFF475569),
                  ),
                ),
                const SizedBox(height: 8),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  decoration: BoxDecoration(
                    border: Border.all(
                      color: _idType == null && _errorMessage != null && _errorMessage!.contains('ID Type') 
                          ? Colors.red 
                          : const Color(0xFFE2E8F0)
                    ),
                    borderRadius: BorderRadius.circular(14),
                    color: Colors.white,
                  ),
                  child: DropdownButtonHideUnderline(
                    child: DropdownButton<String>(
                      value: _idType,
                      hint: const Text(
                        'Select ID Type', 
                        style: TextStyle(color: Color(0xFF64748B))
                      ),
                      isExpanded: true,
                      icon: const Icon(LucideIcons.chevronDown, color: Color(0xFF64748B)),
                      dropdownColor: Colors.white, // Ensure dropdown background is white
                      style: const TextStyle(
                        color: Color(0xFF0F172A), // Dark text for the selected item
                        fontSize: 16,
                      ),
                      items: _idTypes.map((String type) {
                        return DropdownMenuItem<String>(
                          value: type,
                          child: Text(
                            type,
                            style: const TextStyle(color: Color(0xFF0F172A)), // Ensure items are visible
                          ),
                        );
                      }).toList(),
                      onChanged: (String? newValue) {
                        debugPrint('Selected ID Type: $newValue');
                        if (newValue != null) {
                          setState(() {
                            _idType = newValue;
                          });
                        }
                      },
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                
                _buildFilePicker('Personal ID (Front)', 'idFront', _idFrontFile),
                const SizedBox(height: 16),
                _buildFilePicker('Personal ID (Back)', 'idBack', _idBackFile),

                if (_errorMessage != null) ...[
                  const SizedBox(height: 16),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.red.withOpacity(0.08),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: Colors.red.withOpacity(0.35)),
                    ),
                    child: Text(
                      _errorMessage!,
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.red),
                    ),
                  ),
                ],
                
                const SizedBox(height: 24),
                
                WebCtaButton(
                  label: _isSubmitting
                      ? 'UPLOADING...'
                      : (_locationAllowed == false
                          ? 'LOCATION OUTSIDE SERVICE AREA'
                          : (_rejectionCount >= 3
                              ? 'MAX REJECTIONS REACHED (3/3)'
                              : (_rejectionCount > 0
                                  ? 'RESUBMIT FOR ADMIN APPROVAL (Attempt ${_rejectionCount + 1} of 3)'
                                  : 'SUBMIT FOR ADMIN APPROVAL'))),
                  onPressed: _canSubmit ? _submit : null,
                  backgroundColor: _locationAllowed == false
                      ? const Color(0xFFB91C1C)
                      : const Color(0xFF0D9488),
                  textColor: Colors.white,
                  height: 56,
                  fontSize: 13,
                  wrapLabel: true,
                  isLoading: _isSubmitting,
                ),
                const SizedBox(height: 20),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildGeofenceStatusBanner() {
    final allowed = _locationAllowed;
    if (allowed == null) {
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: const Color(0xFFF1F5F9),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFFE2E8F0)),
        ),
        child: const Text(
          'Enter or capture shop coordinates to check the service area.',
          textAlign: TextAlign.center,
          style: TextStyle(color: Color(0xFF64748B), fontSize: 13, height: 1.35),
        ),
      );
    }

    if (allowed) {
      final zone = _locationZoneName;
      return Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: const Color(0xFFECFDF5),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: const Color(0xFF6EE7B7)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(LucideIcons.checkCircle2, color: Color(0xFF047857), size: 18),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                zone == null
                    ? 'Location OK — inside the allowed service area.'
                    : 'Location OK — inside $zone.',
                textAlign: TextAlign.left,
                style: const TextStyle(
                  color: Color(0xFF065F46),
                  fontSize: 13,
                  fontWeight: FontWeight.w600,
                  height: 1.35,
                ),
              ),
            ),
          ],
        ),
      );
    }

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFFEF2F2),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: const Color(0xFFFECACA)),
      ),
      child: const Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(LucideIcons.alertTriangle, color: Color(0xFFB91C1C), size: 18),
          SizedBox(width: 8),
          Expanded(
            child: Text(
              'Warning: this location is outside Bacolod City and Negros Occidental 3rd District (Silay, Talisay, Victorias, E.B. Magalona, Murcia). Shop registration is not allowed here.',
              textAlign: TextAlign.left,
              style: TextStyle(
                color: Color(0xFF991B1B),
                fontSize: 13,
                fontWeight: FontWeight.w600,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildLocationPickerMap() {
    final selectedLoc = _selectedLocation;
    final mapHeight = Responsive.value(context, phone: 260.0, tablet: 300.0, desktop: 340.0);
    final flagged = _isFlagged('latitude_longitude');

    return Container(
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: flagged
              ? const Color(0xFFDC2626)
              : (selectedLoc != null ? const Color(0xFF0D9488) : const Color(0xFFCBD5E1)),
          width: flagged || selectedLoc != null ? 2 : 1,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Map header status badge
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              color: selectedLoc != null ? const Color(0xFFF0FDFA) : const Color(0xFFF8FAFC),
              child: Row(
                children: [
                  Icon(
                    selectedLoc != null ? LucideIcons.checkCircle2 : LucideIcons.mousePointerClick,
                    size: 16,
                    color: selectedLoc != null ? const Color(0xFF0D9488) : const Color(0xFF64748B),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      selectedLoc != null
                          ? 'Location selected — Tap anywhere or drag pin to adjust'
                          : 'Click or tap on the map to set your shop location',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: selectedLoc != null ? FontWeight.w600 : FontWeight.w500,
                        color: selectedLoc != null ? const Color(0xFF0F766E) : const Color(0xFF475569),
                      ),
                    ),
                  ),
                  if (selectedLoc != null)
                    GestureDetector(
                      onTap: _recenterOnSelected,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: const Color(0xFF0D9488),
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: const Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(LucideIcons.focus, size: 12, color: Colors.white),
                            SizedBox(width: 4),
                            Text(
                              'Center',
                              style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
            // The interactive map
            SizedBox(
              height: mapHeight,
              child: Stack(
                children: [
                  FlutterMap(
                    mapController: _mapCtrl,
                    options: MapOptions(
                      initialCenter: _mapInitialCenter,
                      initialZoom: 14.5,
                      minZoom: MapGeo.minZoom,
                      maxZoom: MapGeo.maxZoom,
                      onMapReady: () {
                        _mapReady = true;
                        final loc = _selectedLocation;
                        if (loc != null) {
                          _mapCtrl.move(loc, 15.0);
                        }
                      },
                      onTap: (tapPosition, point) {
                        _onLocationPicked(point);
                      },
                      interactionOptions: const InteractionOptions(
                        flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
                      ),
                    ),
                    children: [
                      TileLayer(
                        key: const ValueKey('shop-registration-map-tiles'),
                        urlTemplate: MapTiles.streetUrlTemplate,
                        subdomains: MapTiles.subdomains,
                        userAgentPackageName: MapTiles.userAgentPackageName,
                        tileDisplay: const TileDisplay.instantaneous(),
                      ),
                      MarkerLayer(
                        markers: [
                          if (selectedLoc != null)
                            Marker(
                              point: selectedLoc,
                              width: 44,
                              height: 52,
                              alignment: Marker.computePixelAlignment(
                                width: 44,
                                height: 52,
                                left: 22,
                                top: 50,
                              ),
                              child: GestureDetector(
                                onPanUpdate: (details) {
                                  if (!_mapReady || _selectedLocation == null) return;
                                  try {
                                    final currentOffset = _mapCtrl.camera.latLngToScreenOffset(_selectedLocation!);
                                    final newOffset = currentOffset + details.delta;
                                    final newPoint = _mapCtrl.camera.screenOffsetToLatLng(newOffset);
                                    _onLocationPicked(newPoint);
                                  } catch (_) {}
                                },
                                child: RepaintBoundary(child: _buildShopMapPin()),
                              ),
                            ),
                        ],
                      ),
                      const Align(
                        alignment: Alignment.bottomLeft,
                        child: IgnorePointer(
                          child: Padding(
                            padding: EdgeInsets.fromLTRB(6, 0, 6, 6),
                            child: Text(
                              MapTiles.attribution,
                              style: TextStyle(
                                fontSize: 9,
                                color: Color(0xFF334155),
                                height: 1.1,
                                shadows: [
                                  Shadow(color: Color(0xFFFFFFFF), blurRadius: 4),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  // Map Zoom Controls & Recenter in top-right
                  Positioned(
                    top: 10,
                    right: 10,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _buildMapOverlayIconButton(
                          icon: LucideIcons.plus,
                          tooltip: 'Zoom In',
                          onPressed: _zoomIn,
                        ),
                        const SizedBox(height: 4),
                        _buildMapOverlayIconButton(
                          icon: LucideIcons.minus,
                          tooltip: 'Zoom Out',
                          onPressed: _zoomOut,
                        ),
                        const SizedBox(height: 4),
                        _buildMapOverlayIconButton(
                          icon: LucideIcons.locateFixed,
                          tooltip: 'Use My Current Location',
                          onPressed: _isSubmitting ? null : _useCurrentLocation,
                          iconColor: const Color(0xFF0D9488),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildShopMapPin() {
    final name = _shopNameController.text.trim();
    final displayName = name.isNotEmpty ? name : 'My Shop';

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        Container(
          constraints: const BoxConstraints(maxWidth: 120),
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
          decoration: BoxDecoration(
            color: const Color(0xFF0D9488),
            borderRadius: BorderRadius.circular(6),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.25),
                blurRadius: 4,
                offset: const Offset(0, 1),
              ),
            ],
          ),
          child: Text(
            displayName,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 10,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
        const SizedBox(height: 2),
        const Icon(
          LucideIcons.mapPin,
          color: Color(0xFFDC2626),
          size: 30,
          shadows: [
            Shadow(color: Colors.black26, blurRadius: 4, offset: Offset(0, 2)),
          ],
        ),
      ],
    );
  }

  Widget _buildMapOverlayIconButton({
    required IconData icon,
    required String tooltip,
    required VoidCallback? onPressed,
    Color iconColor = const Color(0xFF1E293B),
  }) {
    return Material(
      color: Colors.white,
      shape: const CircleBorder(),
      elevation: 2,
      shadowColor: Colors.black38,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onPressed,
        child: Tooltip(
          message: tooltip,
          child: Padding(
            padding: const EdgeInsets.all(8),
            child: Icon(icon, size: 16, color: iconColor),
          ),
        ),
      ),
    );
  }
}
