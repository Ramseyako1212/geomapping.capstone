import 'package:flutter/material.dart';

/// After a successful sign-in / session restore, clear the entire route stack
/// so Android back cannot return to Welcome / Role selection / Login.
void navigateAfterAuth(
  BuildContext context,
  String routeName, {
  Object? arguments,
}) {
  Navigator.of(context).pushNamedAndRemoveUntil(
    routeName,
    (route) => false,
    arguments: arguments,
  );
}
