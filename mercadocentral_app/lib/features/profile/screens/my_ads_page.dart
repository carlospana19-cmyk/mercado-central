import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import '../../../core/l10n/app_language.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../../core/utils/formatos.dart';
import '../../../theme/mc_colores.dart';
import 'edit_ad_page.dart'; // 🚨 ¡ASEGÚRATE DE TENER ESTA LÍNEA!

class MyAdsPage extends StatefulWidget {
  const MyAdsPage({super.key});

  @override
  State<MyAdsPage> createState() => _MyAdsPageState();
}

class _MyAdsPageState extends State<MyAdsPage> {
  final _supabase = Supabase.instance.client;
  late Future<List<Map<String, dynamic>>> _myAdsFuture;
  String _filter = 'todos';

  @override
  void initState() {
    super.initState();
    // Iniciamos la carga de anuncios al abrir la pantalla
    _myAdsFuture = _fetchMyAds();
  }

  // 🔄 Función maestra para recargar la pantalla
  void _refreshList() {
    setState(() {
      _myAdsFuture = _fetchMyAds();
    });
  }

  Future<List<Map<String, dynamic>>> _fetchMyAds() async {
    try {
      final user = _supabase.auth.currentUser;
      if (user == null) throw Exception("No hay sesión iniciada");

      final response = await _supabase
          .from('anuncios')
          .select('*, imagenes(url_imagen)')
          .eq('user_id', user.id)
          .order('created_at', ascending: false);

      return List<Map<String, dynamic>>.from(response);
    } catch (e) {
      debugPrint("Error cargando Mis Anuncios: $e");
      return [];
    }
  }

  Future<void> _deleteAd(dynamic id) async {
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const AppText('¿Eliminar anuncio?', 'Delete listing?'),
        content: const AppText('Esta acción no se puede deshacer.', 'This action cannot be undone.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const AppText('CANCELAR', 'CANCEL'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () => Navigator.pop(context, true),
            child: const AppText(
              'ELIMINAR', 'DELETE',
              style: TextStyle(color: Colors.white),
            ),
          ),
        ],
      ),
    );

    if (confirm != true) return;

    try {
      // Usamos el ID dinámico directo
      await _supabase.from('anuncios').delete().eq('id', id);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: AppText('Anuncio eliminado con éxito 🗑️', 'Listing deleted 🗑️')),
        );
        _refreshList(); // Recargamos visualmente
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(context.tr('Error al eliminar: $e', 'Could not delete the listing: $e')),
            backgroundColor: Colors.red,
          ),
        );
      }
    }
  }

  // 🔵 LÓGICA SINCRONIZADA CON TU WEB
  Future<void> _markAsSold(dynamic id, bool currentlySold) async {
    try {
      final newSoldStatus =
          !currentlySold; // Invertimos: de vendido a no vendido y viceversa

      // 🚨 AQUÍ ESTÁ LA MAGIA: USAMOS 'is_sold' IGUAL QUE EN VERCEL
      await _supabase
          .from('anuncios')
          .update({'is_sold': newSoldStatus}).eq('id', id);

      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              newSoldStatus
                  ? context.tr('Marcado como vendido 🔴', 'Marked as sold 🔴')
                  : context.tr('Anuncio reactivado 🟢', 'Listing reactivated 🟢'),
            ),
            backgroundColor: newSoldStatus ? Colors.orange : Colors.green,
          ),
        );
        _refreshList();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Error: $e'), backgroundColor: Colors.red),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: const AppText(
          'Mis Anuncios', 'My Listings',
          style: TextStyle(color: Colors.black, fontWeight: FontWeight.bold),
        ),
        backgroundColor: Colors.white,
        elevation: 0.5,
        iconTheme: const IconThemeData(color: Colors.black),
      ),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _myAdsFuture, // Usamos la variable controlada
        builder: (context, snapshot) {
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(
              child: CircularProgressIndicator(color: Mc.naranja),
            );
          }

          final allAds = snapshot.data ?? [];
          final ads = allAds.where((ad) {
            final sold = ad['is_sold'] == true;
            if (_filter == 'activos') return !sold;
            if (_filter == 'vendidos') return sold;
            return true;
          }).toList();

          if (allAds.isEmpty) {
            return Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(
                    Icons.inventory_2_outlined,
                    size: 80,
                    color: Colors.grey[300],
                  ),
                  const SizedBox(height: 15),
                  const AppText(
                    'Aún no tienes anuncios publicados', 'You haven’t published any listings yet',
                    style: TextStyle(color: Colors.grey),
                  ),
                ],
              ),
            );
          }

          return Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(15, 12, 15, 0),
                child: Row(
                  children: [
                    for (final option in const {
                      'todos': ('Todos', 'All'),
                      'activos': ('Activos', 'Active'),
                      'vendidos': ('Vendidos', 'Sold'),
                    }.entries)
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(context.tr(option.value.$1, option.value.$2)),
                          selected: _filter == option.key,
                          selectedColor: const Color(0xFFFF8A3D),
                          labelStyle: TextStyle(
                            color: _filter == option.key
                                ? Colors.white
                                : Colors.black87,
                            fontWeight: FontWeight.w600,
                          ),
                          onSelected: (_) =>
                              setState(() => _filter = option.key),
                        ),
                      ),
                  ],
                ),
              ),
              Expanded(
                child: ads.isEmpty
                    ? const Center(
                        child: AppText(
                          'No hay anuncios en esta categoría.', 'No listings match this filter.',
                          style: TextStyle(color: Colors.grey),
                        ),
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.all(15),
                        itemCount: ads.length,
                        separatorBuilder: (context, index) =>
                            const Divider(height: 30, color: Color(0xFFF0F0F0)),
                        itemBuilder: (context, index) {
                          final ad = ads[index];
                          final bool isSold = ad['is_sold'] == true;

                          String? imageUrl;
                          if (ad['url_portada'] != null &&
                              ad['url_portada'].toString().isNotEmpty) {
                            imageUrl = ad['url_portada'].toString();
                          } else if (ad['imagenes'] != null &&
                              (ad['imagenes'] as List).isNotEmpty) {
                            imageUrl =
                                ad['imagenes'][0]['url_imagen'].toString();
                          }

                          final locale = Localizations.localeOf(context).languageCode;
                          final published = Formatos.fechaCortaDeIso(
                            ad['fecha_publicacion'] ?? ad['created_at'],
                            locale: locale,
                          );
                          final expires = Formatos.fechaCortaDeIso(
                            ad['fecha_eliminacion'],
                            locale: locale,
                          );
                          final dates = [
                            if (published.isNotEmpty)
                              context.tr('Publicado: $published', 'Published: $published'),
                            if (expires.isNotEmpty)
                              context.tr('Vence: $expires', 'Expires: $expires'),
                          ];
                          // Vencimiento: igual que la web, la fecha de
                          // eliminación define cuándo muere el anuncio.
                          // Badge "Vence en N días" con ≤ 7 días restantes.
                          final fechaElim =
                              DateTime.tryParse(ad['fecha_eliminacion'] ?? '');
                          final diasRestantes =
                              fechaElim?.difference(DateTime.now()).inDays;
                          final bool isExpired = !isSold &&
                              diasRestantes != null &&
                              diasRestantes < 0;
                          final bool expiringSoon = !isSold &&
                              !isExpired &&
                              diasRestantes != null &&
                              diasRestantes <= 7;

                          return Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Container(
                                width: 80,
                                height: 80,
                                color: Colors.grey[100],
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: imageUrl != null
                                      ? CachedNetworkImage(
                                          imageUrl: imageUrl,
                                          fit: BoxFit.cover,
                                          // Sin fade: evita el desfase
                                          // imagen/tarjeta al scrollear.
                                          fadeInDuration: Duration.zero,
                                          fadeOutDuration: Duration.zero,
                                          placeholder: (_, __) => Container(
                                            color: Colors.grey[100],
                                          ),
                                          errorWidget: (c, e, s) => const Icon(
                                            Icons.broken_image,
                                            color: Colors.grey,
                                          ),
                                        )
                                      : const Icon(Icons.camera_alt,
                                          color: Colors.grey),
                                ),
                              ),
                              const SizedBox(width: 15),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      ad['titulo'] ?? 'Sin título',
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.bold,
                                        fontSize: 14,
                                      ),
                                    ),
                                    const SizedBox(height: 5),
                                    Text(
                                      // USD "$1,250.00" con intl (FASE 1).
                                      Formatos.precioUsd(ad['precio']),
                                      style: const TextStyle(
                                        color: Mc.naranja,
                                        fontWeight: FontWeight.bold,
                                        fontSize: 16,
                                      ),
                                    ),
                                    if (dates.isNotEmpty) ...[
                                      const SizedBox(height: 4),
                                      Text(
                                        dates.join(' · '),
                                        style: const TextStyle(
                                          color: Colors.black54,
                                          fontSize: 12,
                                        ),
                                      ),
                                    ],
                                    const SizedBox(height: 5),

                                    // 🚨 LA ETIQUETA VISUAL
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 3,
                                      ),
                                      decoration: BoxDecoration(
                                        color: (isSold
                                                ? Colors.grey
                                                : isExpired
                                                    ? Colors.red
                                                    : expiringSoon
                                                        ? Colors.orange
                                                        : Colors.green)
                                            .withValues(alpha: 0.1),
                                        borderRadius: BorderRadius.circular(5),
                                      ),
                                      child: Text(
                                        isSold
                                            ? context.tr('VENDIDO', 'SOLD')
                                            : isExpired
                                                ? context.tr('VENCIDO', 'EXPIRED')
                                                : expiringSoon
                                                    ? context.tr('Vence en $diasRestantes días', 'Expires in $diasRestantes days')
                                                    : context.tr('ACTIVO', 'ACTIVE'),
                                        style: TextStyle(
                                          color: isSold
                                              ? Colors.grey
                                              : isExpired
                                                  ? Colors.red
                                                  : expiringSoon
                                                      ? Colors.orange
                                                      : Colors.green,
                                          fontSize: 10,
                                          fontWeight: FontWeight.bold,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              PopupMenuButton<String>(
                                onSelected: (value) async {
                                  if (value == 'delete') {
                                    _deleteAd(
                                        ad['id']); // Pasamos el ID directamente
                                  } else if (value == 'sold') {
                                    _markAsSold(
                                      ad['id'],
                                      isSold,
                                    ); // Pasamos 'isSold', NO isActive
                                  } else if (value == 'edit') {
                                    final result = await Navigator.push(
                                      context,
                                      MaterialPageRoute(
                                        builder: (context) =>
                                            EditAdPage(ad: ad),
                                      ),
                                    );
                                    // Si el usuario guardó los cambios, recargamos la lista
                                    if (result == true) {
                                      _refreshList();
                                    }
                                  }
                                },
                                itemBuilder: (context) {
                                  return [
                                    const PopupMenuItem(
                                      value: 'edit',
                                      child: Row(
                                        children: [
                                          Icon(Icons.edit,
                                              size: 20, color: Colors.grey),
                                          SizedBox(width: 10),
                                          AppText('Editar', 'Edit'),
                                        ],
                                      ),
                                    ),
                                    PopupMenuItem(
                                      value: 'sold',
                                      child: Row(
                                        children: [
                                          Icon(
                                            Icons.sell,
                                            size: 20,
                                            color: isSold
                                                ? Colors.green
                                                : Colors.orange,
                                          ),
                                          const SizedBox(width: 10),
                                          Text(isSold
                                              ? context.tr('Reactivar', 'Reactivate')
                                              : context.tr('Marcar Vendido', 'Mark as sold')),
                                        ],
                                      ),
                                    ),
                                    const PopupMenuItem(
                                      value: 'delete',
                                      child: Row(
                                        children: [
                                          Icon(Icons.delete,
                                              size: 20, color: Colors.red),
                                          SizedBox(width: 10),
                                          AppText(
                                            'Eliminar', 'Delete',
                                            style: TextStyle(color: Colors.red),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ];
                                },
                              ),
                            ],
                          );
                        },
                      ),
              ),
            ],
          );
        },
      ),
    );
  }
}
