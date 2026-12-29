import 'package:flutter_test/flutter_test.dart';
import 'package:mercadocentral_app/core/utils/ad_placement.dart';

Ad ad(int id,{String plan='destacado',String until='2099-01-01',bool sold=false}) =>
  {'id':id,'featured_plan':plan,'featured_until':until,'created_at':DateTime.utc(2026,1,id).toIso8601String(),'activo':true,'is_sold':sold,'categoria':'Autos','precio':800,'precio_original':1000};
void main() {
  test('expired, missing and mixed plan priorities', () {
    final now=DateTime.utc(2026);
    expect(effectivePlan(ad(1,until:'2000-01-01'),now:now),'free');
    expect(effectivePlan({'selected_plan':'destacado'},now:now),'free');
    expect(effectivePlan(ad(2,plan:'top'),now:now),'destacado');
    expect(compareAds(ad(1),ad(2,plan:'premium'),now:now),lessThan(0));
  });
  test('cascade 5 + 6 + remaining, no duplicate or sold', () {
    final list=List.generate(17,(i)=>ad(i+1));
    final p=HomePlacement.fromAds([...list,list.first,ad(20,plan:'free'),ad(21,sold:true),ad(22,until:'2000-01-01')],now:DateTime.utc(2026));
    expect(p.banner.map((a)=>a['id']).toList(),[17,16,15,14,13]);
    expect(p.grid.length,6);
    expect(p.vehicles.length,6);
    final f=HomePlacement.fromAds([ad(1,plan:'free'),ad(2,plan:'premium')],now:DateTime.utc(2026));
    expect(f.banner,isEmpty);
    expect(f.recent.map((a)=>a['id']).toList(),[2,1]);
  });
  test('price drops ignore invalid, increased or sold prices', () {
    expect(priceDropPercent(ad(1)),20);
    expect(priceDropPercent({...ad(1),'precio':1000}),isNull);
    expect(priceDropPercent({...ad(1),'precio':0}),isNull);
    expect(priceDropPercent(ad(1,sold:true)),isNull);
    expect(priceDropsVerified,false);
  });
}
