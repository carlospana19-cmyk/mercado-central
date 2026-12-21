import 'dart:typed_data';
import 'package:flutter/foundation.dart' show debugPrint;
import 'package:image_picker/image_picker.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class TourPoint {
  const TourPoint.local(this.label, XFile image)
      : file = image,
        url = null;
  const TourPoint.remote(this.label, String source)
      : url = source,
        file = null;
  final String label;
  final XFile? file;
  final String? url;
  static const maxPoints = 12;

  TourPoint rename(String name) => file != null
      ? TourPoint.local(name, file!)
      : TourPoint.remote(name, url!);

  static List<TourPoint> parse(Object? raw) {
    final points = <TourPoint>[];
    if (raw is! List) return points;
    for (final item in raw.take(maxPoints)) {
      if (item is! Map) continue;
      final name = item['nombre'];
      final url = item['url'];
      if (name is! String ||
          name.trim().isEmpty ||
          name.length > 96 ||
          url is! String) {
        continue;
      }
      final uri = Uri.tryParse(url);
      if (uri == null ||
          uri.scheme != 'https' ||
          uri.host.isEmpty ||
          uri.authority.contains('@')) {
        continue;
      }
      points.add(TourPoint.remote(name.trim(), url));
    }
    return points;
  }
}

class AdMediaDraft {
  // The attr- prefix also hides this structured value in older web detail lists.
  static const tourKey = 'attr-recorrido_360';
  static const mediaKeys = {tourKey, 'fotos_360', 'modelo_3d'};
  List<TourPoint> tour;
  AdMediaDraft([Map<String, dynamic> saved = const {}])
      : tour = TourPoint.parse(saved[tourKey]),
        savedFrames = (saved['fotos_360'] is List)
            ? (saved['fotos_360'] as List).whereType<String>().toList()
            : [],
        savedModel = saved['modelo_3d'] is String ? saved['modelo_3d'] : null;

  List<String> savedFrames;
  String? savedModel;
  List<XFile> frames = [];
  XFile? model;
  bool picking = false;

  static const maxFrames = 24;
  static const maxModelBytes = 5 * 1024 * 1024;

  static Future<bool> isGlb(XFile file) async {
    final length = await file.length();
    if (length < 20 || length > maxModelBytes) return false;
    final bytes = <int>[];
    await for (final chunk in file.openRead(0, 12)) {
      bytes.addAll(chunk);
    }
    if (bytes.length != 12) return false;
    final header = ByteData.sublistView(Uint8List.fromList(bytes));
    return header.getUint32(0, Endian.little) == 0x46546c67 &&
        header.getUint32(4, Endian.little) == 2 &&
        header.getUint32(8, Endian.little) == length;
  }
}

class AdMediaUpload {
  AdMediaUpload(SupabaseClient client, this.userId)
      : _bucket = client.storage.from('imagenes_anuncios');

  final StorageFileApi _bucket;
  final String userId;
  final _uploaded = <String>[];
  final _stamp = DateTime.now().microsecondsSinceEpoch;

  Future<String> _upload(XFile file, String name, String mimeType) async {
    final path = '$userId/immersive-$_stamp-$name';
    await _bucket.uploadBinary(
      path,
      await file.readAsBytes(),
      fileOptions: FileOptions(contentType: mimeType),
    );
    _uploaded.add(path);
    return _bucket.getPublicUrl(path);
  }

  Future<void> apply(
      AdMediaDraft draft, Map<String, dynamic> attributes) async {
    final frames = [...draft.savedFrames];
    for (var index = 0; index < draft.frames.length; index++) {
      final file = draft.frames[index];
      final extension = file.name.split('.').last.toLowerCase();
      final mimeType = switch (extension) {
        'jpg' || 'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
        _ => throw const FormatException('360°: JPG, PNG, WebP'),
      };
      frames.add(await _upload(file, '$index.$extension', mimeType));
    }

    final tour = <Map<String, String>>[];
    for (final point in draft.tour) {
      var url = point.url;
      if (url == null) {
        final file = point.file!;
        final extension = file.name.split('.').last.toLowerCase();
        final mime = switch (extension) {
          'jpg' || 'jpeg' => 'image/jpeg',
          'png' => 'image/png',
          'webp' => 'image/webp',
          _ => throw const FormatException('Panorama: JPG, PNG, WebP'),
        };
        url = await _upload(file, 'pano-${tour.length}.$extension', mime);
      }
      tour.add({'nombre': point.label, 'url': url});
    }
    final selectedModel = draft.model;
    final model = selectedModel == null
        ? draft.savedModel
        : await _upload(selectedModel, 'model.glb', 'model/gltf-binary');
    attributes.remove(AdMediaDraft.tourKey);
    if (tour.isNotEmpty) attributes[AdMediaDraft.tourKey] = tour;
    attributes.remove('fotos_360');
    attributes.remove('modelo_3d');
    if (frames.length >= 2) attributes['fotos_360'] = frames;
    if (model != null) attributes['modelo_3d'] = model;
  }

  Future<void> rollback() async {
    if (_uploaded.isEmpty) return;
    try {
      await _bucket.remove(_uploaded);
    } catch (error) {
      debugPrint('Error removing uncommitted immersive media: $error');
    }
  }
}
