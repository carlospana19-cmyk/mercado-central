import { COLUMNAS_TARJETA } from './utilidades-ui.js';

export function buildVisualPageParams(options, {
    cursor = null,
    pageSize = 12,
    sortMode = 'recent'
} = {}) {
    return {
        p_marca: options.brand?.trim() || null,
        p_modelo: options.model?.trim() || null,
        p_categoria: options.category === 'all' ? null : options.category,
        p_categorias_seleccionadas: options.selectedCategories || [],
        p_filtrar_subcategoria: options.category !== 'all',
        p_ubicacion: options.location || null,
        p_precio_min: options.priceMin ? Number(options.priceMin) : null,
        p_precio_max: options.priceMax ? Number(options.priceMax) : null,
        p_tipo: options.type?.trim() || null,
        p_page_size: pageSize + 1,
        p_sort_mode: ['price-asc', 'price-desc'].includes(sortMode) ? sortMode : 'recent',
        p_after_match_rank: cursor?.matchRank ?? null,
        p_after_priority: cursor?.priority ?? null,
        p_after_price: cursor?.price ?? null,
        p_after_published_at: cursor?.publishedAt ?? null,
        p_after_id: cursor?.id ?? null
    };
}

function cursorFromRow(row) {
    return {
        matchRank: row.cursor_match_rank,
        priority: row.cursor_priority,
        price: String(row.cursor_price),
        publishedAt: row.cursor_published_at,
        id: String(row.cursor_id)
    };
}

export async function fetchVisualPage({
    supabase,
    options,
    cursor = null,
    pageSize = 12,
    sortMode = 'recent',
    confidence = 'baja'
}) {
    const { data: matches, error: rpcError } = await supabase.rpc(
        'mc_busqueda_visual_atributos',
        buildVisualPageParams(options, { cursor, pageSize, sortMode })
    );
    if (rpcError) throw rpcError;

    const rows = matches || [];
    const hasNext = rows.length > pageSize;
    const pageRows = rows.slice(0, pageSize);
    const totalCount = Number(pageRows[0]?.total_count ?? rows[0]?.total_count ?? 0);
    if (!Number.isSafeInteger(totalCount) || totalCount < 0) {
        throw new TypeError('El RPC de búsqueda visual devolvió un total inválido.');
    }

    if (!pageRows.length) {
        return { ads: [], totalCount, hasNext: false, nextCursor: null };
    }

    const ids = pageRows.map(row => String(row.anuncio_id));
    const { data: ads, error: adsError } = await supabase
        .from('anuncios')
        .select(`${COLUMNAS_TARJETA}, imagenes(url_imagen), profiles(nombre_negocio, nombre_completo, url_foto_perfil)`)
        .eq('activo', true)
        .in('id', ids);
    if (adsError) throw adsError;

    const adsById = new Map((ads || []).map(ad => [String(ad.id), ad]));
    const matchById = new Map(pageRows.map(row => [String(row.anuncio_id), row.tipo_coincidencia]));
    const orderedAds = ids.flatMap(id => {
        const ad = adsById.get(id);
        if (!ad) return [];
        const match = matchById.get(id);
        return [{
            ...ad,
            _visualMatch: match === 'exacta'
                ? confidence === 'baja' ? 'candidate' : 'exact'
                : match === 'candidate' ? 'candidate'
                    : 'related'
        }];
    });

    return {
        ads: orderedAds,
        totalCount,
        hasNext,
        nextCursor: hasNext ? cursorFromRow(pageRows[pageRows.length - 1]) : null
    };
}
