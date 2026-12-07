# Día del lanzamiento — abrir el sitio a Google

1. robots.txt:
   User-agent: *
   Allow: /
   Disallow: /admin.html
   Disallow: /panel-unificado.html
   Sitemap: https://www.mercadoscentral.com/sitemap.xml

2. Quitar de todos los .html:
   <meta name="robots" content="noindex, nofollow, noarchive">

3. En vercel.json, cambiar el valor de X-Robots-Tag a:
   "index, follow"   — o borrar el bloque headers entero.

4. Añadir al sitemap.xml las URLs de los anuncios reales
   (detalle-producto.html?id=X) y regenerarlo.

5. Verificar en Search Console:
   - Inspeccionar URL -> Pedir indexación
   - Comprobar que robots.txt ya no bloquea