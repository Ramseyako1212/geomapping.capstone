import 'package:flutter/material.dart';
import 'package:lucide_icons/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Data class holding the car wash filter preferences.
class CarWashFilterPreferences {
  final bool useCurrentLocation;
  final bool limit5Nearest;
  final bool sortNearestToFarthest;
  final bool showDistance;
  final bool displayOnMap;
  final bool showOnlyOpen;

  const CarWashFilterPreferences({
    this.useCurrentLocation = true,
    this.limit5Nearest = false,
    this.sortNearestToFarthest = false,
    this.showDistance = true,
    this.displayOnMap = true,
    this.showOnlyOpen = false,
  });

  CarWashFilterPreferences copyWith({
    bool? useCurrentLocation,
    bool? limit5Nearest,
    bool? sortNearestToFarthest,
    bool? showDistance,
    bool? displayOnMap,
    bool? showOnlyOpen,
  }) {
    return CarWashFilterPreferences(
      useCurrentLocation: useCurrentLocation ?? this.useCurrentLocation,
      limit5Nearest: limit5Nearest ?? this.limit5Nearest,
      sortNearestToFarthest: sortNearestToFarthest ?? this.sortNearestToFarthest,
      showDistance: showDistance ?? this.showDistance,
      displayOnMap: displayOnMap ?? this.displayOnMap,
      showOnlyOpen: showOnlyOpen ?? this.showOnlyOpen,
    );
  }

  static const String keyShown = 'pref_initial_filter_checklist_shown_v1';
  static const String keyUseCurrentLocation = 'pref_filter_use_current_location';
  static const String keyLimit5Nearest = 'pref_filter_limit_5_nearest';
  static const String keySortNearestToFarthest = 'pref_filter_sort_nearest_to_farthest';
  static const String keyShowDistance = 'pref_filter_show_distance';
  static const String keyDisplayOnMap = 'pref_filter_display_on_map';
  static const String keyShowOnlyOpen = 'pref_filter_show_only_open';

  /// Returns true if the user has already seen or completed the initial checklist popup.
  static Future<bool> hasSeenChecklist() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(keyShown) ?? false;
  }

  /// Marks the checklist as seen so it will not pop up again on subsequent visits.
  static Future<void> markSeen() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(keyShown, true);
  }

  /// Loads saved preferences from SharedPreferences.
  static Future<CarWashFilterPreferences> load() async {
    final prefs = await SharedPreferences.getInstance();
    return CarWashFilterPreferences(
      useCurrentLocation: prefs.getBool(keyUseCurrentLocation) ?? true,
      limit5Nearest: prefs.getBool(keyLimit5Nearest) ?? false,
      sortNearestToFarthest: prefs.getBool(keySortNearestToFarthest) ?? false,
      showDistance: prefs.getBool(keyShowDistance) ?? true,
      displayOnMap: true,
      showOnlyOpen: prefs.getBool(keyShowOnlyOpen) ?? false,
    );
  }

  /// Saves the current preferences and marks the checklist as seen.
  Future<void> save() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(keyShown, true);
    await prefs.setBool(keyUseCurrentLocation, useCurrentLocation);
    await prefs.setBool(keyLimit5Nearest, limit5Nearest);
    await prefs.setBool(keySortNearestToFarthest, sortNearestToFarthest);
    await prefs.setBool(keyShowDistance, showDistance);
    await prefs.setBool(keyDisplayOnMap, true);
    await prefs.setBool(keyShowOnlyOpen, showOnlyOpen);
  }
}

/// Interactive checklist filter popup dialog.
/// Shown automatically on the user's first app opening or via Preferences button.
class ChecklistFilterDialog extends StatefulWidget {
  final CarWashFilterPreferences? initialPreferences;
  final bool isFirstTime;

  const ChecklistFilterDialog({
    super.key,
    this.initialPreferences,
    this.isFirstTime = false,
  });

  @override
  State<ChecklistFilterDialog> createState() => _ChecklistFilterDialogState();
}

class _ChecklistFilterDialogState extends State<ChecklistFilterDialog> {
  late bool _useCurrentLocation;
  late bool _limit5Nearest;
  late bool _sortNearestToFarthest;
  late bool _showDistance;
  late bool _showOnlyOpen;

  @override
  void initState() {
    super.initState();
    final p = widget.initialPreferences ?? const CarWashFilterPreferences();
    _useCurrentLocation = p.useCurrentLocation;
    _limit5Nearest = p.limit5Nearest;
    _sortNearestToFarthest = p.sortNearestToFarthest;
    _showDistance = p.showDistance;
    _showOnlyOpen = p.showOnlyOpen;
  }

  Widget _buildCheckItem({
    required String title,
    required String subtitle,
    required bool value,
    required ValueChanged<bool?> onChanged,
  }) {
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: value ? const Color(0xFFF0FDFA) : const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: value ? const Color(0xFF0D9488).withOpacity(0.4) : const Color(0xFFE2E8F0),
          width: value ? 1.4 : 1.0,
        ),
      ),
      child: CheckboxListTile(
        value: value,
        onChanged: onChanged,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 2),
        dense: true,
        activeColor: const Color(0xFF0D9488),
        checkColor: Colors.white,
        checkboxShape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
        controlAffinity: ListTileControlAffinity.leading,
        title: Text(
          title,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w700,
            color: value ? const Color(0xFF0F172A) : const Color(0xFF334155),
          ),
        ),
        subtitle: Text(
          subtitle,
          style: const TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w500,
            color: Color(0xFF64748B),
            height: 1.25,
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
      backgroundColor: Colors.white,
      elevation: 8,
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Header
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 42,
                    height: 42,
                    decoration: BoxDecoration(
                      color: const Color(0xFF0D9488).withOpacity(0.12),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(
                      LucideIcons.slidersHorizontal,
                      color: Color(0xFF0D9488),
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.isFirstTime ? 'Find Nearby Car Washes' : 'Search Preferences',
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w800,
                            color: Color(0xFF0F172A),
                            letterSpacing: -0.2,
                          ),
                        ),
                        const SizedBox(height: 2),
                        const Text(
                          'Choose your preferred filters before viewing nearby locations:',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: Color(0xFF64748B),
                            height: 1.3,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),

              // Checklist Items
              Flexible(
                child: SingleChildScrollView(
                  physics: const BouncingScrollPhysics(),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      _buildCheckItem(
                        title: 'Use my current location.',
                        subtitle: 'Find car washes nearest to your real-time coordinates',
                        value: _useCurrentLocation,
                        onChanged: (v) => setState(() => _useCurrentLocation = v ?? false),
                      ),
                      _buildCheckItem(
                        title: 'Show the 5 nearest car washes.',
                        subtitle: 'Limit results to the five closest available car washes',
                        value: _limit5Nearest,
                        onChanged: (v) => setState(() => _limit5Nearest = v ?? false),
                      ),
                      _buildCheckItem(
                        title: 'Sort results from nearest to farthest.',
                        subtitle: 'Rank car washes by actual driving distance ascending',
                        value: _sortNearestToFarthest,
                        onChanged: (v) => setState(() => _sortNearestToFarthest = v ?? false),
                      ),
                      _buildCheckItem(
                        title: 'Show the distance to each car wash.',
                        subtitle: 'Display estimated kilometers or meters on results',
                        value: _showDistance,
                        onChanged: (v) => setState(() => _showDistance = v ?? false),
                      ),
                      _buildCheckItem(
                        title: 'Show only currently open car washes.',
                        subtitle: 'Filter out car washes that are currently closed',
                        value: _showOnlyOpen,
                        onChanged: (v) => setState(() => _showOnlyOpen = v ?? false),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),

              // Action Buttons
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () async {
                        await CarWashFilterPreferences.markSeen();
                        if (context.mounted) Navigator.of(context).pop(null);
                      },
                      style: OutlinedButton.styleFrom(
                        foregroundColor: const Color(0xFF64748B),
                        side: const BorderSide(color: Color(0xFFCBD5E1)),
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: const Text(
                        'Skip',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 2,
                    child: ElevatedButton(
                      onPressed: () async {
                        final prefs = CarWashFilterPreferences(
                          useCurrentLocation: _useCurrentLocation,
                          limit5Nearest: _limit5Nearest,
                          sortNearestToFarthest: _sortNearestToFarthest,
                          showDistance: _showDistance,
                          displayOnMap: true,
                          showOnlyOpen: _showOnlyOpen,
                        );
                        await prefs.save();
                        if (context.mounted) Navigator.of(context).pop(prefs);
                      },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: const Color(0xFF0D9488),
                        foregroundColor: Colors.white,
                        elevation: 0,
                        padding: const EdgeInsets.symmetric(vertical: 13),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                        ),
                      ),
                      child: const Text(
                        'Apply Filters',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.3,
                        ),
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
}
