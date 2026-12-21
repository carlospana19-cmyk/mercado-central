import 'dart:async';
import 'dart:convert';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';
import 'package:webview_flutter/webview_flutter.dart';

import 'tour_viewer.dart';

Uri? _mediaUrl(Object? value) {
  if (value is! String) return null;
  final uri = Uri.tryParse(value.trim());
  if (uri == null ||
      uri.scheme != 'https' ||
      uri.host.isEmpty ||
      uri.authority.contains('@')) {
    return null;
  }
  return uri;
}

Future<void> _openViewer(BuildContext context, String title, Widget viewer) =>
    Navigator.of(context).push<void>(MaterialPageRoute(
      builder: (context) => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: SafeArea(child: viewer),
      ),
    ));

void previewAdSpin(BuildContext context, List<ImageProvider> frames) {
  _openViewer(context, '360°', SpinViewer(frames: frames));
}

void previewAdModel(BuildContext context, {Uri? url, Uint8List? bytes}) {
  _openViewer(
      context,
      '3D',
      _ModelViewer(
        url: url,
        bytes: bytes,
        label: context.tr('Modelo 3D interactivo', 'Interactive 3D model'),
      ));
}

class AdImmersiveMedia extends StatelessWidget {
  const AdImmersiveMedia({super.key, required this.attributes});

  final Map<String, dynamic> attributes;

  @override
  Widget build(BuildContext context) {
    final tour = TourPoint.parse(attributes[AdMediaDraft.tourKey]);
    final title = context.tr('Recorrido 360°', '360° tour');
    final photos = attributes['fotos_360'];
    final frames = photos is List
        ? photos.map(_mediaUrl).whereType<Uri>().toList()
        : <Uri>[];
    final model = _mediaUrl(attributes['modelo_3d']);
    final hasSpin = frames.length >= 2;
    final hasModel = model != null && model.path.toLowerCase().endsWith('.glb');

    if (!hasSpin && !hasModel && tour.isEmpty) return const SizedBox.shrink();

    final target = Theme.of(context).platform;
    if (kIsWeb ||
        (target != TargetPlatform.android && target != TargetPlatform.iOS)) {
      return const SizedBox.shrink();
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 0),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          if (tour.isNotEmpty)
            OutlinedButton.icon(
              onPressed: () =>
                  _openViewer(context, title, TourViewer(points: tour)),
              icon: const Icon(Icons.explore_outlined),
              label: Text(title),
            ),
          if (hasSpin)
            OutlinedButton.icon(
              onPressed: () => previewAdSpin(context, [
                for (final frame in frames)
                  CachedNetworkImageProvider(frame.toString()),
              ]),
              icon: const Icon(Icons.threesixty),
              label: const Text('360°'),
            ),
          if (hasModel)
            OutlinedButton.icon(
              onPressed: () => previewAdModel(context, url: model),
              icon: const Icon(Icons.view_in_ar_outlined),
              label: const Text('3D'),
            ),
        ],
      ),
    );
  }
}

class SpinViewer extends StatefulWidget {
  const SpinViewer({super.key, required this.frames, this.autoPlay = false});

  final bool autoPlay;

  final List<ImageProvider> frames;

  @override
  State<SpinViewer> createState() => _SpinViewerState();
}

class _SpinViewerState extends State<SpinViewer> {
  static const _pixelsPerFrame = 14.0;
  Timer? _playback;

  @override
  void initState() {
    super.initState();
    if (widget.autoPlay) _play();
  }

  void _play() {
    _playback = Timer.periodic(const Duration(milliseconds: 170), (_) {
      _move(1);
      if (_frame == 0) _pause();
    });
  }

  void _pause() {
    _playback?.cancel();
    _playback = null;
  }

  @override
  void dispose() {
    _pause();
    super.dispose();
  }

  double _drag = 0;
  int _frame = 0;

  int get _count => widget.frames.length;

  void _move(int steps) => setState(() => _frame = (_frame + steps) % _count);

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Expanded(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onHorizontalDragStart: (_) {
              setState(_pause);
              _drag = 0;
            },
            onHorizontalDragUpdate: (event) {
              _drag += event.delta.dx;
              final steps = (_drag / _pixelsPerFrame).truncate();
              if (steps == 0) return;
              _drag -= steps * _pixelsPerFrame;
              _move(steps);
            },
            child: Center(
              child: Image(
                image: widget.frames[_frame],
                gaplessPlayback: true,
                fit: BoxFit.contain,
                excludeFromSemantics: true,
                errorBuilder: (_, error, stackTrace) => Text(
                  context.tr('No se pudo cargar esta imagen',
                      'Could not load this image'),
                ),
              ),
            ),
          ),
        ),
        Text(context.tr('Desliza para girar', 'Drag to rotate')),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            IconButton(
              tooltip: context.tr('Vista anterior', 'Previous view'),
              onPressed: () {
                _pause();
                _move(-1);
              },
              icon: const Icon(Icons.chevron_left),
            ),
            Text('${_frame + 1} / $_count'),
            IconButton(
              tooltip: _playback == null
                  ? context.tr('Reproducir giro', 'Play spin')
                  : context.tr('Pausar giro', 'Pause spin'),
              onPressed: () => setState(_playback == null ? _play : _pause),
              icon: Icon(_playback == null ? Icons.play_arrow : Icons.pause),
            ),
            IconButton(
              tooltip: context.tr('Vista siguiente', 'Next view'),
              onPressed: () {
                _pause();
                _move(1);
              },
              icon: const Icon(Icons.chevron_right),
            ),
          ],
        ),
      ],
    );
  }
}

class _ModelViewer extends StatefulWidget {
  const _ModelViewer({this.url, this.bytes, required this.label});

  final Uri? url;
  final Uint8List? bytes;
  final String label;

  @override
  State<_ModelViewer> createState() => _ModelViewerState();
}

class _ModelViewerState extends State<_ModelViewer> {
  late final WebViewController _controller;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController();
    _load();
  }

  void _fail() {
    if (mounted) setState(() => _failed = true);
  }

  Future<void> _load() async {
    const script =
        'https://cdn.jsdelivr.net/npm/@google/model-viewer@4.0.0/dist/model-viewer.min.js';
    const escape = HtmlEscape(HtmlEscapeMode.attribute);
    final url = escape.convert(widget.url?.toString() ?? '');
    final label = escape.convert(widget.label);

    try {
      await _controller.setJavaScriptMode(JavaScriptMode.unrestricted);
      await _controller.setNavigationDelegate(NavigationDelegate(
        onNavigationRequest: (request) => request.url == 'about:blank' ||
                request.url.startsWith('data:text/html;')
            ? NavigationDecision.navigate
            : NavigationDecision.prevent,
        onPageFinished: (_) async {
          final bytes = widget.bytes;
          if (bytes == null) return;
          try {
            final encoded = base64Encode(bytes);
            const chunkSize = 65536;
            for (var start = 0;
                start < encoded.length && mounted;
                start += chunkSize) {
              final end = start + chunkSize < encoded.length
                  ? start + chunkSize
                  : encoded.length;
              await _controller.runJavaScript(
                'window.modelChunks.push(${jsonEncode(encoded.substring(start, end))})',
              );
            }
            if (mounted)
              await _controller.runJavaScript('window.showLocalModel()');
          } catch (_) {
            _fail();
          }
        },
        onWebResourceError: (error) {
          if (error.isForMainFrame == true) _fail();
        },
      ));
      await _controller.addJavaScriptChannel('ModelStatus',
          onMessageReceived: (_) => _fail());
      await _controller.loadHtmlString('''
<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body,model-viewer{width:100%;height:100%;margin:0}</style>
<model-viewer ${url.isEmpty ? '' : 'src="$url"'} alt="$label" camera-controls touch-action="none"></model-viewer>
<script>
const model = document.querySelector('model-viewer');
window.modelChunks = [];
window.showLocalModel = () => {
  const binary = atob(window.modelChunks.join(''));
  window.modelChunks = [];
  const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
  const source = URL.createObjectURL(new Blob([bytes], {type:'model/gltf-binary'}));
  model.addEventListener('load', () => URL.revokeObjectURL(source), {once:true});
  model.src = source;
};
const timer = setTimeout(() => ModelStatus.postMessage('timeout'), 30000);
model.addEventListener('load', () => clearTimeout(timer), {once:true});
model.addEventListener('error', () => {
  clearTimeout(timer);
  ModelStatus.postMessage('model');
}, {once:true});
import('$script').catch(() => {
  clearTimeout(timer);
  ModelStatus.postMessage('script');
});
</script>
''');
    } catch (_) {
      _fail();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_failed) {
      return Center(
          child: Text(context.tr(
        'No se pudo cargar el modelo 3D',
        'Could not load the 3D model',
      )));
    }
    return WebViewWidget(controller: _controller);
  }
}
