import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'dart:io';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../../../theme/mc_colores.dart';

class PhotoUploadStep extends StatefulWidget {
  final List<XFile> images;
  final int maxImages;
  final VoidCallback onImagesChanged;

  const PhotoUploadStep({
    super.key,
    required this.images,
    required this.maxImages,
    required this.onImagesChanged,
  });

  @override
  State<PhotoUploadStep> createState() => _PhotoUploadStepState();
}

class _PhotoUploadStepState extends State<PhotoUploadStep> {
  final ImagePicker _picker = ImagePicker();

  void _notifyLimit() {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('Tu plan permite hasta ${widget.maxImages} fotos.'),
      ),
    );
  }

  Future<void> _pickImage(ImageSource source) async {
    if (widget.images.length >= widget.maxImages) return _notifyLimit();
    try {
      final List<XFile> picked;
      if (source == ImageSource.gallery) {
        picked = await _picker.pickMultiImage(imageQuality: 80);
      } else {
        final photo = await _picker.pickImage(
          source: source,
          imageQuality: 80, // Comprimimos un poco para ahorrar datos
        );
        picked = photo == null ? [] : [photo];
      }

      if (picked.isEmpty) return;
      final room = widget.maxImages - widget.images.length;
      setState(() => widget.images.addAll(picked.take(room)));
      if (picked.length > room) _notifyLimit();
      widget.onImagesChanged();
    } catch (e) {
      debugPrint("Error al seleccionar imagen: $e");
    }
  }

  void _removeImage(int index) {
    setState(() {
      widget.images.removeAt(index);
    });
    widget.onImagesChanged();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const AppText(
          'Fotos de tu anuncio', "Listing photos",
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.bold,
            color: Colors.blueGrey,
          ),
        ),
        const SizedBox(height: 5),
        Text(
          context.tr(
            'La primera foto es la portada. ${widget.images.length}/${widget.maxImages} fotos.',
            'The first photo is the cover. ${widget.images.length}/${widget.maxImages} photos.',
          ),
          style: const TextStyle(color: Mc.grisSuave),
        ),
        const SizedBox(height: 20),

        // Botones de Cámara y Galería
        Row(
          children: [
            Expanded(
              child: ElevatedButton.icon(
                onPressed: () => _pickImage(ImageSource.camera),
                icon: const Icon(Icons.camera_alt, color: Colors.white),
                label: const AppText(
                  'CÁMARA', "CAMERA",
                  style: TextStyle(color: Colors.white),
                ),
                style: ElevatedButton.styleFrom(
                  backgroundColor: Mc.naranja,
                  padding: const EdgeInsets.symmetric(vertical: 15),
                ),
              ),
            ),
            const SizedBox(width: 15),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => _pickImage(ImageSource.gallery),
                icon: const Icon(Icons.photo_library, color: Mc.naranja),
                label: const AppText(
                  'GALERÍA', "GALLERY",
                  style: TextStyle(color: Mc.naranja),
                ),
                style: OutlinedButton.styleFrom(
                  side: const BorderSide(color: Mc.naranja),
                  padding: const EdgeInsets.symmetric(vertical: 15),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 25),

        // Cuadrícula de fotos seleccionadas
        if (widget.images.isEmpty)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(40),
            decoration: BoxDecoration(
              color: Colors.grey.shade100,
              borderRadius: BorderRadius.circular(15),
              border: Border.all(
                color: Colors.grey.shade300,
                style: BorderStyle.solid,
              ),
            ),
            child: const Column(
              children: [
                Icon(
                  Icons.image_not_supported_outlined,
                  size: 50,
                  color: Colors.grey,
                ),
                SizedBox(height: 10),
                AppText(
                  'Aún no has seleccionado fotos', "You haven’t selected any photos yet",
                  style: TextStyle(color: Colors.grey),
                ),
              ],
            ),
          )
        else
          GridView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: 3,
              crossAxisSpacing: 10,
              mainAxisSpacing: 10,
            ),
            itemCount: widget.images.length,
            itemBuilder: (context, index) {
              return Stack(
                fit: StackFit.expand,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(10),
                    child: kIsWeb
                        ? Image.network(
                            widget.images[index].path,
                            fit: BoxFit.cover,
                          ) // Para Edge/Web
                        : Image.file(
                            File(widget.images[index].path),
                            fit: BoxFit.cover,
                          ), // Para Celular Real
                  ),
                  if (index == 0)
                    Positioned(
                      left: 5,
                      bottom: 5,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: Mc.naranja,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: const Text(
                          'PORTADA',
                          style: TextStyle(
                            fontSize: 9,
                            color: Colors.white,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ),
                  Positioned(
                    top: 5,
                    right: 5,
                    child: GestureDetector(
                      onTap: () => _removeImage(index),
                      child: Container(
                        padding: const EdgeInsets.all(4),
                        decoration: const BoxDecoration(
                          color: Colors.red,
                          shape: BoxShape.circle,
                        ),
                        child: const Icon(
                          Icons.close,
                          size: 14,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ),
                ],
              );
            },
          ),
      ],
    );
  }
}
