import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';

import 'ad_immersive_media.dart';
import 'ad_spin_camera_page.dart';
import 'tour_editor.dart';

class AdMediaEditor extends StatefulWidget {
  const AdMediaEditor({super.key, required this.draft, required this.enabled});

  final AdMediaDraft draft;
  final bool enabled;

  @override
  State<AdMediaEditor> createState() => _AdMediaEditorState();
}

class _AdMediaEditorState extends State<AdMediaEditor> {
  AdMediaDraft get draft => widget.draft;

  Future<void> _run(Future<void> Function() action) async {
    if (draft.picking) return;
    setState(() => draft.picking = true);
    try {
      await action();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(
          context.tr(
              'No se pudo abrir el archivo.', 'Could not open the file.'),
        )));
      }
    } finally {
      draft.picking = false;
      if (mounted) setState(() {});
    }
  }

  void _notice(String es, String en) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(context.tr(es, en))),
    );
  }

  Future<void> _captureFrames() async {
    final files = await Navigator.of(context).push<List<XFile>>(
      MaterialPageRoute(builder: (_) => const AdSpinCameraPage()),
    );
    if (files != null && mounted) _replaceFrames(files);
  }

  Future<void> _pickFrames() async {
    final files = await ImagePicker().pickMultiImage(
      imageQuality: 80,
      maxWidth: 1600,
      maxHeight: 1600,
    );
    if (files.isEmpty || !mounted) return;
    if (files.length < 2 || files.length > AdMediaDraft.maxFrames) {
      _notice(
          'Selecciona entre 2 y 24 fotos.', 'Select between 2 and 24 photos.');
      return;
    }
    for (final file in files) {
      if (!RegExp(r'\.(jpe?g|png|webp)$', caseSensitive: false)
              .hasMatch(file.name) ||
          await file.length() > 5 * 1024 * 1024) {
        _notice('Usa JPG, PNG o WebP de hasta 5 MB por foto.',
            'Use JPG, PNG or WebP up to 5 MB per photo.');
        return;
      }
    }
    if (!mounted) return;
    final use = await Navigator.push<bool>(
        context,
        MaterialPageRoute(
            builder: (context) => Scaffold(
                appBar:
                    AppBar(title: Text(context.tr('Vista previa', 'Preview'))),
                body: SafeArea(
                    child: Column(children: [
                  Expanded(
                      child: SpinViewer(frames: [
                    for (final file in files) FileImage(File(file.path))
                  ])),
                  FilledButton(
                      onPressed: () => Navigator.pop(context, true),
                      child: Text(context.tr('Usar vista', 'Use view'))),
                ])))));
    if (mounted && use == true) _replaceFrames(files);
  }

  void _replaceFrames(List<XFile> files) {
    draft.frames = files;
    draft.savedFrames = [];
  }

  Future<void> _pickModel() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['glb'],
    );
    final path = result?.files.single.path;
    if (path == null || !mounted) return;
    final file = XFile(path);
    if (!await AdMediaDraft.isGlb(file)) {
      _notice('Elige un archivo GLB 2.0 válido de hasta 5 MB.',
          'Choose a valid GLB 2.0 file up to 5 MB.');
      return;
    }
    if (!mounted) return;
    draft.model = file;
    draft.savedModel = null;
  }

  Future<void> _previewFrames() async {
    final providers = <ImageProvider>[
      for (final url in draft.savedFrames) CachedNetworkImageProvider(url),
      for (final file in draft.frames) FileImage(File(file.path)),
    ];
    if (mounted) previewAdSpin(context, providers);
  }

  Future<void> _reorderFrames() async {
    final count = draft.frames.length + draft.savedFrames.length;
    final order = List<int>.generate(count, (index) => index);
    final accepted = await showModalBottomSheet<bool>(
      context: context,
      builder: (sheetContext) => SafeArea(
        child: StatefulBuilder(
          builder: (context, updateSheet) => Column(
            children: [
              Expanded(
                child: ReorderableListView.builder(
                  itemCount: count,
                  onReorder: (from, to) => updateSheet(() {
                    if (to > from) to--;
                    order.insert(to, order.removeAt(from));
                  }),
                  itemBuilder: (context, index) {
                    final frame = order[index];
                    final ImageProvider image;
                    if (draft.frames.isEmpty) {
                      image =
                          CachedNetworkImageProvider(draft.savedFrames[frame]);
                    } else {
                      image = FileImage(File(draft.frames[frame].path));
                    }
                    return ListTile(
                      key: ValueKey(frame),
                      leading: Image(
                          image: image,
                          width: 48,
                          height: 48,
                          fit: BoxFit.cover),
                      title: Text(context.tr(
                          'Foto ${index + 1}', 'Photo ${index + 1}')),
                    );
                  },
                ),
              ),
              TextButton(
                onPressed: () => Navigator.pop(sheetContext, true),
                child: Text(context.tr('Aplicar orden', 'Apply order')),
              ),
            ],
          ),
        ),
      ),
    );
    if (accepted != true || !mounted) return;
    if (draft.frames.isEmpty) {
      draft.savedFrames =
          order.map((index) => draft.savedFrames[index]).toList();
    } else {
      draft.frames = order.map((index) => draft.frames[index]).toList();
    }
  }

  Future<void> _previewModel() async {
    final bytes = await draft.model?.readAsBytes();
    if (!mounted) return;
    final url = Uri.tryParse(draft.savedModel ?? '');
    previewAdModel(context, url: url, bytes: bytes);
  }

  Future<void> _tour() async {
    final result = await Navigator.push<List<TourPoint>>(context,
        MaterialPageRoute(builder: (_) => TourEditor(initial: draft.tour)));
    if (mounted && result != null) draft.tour = result;
  }

  Future<void> _choose({bool quick = false}) async {
    final action = await showModalBottomSheet<Future<void> Function()>(
        context: context,
        showDragHandle: true,
        isScrollControlled: true,
        builder: (sheet) {
          Widget option(
                  IconData icon, String title, Future<void> Function() select,
                  [String? subtitle]) =>
              ListTile(
                  leading: Icon(icon),
                  title: Text(title),
                  subtitle: subtitle == null ? null : Text(subtitle),
                  onTap: () => Navigator.pop(sheet, select));
          return SafeArea(
              child: SingleChildScrollView(
                  child: Column(
            mainAxisSize: MainAxisSize.min,
            children: quick
                ? [
                    option(
                        Icons.photo_camera_outlined,
                        context.tr('Cámara 360°', '360° camera'),
                        _captureFrames,
                        context.tr(
                            'Rodea un producto para mostrar todos sus lados.',
                            'Walk around an item to show all sides.')),
                    option(
                        Icons.photo_library_outlined,
                        context.tr('Galería 360°', '360° gallery'),
                        _pickFrames,
                        context.tr('Ordena fotos para crear un giro.',
                            'Arrange photos to create a spin.')),
                  ]
                : [
                    option(
                        Icons.explore_outlined,
                        context.tr('Recorrido 360°', '360° tour'),
                        _tour,
                        context.tr(
                            'Explora un lugar por dentro; añade uno o varios puntos.',
                            'Explore an interior; add one or more points.')),
                    option(
                        Icons.threesixty,
                        context.tr('Giro de producto', 'Product spin'),
                        () => _choose(quick: true),
                        context.tr('Muestra un objeto desde el exterior.',
                            'Show an object from the outside.')),
                    if (draft.tour.isNotEmpty)
                      option(Icons.delete_outline,
                          context.tr('Quitar recorrido', 'Remove tour'),
                          () async {
                        draft.tour = [];
                      }),
                    if (draft.frames.isNotEmpty ||
                        draft.savedFrames.isNotEmpty) ...[
                      option(
                          Icons.reorder,
                          context.tr('Ordenar fotos', 'Reorder photos'),
                          _reorderFrames),
                      option(Icons.delete_outline,
                          context.tr('Quitar giro', 'Remove spin'), () async {
                        draft.frames = [];
                        draft.savedFrames = [];
                      }),
                    ],
                    ExpansionTile(
                        title: Text(context.tr('Archivo 3D', '3D file')),
                        children: [
                          option(
                              Icons.view_in_ar,
                              context.tr('Elegir GLB', 'Choose GLB'),
                              _pickModel),
                          if (draft.model != null ||
                              draft.savedModel != null) ...[
                            option(
                                Icons.visibility,
                                context.tr('Ver 3D', 'Preview 3D'),
                                _previewModel),
                            option(
                                Icons.delete_outline,
                                context.tr(
                                    'Quitar modelo 3D', 'Remove 3D model'),
                                () async {
                              draft.model = null;
                              draft.savedModel = null;
                            }),
                          ],
                        ]),
                  ],
          )));
        });
    if (action != null && mounted && widget.enabled) await action();
  }

  @override
  Widget build(BuildContext context) {
    final platform = Theme.of(context).platform;
    if (!widget.enabled ||
        kIsWeb ||
        (platform != TargetPlatform.android &&
            platform != TargetPlatform.iOS)) {
      return const SizedBox.shrink();
    }
    final spin = draft.frames.length + draft.savedFrames.length >= 2;
    final tour = draft.tour.isNotEmpty;
    final hasMedia =
        spin || tour || draft.model != null || draft.savedModel != null;
    return Padding(
        padding: const EdgeInsets.only(top: 16),
        child: Wrap(alignment: WrapAlignment.center, spacing: 8, children: [
          OutlinedButton.icon(
              onPressed: draft.picking ? null : () => _run(_choose),
              icon: Icon(hasMedia ? Icons.edit_outlined : Icons.add),
              label: Text(hasMedia
                  ? context.tr(
                      'Editar vista interactiva', 'Edit interactive view')
                  : context.tr(
                      'Agregar vista interactiva', 'Add interactive view'))),
          if (spin)
            TextButton(
                onPressed: draft.picking ? null : () => _run(_previewFrames),
                child: Text(context.tr('Ver 360°', 'Preview 360°'))),
          if (tour)
            TextButton(
                onPressed: draft.picking ? null : () => _run(_tour),
                child: Text(context.tr('Puntos: ${draft.tour.length}',
                    'Points: ${draft.tour.length}'))),
        ]));
  }
}
