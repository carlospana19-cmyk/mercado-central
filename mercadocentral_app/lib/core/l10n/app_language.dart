import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

const appLocales = [Locale('es'), Locale('en')];

class AppLanguage extends ChangeNotifier {
  static final instance = AppLanguage._();
  static const _key = 'app_language';

  AppLanguage._();

  final _preferences = SharedPreferencesAsync();
  Locale _locale = appLocales.first;

  Locale get locale => _locale;

  Future<void> restore() async {
    final saved = await _preferences.getString(_key);
    if (saved == 'en') _update(appLocales.last);
  }

  Future<void> select(Locale locale) async {
    if (locale == _locale || !appLocales.contains(locale)) return;
    await _preferences.setString(_key, locale.languageCode);
    _update(locale);
  }

  void _update(Locale locale) {
    _locale = locale;
    notifyListeners();
  }
}

extension AppTranslation on BuildContext {
  String tr(String spanish, String english) =>
      Localizations.localeOf(this).languageCode == 'en' ? english : spanish;
}

class AppText extends StatelessWidget {
  const AppText(
    this.spanish,
    this.english, {
    super.key,
    this.style,
    this.textAlign,
    this.maxLines,
    this.overflow,
  });

  final String spanish;
  final String english;
  final TextStyle? style;
  final TextAlign? textAlign;
  final int? maxLines;
  final TextOverflow? overflow;

  @override
  Widget build(BuildContext context) => Text(
        context.tr(spanish, english),
        style: style,
        textAlign: textAlign,
        maxLines: maxLines,
        overflow: overflow,
      );
}
