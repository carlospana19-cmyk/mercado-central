import 'package:flutter/material.dart';

import '../../core/l10n/app_language.dart';
import 'terms_content.dart';
import 'privacy_content.dart';

class TermsPage extends StatelessWidget {
  const TermsPage({super.key, this.privacy = false});

  final bool privacy;

  static Future<void> open(BuildContext context, {bool privacy = false}) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute<void>(builder: (_) => TermsPage(privacy: privacy)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final content = privacy ? privacyContent : termsContent;
    final title = content.first;

    return Scaffold(
      appBar: AppBar(
        title: Text(context.tr(title.es, title.en)),
      ),
      body: SafeArea(
        top: false,
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 28),
              children: [
                for (final block in content.skip(1))
                  Padding(
                    padding: EdgeInsets.only(
                      top: block.tag == 'h2' ? 16 : 0,
                      bottom: 10,
                    ),
                    child: Text(
                      block.tag == 'li'
                          ? '• ${context.tr(block.es, block.en)}'
                          : context.tr(block.es, block.en),
                      style: block.tag == 'h2'
                          ? theme.textTheme.titleMedium
                          : theme.textTheme.bodyMedium,
                      semanticsLabel: context.tr(block.es, block.en),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
