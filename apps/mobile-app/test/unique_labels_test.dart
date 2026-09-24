import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app_flutter/utils/unique_labels.dart';

void main() {
  test('service chips collapse case variants', () {
    expect(
      uniqueLabelsCaseInsensitive([
        'Basic wash',
        'Basic Wash',
        'Bac to Zero',
        'Bac To Zero',
        '  ',
      ]),
      ['Basic wash', 'Bac to Zero'],
    );
  });
}
