import 'package:mercadocentral_app/core/l10n/app_language.dart';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../../features/planes/plan_limits.dart';
import '../../../theme/mc_colores.dart';

class _PlanInfo {
  final String id;
  final String title;
  final String price;
  final String? badge;
  final Color color;
  final List<String> benefits;

  const _PlanInfo({
    required this.id,
    required this.title,
    required this.price,
    required this.color,
    required this.benefits,
    this.badge,
  });
}

/// Copys de marketing (badges, insignias, portada) son UI propia de la app;
/// los límites (fotos, IA, video, vigencia, precio) vienen SIEMPRE de
/// PlanLimits (espejo de AppConfig.js de la web). Nada hardcodeado aquí.
const _planBadges = {
  'basico': 'RECOMENDADO',
  'premium': 'POPULAR',
  'destacado': 'MÁS VENDIDO',
};
const _planColors = {
  'free': Color(0xFF9CA3AF),
  'basico': Color(0xFFCD7F32),
  'premium': Color(0xFF6B7280),
  'destacado': Color(0xFFF5B301),
};
List<_PlanInfo> _plansFor(BuildContext context) {
  final benefits = {
    'free': [
      context.tr('Chat directo con compradores', 'Chat directly with buyers'),
      context.tr('Publica en minutos', 'Post in minutes'),
    ],
    'basico': [
      context.tr('Insignia bronce en tu anuncio', 'Bronze badge on your listing'),
      context.tr('Prioridad sobre anuncios gratis', 'Priority over free listings'),
    ],
    'premium': [
      context.tr('Insignia plateada en tu anuncio', 'Silver badge on your listing'),
      context.tr('Prioridad alta en resultados', 'High priority in search results'),
    ],
    'destacado': [
      context.tr('Tu anuncio en la portada principal', 'Your listing on the homepage'),
      context.tr('Insignia dorada verificada', 'Verified gold badge'),
      context.tr('Máxima prioridad en búsquedas', 'Top priority in search results'),
    ],
  };
  const englishTitles = {
    'free': 'FREE', 'basico': 'BASIC', 'premium': 'PREMIUM', 'destacado': 'FEATURED',
  };
  const englishBadges = {
    'basico': 'RECOMMENDED', 'premium': 'POPULAR', 'destacado': 'BEST SELLER',
  };
  return [
    for (final entry in PlanLimits.planes.entries)
      _PlanInfo(
        id: entry.key,
        title: context.tr(
          (entry.value['label'] as String? ?? entry.key).toUpperCase(),
          englishTitles[entry.key] ?? entry.key.toUpperCase(),
        ),
        badge: _planBadges.containsKey(entry.key)
            ? context.tr(_planBadges[entry.key]!, englishBadges[entry.key]!)
            : null,
        price: '\$${(entry.value['price'] as int? ?? 0).toStringAsFixed(2)}',
        color: _planColors[entry.key] ?? Mc.grisSuave,
        benefits: [
          if (entry.key == 'free')
            context.tr(
              'Vigencia de ${entry.value['vigenciaDias']} días',
              'Valid for ${entry.value['vigenciaDias']} days',
            ),
          context.tr(
            'Hasta ${entry.value['maxFotos']} fotos por anuncio',
            'Up to ${entry.value['maxFotos']} photos per listing',
          ),
          if ((entry.value['limiteIA'] as int? ?? 0) > 0)
            context.tr(
              '${entry.value['limiteIA']} optimización${entry.value['limiteIA'] == 1 ? '' : 'es'} con IA',
              '${entry.value['limiteIA']} AI optimization${entry.value['limiteIA'] == 1 ? '' : 's'}',
            ),
          if (entry.value['hasVideo'] == true) context.tr('1 video HD', '1 HD video'),
          ...benefits[entry.key] ?? const <String>[],
        ],
      ),
  ];
}

class PlanSelectionStep extends StatefulWidget {
  final String selectedPlan;
  final ValueChanged<String> onPlanSelected;

  /// Datos del token validado (id, plan_tipo, duracion_dias) o null si se descarta.
  final ValueChanged<Map<String, dynamic>?> onTokenChanged;

  const PlanSelectionStep({
    super.key,
    required this.selectedPlan,
    required this.onPlanSelected,
    required this.onTokenChanged,
  });

  @override
  State<PlanSelectionStep> createState() => _PlanSelectionStepState();
}

class _PlanSelectionStepState extends State<PlanSelectionStep> {
  final Map<String, TextEditingController> _tokenControllers = {};
  final Map<String, ({String text, bool ok})> _messages = {};
  String? _validatingPlan;

  TextEditingController _controllerFor(String plan) =>
      _tokenControllers.putIfAbsent(plan, TextEditingController.new);

  @override
  void dispose() {
    for (final controller in _tokenControllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<void> _validateToken(String plan) async {
    final code = _controllerFor(plan).text.trim();
    if (code.isEmpty) return;

    setState(() => _validatingPlan = plan);
    try {
      final result = await Supabase.instance.client.rpc(
        'validar_token',
        params: {'p_codigo': code},
      );
      final data = result is Map ? Map<String, dynamic>.from(result) : null;

      if (data == null || data['success'] != true) {
        _setMessage(plan, 'Token inválido o ya utilizado.', false);
        return;
      }

      final tokenPlan = (data['plan_tipo'] ?? '').toString().toLowerCase();
      final normalized = tokenPlan == 'top' ? 'destacado' : tokenPlan;
      if (normalized != plan) {
        _setMessage(plan, 'Este token es para el plan $tokenPlan.', false);
        return;
      }

      _setMessage(plan, 'Token aplicado. Se confirmará al publicar.', true);
      widget.onPlanSelected(plan);
      widget.onTokenChanged({
        'id': data['id'],
        'plan_tipo': normalized,
        'duracion_dias': data['duracion_dias'],
      });
    } catch (_) {
      _setMessage(plan, 'Error de conexión. Intenta de nuevo.', false);
    } finally {
      if (mounted) setState(() => _validatingPlan = null);
    }
  }

  void _setMessage(String plan, String text, bool ok) {
    if (!ok) widget.onTokenChanged(null);
    if (mounted) setState(() => _messages[plan] = (text: text, ok: ok));
  }

  void _select(String plan) {
    if (plan != widget.selectedPlan) {
      _messages.clear();
      widget.onTokenChanged(null);
    }
    widget.onPlanSelected(plan);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const AppText(
          'Elige tu plan de publicación', "Choose a listing plan",
          style: TextStyle(
            fontSize: 18,
            fontWeight: FontWeight.bold,
            color: Mc.texto,
          ),
        ),
        const SizedBox(height: 16),
        for (final plan in _plansFor(context)) _buildPlanCard(plan),
      ],
    );
  }

  Widget _buildPlanCard(_PlanInfo plan) {
    final isSelected = widget.selectedPlan == plan.id;
    final message = _messages[plan.id];
    final isPaid = plan.id != 'free';

    return GestureDetector(
      onTap: () => _select(plan.id),
      child: Container(
        margin: const EdgeInsets.only(bottom: 14),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(
            color: isSelected ? Mc.naranja : Mc.grisBorde,
            width: isSelected ? 2 : 1,
          ),
          boxShadow: isSelected
              ? [
                  BoxShadow(
                    color: Mc.naranja.withValues(alpha: 0.18),
                    blurRadius: 10,
                    offset: const Offset(0, 4),
                  ),
                ]
              : const [],
        ),
        child: Stack(
          children: [
            if (plan.badge != null)
              Positioned(
                top: 0,
                right: 0,
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: plan.color,
                    borderRadius: const BorderRadius.only(
                      topRight: Radius.circular(14),
                      bottomLeft: Radius.circular(10),
                    ),
                  ),
                  child: Text(
                    plan.badge!,
                    style: const TextStyle(
                      fontSize: 10,
                      color: Colors.white,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
              ),
            Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        isSelected
                            ? Icons.radio_button_checked
                            : Icons.radio_button_off,
                        color: isSelected ? Mc.naranja : Mc.grisSuave,
                      ),
                      const SizedBox(width: 10),
                      Text(
                        plan.title,
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                          color: Mc.texto,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        plan.price,
                        style: const TextStyle(
                          fontSize: 26,
                          fontWeight: FontWeight.w800,
                          color: Mc.naranja,
                        ),
                      ),
                      if (plan.id != 'free') ...[
                        const SizedBox(width: 8),
                        Padding(
                          padding: const EdgeInsets.only(bottom: 4),
                          child: Text(
                            context.tr(
                              '${PlanLimits.vigenciaDiasFor(plan.id)} días',
                              '${PlanLimits.vigenciaDiasFor(plan.id)} days',
                            ),
                            style: const TextStyle(color: Mc.grisSuave),
                          ),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 10),
                  for (final benefit in plan.benefits)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 3),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Icon(
                            Icons.check_circle,
                            size: 18,
                            color: Mc.naranjaOscuro,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              benefit,
                              style: const TextStyle(color: Mc.texto),
                            ),
                          ),
                        ],
                      ),
                    ),
                  if (isPaid && isSelected) ...[
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _controllerFor(plan.id),
                            textInputAction: TextInputAction.done,
                            onSubmitted: (_) => _validateToken(plan.id),
                            decoration: InputDecoration(
                              hintText: 'Token',
                              isDense: true,
                              filled: true,
                              fillColor: const Color(0xFFF8F9FA),
                              contentPadding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 10,
                              ),
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(20),
                                borderSide: const BorderSide(
                                  color: Mc.grisBorde,
                                ),
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        TextButton(
                          onPressed: _validatingPlan == plan.id
                              ? null
                              : () => _validateToken(plan.id),
                          style: TextButton.styleFrom(
                            foregroundColor: Mc.naranja,
                          ),
                          child: _validatingPlan == plan.id
                              ? const SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Mc.naranja,
                                  ),
                                )
                              : const AppText('Aplicar', "Apply"),
                        ),
                      ],
                    ),
                    if (message != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(
                          message.text,
                          style: TextStyle(
                            fontSize: 12,
                            color: message.ok
                                ? const Color(0xFF155724)
                                : const Color(0xFF721C24),
                          ),
                        ),
                      ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
