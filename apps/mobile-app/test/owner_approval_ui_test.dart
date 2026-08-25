import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/widgets/web_cta_button.dart';

void main() {
  testWidgets('WebCtaButton centers long label without fixed-height clip', (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: 320,
              child: WebCtaButton(
                label: 'SUBMIT FOR ADMIN APPROVAL',
                onPressed: _noop,
                backgroundColor: Color(0xFF0D9488),
                textColor: Colors.white,
                wrapLabel: true,
                fontSize: 13,
              ),
            ),
          ),
        ),
      ),
    );

    expect(find.text('SUBMIT FOR ADMIN APPROVAL'), findsOneWidget);
    expect(tester.takeException(), isNull);

    final buttonSize = tester.getSize(find.byType(WebCtaButton));
    expect(buttonSize.height, greaterThanOrEqualTo(56));
  });

  testWidgets('rejected feedback cards scroll without bottom overflow', (tester) async {
    await tester.binding.setSurfaceSize(const Size(360, 640));
    addTearDown(() => tester.binding.setSurfaceSize(null));

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 24, 20, 32),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Your shop registration was not approved.',
                    textAlign: TextAlign.center,
                  ),
                  const SizedBox(height: 16),
                  _FakeCard(
                    title: 'What needs fixing',
                    items: const [
                      'Shop name',
                      'Shop location coordinates',
                      'Shop address',
                      'Business permit photo',
                      'Personal ID front photo',
                    ],
                  ),
                  const SizedBox(height: 12),
                  _FakeCard(
                    title: 'Required fixes',
                    items: const [
                      'Enter a valid shop name',
                      'Update the map pin to your exact shop location',
                      'Correct the shop address to match your permit',
                      'Re-upload a clearer business permit photo',
                    ],
                  ),
                  const SizedBox(height: 20),
                  WebCtaButton(
                    label: 'EDIT & RESUBMIT SHOP DETAILS',
                    onPressed: _noop,
                    backgroundColor: const Color(0xFF0D9488),
                    textColor: Colors.white,
                    wrapLabel: true,
                    fontSize: 13,
                  ),
                  const SizedBox(height: 12),
                  WebCtaButton(
                    label: 'CHECK APPROVAL STATUS',
                    onPressed: _noop,
                    backgroundColor: Colors.white,
                    textColor: const Color(0xFF0D9488),
                    borderColor: const Color(0xFF0D9488),
                    wrapLabel: true,
                    fontSize: 13,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );

    expect(tester.takeException(), isNull);
    expect(find.text('CHECK APPROVAL STATUS'), findsOneWidget);

    await tester.drag(find.byType(SingleChildScrollView), const Offset(0, -200));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}

void _noop() {}

class _FakeCard extends StatelessWidget {
  const _FakeCard({required this.title, required this.items});

  final String title;
  final List<String> items;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: const Color(0xFFFEF2F2),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFFFECACA)),
      ),
      child: Column(
        children: [
          Text(title, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          ...items.map(
            (line) => Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Text('• $line', textAlign: TextAlign.center),
            ),
          ),
        ],
      ),
    );
  }
}
