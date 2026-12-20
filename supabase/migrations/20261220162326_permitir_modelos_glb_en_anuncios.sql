UPDATE storage.buckets
SET allowed_mime_types = array_append(allowed_mime_types, 'model/gltf-binary')
WHERE id = 'imagenes_anuncios'
  AND allowed_mime_types IS NOT NULL
  AND NOT ('model/gltf-binary' = ANY (allowed_mime_types));
