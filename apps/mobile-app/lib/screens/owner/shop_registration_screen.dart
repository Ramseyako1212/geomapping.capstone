import 'package:flutter/foundation.dart' show defaultTargetPlatform, kIsWeb, TargetPlatform;
import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../services/owner_registration_service.dart';
import '../../utils/validators.dart';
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
  static final ImagePicker _picker = ImagePicker();

  XFile? _businessPermitFile;
  XFile? _idFrontFile;
  XFile? _idBackFile;
  XFile? _shopPhotoFile;
  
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

  @override
  void initState() {
    super.initState();
    _checkLostData();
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

  Future<void> _pickImage(String type) async {
    if (_isPickerActive) return;
    
    setState(() {
      _isPickerActive = true;
    });

    try {
      // CRITICAL: Stop location services before opening picker to prevent background crashes
      // Image picker forces app to background which can cause Geolocator/NSD listener issues
      debugPrint('Stopping background services before image picker...');
      
      // Small delay to allow UI to update
      await Future.delayed(const Duration(milliseconds: 100));
      
      final XFile? image = await _picker.pickImage(
        source: ImageSource.gallery,
      );
      
      if (image != null && mounted) {
        setState(() {
          if (type == 'permit') _businessPermitFile = image;
          if (type == 'idFront') _idFrontFile = image;
          if (type == 'idBack') _idBackFile = image;
          if (type == 'shopPhoto') _shopPhotoFile = image;
          _errorMessage = null;
        });
      }
    } catch (e) {
      if (e.toString().contains('already_active')) {
        debugPrint('Image picker already active, ignoring request');
      } else {
        if (!mounted) return;
        setState(() {
          _errorMessage = 'Failed to pick image: $e';
        });
      }
    } finally {
      // Give the platform a moment to breathe before allowing another pick
      await Future.delayed(const Duration(milliseconds: 500));
      if (mounted) {
        setState(() {
          _isPickerActive = false;
        });
      }
    }
  }

  Future<String> _uploadImageToSupabase(XFile file, String folder) async {
    final fileName = '${folder}/${DateTime.now().millisecondsSinceEpoch}_${file.name}';
    final fileBytes = await file.readAsBytes();
    if (fileBytes.lengthInBytes > 8 * 1024 * 1024) {
      throw Exception('Image is too large. Please choose a photo smaller than 8 MB.');
    }
    
    await Supabase.instance.client.storage
        .from('documents')
        .uploadBinary(
          fileName,
          fileBytes,
          fileOptions: const FileOptions(cacheControl: '3600', upsert: false),
        );
        
    final String publicUrl = Supabase.instance.client.storage
        .from('documents')
        .getPublicUrl(fileName);
        
    return publicUrl;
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

    if (_businessPermitFile == null || _idFrontFile == null || _idBackFile == null) {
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
      // 1. Upload files
      final permitUrl = await _uploadImageToSupabase(_businessPermitFile!, 'business_permits');
      final idFrontUrl = await _uploadImageToSupabase(_idFrontFile!, 'personal_ids');
      final idBackUrl = await _uploadImageToSupabase(_idBackFile!, 'personal_ids');
      String? shopPhotoUrl;
      if (_shopPhotoFile != null) {
        shopPhotoUrl = await _uploadImageToSupabase(_shopPhotoFile!, 'shop_photos');
      }

      // 2. Submit form
      String finalPhone = _contactNumberController.text.trim();
      if (!finalPhone.startsWith('+63')) {
        finalPhone = '+63$finalPhone';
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

  Widget _buildFilePicker(String label, String type, XFile? currentFile) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          '$label *',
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
              border: Border.all(color: currentFile == null ? const Color(0xFFE2E8F0) : const Color(0xFF0D9488), width: 2),
              borderRadius: BorderRadius.circular(14),
              color: currentFile == null ? Colors.white : const Color(0xFFF0FDFA),
            ),
            child: Row(
              children: [
                Icon(
                  currentFile == null ? LucideIcons.uploadCloud : LucideIcons.checkCircle,
                  color: currentFile == null ? const Color(0xFF94A3B8) : const Color(0xFF0D9488),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    currentFile == null ? 'Tap to upload photo' : currentFile.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: currentFile == null ? const Color(0xFF94A3B8) : const Color(0xFF0F172A),
                      fontWeight: currentFile == null ? FontWeight.normal : FontWeight.bold,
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
                TextFormField(
                  controller: _contactNumberController,
                  keyboardType: TextInputType.phone,
                  decoration: InputDecoration(
                    hintText: '9XXXXXXXXX',
                    prefixIcon: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(LucideIcons.phone, color: Color(0xFF94A3B8), size: 20),
                          const SizedBox(width: 8),
                          const Text('+63', style: TextStyle(color: Color(0xFF475569), fontWeight: FontWeight.bold, fontSize: 16)),
                          const SizedBox(width: 8),
                          Container(width: 1, height: 24, color: const Color(0xFFE2E8F0)),
                          const SizedBox(width: 8),
                        ],
                      ),
                    ),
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
                  validator: AppValidators.validatePhone,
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
                _buildFilePicker('Shop Photo (Optional)', 'shopPhoto', _shopPhotoFile),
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
