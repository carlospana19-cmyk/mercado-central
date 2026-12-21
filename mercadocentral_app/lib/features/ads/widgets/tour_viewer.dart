import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';

class TourViewer extends StatefulWidget {
  const TourViewer({super.key, required this.points});
  final List<TourPoint> points;

  @override
  State<TourViewer> createState() => _TourViewerState();
}

class _TourViewerState extends State<TourViewer> {
  int index = 0;

  Widget _arrow(int step) {
    final next = index + step;
    if (next < 0 || next >= widget.points.length) {
      return const SizedBox(width: 48);
    }
    return IconButton.filled(
      tooltip: widget.points[next].label,
      onPressed: () => setState(() => index = next),
      icon: Icon(step < 0 ? Icons.arrow_back : Icons.arrow_forward),
    );
  }

  @override
  Widget build(BuildContext context) {
    final point = widget.points[index];
    final count = widget.points.length;
    return ColoredBox(
        color: const Color(0xff101923),
        child: Column(children: [
          Expanded(child: _Panorama(key: ObjectKey(point), point: point)),
          Padding(
              padding: const EdgeInsets.all(12),
              child: Row(children: [
                if (count > 1) _arrow(-1),
                Expanded(
                    child: Column(children: [
                  Text(
                      count == 1
                          ? point.label
                          : '${index + 1}/$count · ${point.label}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w600,
                          color: Colors.white)),
                  Text(
                      context.tr('Desliza para mirar alrededor',
                          'Drag to look around'),
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white70)),
                ])),
                if (count > 1) _arrow(1),
              ])),
        ]));
  }
}

class _Panorama extends StatefulWidget {
  const _Panorama({super.key, required this.point});
  final TourPoint point;
  @override
  State<_Panorama> createState() => _PanoramaState();
}

class _PanoramaState extends State<_Panorama> {
  static final program = ui.FragmentProgram.fromAsset('shaders/panorama.frag');
  ui.FragmentShader? shader;
  ImageStream? stream;
  ImageInfo? info;
  late final listener = ImageStreamListener(_loaded, onError: _failed);
  bool failed = false;
  double yaw = 0, pitch = 0, zoom = 1, startZoom = 1;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final effect = await program;
      if (!mounted) return;
      shader ??= effect.fragmentShader();
      final point = widget.point;
      final ImageProvider source;
      if (point.file == null) {
        source = CachedNetworkImageProvider(point.url!);
      } else {
        source = FileImage(File(point.file!.path));
      }
      stream?.removeListener(listener);
      stream = ResizeImage(source,
              width: 4096, height: 2048, policy: ResizeImagePolicy.fit)
          .resolve(ImageConfiguration.empty);
      stream!.addListener(listener);
    } catch (error) {
      _failed(error, null);
    }
  }

  void _loaded(ImageInfo value, bool sync) {
    if (!mounted) {
      value.dispose();
      return;
    }
    info?.dispose();
    setState(() {
      info = value;
      shader!.setImageSampler(0, value.image);
    });
  }

  void _failed(Object error, StackTrace? stack) {
    if (mounted) setState(() => failed = true);
  }

  @override
  void dispose() {
    stream?.removeListener(listener);
    shader?.dispose();
    info?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (failed) {
      return Center(
          child: TextButton.icon(
        onPressed: () {
          setState(() => failed = false);
          _load();
        },
        icon: const Icon(Icons.refresh),
        label: Text(context.tr('Reintentar carga', 'Retry loading')),
      ));
    }
    final image = info?.image;
    if (image == null) return const Center(child: CircularProgressIndicator());
    final span = math.min(math.pi, math.pi * 2 * image.height / image.width);
    return LayoutBuilder(builder: (context, box) {
      final size = box.biggest;
      final focal = math.max(size.shortestSide * .65,
              size.height / (2 * math.tan(span * .5))) *
          zoom;
      final bound = span >= math.pi - .0001
          ? math.pi / 2
          : math.max(0.0, span / 2 - math.atan(size.height / (2 * focal)));
      return GestureDetector(
        behavior: HitTestBehavior.opaque,
        onScaleStart: (_) => startZoom = zoom,
        onScaleUpdate: (event) => setState(() {
          yaw = (yaw - event.focalPointDelta.dx / focal) % (2 * math.pi);
          pitch =
              (pitch - event.focalPointDelta.dy / focal).clamp(-bound, bound);
          zoom = (startZoom * event.scale).clamp(1.0, 4.0);
        }),
        child: CustomPaint(
            size: size,
            painter: _ViewPainter(
                shader!, yaw, pitch.clamp(-bound, bound), focal, span)),
      );
    });
  }
}

class _ViewPainter extends CustomPainter {
  const _ViewPainter(this.shader, this.yaw, this.pitch, this.focal, this.span);
  final ui.FragmentShader shader;
  final double yaw, pitch, focal, span;

  @override
  void paint(Canvas canvas, Size size) {
    shader
      ..setFloat(0, size.width)
      ..setFloat(1, size.height)
      ..setFloat(2, yaw)
      ..setFloat(3, pitch)
      ..setFloat(4, focal)
      ..setFloat(5, span);
    canvas.drawRect(Offset.zero & size, Paint()..shader = shader);
  }

  @override
  bool shouldRepaint(_ViewPainter oldDelegate) => true;
}
