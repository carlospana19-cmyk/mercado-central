import 'package:flutter/material.dart';
import '../../../core/l10n/app_language.dart';

/// Confirmación para eliminar la cuenta: el usuario debe escribir ELIMINAR.
/// Devuelve true si confirma.
class DeleteAccountDialog extends StatefulWidget {
  const DeleteAccountDialog({super.key});

  static Future<bool> mostrar(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => const DeleteAccountDialog(),
    );
    return ok == true;
  }

  @override
  State<DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends State<DeleteAccountDialog> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final palabra = context.tr('ELIMINAR', 'DELETE');
    final coincide = _controller.text.trim().toUpperCase() == palabra;
    return AlertDialog(
      scrollable: true,
      title: const AppText('¿Eliminar tu cuenta?', 'Delete your account?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const AppText(
            'Esta acción es permanente. Se borrarán tu perfil, tus anuncios '
            'y sus fotos, tus favoritos, reseñas y conversaciones. '
            'No se puede deshacer.',
            'This action is permanent. Your profile, listings and photos, '
            'favorites, reviews and conversations will be deleted. '
            'This cannot be undone.',
          ),
          const SizedBox(height: 14),
          const AppText('Escribe ELIMINAR para confirmar:', 'Type DELETE to confirm'),
          const SizedBox(height: 8),
          TextField(
            controller: _controller,
            autofocus: true,
            textCapitalization: TextCapitalization.characters,
            decoration: InputDecoration(
              border: const OutlineInputBorder(),
              hintText: palabra,
            ),
            onChanged: (_) => setState(() {}),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          child: const AppText('Cancelar', 'Cancel'),
        ),
        FilledButton(
          onPressed: coincide ? () => Navigator.pop(context, true) : null,
          style: FilledButton.styleFrom(backgroundColor: Colors.red),
          child: const AppText('Eliminar cuenta', 'Delete account'),
        ),
      ],
    );
  }
}
