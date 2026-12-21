import 'package:flutter/foundation.dart';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';

import 'spin_recording.dart';
import 'sphere_camera_page.dart';
import 'tour_viewer.dart';

class TourEditor extends StatefulWidget {
  const TourEditor({super.key, required this.initial});
  final List<TourPoint> initial;
  @override
  State<TourEditor> createState() => _TourEditorState();
}

class _TourEditorState extends State<TourEditor> {
  late final points = [...widget.initial];
  final captures = <XFile>[];
  bool busy = false;
  bool accepted = false;

  @override
  void dispose() {
    for (final file in captures) {
      if (!accepted || !points.any((p) => p.file == file)) {
        discardSpinFile(file);
      }
    }
    super.dispose();
  }

  Future<void> _add(bool camera) async {
    if (busy) return;
    setState(() => busy = true);
    try {
      XFile? file;
      if (camera) {
        final result = await Navigator.push<List<XFile>>(context,
            MaterialPageRoute(builder: (_) => const SphereCameraPage()));
        file = result?.single;
        if (file != null) {
          if (!mounted) {
            await discardSpinFile(file);
            return;
          }
          captures.add(file);
        }
      } else {
        file = await ImagePicker().pickImage(
            source: ImageSource.gallery,
            maxWidth: 4096,
            maxHeight: 2048,
            imageQuality: 90);
        if (file == null) return;
        if (!RegExp(r'\.(jpe?g|webp|png)$', caseSensitive: false)
                .hasMatch(file.name) ||
            await file.length() > 5 * 1024 * 1024) {
          throw const FormatException();
        }
        final buffer = await ui.ImmutableBuffer.fromFilePath(file.path);
        try {
          final descriptor = await ui.ImageDescriptor.encoded(buffer);
          try {
            if (descriptor.width < descriptor.height * 1.95 ||
                descriptor.width > descriptor.height * 8) {
              throw const FormatException();
            }
          } finally {
            descriptor.dispose();
          }
        } finally {
          buffer.dispose();
        }
      }
      if (!mounted || file == null) return;
      final n = points.length + 1;
      final label = context.tr('Punto $n', 'Point $n');
      setState(() => points.add(TourPoint.local(label, file!)));
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(context.tr(
                'Usa una imagen panorámica JPG, PNG o WebP de hasta 5 MB.',
                'Use a panoramic JPG, PNG or WebP image up to 5 MB.'))));
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _review() async {
    final result = await Navigator.push<bool>(
        context,
        MaterialPageRoute(
            builder: (context) => Scaffold(
                  appBar: AppBar(
                      title: Text(context.tr('Vista previa', 'Preview'))),
                  body: SafeArea(
                      child: Column(children: [
                    Expanded(child: TourViewer(points: points)),
                    Padding(
                        padding: const EdgeInsets.all(10),
                        child: Wrap(spacing: 10, children: [
                          TextButton(
                              onPressed: () => Navigator.pop(context, false),
                              child: Text(context.tr('Editar', 'Edit'))),
                          FilledButton.icon(
                              onPressed: () => Navigator.pop(context, true),
                              icon: const Icon(Icons.check),
                              label:
                                  Text(context.tr('Usar vista', 'Use view'))),
                        ])),
                  ])),
                )));
    if (!mounted || result != true || accepted) return;
    accepted = true;
    Navigator.pop(context, points);
  }

  @override
  Widget build(BuildContext context) {
    final canAdd = points.length < TourPoint.maxPoints;
    final ready = points.isNotEmpty;
    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Recorrido 360°', '360° tour'))),
      body: SafeArea(
          child: Column(children: [
        Expanded(
            child: ReorderableListView.builder(
          padding: const EdgeInsets.all(16),
          header:
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(context.tr(
                'Captura un punto para ver todo el lugar. Añade más puntos para recorrer otras habitaciones (hasta 12).',
                'Capture one point to view the whole place. Add more points to visit other rooms (up to 12).')),
            const SizedBox(height: 16),
            if (canAdd)
              Wrap(spacing: 8, children: [
                if (defaultTargetPlatform == TargetPlatform.android)
                  FilledButton.icon(
                      onPressed: busy ? null : () => _add(true),
                      icon: const Icon(Icons.public),
                      label: Text(context.tr(
                          'Capturar punto 360°', 'Capture 360° point'))),
                OutlinedButton.icon(
                    onPressed: busy ? null : () => _add(false),
                    icon: const Icon(Icons.panorama_outlined),
                    label: Text(
                        context.tr('Importar panorama', 'Import panorama'))),
              ]),
            const SizedBox(height: 16),
          ]),
          onReorder: (from, to) => setState(() {
            if (to > from) to--;
            points.insert(to, points.removeAt(from));
          }),
          itemCount: points.length,
          itemBuilder: (context, i) {
            final point = points[i];
            return ListTile(
              key: ObjectKey(point.file ?? point.url!),
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.drag_indicator),
              title: TextFormField(
                initialValue: point.label,
                maxLength: 32,
                decoration: InputDecoration(
                    labelText: context.tr('Nombre del punto', 'Point name'),
                    counterText: ''),
                onChanged: (value) {
                  final name = value.trim();
                  points[i] = point.rename(name.isEmpty
                      ? context.tr('Punto ${i + 1}', 'Point ${i + 1}')
                      : name);
                },
              ),
              trailing: IconButton(
                  icon: const Icon(Icons.delete_outline),
                  tooltip: context.tr('Quitar punto', 'Remove point'),
                  onPressed:
                      busy ? null : () => setState(() => points.removeAt(i))),
            );
          },
        )),
        Padding(
            padding: const EdgeInsets.all(16),
            child: FilledButton.icon(
              onPressed: ready && !busy ? _review : null,
              icon: const Icon(Icons.visibility_outlined),
              label: Text(context.tr('Vista previa', 'Preview')),
            )),
      ])),
    );
  }
}
