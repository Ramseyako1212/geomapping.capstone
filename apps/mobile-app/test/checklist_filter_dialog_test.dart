import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:mobile_app_flutter/widgets/checklist_filter_dialog.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('CarWashFilterPreferences Unit Tests', () {
    setUp(() {
      SharedPreferences.setMockInitialValues({});
    });

    test('Default preferences have expected initial states', () {
      const prefs = CarWashFilterPreferences();
      expect(prefs.useCurrentLocation, isTrue);
      expect(prefs.limit5Nearest, isFalse);
      expect(prefs.sortNearestToFarthest, isFalse);
      expect(prefs.showDistance, isTrue);
      expect(prefs.displayOnMap, isTrue);
      expect(prefs.showOnlyOpen, isFalse);
    });

    test('First-time checklist flag persistence works', () async {
      expect(await CarWashFilterPreferences.hasSeenChecklist(), isFalse);

      await CarWashFilterPreferences.markSeen();
      expect(await CarWashFilterPreferences.hasSeenChecklist(), isTrue);
    });

    test('Preferences save and load accurately with SharedPreferences', () async {
      const custom = CarWashFilterPreferences(
        useCurrentLocation: true,
        limit5Nearest: true,
        sortNearestToFarthest: true,
        showDistance: false,
        displayOnMap: true,
        showOnlyOpen: true,
      );

      await custom.save();

      final loaded = await CarWashFilterPreferences.load();
      expect(loaded.useCurrentLocation, isTrue);
      expect(loaded.limit5Nearest, isTrue);
      expect(loaded.sortNearestToFarthest, isTrue);
      expect(loaded.showDistance, isFalse);
      expect(loaded.displayOnMap, isTrue);
      expect(loaded.showOnlyOpen, isTrue);
    });
  });

  group('ChecklistFilterDialog Widget Tests', () {
    setUp(() {
      SharedPreferences.setMockInitialValues({});
    });

    testWidgets('Renders all checklist options, Apply and Skip buttons', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: ChecklistFilterDialog(isFirstTime: true),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Find Nearby Car Washes'), findsOneWidget);
      expect(find.text('Use my current location.'), findsOneWidget);
      expect(find.text('Show the 5 nearest car washes.'), findsOneWidget);
      expect(find.text('Sort results from nearest to farthest.'), findsOneWidget);
      expect(find.text('Show the distance to each car wash.'), findsOneWidget);
      expect(find.text('Show only currently open car washes.'), findsOneWidget);

      expect(find.text('Apply Filters'), findsOneWidget);
      expect(find.text('Skip'), findsOneWidget);
    });

    testWidgets('Toggling checkboxes and clicking Apply Filters returns updated preferences and marks seen', (tester) async {
      CarWashFilterPreferences? result;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () async {
                  result = await showDialog<CarWashFilterPreferences>(
                    context: context,
                    builder: (_) => const ChecklistFilterDialog(isFirstTime: true),
                  );
                },
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();

      // Toggle 'Show the 5 nearest car washes.'
      final fiveNearestFinder = find.text('Show the 5 nearest car washes.');
      await tester.ensureVisible(fiveNearestFinder);
      await tester.tap(fiveNearestFinder);
      await tester.pumpAndSettle();

      // Toggle 'Show only currently open car washes.'
      final onlyOpenFinder = find.text('Show only currently open car washes.');
      await tester.ensureVisible(onlyOpenFinder);
      await tester.tap(onlyOpenFinder);
      await tester.pumpAndSettle();

      // Tap 'Apply Filters'
      final applyFinder = find.text('Apply Filters');
      await tester.ensureVisible(applyFinder);
      await tester.tap(applyFinder);
      await tester.pumpAndSettle();

      expect(result, isNotNull);
      expect(result!.useCurrentLocation, isTrue);
      expect(result!.limit5Nearest, isTrue);
      expect(result!.showOnlyOpen, isTrue);

      // Verify that hasSeenChecklist is now true
      expect(await CarWashFilterPreferences.hasSeenChecklist(), isTrue);
    });

    testWidgets('Clicking Skip marks checklist as seen and pops without applying', (tester) async {
      CarWashFilterPreferences? result;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: Builder(
              builder: (context) => ElevatedButton(
                onPressed: () async {
                  result = await showDialog<CarWashFilterPreferences>(
                    context: context,
                    builder: (_) => const ChecklistFilterDialog(isFirstTime: true),
                  );
                },
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();

      await tester.tap(find.text('Skip'));
      await tester.pumpAndSettle();

      expect(result, isNull);
      expect(await CarWashFilterPreferences.hasSeenChecklist(), isTrue);
    });
  });
}
