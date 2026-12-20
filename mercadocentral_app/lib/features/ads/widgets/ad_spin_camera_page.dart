import 'dart:async';
import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:mercadocentral_app/core/services/ad_media_upload.dart';

class AdSpinCameraPage extends StatefulWidget {
  const AdSpinCameraPage({super.key});

  @override
  State<AdSpinCameraPage> createState() => _AdSpinCameraPageState();
}

class _AdSpinCameraPageState extends State<AdSpinCameraPage>
    with WidgetsBindingObserver {
  static const _minFrames = 2;
  static const _maxPhotoBytes = 5 * 1024 * 1024;
  final _frames = <XFile>[];
  CameraController? _camera;
  Future<void> _cameraWork = Future<void>.value();
  bool _foreground = true;
  bool _taking = false;
  bool _accepted = false;
  String? _cameraError;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _startCamera();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && !_foreground) {
      _foreground = true;
      _startCamera();
    } else if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden ||
        state == AppLifecycleState.detached ||
        (state == AppLifecycleState.inactive && _camera != null)) {
      _foreground = false;
      final camera = _camera;
      if (camera != null) {
        setState(() => _camera = null);
        _cameraWork = _cameraWork.then((_) => _release(camera));
      }
    }
  }

  void _startCamera() {
    if (_cameraError != null) setState(() => _cameraError = null);
    _cameraWork = _cameraWork.then((_) async {
      if (!mounted || !_foreground || _camera != null) return;

      CameraController? controller;
      try {
        final cameras = await availableCameras();
        if (!mounted || !_foreground) return;
        if (cameras.isEmpty) throw CameraException('NoCamera', null);
        final camera = cameras.firstWhere(
          (camera) => camera.lensDirection == CameraLensDirection.back,
          orElse: () => cameras.first,
        );
        controller = CameraController(
          camera,
          ResolutionPreset.high,
          enableAudio: false,
        );
        await controller.initialize();
        if (!mounted || !_foreground) {
          await _release(controller);
          return;
        }
        setState(() => _camera = controller);
      } catch (error) {
        if (controller != null) await _release(controller);
        if (mounted && _foreground) {
          setState(() => _cameraError =
              error is CameraException ? error.code : 'CameraError');
        }
      }
    });
  }

  Future<void> _release(CameraController camera) async {
    try {
      await camera.dispose();
    } catch (error) {
      debugPrint('Could not close 360 camera: $error');
    }
  }

  Future<void> _deletePhoto(XFile file) async {
    try {
      await File(file.path).delete();
    } on FileSystemException catch (error) {
      debugPrint('Could not delete unused camera photo: $error');
    }
  }

  Future<void> _capture() async {
    final camera = _camera;
    if (camera == null || _taking || _frames.length >= AdMediaDraft.maxFrames) {
      return;
    }

    setState(() => _taking = true);
    XFile? photo;
    try {
      photo = await camera.takePicture();
      final length = await photo.length();
      if (!mounted || camera != _camera) return;
      if (length > _maxPhotoBytes) {
        _showMessage(
          'La foto supera 5 MB. Intenta tomarla de nuevo.',
          'The photo exceeds 5 MB. Try taking it again.',
        );
        return;
      }
      final captured = photo;
      setState(() => _frames.add(captured));
      photo = null;
    } catch (_) {
      if (mounted && camera == _camera) {
        _showMessage('No se pudo tomar la foto.', 'Could not take the photo.');
      }
    } finally {
      if (photo != null) unawaited(_deletePhoto(photo));
      if (mounted) setState(() => _taking = false);
    }
  }

  void _showMessage(String es, String en) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(context.tr(es, en))),
    );
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    final camera = _camera;
    _camera = null;
    if (camera != null) unawaited(_cameraWork.then((_) => _release(camera)));
    if (!_accepted) {
      for (final frame in _frames) {
        unawaited(_deletePhoto(frame));
      }
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final camera = _camera;
    final canTake = camera != null &&
        !_taking &&
        _frames.length < AdMediaDraft.maxFrames;

    return Scaffold(
      appBar: AppBar(title: Text(context.tr('Cámara 360°', '360° camera'))),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Text(
                context.tr(
                  'Mantén el producto centrado. Muévete un poco tras cada foto y completa la vuelta.',
                  'Keep the item centered. Move a little after each shot and complete the turn.',
                ),
                textAlign: TextAlign.center,
              ),
            ),
            Expanded(
              child: ColoredBox(
                color: Colors.black,
                child: Center(
                  child: camera != null ? CameraPreview(camera) : _placeholder(),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Text(context.tr(
                '${_frames.length} de ${AdMediaDraft.maxFrames} fotos',
                '${_frames.length} of ${AdMediaDraft.maxFrames} photos',
              )),
            ),
            if (_frames.isNotEmpty)
              SizedBox(
                height: 48,
                child: ListView.separated(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  scrollDirection: Axis.horizontal,
                  itemCount: _frames.length,
                  itemBuilder: (_, index) => Image.file(
                    File(_frames[index].path),
                    width: 48,
                    height: 48,
                    cacheWidth: 128,
                    fit: BoxFit.cover,
                    excludeFromSemantics: true,
                  ),
                  separatorBuilder: (_, index) => const SizedBox(width: 6),
                ),
              ),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                runSpacing: 8,
                children: [
                  IconButton(
                    onPressed: _taking || _frames.isEmpty
                        ? null
                        : () {
                            final last = _frames.last;
                            setState(() => _frames.removeLast());
                            unawaited(_deletePhoto(last));
                          },
                    tooltip: context.tr('Quitar última foto', 'Remove last photo'),
                    icon: const Icon(Icons.undo),
                  ),
                  FilledButton.icon(
                    onPressed: canTake ? _capture : null,
                    icon: const Icon(Icons.camera_alt_outlined),
                    label: Text(context.tr('Tomar foto', 'Take photo')),
                  ),
                  OutlinedButton(
                    onPressed: _taking || _frames.length < _minFrames
                        ? null
                        : () {
                            _accepted = true;
                            Navigator.pop(context, List<XFile>.of(_frames));
                          },
                    child: Text(context.tr('Usar fotos', 'Use photos')),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _placeholder() {
    final error = _cameraError;
    if (error == null) return const CircularProgressIndicator();
    final message = switch (error) {
      'CameraAccessDenied' || 'CameraAccessDeniedWithoutPrompt' ||
      'CameraAccessRestricted' => context.tr(
        'Permite el acceso a la cámara en los ajustes del teléfono.',
        'Allow camera access in your phone settings.',
      ),
      'NoCamera' => context.tr(
        'Este dispositivo no tiene una cámara disponible.',
        'This device has no available camera.',
      ),
      _ => context.tr('No se pudo abrir la cámara.', 'Could not open the camera.'),
    };

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(message, style: const TextStyle(color: Colors.white),
              textAlign: TextAlign.center),
          TextButton(
            onPressed: _startCamera,
            child: Text(context.tr('Reintentar', 'Try again')),
          ),
        ],
      ),
    );
  }
}
