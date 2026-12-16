-- Búsqueda visual sobre atributos existentes, incluidos valores JSONB que
-- guardan el objeto serializado como string (formato encontrado en anuncios).
-- Aplicar solo después de revisar el esquema y el plan del índice.
BEGIN;

CREATE OR REPLACE FUNCTION public.mc_busqueda_visual_normalizar(p_valor text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog, public
AS $$
    SELECT btrim(
        regexp_replace(
            translate(lower(coalesce(p_valor, '')), 'áéíóúüñ', 'aeiouun'),
            '[^a-z0-9]+',
            ' ',
            'g'
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.mc_busqueda_visual_parsear_atributos(p_valor jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_atributos jsonb;
BEGIN
    IF jsonb_typeof(p_valor) = 'object' THEN
        RETURN p_valor;
    END IF;

    IF jsonb_typeof(p_valor) <> 'string' THEN
        RETURN '{}'::jsonb;
    END IF;

    BEGIN
        v_atributos := (p_valor #>> '{}')::jsonb;
    EXCEPTION
        WHEN invalid_text_representation THEN
            RETURN '{}'::jsonb;
    END;

    IF jsonb_typeof(v_atributos) = 'object' THEN
        RETURN v_atributos;
    END IF;

    RETURN '{}'::jsonb;
END;
$$;

CREATE INDEX IF NOT EXISTS anuncios_busqueda_visual_marca_modelo_idx
    ON public.anuncios (
        public.mc_busqueda_visual_normalizar(
            public.mc_busqueda_visual_parsear_atributos(atributos_clave)->>'marca'
        ),
        public.mc_busqueda_visual_normalizar(
            public.mc_busqueda_visual_parsear_atributos(atributos_clave)->>'modelo'
        )
    )
    WHERE activo IS TRUE;

DROP FUNCTION IF EXISTS public.mc_busqueda_visual_atributos(
    text, text, text, text[], boolean, text, numeric, numeric
);
DROP FUNCTION IF EXISTS public.mc_busqueda_visual_atributos(
    text, text, text, text[], boolean, text, numeric, numeric, text, integer,
    text, integer, numeric, numeric, timestamptz, bigint
);

CREATE FUNCTION public.mc_busqueda_visual_atributos(
    p_marca text DEFAULT NULL,
    p_modelo text DEFAULT NULL,
    p_categoria text DEFAULT NULL,
    p_categorias_seleccionadas text[] DEFAULT ARRAY[]::text[],
    p_filtrar_subcategoria boolean DEFAULT false,
    p_ubicacion text DEFAULT NULL,
    p_precio_min numeric DEFAULT NULL,
    p_precio_max numeric DEFAULT NULL,
    p_tipo text DEFAULT NULL,
    p_page_size integer DEFAULT 13,
    p_sort_mode text DEFAULT 'recent',
    p_after_match_rank integer DEFAULT NULL,
    p_after_priority numeric DEFAULT NULL,
    p_after_price numeric DEFAULT NULL,
    p_after_published_at timestamptz DEFAULT NULL,
    p_after_id bigint DEFAULT NULL
)
RETURNS TABLE (
    anuncio_id text,
    tipo_coincidencia text,
    total_count bigint,
    cursor_match_rank integer,
    cursor_priority numeric,
    cursor_price text,
    cursor_published_at timestamptz,
    cursor_id text
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_marca text := public.mc_busqueda_visual_normalizar(p_marca);
    v_modelo text := public.mc_busqueda_visual_normalizar(p_modelo);
    v_tipo text := public.mc_busqueda_visual_normalizar(p_tipo);
BEGIN
    IF length(coalesce(p_marca, '')) > 60
       OR length(coalesce(p_modelo, '')) > 80
       OR length(coalesce(p_tipo, '')) > 60
       OR length(coalesce(p_ubicacion, '')) > 120
       OR p_page_size IS NULL
       OR p_page_size < 2
       OR p_page_size > 101
       OR p_sort_mode IS NULL
       OR p_sort_mode NOT IN ('recent', 'price-asc', 'price-desc')
       OR cardinality(coalesce(p_categorias_seleccionadas, ARRAY[]::text[])) > 20
       OR (p_precio_min IS NOT NULL AND p_precio_min < 0)
       OR (p_precio_max IS NOT NULL AND p_precio_max < 0)
       OR (p_precio_min IS NOT NULL AND p_precio_max IS NOT NULL
           AND p_precio_min > p_precio_max) THEN
        RAISE EXCEPTION 'Parámetros de búsqueda visual inválidos'
            USING ERRCODE = '22023';
    END IF;

    IF (p_after_match_rank IS NULL) <>
       (p_after_published_at IS NULL OR p_after_id IS NULL)
       OR (p_sort_mode = 'recent' AND p_after_match_rank IS NOT NULL
           AND p_after_priority IS NULL)
       OR (p_sort_mode <> 'recent' AND p_after_match_rank IS NOT NULL
           AND p_after_price IS NULL) THEN
        RAISE EXCEPTION 'Cursor de búsqueda visual inválido'
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    WITH anuncios_visibles AS (
        SELECT
            a.id,
            a.categoria,
            a.subcategoria,
            a.ubicacion,
            a.titulo,
            a.descripcion,
            a.precio,
            a.fecha_publicacion,
            a.created_at,
            a.featured_until,
            a.featured_plan,
            a.plan_priority,
            public.mc_busqueda_visual_parsear_atributos(a.atributos_clave) AS atributos
        FROM public.anuncios AS a
        WHERE a.activo IS TRUE
          AND (p_categoria IS NULL OR a.categoria = p_categoria)
          AND (
              cardinality(coalesce(p_categorias_seleccionadas, ARRAY[]::text[])) = 0
              OR (
                  p_filtrar_subcategoria
                  AND a.subcategoria = ANY(p_categorias_seleccionadas)
              )
              OR (
                  NOT p_filtrar_subcategoria
                  AND a.categoria = ANY(p_categorias_seleccionadas)
              )
          )
          AND (
              p_ubicacion IS NULL
              OR public.mc_busqueda_visual_normalizar(a.ubicacion)
                 LIKE '%' || public.mc_busqueda_visual_normalizar(p_ubicacion) || '%'
          )
          AND (p_precio_min IS NULL OR a.precio >= p_precio_min)
          AND (p_precio_max IS NULL OR a.precio <= p_precio_max)
    ),
    normalizados AS (
        SELECT
            av.*,
            public.mc_busqueda_visual_normalizar(av.atributos->>'marca') AS marca,
            public.mc_busqueda_visual_normalizar(av.atributos->>'modelo') AS modelo,
            coalesce(
                av.created_at,
                av.fecha_publicacion,
                '0001-01-01 00:00:00+00'::timestamptz
            ) AS cursor_published_at,
            coalesce(av.precio, 0)::numeric AS cursor_price,
            CASE
                WHEN av.featured_until > statement_timestamp() THEN greatest(
                    coalesce(
                        nullif(av.plan_priority, 0)::numeric,
                        CASE lower(coalesce(av.featured_plan, ''))
                            WHEN 'premium' THEN 4
                            WHEN 'destacado' THEN 3
                            WHEN 'top' THEN 3
                            WHEN 'basico' THEN 2
                            ELSE 1
                        END
                    ),
                    1
                )
                ELSE 1
            END AS cursor_priority
        FROM anuncios_visibles AS av
    ),
    clasificados AS (
        SELECT
            n.*,
            CASE
                WHEN v_marca <> '' AND v_modelo <> ''
                     AND n.marca = v_marca AND n.modelo = v_modelo
                    THEN 'exacta'
                WHEN v_marca <> '' AND n.marca = v_marca
                    THEN CASE
                        WHEN v_modelo <> '' AND n.modelo <> '' AND n.modelo <> v_modelo
                            THEN 'related'
                        ELSE 'candidate'
                    END
                WHEN length(v_tipo) >= 3 AND (
                    public.mc_busqueda_visual_normalizar(n.titulo) LIKE '%' || v_tipo || '%'
                    OR public.mc_busqueda_visual_normalizar(n.descripcion) LIKE '%' || v_tipo || '%'
                    OR public.mc_busqueda_visual_normalizar(n.categoria) LIKE '%' || v_tipo || '%'
                    OR public.mc_busqueda_visual_normalizar(n.subcategoria) LIKE '%' || v_tipo || '%'
                    OR EXISTS (
                        SELECT 1
                        FROM jsonb_each_text(n.atributos) AS atributo(clave, valor)
                        WHERE public.mc_busqueda_visual_normalizar(atributo.valor)
                              LIKE '%' || v_tipo || '%'
                    )
                )
                    THEN 'related'
            END AS tipo_coincidencia
        FROM normalizados AS n
    ),
    coincidencias AS (
        SELECT c.*
        FROM clasificados AS c
        WHERE c.tipo_coincidencia IS NOT NULL
          AND (
              (
                  EXISTS (SELECT 1 FROM clasificados AS exactos WHERE exactos.tipo_coincidencia = 'exacta')
                  AND c.tipo_coincidencia = 'exacta'
              )
              OR
              (
                  NOT EXISTS (SELECT 1 FROM clasificados AS exactos WHERE exactos.tipo_coincidencia = 'exacta')
                  AND c.tipo_coincidencia <> 'exacta'
              )
          )
    ),
    clasificadas AS (
        SELECT
            c.*,
            CASE c.tipo_coincidencia
                WHEN 'exacta' THEN 0
                WHEN 'candidate' THEN 1
                ELSE 2
            END AS cursor_match_rank,
            count(*) OVER () AS total_count
        FROM coincidencias AS c
    ),
    pagina AS (
        SELECT c.*
        FROM clasificadas AS c
        WHERE p_after_match_rank IS NULL
           OR c.cursor_match_rank > p_after_match_rank
           OR (
               c.cursor_match_rank = p_after_match_rank
               AND (
                   (
                       p_sort_mode = 'recent'
                       AND (
                           c.cursor_priority < p_after_priority
                           OR (
                               c.cursor_priority = p_after_priority
                               AND c.cursor_published_at < p_after_published_at
                           )
                           OR (
                               c.cursor_priority = p_after_priority
                               AND c.cursor_published_at = p_after_published_at
                               AND c.id < p_after_id
                           )
                       )
                   )
                   OR (
                       p_sort_mode = 'price-asc'
                       AND (
                           c.cursor_price > p_after_price
                           OR (
                               c.cursor_price = p_after_price
                               AND c.cursor_published_at < p_after_published_at
                           )
                           OR (
                               c.cursor_price = p_after_price
                               AND c.cursor_published_at = p_after_published_at
                               AND c.id < p_after_id
                           )
                       )
                   )
                   OR (
                       p_sort_mode = 'price-desc'
                       AND (
                           c.cursor_price < p_after_price
                           OR (
                               c.cursor_price = p_after_price
                               AND c.cursor_published_at < p_after_published_at
                           )
                           OR (
                               c.cursor_price = p_after_price
                               AND c.cursor_published_at = p_after_published_at
                               AND c.id < p_after_id
                           )
                       )
                   )
               )
           )
        ORDER BY
            c.cursor_match_rank ASC,
            CASE WHEN p_sort_mode = 'recent' THEN c.cursor_priority END DESC NULLS LAST,
            CASE WHEN p_sort_mode = 'price-asc' THEN c.cursor_price END ASC NULLS LAST,
            CASE WHEN p_sort_mode = 'price-desc' THEN c.cursor_price END DESC NULLS LAST,
            c.cursor_published_at DESC,
            c.id DESC
        LIMIT p_page_size
    )
    SELECT
        p.id::text,
        p.tipo_coincidencia,
        p.total_count,
        p.cursor_match_rank,
        p.cursor_priority,
        p.cursor_price::text,
        p.cursor_published_at,
        p.id::text
    FROM pagina AS p
    ORDER BY
        p.cursor_match_rank ASC,
        CASE WHEN p_sort_mode = 'recent' THEN p.cursor_priority END DESC NULLS LAST,
        CASE WHEN p_sort_mode = 'price-asc' THEN p.cursor_price END ASC NULLS LAST,
        CASE WHEN p_sort_mode = 'price-desc' THEN p.cursor_price END DESC NULLS LAST,
        p.cursor_published_at DESC,
        p.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.mc_busqueda_visual_normalizar(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mc_busqueda_visual_parsear_atributos(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mc_busqueda_visual_atributos(
    text, text, text, text[], boolean, text, numeric, numeric, text, integer,
    text, integer, numeric, numeric, timestamptz, bigint
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.mc_busqueda_visual_normalizar(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mc_busqueda_visual_parsear_atributos(jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mc_busqueda_visual_atributos(
    text, text, text, text[], boolean, text, numeric, numeric, text, integer,
    text, integer, numeric, numeric, timestamptz, bigint
) TO anon, authenticated;

COMMIT;

-- Rollback revisable (no contiene cambios a filas):
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.mc_busqueda_visual_atributos(
--     text, text, text, text[], boolean, text, numeric, numeric, text, integer,
--     text, integer, numeric, numeric, timestamptz, bigint
-- );
-- DROP INDEX IF EXISTS public.anuncios_busqueda_visual_marca_modelo_idx;
-- DROP FUNCTION IF EXISTS public.mc_busqueda_visual_parsear_atributos(jsonb);
-- DROP FUNCTION IF EXISTS public.mc_busqueda_visual_normalizar(text);
-- COMMIT;
