import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons/lucide_icons.dart';

void main() {
  Widget buildTestCardRow({
    required String status,
    required VoidCallback onMoreOptions,
    required ValueChanged<String> onStatusSelected,
  }) {
    final color = const Color(0xFF3B82F6);
    return MaterialApp(
      home: Scaffold(
        body: Center(
          child: Container(
            padding: const EdgeInsets.all(20),
            color: Colors.white,
            child: Row(
              children: [
                // 1. Compact Status Dropdown Menu
                Expanded(
                  child: PopupMenuButton<String>(
                    tooltip: 'Update Status',
                    position: PopupMenuPosition.under,
                    offset: const Offset(0, 8),
                    elevation: 8,
                    color: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                      side: const BorderSide(color: Color(0xFFE2E8F0)),
                    ),
                    onSelected: onStatusSelected,
                    itemBuilder: (context) => [
                      PopupMenuItem(
                        value: 'in_service',
                        height: 44,
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(
                                color: const Color(0xFF8B5CF6).withOpacity(0.12),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: const Icon(LucideIcons.wrench, size: 16, color: Color(0xFF8B5CF6)),
                            ),
                            const SizedBox(width: 12),
                            const Expanded(
                              child: Text(
                                'Start Service (In Service)',
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                  color: Color(0xFF1E293B),
                                ),
                              ),
                            ),
                            const Icon(LucideIcons.chevronRight, size: 14, color: Color(0xFF94A3B8)),
                          ],
                        ),
                      ),
                      const PopupMenuDivider(height: 8),
                      PopupMenuItem(
                        value: 'remove',
                        height: 44,
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(6),
                              decoration: BoxDecoration(
                                color: Colors.red.withOpacity(0.12),
                                borderRadius: BorderRadius.circular(8),
                              ),
                              child: const Icon(LucideIcons.trash2, size: 16, color: Colors.red),
                            ),
                            const SizedBox(width: 12),
                            const Expanded(
                              child: Text(
                                'Remove from Queue',
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w700,
                                  color: Colors.red,
                                ),
                              ),
                            ),
                            const Icon(LucideIcons.chevronRight, size: 14, color: Color(0xFFFCA5A5)),
                          ],
                        ),
                      ),
                    ],
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                      decoration: BoxDecoration(
                        color: color.withOpacity(0.08),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: color.withOpacity(0.35), width: 1.2),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Icon(LucideIcons.clock, color: color, size: 16),
                          const SizedBox(width: 8),
                          Flexible(
                            child: Text(
                              'Update Status',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                color: color,
                                fontWeight: FontWeight.w800,
                                fontSize: 13,
                                letterSpacing: 0.2,
                              ),
                            ),
                          ),
                          const SizedBox(width: 6),
                          Icon(LucideIcons.chevronDown, color: color, size: 14),
                        ],
                      ),
                    ),
                  ),
                ),

                const SizedBox(width: 10),

                // 2. 3-Dots More Options Button
                SizedBox(
                  width: 44,
                  height: 44,
                  child: Material(
                    color: const Color(0xFFF8FAFC),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                      side: const BorderSide(color: Color(0xFFE2E8F0)),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: onMoreOptions,
                      child: const Center(
                        child: Icon(
                          LucideIcons.moreVertical,
                          color: Color(0xFF64748B),
                          size: 20,
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  final testWidths = [320.0, 360.0, 375.0, 390.0, 430.0, 768.0, 1024.0];

  for (final width in testWidths) {
    testWidgets('Queue action row renders without overflow and 3-dot is tappable at ${width}px', (tester) async {
      await tester.binding.setSurfaceSize(Size(width, 800));
      addTearDown(() => tester.binding.setSurfaceSize(null));

      bool moreTapped = false;
      String? statusSelected;

      await tester.pumpWidget(
        buildTestCardRow(
          status: 'waiting',
          onMoreOptions: () {
            moreTapped = true;
          },
          onStatusSelected: (v) {
            statusSelected = v;
          },
        ),
      );

      // Verify no overflow exception occurred
      expect(tester.takeException(), isNull);

      // Find 3-dot button
      final dotButtonFinder = find.byIcon(LucideIcons.moreVertical);
      expect(dotButtonFinder, findsOneWidget);

      // Verify touch target is at least 44x44
      final dotSize = tester.getSize(find.ancestor(of: dotButtonFinder, matching: find.byType(SizedBox)).first);
      expect(dotSize.width, greaterThanOrEqualTo(44.0));
      expect(dotSize.height, greaterThanOrEqualTo(44.0));

      // Tap 3-dot button and verify callback
      await tester.tap(dotButtonFinder);
      await tester.pumpAndSettle();
      expect(moreTapped, isTrue);

      // Tap "Update Status" dropdown button and verify compact popup items appear
      await tester.tap(find.text('Update Status'));
      await tester.pumpAndSettle();

      expect(find.text('Start Service (In Service)'), findsOneWidget);
      expect(find.text('Remove from Queue'), findsOneWidget);

      // Select an option
      await tester.tap(find.text('Start Service (In Service)'));
      await tester.pumpAndSettle();

      expect(statusSelected, equals('in_service'));
    });
  }
}
