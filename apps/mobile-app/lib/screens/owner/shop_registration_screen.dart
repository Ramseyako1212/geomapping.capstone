import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
  final _contactNumberController = TextEditingController();
  final _latitudeController = TextEditingController();
  final _longitudeController = TextEditingController();
  
  final _service = OwnerRegistrationService();
  // NOT static — avoids stale reference crash when Android kills the activity
  final ImagePicker _picker = ImagePicker();

  XFile? _businessPermitFile;
  XFile? _idFrontFile;
  XFile? _idBackFile;
  XFile? _shopPhotoFile;
  
  String _idType = "Driver's License";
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

  @override
  void dispose() {
    _shopNameController.dispose();
    _shopAddressController.dispose();
    _contactNumberController.dispose();
    _latitudeController.dispose();
    _longitudeController.dispose();
    super.dispose();
  }

  // NOTE: We removed _requestPhotoPermissions() entirely.
  // image_picker handles its own permissions internally.
  // Manually requesting via permission_handler was causing a double-permission
  // race condition that crashed the app on Infinix/XOS devices.

  Future<void> _pickImage(String type) async {
    if (_isPickerActive) {
      debugPrint('Image picker already active, ignoring duplicate request');
      return;
    }

    setState(() {
      _isPickerActive = true;
      _errorMessage = null;
    });

    try {
      // Small delay to let the UI settle before opening native picker
      await Future.delayed(const Duration(milliseconds: 200));

      if (!mounted) return;

      // image_picker handles permissions internally — do NOT pre-request them.
      // Use smaller dimensions to prevent OOM on low-RAM devices (Infinix X6711).
      final XFile? image = await _picker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 1024,
        maxHeight: 1024,
        imageQuality: 60,
      );

      if (!mounted) return;

      if (image != null) {
        // Verify the picked file exists and is readable
        final file = File(image.path);
        final fileExists = await file.exists();

        if (fileExists) {
          // Verify file is not empty / corrupted
          final fileSize = await file.length();
          if (fileSize == 0) {
            setState(() {
              _errorMessage = 'Selected file is empty. Please try another photo.';
            });
            return;
          }

          debugPrint('Image picked successfully: ${image.name} (${fileSize} bytes)');
          setState(() {
            if (type == 'permit') _businessPermitFile = image;
            if (type == 'idFront') _idFrontFile = image;
            if (type == 'idBack') _idBackFile = image;
            if (type == 'shopPhoto') _shopPhotoFile = image;
            _errorMessage = null;
          });
        } else {
          setState(() {
            _errorMessage = 'Selected file no longer exists. Please try again.';
          });
        }
      }
    } on PlatformException catch (e) {
      debugPrint('Image picker platform error: ${e.code} - ${e.message}');
      if (mounted) {
        String userMessage;
        if (e.code == 'photo_access_denied') {
          userMessage = 'Photo access denied. Please allow photo access in your device Settings > Apps > mobile_app_flutter > Permissions.';
        } else {
          userMessage = 'Could not open photo picker: ${e.message ?? "Unknown error"}';
        }
        setState(() {
          _errorMessage = userMessage;
        });
      }
    } catch (e) {
      final errorStr = e.toString();
      if (errorStr.contains('already_active')) {
        debugPrint('Image picker already active, ignoring request');
      } else {
        debugPrint('Image picker error: $e');
        if (mounted) {
          setState(() {
            _errorMessage = 'Failed to pick image. Please try again.';
          });
        }
      }
    } finally {
      if (mounted) {
        setState(() {
          _isPickerActive = false;
        });
      }
    }
  }

  Future<String> _uploadImageToSupabase(XFile file, String folder) async {
    try {
      final fileName = '${folder}/${DateTime.now().millisecondsSinceEpoch}_${file.name}';
      
      // Read file bytes with explicit error handling to avoid OOM
      final Uint8List fileBytes;
      try {
        fileBytes = await file.readAsBytes();
      } catch (e) {
        throw Exception('Failed to read image file. The file may be too large or corrupted: $e');
      }
      
      debugPrint('Uploading ${fileBytes.length} bytes to $fileName');

      // Upload with proper error handling
      final response = await Supabase.instance.client.storage
          .from('documents')
          .uploadBinary(
            fileName,
            fileBytes,
            fileOptions: const FileOptions(cacheControl: '3600', upsert: false),
          );

      if (response.isEmpty) {
        throw Exception('Upload failed: No response from server');
      }

      // Get public URL
      final String publicUrl = Supabase.instance.client.storage
          .from('documents')
          .getPublicUrl(fileName);

      if (publicUrl.isEmpty) {
        throw Exception('Failed to get public URL for uploaded file');
      }

      return publicUrl;
    } catch (e) {
      debugPrint('Upload error details: $e');
      rethrow;
    }
  }

  Future<void> _useCurrentLocation() async {
    setState(() => _isSubmitting = true);
    try {
      final position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.best,
      );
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
      setState(() => _errorMessage = 'Could not get location: $e');
    } finally {
      setState(() => _isSubmitting = false);
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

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
      final result = await _service.submitShopRegistration(
        shopName: _shopNameController.text,
        shopAddress: _shopAddressController.text,
        contactNumber: '+63' + _contactNumberController.text.trim(),
        latitude: lat,
        longitude: lng,
        businessPermitUrl: permitUrl,
        personalIdType: _idType,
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

  InputDecoration _inputDecoration(String hint, IconData icon, {bool isPhone = false}) {
    return InputDecoration(
      hintText: hint,
      prefixIcon: isPhone
          ? Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(icon, color: const Color(0xFF94A3B8)),
                  const SizedBox(width: 8),
                  const Text('+63', style: TextStyle(color: Color(0xFF475569), fontWeight: FontWeight.bold, fontSize: 16)),
                  const SizedBox(width: 8),
                  Container(width: 1, height: 24, color: const Color(0xFFE2E8F0)),
                  const SizedBox(width: 8),
                ],
              ),
            )
          : Icon(icon),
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
                  decoration: _inputDecoration('9XXXXXXXXX', LucideIcons.phone, isPhone: true),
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
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                    borderRadius: BorderRadius.circular(14),
                    color: Colors.white,
                  ),
                  child: DropdownButtonHideUnderline(
                    child: DropdownButton<String>(
                      value: _idType,
                      isExpanded: true,
                      dropdownColor: Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      style: const TextStyle(color: Color(0xFF0F172A), fontSize: 15, fontFamily: 'Inter'),
                      icon: const Icon(LucideIcons.chevronDown, color: Color(0xFF94A3B8)),
                      items: _idTypes.map((String type) {
                        return DropdownMenuItem<String>(
                          value: type,
                          child: Text(type),
                        );
                      }).toList(),
                      onChanged: (String? newValue) {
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
