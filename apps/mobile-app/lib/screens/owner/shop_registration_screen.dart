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
import '../../widgets/philippine_phone_field.dart';
import 'package:geolocator/geolocator.dart';

class ShopRegistrationScreen extends StatefulWidget {
  const ShopRegistrationScreen({super.key});

  @override
  State<ShopRegistrationScreen> createState() => _ShopRegistrationScreenState();
}

class _ShopRegistrationScreenState extends State<ShopRegistrationScreen> {
  final _formKey = GlobalKey<FormState>();
  final _shopNameController = TextEditingController();
  final _shopAddressController = TextEditingController();
  final _contactNumberController = TextEditingController(); // Removed +63 default
  final _latitudeController = TextEditingController();
  final _longitudeController = TextEditingController();
  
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
  bool _isLocationActive = false;
  bool _isPrefillLoading = true;
  List<String> _rejectionFields = [];
  String? _existingBusinessPermitUrl;
  String? _existingIdFrontUrl;
  String? _existingIdBackUrl;
  String? _existingShopPhotoUrl;

  @override
  void initState() {
    super.initState();
    _checkLostData();
    _loadLatestRegistrationDraft();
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
    final latest = data['latest_shop_registration'] as Map<String, dynamic>?;
    if (latest == null) {
      setState(() => _isPrefillLoading = false);
      return;
    }

    _shopNameController.text = (latest['shop_name'] ?? '').toString();
    _shopAddressController.text = (latest['shop_address'] ?? '').toString();
    _contactNumberController.text = (latest['contact_number'] ?? '').toString();
    _latitudeController.text = (latest['latitude'] ?? '').toString();
    _longitudeController.text = (latest['longitude'] ?? '').toString();
    _idType = latest['personal_id_type']?.toString();

    _existingBusinessPermitUrl = latest['business_permit_url']?.toString();
    _existingIdFrontUrl = latest['personal_id_front_url']?.toString();
    _existingIdBackUrl = latest['personal_id_back_url']?.toString();
    _existingShopPhotoUrl = latest['shop_photo_url']?.toString();

    final parsed = _service.parseReviewNotes(latest['review_notes']);
    _rejectionFields = (parsed['fields'] as List).map((e) => e.toString()).toList();

    setState(() => _isPrefillLoading = false);
  }

  Future<void> _checkLostData() async {
    // image_picker.retrieveLostData() is Android-only; safe no-op elsewhere.
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return;
    
    try {
      final LostDataResponse response = await _picker.retrieveLostData();
      if (response.isEmpty) return;
      
      if (response.file != null && mounted) {
        setState(() {
          // Since we can't easily know which one was being picked before the crash,
          // we'll check if there's a hint or just default to something.
          // In a better implementation, we'd save the 'type' to SharedPreferences.
          // For now, let's just log it or assign to the most likely one if we can't know.
          debugPrint('Recovered lost image: ${response.file?.path}');
        });
      }
    } catch (e) {
      debugPrint('Error retrieving lost data: $e');
    }
  }

  @override
  void dispose() {
    _shopNameController.dispose();
    _shopAddressController.dispose();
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
          ? 'Photo picker is still open. Close it and try again.'
          : 'Failed to pick image: $e';
      setState(() => _errorMessage = msg);
    } finally {
      await Future.delayed(const Duration(milliseconds: 200));
      if (mounted) setState(() => _isPickerActive = false);
    }
  }

  void _pickImage(String type) {
    if (_isPickerActive) return;
    _isPickerActive = true;

    // Web: call picker synchronously from tap — no setState/await before click().
    if (kIsWeb) {
      pickWebImageWithBytes().then((picked) {
        if (!mounted) return;
        if (picked == null) {
          setState(() => _isPickerActive = false);
          return;
        }
        _handlePickedImage(type, picked.toXFile(), bytes: picked.bytes);
      });
      return;
    }

    setState(() => _isPickerActive = true);

    () async {
      try {
        debugPrint('Stopping background services before image picker...');
        await Future.delayed(const Duration(milliseconds: 100));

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
      final position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.best,
      );
      if (!mounted) return;
      setState(() {
        _latitudeController.text = position.latitude.toStringAsFixed(6);
        _longitudeController.text = position.longitude.toStringAsFixed(6);
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Current location captured successfully!')),
        );
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _errorMessage = 'Could not get location: $e');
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

    setState(() {
      _isSubmitting = true;
      _errorMessage = null;
    });

    final lat = double.tryParse(_latitudeController.text.trim());
    final lng = double.tryParse(_longitudeController.text.trim());
    if (lat == null || lng == null) {
      setState(() {
        _isSubmitting = false;
        _errorMessage = 'Latitude and longitude must be valid numbers.';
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

      final result = await _service.submitShopRegistration(
        shopName: _shopNameController.text.trim(),
        shopAddress: _shopAddressController.text.trim(),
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

  InputDecoration _inputDecoration(String hint, IconData icon) {
    return InputDecoration(
      hintText: hint,
      prefixIcon: Icon(icon),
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
        borderSide: const BorderSide(color: Color(0xFF0D9488), width: 2),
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
    final flagged = _rejectionFields.contains(flaggedCode);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          required ? '$label *' : label,
          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF475569)),
        ),
        const SizedBox(height: 8),
        InkWell(
          onTap: () => _pickImage(type),
          borderRadius: BorderRadius.circular(14),
          child: Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            decoration: BoxDecoration(
              border: Border.all(
                color: flagged
                    ? const Color(0xFFDC2626)
                    : currentFile == null && !hasExisting
                        ? const Color(0xFFE2E8F0)
                        : const Color(0xFF0D9488),
                width: 2,
              ),
              borderRadius: BorderRadius.circular(14),
              color: flagged
                  ? const Color(0xFFFEF2F2)
                  : currentFile == null && !hasExisting
                      ? Colors.white
                      : const Color(0xFFF0FDFA),
            ),
            child: Row(
              children: [
                Icon(
                  currentFile == null && !hasExisting ? LucideIcons.uploadCloud : LucideIcons.checkCircle,
                  color: currentFile == null && !hasExisting ? const Color(0xFF94A3B8) : const Color(0xFF0D9488),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    currentFile != null
                        ? currentFile.name
                        : hasExisting
                            ? 'Current file uploaded (tap to replace)'
                            : 'Tap to upload photo',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: currentFile == null && !hasExisting ? const Color(0xFF94A3B8) : const Color(0xFF0F172A),
                      fontWeight: currentFile == null && !hasExisting ? FontWeight.normal : FontWeight.bold,
                    ),
                  ),
                ),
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
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (_rejectionFields.isNotEmpty) ...[
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(12),
                    margin: const EdgeInsets.only(bottom: 12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF2F2),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFFECACA)),
                    ),
                    child: const Text(
                      'Admin marked some fields as needing correction. Update highlighted items then resubmit.',
                      style: TextStyle(color: Color(0xFF991B1B), fontWeight: FontWeight.w600),
                    ),
                  ),
                ],
                const Text(
                  'Complete your shop details and verification documents to continue.',
                  style: TextStyle(color: Color(0xFF64748B)),
                ),
                const SizedBox(height: 20),
                
                // --- Basic Info ---
                const Text('BASIC INFORMATION', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF94A3B8), letterSpacing: 1)),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _shopNameController,
                  decoration: _inputDecoration('Shop name', LucideIcons.store),
                  validator: (v) => (v == null || v.trim().length < 3) ? 'Shop name must be at least 3 characters' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _shopAddressController,
                  decoration: _inputDecoration('Shop address', LucideIcons.mapPin),
                  validator: (v) => (v == null || v.trim().isEmpty) ? 'Shop address is required' : null,
                ),
                const SizedBox(height: 12),
                PhilippinePhoneField(
                  controller: _contactNumberController,
                  validator: AppValidators.validatePhone,
                  decoration: InputDecoration(
                    hintText: '9XXXXXXXXX',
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
                      borderSide: const BorderSide(color: Color(0xFF0D9488), width: 2),
                    ),
                    errorBorder: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(14),
                      borderSide: const BorderSide(color: Colors.red, width: 2),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        controller: _latitudeController,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                        decoration: _inputDecoration('Latitude', LucideIcons.navigation),
                        validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextFormField(
                        controller: _longitudeController,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
                        decoration: _inputDecoration('Longitude', LucideIcons.navigation2),
                        validator: (v) => (v == null || v.trim().isEmpty) ? 'Required' : null,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: TextButton.icon(
                    onPressed: _isSubmitting ? null : _useCurrentLocation,
                    icon: const Icon(LucideIcons.locateFixed, size: 18),
                    label: const Text('USE MY CURRENT LOCATION'),
                    style: TextButton.styleFrom(
                      foregroundColor: const Color(0xFF0D9488),
                      padding: const EdgeInsets.symmetric(vertical: 12),
                    ),
                  ),
                ),
                const SizedBox(height: 24),

                // --- Shop Photo ---
                const Text('SHOP PHOTO', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF94A3B8), letterSpacing: 1)),
                const SizedBox(height: 8),
                const Text(
                  'Upload a photo of your shop so customers can recognize it on the map.',
                  style: TextStyle(color: Color(0xFF94A3B8), fontSize: 12),
                ),
                const SizedBox(height: 12),
                _buildFilePicker('Shop Photo (Optional)', 'shopPhoto', _shopPhotoFile, required: false),
                const SizedBox(height: 24),
                
                // --- Verification Documents ---
                const Text('VERIFICATION DOCUMENTS', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12, color: Color(0xFF94A3B8), letterSpacing: 1)),
                const SizedBox(height: 16),
                
                _buildFilePicker('Business Permit', 'permit', _businessPermitFile),
                const SizedBox(height: 16),
                
                const Text(
                  'Personal ID Type *',
                  style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13, color: Color(0xFF475569)),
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
                      style: const TextStyle(color: Colors.red),
                    ),
                  ),
                ],
                
                const SizedBox(height: 24),
                
                SizedBox(
                  width: double.infinity,
                  height: 54,
                  child: ElevatedButton(
                    onPressed: _isSubmitting ? null : _submit,
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFF0D9488),
                      foregroundColor: Colors.white,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                    ),
                    child: _isSubmitting
                        ? const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                              ),
                              SizedBox(width: 12),
                              Text('UPLOADING...'),
                            ],
                          )
                        : const Text(
                            'SUBMIT FOR ADMIN APPROVAL',
                            style: TextStyle(fontWeight: FontWeight.w700, letterSpacing: 0.5),
                          ),
                  ),
                ),
                const SizedBox(height: 20),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
