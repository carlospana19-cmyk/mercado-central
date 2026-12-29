import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../../../core/l10n/app_language.dart';
import '../../../core/utils/ad_placement.dart';
import '../../../core/utils/formatos.dart';
import '../../ads/screens/ad_details_page.dart';
import 'ad_card.dart';

/// A dedicated low-profile showcase. The regular AdCard stays in the grid.
class FeaturedBanner extends StatefulWidget {
  const FeaturedBanner({super.key, required this.ads});
  final List<Ad> ads;

  @override
  State<FeaturedBanner> createState() => _FeaturedBannerState();
}

class _FeaturedBannerState extends State<FeaturedBanner> {
  final _controller = PageController();
  int _index = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (widget.ads.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(context.tr('Recién agregado', 'Recently added'),
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
        const SizedBox(height: 8),
        LayoutBuilder(builder: (context, constraints) {
          final height = (constraints.maxWidth / 2.15).clamp(148.0, 250.0).toDouble();
          return SizedBox(
            key: const ValueKey('featured-banner'),
            height: height,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(14),
              child: PageView.builder(
                controller: _controller,
                itemCount: widget.ads.length,
                onPageChanged: (index) => setState(() => _index = index),
                itemBuilder: (context, index) => _BannerSlide(
                  key: ValueKey(widget.ads[index]['id']),
                  ad: widget.ads[index],
                ),
              ),
            ),
          );
        }),
        if (widget.ads.length > 1)
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            for (var i = 0; i < widget.ads.length; i++)
              Semantics(
                button: true,
                selected: i == _index,
                label: context.tr('Anuncio ${i + 1}', 'Listing ${i + 1}'),
                child: InkWell(
                  onTap: () => _controller.animateToPage(i,
                      duration: const Duration(milliseconds: 240), curve: Curves.easeOut),
                  child: SizedBox(width: 44, height: 28,
                    child: Center(child: AnimatedContainer(
                      duration: const Duration(milliseconds: 160),
                      width: 22, height: 4,
                      decoration: BoxDecoration(
                        color: i == _index ? const Color(0xFF8D4C23) : const Color(0xFFD4D9DD),
                        borderRadius: BorderRadius.circular(4),
                      ),
                    )),
                  ),
                ),
              ),
          ]),
      ]),
    );
  }
}

class _BannerSlide extends StatelessWidget {
  const _BannerSlide({super.key, required this.ad});
  final Ad ad;

  @override
  Widget build(BuildContext context) {
    final cover = adCoverUrl(ad);
    final price = Formatos.precioUsd(ad['precio']);
    final title = ad['titulo']?.toString() ?? '';
    final percent = priceDropsVerified ? priceDropPercent(ad) : null;
    const fallback = ColoredBox(
      color: Color(0xFF35434A),
      child: Center(child: Icon(Icons.image_outlined, color: Colors.white54, size: 36)),
    );
    return Material(
      color: const Color(0xFF122129),
      child: InkWell(
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => AdDetailsPage(ad: ad)),
        ),
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(flex: 46, child: cover.isEmpty ? fallback : CachedNetworkImage(
            imageUrl: cover,
            fit: BoxFit.cover,
            placeholder: (_, url) => fallback,
            errorWidget: (_, url, error) => fallback,
          )),
          Expanded(flex: 54, child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            child: LayoutBuilder(builder: (context, constraints) {
              return FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: SizedBox(
                  width: constraints.maxWidth,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(price == 'A consultar' ? context.tr(price, 'Contact for price') : price,
                        maxLines: 2, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.white, fontSize: 19, fontWeight: FontWeight.w800)),
                      if (percent != null)
                        Text('−$percent%', style: const TextStyle(color: Color(0xFFB6E9C8), fontWeight: FontWeight.bold)),
                      const SizedBox(height: 5),
                      Text(title, maxLines: 2, overflow: TextOverflow.ellipsis,
                        style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w500)),
                      const SizedBox(height: 8),
                      Row(mainAxisSize: MainAxisSize.min, children: [
                        Flexible(child: Text(context.tr('Ver anuncio', 'View listing'),
                          style: const TextStyle(color: Colors.white, fontSize: 12, decoration: TextDecoration.underline, decorationColor: Colors.white))),
                        const SizedBox(width: 3),
                        const Icon(Icons.chevron_right, size: 16, color: Color(0xFFFFA36D)),
                      ]),
                    ],
                  ),
                ),
              );
            }),
          )),
        ]),
      ),
    );
  }
}
