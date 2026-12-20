import 'dart:convert';
import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:webview_flutter/webview_flutter.dart';

Uri? _mediaUrl(Object? value) {
  if (value is! String) return null;
  final uri = Uri.tryParse(value.trim());
  if (uri == null || uri.scheme != 'https' ||
      uri.host.isEmpty || uri.authority.contains('@')) {
    return null;
  }
  return uri;
}

class AdImmersiveMedia extends StatelessWidget {
  const AdImmersiveMedia({super.key, required this.attributes});

  final Map<String, dynamic> attributes;

  @override
  Widget build(BuildContext context) {
    final photos = attributes['fotos_360'];
    final frames = photos is List
        ? photos.map(_mediaUrl).whereType<Uri>().toList()
        : <Uri>[];
    final model = _mediaUrl(attributes['modelo_3d']);
    final hasSpin = frames.length >= 2;
    final hasModel = model != null && model.path.toLowerCase().endsWith('.glb');

    if (!hasSpin && !hasModel && !kDebugMode) return const SizedBox.shrink();

    final target = Theme.of(context).platform;
    if (kIsWeb || (target != TargetPlatform.android && target != TargetPlatform.iOS)) {
      return const SizedBox.shrink();
    }

    void open(String title, Widget viewer) {
      Navigator.of(context).push<void>(MaterialPageRoute(
        builder: (context) => Scaffold(
          appBar: AppBar(title: Text(title)),
          body: SafeArea(child: viewer),
        ),
      ));
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 0),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          if (hasSpin || kDebugMode)
            OutlinedButton.icon(
              onPressed: () => open(
                hasSpin ? '360°' : context.tr('Demo 360°', '360° demo'),
                _SpinViewer(frames: hasSpin ? frames : const []),
              ),
              icon: const Icon(Icons.threesixty),
              label: Text(hasSpin ? '360°' : context.tr('Demo 360°', '360° demo')),
            ),
          if (hasModel || kDebugMode)
            OutlinedButton.icon(
              onPressed: () => open(
                hasModel ? '3D' : context.tr('Demo 3D', '3D demo'),
                _ModelViewer(
                  url: hasModel
                      ? model
                      : Uri.parse('https://modelviewer.dev/shared-assets/models/Astronaut.glb'),
                  label: context.tr('Modelo 3D interactivo', 'Interactive 3D model'),
                ),
              ),
              icon: const Icon(Icons.view_in_ar_outlined),
              label: Text(hasModel ? '3D' : context.tr('Demo 3D', '3D demo')),
            ),
        ],
      ),
    );
  }
}

class _SpinViewer extends StatefulWidget {
  const _SpinViewer({required this.frames});

  final List<Uri> frames;

  @override
  State<_SpinViewer> createState() => _SpinViewerState();
}

class _SpinViewerState extends State<_SpinViewer> {
  static const _pixelsPerFrame = 14.0;
  double _drag = 0;
  int _frame = 0;

  int get _count => widget.frames.isEmpty ? 36 : widget.frames.length;

  void _move(int steps) => setState(() => _frame = (_frame + steps) % _count);

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Column(
      children: [
        Expanded(
          child: GestureDetector(
            behavior: HitTestBehavior.opaque,
            onHorizontalDragStart: (_) => _drag = 0,
            onHorizontalDragUpdate: (event) {
              _drag += event.delta.dx;
              final steps = (_drag / _pixelsPerFrame).truncate();
              if (steps == 0) return;
              _drag -= steps * _pixelsPerFrame;
              _move(steps);
            },
            child: Center(
              child: widget.frames.isEmpty
                  ? CustomPaint(
                      size: const Size.square(220),
                      painter: _DemoBox(_frame * 2 * math.pi / _count, colors.primary),
                    )
                  : Image(
                      image: CachedNetworkImageProvider(widget.frames[_frame].toString()),
                      gaplessPlayback: true,
                      fit: BoxFit.contain,
                      excludeFromSemantics: true,
                      errorBuilder: (_, error, stackTrace) => Text(
                        context.tr('No se pudo cargar esta imagen', 'Could not load this image'),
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
              onPressed: () => _move(-1),
              icon: const Icon(Icons.chevron_left),
            ),
            Text('${_frame + 1} / $_count'),
            IconButton(
              tooltip: context.tr('Vista siguiente', 'Next view'),
              onPressed: () => _move(1),
              icon: const Icon(Icons.chevron_right),
            ),
          ],
        ),
      ],
    );
  }
}

class _DemoBox extends CustomPainter {
  const _DemoBox(this.angle, this.color);

  final double angle;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    const corners = [Offset(-1, -1), Offset(1, -1), Offset(1, 1), Offset(-1, 1)];
    final cos = math.cos(angle);
    final sin = math.sin(angle);
    final rotated = corners.map((p) => Offset(p.dx * cos - p.dy * sin, p.dx * sin + p.dy * cos)).toList();
    final scale = size.shortestSide / 3.6;
    Offset point(int i, double height) {
      final p = rotated[i];
      return size.center(Offset.zero) + Offset(p.dx * scale, (p.dy * .34 + height) * scale);
    }

    void face(List<Offset> points, Color fill) {
      canvas.drawPath(Path()..addPolygon(points, true), Paint()..color = fill);
    }

    for (var i = 0; i < corners.length; i++) {
      final next = (i + 1) % corners.length;
      if (rotated[i].dx < rotated[next].dx) continue;
      face([point(i, -.78), point(next, -.78), point(next, .78), point(i, .78)],
          Color.lerp(color, Colors.black, i * .14)!);
    }
    face(List.generate(corners.length, (i) => point(i, -.78)),
        Color.lerp(color, Colors.white, .35)!);
  }

  @override
  bool shouldRepaint(_DemoBox oldDelegate) => angle != oldDelegate.angle || color != oldDelegate.color;
}

class _ModelViewer extends StatefulWidget {
  const _ModelViewer({required this.url, required this.label});

  final Uri url;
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
    const script = 'https://cdn.jsdelivr.net/npm/@google/model-viewer@4.0.0/dist/model-viewer.min.js';
    const escape = HtmlEscape(HtmlEscapeMode.attribute);
    final url = escape.convert(widget.url.toString());
    final label = escape.convert(widget.label);

    try {
      await _controller.setJavaScriptMode(JavaScriptMode.unrestricted);
      await _controller.setNavigationDelegate(NavigationDelegate(
        onNavigationRequest: (request) => request.url == 'about:blank' ||
                request.url.startsWith('data:text/html;')
            ? NavigationDecision.navigate
            : NavigationDecision.prevent,
        onWebResourceError: (error) {
          if (error.isForMainFrame == true) _fail();
        },
      ));
      await _controller.addJavaScriptChannel('ModelStatus', onMessageReceived: (_) => _fail());
      await _controller.loadHtmlString('''
<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>html,body,model-viewer{width:100%;height:100%;margin:0}</style>
<model-viewer src="$url" alt="$label" camera-controls touch-action="none"></model-viewer>
<script type="module">
const model = document.querySelector('model-viewer');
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
      return Center(child: Text(context.tr(
        'No se pudo cargar el modelo 3D',
        'Could not load the 3D model',
      )));
    }
    return WebViewWidget(controller: _controller);
  }
}
