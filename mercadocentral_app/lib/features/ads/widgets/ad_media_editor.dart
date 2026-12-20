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

class AdMediaEditor extends StatefulWidget {
  const AdMediaEditor({super.key, required this.draft});

  final AdMediaDraft draft;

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
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(
          context.tr('No se pudo abrir el archivo.', 'Could not open the file.'),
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
      imageQuality: 80, maxWidth: 1600, maxHeight: 1600,
    );
    if (files.isEmpty || !mounted) return;
    if (files.length < 2 || files.length > AdMediaDraft.maxFrames) {
      _notice('Selecciona entre 2 y 24 fotos.', 'Select between 2 and 24 photos.');
      return;
    }
    for (final file in files) {
      if (!RegExp(r'\.(jpe?g|png|webp)$', caseSensitive: false).hasMatch(file.name) ||
          await file.length() > 5 * 1024 * 1024) {
        _notice('Usa JPG, PNG o WebP de hasta 5 MB por foto.',
            'Use JPG, PNG or WebP up to 5 MB per photo.');
        return;
      }
    }
    if (!mounted) return;
    _replaceFrames(files);
  }

  void _replaceFrames(List<XFile> files) {
    draft.frames = files;
    draft.savedFrames = [];
  }

  Future<void> _pickModel() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom, allowedExtensions: ['glb'],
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
                      image = CachedNetworkImageProvider(draft.savedFrames[frame]);
                    } else {
                      image = FileImage(File(draft.frames[frame].path));
                    }
                    return ListTile(
                      key: ValueKey(frame),
                      leading: Image(image: image, width: 48, height: 48, fit: BoxFit.cover),
                      title: Text(context.tr('Foto ${index + 1}', 'Photo ${index + 1}')),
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
      draft.savedFrames = order.map((index) => draft.savedFrames[index]).toList();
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

  @override
  Widget build(BuildContext context) {
    final platform = Theme.of(context).platform;
    if (kIsWeb || (platform != TargetPlatform.android && platform != TargetPlatform.iOS)) {
      return const SizedBox.shrink();
    }
    final frameCount = draft.frames.length + draft.savedFrames.length;
    final hasModel = draft.model != null || draft.savedModel != null;
    final busy = draft.picking;

    return Padding(
      padding: const EdgeInsets.only(top: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(context.tr('Vista 360° y modelo 3D', '360° view and 3D model'),
              style: Theme.of(context).textTheme.titleMedium),
          Text(context.tr(
            'Fotografía el producto desde varios ángulos en orden de giro. Para 3D, elige un archivo .glb.',
            'Photograph the item from multiple angles in rotation order. For 3D, choose a .glb file.',
          )),
          Wrap(
            spacing: 8,
            children: [
              OutlinedButton.icon(
                onPressed: busy ? null : () => _run(_captureFrames),
                icon: const Icon(Icons.photo_camera_outlined),
                label: Text(context.tr('Cámara 360°', '360° camera')),
              ),
              OutlinedButton.icon(
                onPressed: busy ? null : () => _run(_pickFrames),
                icon: const Icon(Icons.photo_library_outlined),
                label: Text(context.tr('Galería 360°', '360° gallery')),
              ),
              if (frameCount >= 2) ...[
                TextButton(
                  onPressed: busy ? null : () => _run(_reorderFrames),
                  child: Text(context.tr('Ordenar fotos', 'Reorder photos')),
                ),
                TextButton(
                  onPressed: busy ? null : () => _run(_previewFrames),
                  child: Text(context.tr('Ver 360°', 'Preview 360°')),
                ),
                IconButton(
                  tooltip: context.tr('Quitar vista 360°', 'Remove 360° view'),
                  onPressed: busy ? null : () => setState(() {
                    draft.frames = [];
                    draft.savedFrames = [];
                  }),
                  icon: const Icon(Icons.delete_outline),
                ),
              ],
            ],
          ),
          Wrap(
            spacing: 8,
            children: [
              OutlinedButton(
                onPressed: busy ? null : () => _run(_pickModel),
                child: Text(hasModel
                    ? context.tr('Cambiar modelo 3D', 'Replace 3D model')
                    : context.tr('Añadir modelo 3D', 'Add 3D model')),
              ),
              if (hasModel) ...[
                TextButton(
                  onPressed: busy ? null : () => _run(_previewModel),
                  child: Text(context.tr('Ver 3D', 'Preview 3D')),
                ),
                IconButton(
                  tooltip: context.tr('Quitar modelo 3D', 'Remove 3D model'),
                  onPressed: busy ? null : () => setState(() {
                    draft.model = null;
                    draft.savedModel = null;
                  }),
                  icon: const Icon(Icons.delete_outline),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
