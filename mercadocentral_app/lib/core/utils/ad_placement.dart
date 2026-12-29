// Same effective-plan and cascade policy as the web. Never trust selected_plan.
typedef Ad = Map<String, dynamic>;

String effectivePlan(Ad ad, {DateTime? now}) {
  final until = DateTime.tryParse('${ad['featured_until'] ?? ''}');
  if (until == null || !until.isAfter(now ?? DateTime.now())) return 'free';
  final plan = '${ad['featured_plan'] ?? ''}'.toLowerCase().trim();
  if (plan == 'top') return 'destacado';
  return const ['basico', 'premium', 'destacado'].contains(plan) ? plan : 'free';
}

int planWeight(Ad ad, {DateTime? now}) =>
    const {'free': 0, 'basico': 1, 'premium': 2, 'destacado': 3}[
        effectivePlan(ad, now: now)]!;

DateTime _date(Ad ad) => DateTime.tryParse(
        '${ad['created_at'] ?? ad['fecha_publicacion'] ?? ''}') ??
    DateTime.fromMillisecondsSinceEpoch(0, isUtc: true);

int compareAds(Ad a, Ad b, {DateTime? now}) {
  final clock = now ?? DateTime.now();
  final plan = planWeight(b, now: clock).compareTo(planWeight(a, now: clock));
  if (plan != 0) return plan;
  final date = _date(b).compareTo(_date(a));
  if (date != 0) return date;
  final ai = int.tryParse('${a['id']}');
  final bi = int.tryParse('${b['id']}');
  return ai != null && bi != null ? ai.compareTo(bi) : '${a['id']}'.compareTo('${b['id']}');
}

class HomePlacement {
  final List<Ad> banner, grid, vehicles, realEstate, other, recent;
  const HomePlacement({
    this.banner = const [],
    this.grid = const [],
    this.vehicles = const [],
    this.realEstate = const [],
    this.other = const [],
    this.recent = const [],
  });

  factory HomePlacement.fromAds(List<Ad> ads, {DateTime? now}) {
    final clock = now ?? DateTime.now();
    final unique = <String, Ad>{
      for (final ad in ads)
        if (ad['id'] != null && ad['activo'] != false && ad['is_sold'] != true)
          '${ad['id']}': ad,
    }.values.toList()..sort((a,b) => compareAds(a,b,now:clock));
    final featured = unique.where((ad)=>effectivePlan(ad,now:clock)=='destacado').toList();
    if (featured.isEmpty) return HomePlacement(recent: unique.take(12).toList());
    final rest = featured.skip(11).toList();
    bool vehicle(Ad ad) => const ['Vehículos','Autos','Motos'].contains(ad['categoria']);
    bool property(Ad ad) => const ['Inmuebles','Bienes Raíces'].contains(ad['categoria']);
    return HomePlacement(
      banner: featured.take(5).toList(),
      grid: featured.skip(5).take(6).toList(),
      vehicles: rest.where(vehicle).toList(),
      realEstate: rest.where(property).toList(),
      other: rest.where((ad)=>!vehicle(ad)&&!property(ad)).toList(),
    );
  }
}

// Keep rollout disabled until the server-side trigger is reviewed and applied.
// A seller's client must not be able to provide its own reference price.
const priceDropsVerified = false;
int? priceDropPercent(Ad ad) {
  final before = double.tryParse('${ad['precio_original']}');
  final current = double.tryParse('${ad['precio']}');
  if (ad['is_sold'] == true || before == null || current == null ||
      !before.isFinite || !current.isFinite || current <= 0 || before <= current) return null;
  final percent = ((before-current)/before*100+1e-9).floor();
  return percent >= 1 ? percent : null;
}
