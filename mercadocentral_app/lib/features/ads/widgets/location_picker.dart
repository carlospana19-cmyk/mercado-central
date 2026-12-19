import 'package:flutter/material.dart';
import 'package:mercadocentral_app/core/l10n/app_language.dart';
import '../../../core/utils/location_helper.dart';

class LocationPicker extends StatefulWidget {
  final Function(String province, String district) onSelected;
  final ValueChanged<String?>? onProvinceChanged;
  const LocationPicker({
    super.key,
    required this.onSelected,
    this.onProvinceChanged,
  });

  @override
  State<LocationPicker> createState() => _LocationPickerState();
}

class _LocationPickerState extends State<LocationPicker> {
  String? _selectedProvince;
  String? _selectedDistrict;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        DropdownButtonFormField<String>(
          decoration: InputDecoration(labelText: context.tr('Provincia', 'Province')),
          initialValue: _selectedProvince,
          items: LocationHelper.getProvinces()
              .map((p) => DropdownMenuItem(value: p, child: Text(p)))
              .toList(),
          onChanged: (val) {
            setState(() {
              _selectedProvince = val;
              _selectedDistrict = null; // Reset district
            });
            widget.onProvinceChanged?.call(val);
          },
        ),
        const SizedBox(height: 15),
        DropdownButtonFormField<String>(
          decoration: InputDecoration(labelText: context.tr('Distrito', 'District')),
          initialValue: _selectedDistrict,
          disabledHint: const AppText('Selecciona una provincia primero', 'Select a province first'),
          items: _selectedProvince == null
              ? null
              : LocationHelper.getDistricts(_selectedProvince!)
                  .map((d) => DropdownMenuItem(value: d, child: Text(d)))
                  .toList(),
          onChanged: (val) {
            setState(() => _selectedDistrict = val);
            if (_selectedProvince != null && val != null) {
              widget.onSelected(_selectedProvince!, val);
            }
          },
        ),
      ],
    );
  }
}
