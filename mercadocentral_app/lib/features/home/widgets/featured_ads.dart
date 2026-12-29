import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../../theme/mc_colores.dart';
import 'ads_grid.dart';
import 'ad_card.dart';
import 'featured_banner.dart';
import '../../../core/utils/ad_placement.dart';
import '../../../core/l10n/app_language.dart';

class FeaturedAds extends StatefulWidget {
  final String categoriaFiltro;
  const FeaturedAds({super.key, this.categoriaFiltro = 'Todos'});

  @override
  State<FeaturedAds> createState() => _FeaturedAdsState();
}

class _FeaturedAdsState extends State<FeaturedAds> {
  // Variable para manejar el estado de la búsqueda y que los filtros funcionen
  late Future<List<Map<String, dynamic>>> _adsFuture;

  @override
  void initState() {
    super.initState();
    _adsFuture = _fetchAds();
  }

  @override
  void didUpdateWidget(covariant FeaturedAds oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Si el usuario toca otra categoría, refrescamos la lista
    if (oldWidget.categoriaFiltro != widget.categoriaFiltro) {
      setState(() {
        _adsFuture = _fetchAds();
      });
    }
  }

  Future<List<Map<String, dynamic>>> _fetchAds() async {
    // Same bounded selection as web: reserve paid placements, then fallback.
    Future<List<Ad>> fetch(bool featured) async {
      var query = Supabase.instance.client
          .from('anuncios')
          .select('id,user_id,titulo,descripcion,precio,precio_original,categoria,subcategoria,provincia,distrito,ubicacion,url_portada,url_galeria,url_video,atributos_clave,enhancements,is_sold,activo,created_at,fecha_publicacion,featured_plan,featured_until,plan_priority,visitas,imagenes(url_imagen),profiles(id,nombre_negocio,url_foto_perfil,nombre_completo)')
          .eq('activo', true)
          .or('is_sold.is.null,is_sold.eq.false');
      if (widget.categoriaFiltro != 'Todos') {
        query = query.or('categoria.eq."${widget.categoriaFiltro}",subcategoria.eq."${widget.categoriaFiltro}"');
      }
      if (featured) {
        query = query.inFilter('featured_plan', ['destacado','top'])
          .gt('featured_until', DateTime.now().toUtc().toIso8601String());
      }
      final response = await query.order('created_at',ascending:false)
        .order('id',ascending:true).limit(featured ? 100 : 12);
      return List<Ad>.from(response);
    }
    final featured = await fetch(true);
    if (featured.isEmpty) return await fetch(false);
    return featured;
  }

  Widget _row(String title, List<Ad> ads) {
    if (ads.isEmpty) return const SizedBox.shrink();
    return LayoutBuilder(builder: (context, constraints) {
      final width = (constraints.maxWidth * .62).clamp(190.0, 280.0).toDouble();
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
          child: Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold))),
        SingleChildScrollView(scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final ad in ads) Padding(padding: const EdgeInsets.only(right: 12),
              child: SizedBox(width: width, child: AdCard(key: ValueKey(ad['id']), anuncio: ad))),
          ])),
      ]);
    });
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: _adsFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(
            child: Padding(
              padding: EdgeInsets.all(40.0),
              child: CircularProgressIndicator(color: Mc.naranja),
            ),
          );
        }

        if (snapshot.hasError || !snapshot.hasData || snapshot.data!.isEmpty) {
          return const SizedBox.shrink();
        }

        final ads = snapshot.data!;

        final placement = HomePlacement.fromAds(ads);
        if (placement.banner.isEmpty) return AdsGrid(ads: placement.recent);
        return Column(children: [
          FeaturedBanner(
            key: ValueKey(placement.banner.map((ad) => ad['id']).join(',')),
            ads: placement.banner,
          ),
          if (placement.grid.isNotEmpty) AdsGrid(ads: placement.grid),
          _row(context.tr('Vehículos destacados', 'Featured vehicles'), placement.vehicles),
          _row(context.tr('Bienes raíces destacados', 'Featured real estate'), placement.realEstate),
          _row(context.tr('Más destacados', 'More featured listings'), placement.other),
        ]);
      },
    );
  }
}
