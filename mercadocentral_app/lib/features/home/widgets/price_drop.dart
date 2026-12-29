import 'package:flutter/material.dart';
import '../../../core/l10n/app_language.dart';
import '../../../core/utils/ad_placement.dart';
import '../../../core/utils/formatos.dart';

class PriceDrop extends StatelessWidget {
  const PriceDrop({super.key, required this.ad, this.verified = priceDropsVerified});
  final Ad ad;
  final bool verified;
  @override
  Widget build(BuildContext context) {
    final percent = verified ? priceDropPercent(ad) : null;
    if (percent == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Wrap(spacing: 6, runSpacing: 3, crossAxisAlignment: WrapCrossAlignment.center, children: [
        Semantics(label: context.tr('Precio anterior', 'Previous price'),
          child: Text(Formatos.precioUsd(ad['precio_original']),
            style: const TextStyle(fontSize: 12, color: Color(0xFF64748B), decoration: TextDecoration.lineThrough))),
        Semantics(label: context.tr('Precio reducido', 'Price reduced'),
          child: Container(padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
            decoration: BoxDecoration(color: const Color(0xFFE7F5ED), borderRadius: BorderRadius.circular(4)),
            child: Text('−$percent%', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Color(0xFF17643D))))),
      ]),
    );
  }
}
