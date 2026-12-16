import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVisualPageParams, fetchVisualPage } from '../visual-search-data.js';

const options = {
    brand: ' Honda ',
    model: 'Civic',
    type: 'sedán',
    category: 'Vehículos',
    selectedCategories: ['Sedán'],
    location: 'Panamá',
    priceMin: '100',
    priceMax: '20000'
};

function makeSupabase({ matches, ads, rpcError, adsError }) {
    const calls = { rpc: null, ids: null };
    return {
        calls,
        rpc(name, params) {
            calls.rpc = { name, params };
            const data = typeof matches === 'function' ? matches(params) : matches;
            return Promise.resolve({ data, error: rpcError });
        },
        from(table) {
            assert.equal(table, 'anuncios');
            return {
                select(columns) {
                    calls.columns = columns;
                    return {
                        eq(column, value) {
                            assert.equal(column, 'activo');
                            assert.equal(value, true);
                            return {
                                in(idColumn, ids) {
                                    assert.equal(idColumn, 'id');
                                    calls.ids = ids;
                                    return Promise.resolve({ data: ads, error: adsError });
                                }
                            };
                        }
                    };
                }
            };
        }
    };
}

function match(id, type, cursorId = id) {
    return {
        anuncio_id: id,
        tipo_coincidencia: type,
        total_count: 13,
        cursor_match_rank: type === 'exacta' ? 0 : type === 'candidate' ? 1 : 2,
        cursor_priority: 1,
        cursor_price: id * 100,
        cursor_published_at: '2026-12-01T00:00:00Z',
        cursor_id: cursorId
    };
}

test('builds a bounded server page query with safe identity fallback and cursor', () => {
    const cursor = {
        matchRank: 1,
        priority: 2,
        price: 250,
        publishedAt: '2026-12-01T00:00:00Z',
        id: '42'
    };
    const params = buildVisualPageParams(options, {
        cursor,
        pageSize: 12,
        sortMode: 'price-asc'
    });

    assert.equal(params.p_marca, 'Honda');
    assert.equal(params.p_modelo, 'Civic');
    assert.equal(params.p_tipo, 'sedán');
    assert.equal(params.p_page_size, 13);
    assert.equal(params.p_sort_mode, 'price-asc');
    assert.equal(params.p_after_match_rank, 1);
    assert.equal(params.p_after_id, '42');
    assert.equal(params.p_after_published_at, cursor.publishedAt);
    assert.equal(buildVisualPageParams({ ...options, brand: '', model: '' }).p_marca, null);
});

test('fetches only the current server page and preserves RPC ranking after card lookup', async () => {
    const matches = [match(1, 'exacta'), match(2, 'candidate'), match(3, 'related')];
    const supabase = makeSupabase({
        matches,
        ads: [{ id: 3 }, { id: 1 }, { id: 2 }]
    });

    const page = await fetchVisualPage({
        supabase,
        options,
        pageSize: 2,
        confidence: 'alta'
    });

    assert.equal(supabase.calls.rpc.name, 'mc_busqueda_visual_atributos');
    assert.equal(supabase.calls.rpc.params.p_page_size, 3);
    assert.deepEqual(supabase.calls.ids, ['1', '2']);
    assert.deepEqual(page.ads.map(ad => [ad.id, ad._visualMatch]), [
        [1, 'exact'],
        [2, 'candidate']
    ]);
    assert.equal(page.totalCount, 13);
    assert.equal(page.hasNext, true);
    assert.deepEqual(page.nextCursor, {
        matchRank: 1,
        priority: 1,
        price: '200',
        publishedAt: '2026-12-01T00:00:00Z',
        id: '2'
    });
});

test('maps low-confidence exact identity to a candidate and returns empty pages without card queries', async () => {
    const supabase = makeSupabase({
        matches: [match(1, 'exacta')],
        ads: [{ id: 1 }]
    });
    const page = await fetchVisualPage({
        supabase,
        options,
        pageSize: 12,
        confidence: 'baja'
    });
    assert.equal(page.ads[0]._visualMatch, 'candidate');

    const emptySupabase = makeSupabase({ matches: [], ads: [] });
    const empty = await fetchVisualPage({ supabase: emptySupabase, options });
    assert.deepEqual(empty, { ads: [], totalCount: 0, hasNext: false, nextCursor: null });
    assert.equal(emptySupabase.calls.ids, null);
});

test('advances with the last displayed row cursor without repeating IDs', async () => {
    const allMatches = [match(1, 'related'), match(2, 'related'), match(3, 'related')];
    const supabase = makeSupabase({
        matches: params => params.p_after_id === '2'
            ? allMatches.slice(2)
            : allMatches,
        ads: [{ id: 1 }, { id: 2 }, { id: 3 }]
    });

    const first = await fetchVisualPage({ supabase, options, pageSize: 2 });
    const second = await fetchVisualPage({
        supabase,
        options,
        pageSize: 2,
        cursor: first.nextCursor
    });

    assert.deepEqual(first.ads.map(ad => ad.id), [1, 2]);
    assert.deepEqual(second.ads.map(ad => ad.id), [3]);
    assert.deepEqual([...first.ads, ...second.ads].map(ad => ad.id), [1, 2, 3]);
    assert.equal(supabase.calls.rpc.params.p_after_id, '2');
    assert.equal(second.hasNext, false);
});

test('allows type-only recovery without inventing a brand or model filter', () => {
    const params = buildVisualPageParams({
        brand: '',
        model: '',
        type: 'sedán',
        category: 'Vehículos',
        selectedCategories: [],
        location: '',
        priceMin: '',
        priceMax: ''
    });
    assert.equal(params.p_marca, null);
    assert.equal(params.p_modelo, null);
    assert.equal(params.p_tipo, 'sedán');
    assert.equal(params.p_categoria, 'Vehículos');
});

test('surfaces RPC and card-query failures instead of returning success-shaped fallbacks', async () => {
    const rpcFailure = new Error('RPC failed');
    await assert.rejects(
        fetchVisualPage({ supabase: makeSupabase({ matches: [], ads: [], rpcError: rpcFailure }), options }),
        rpcFailure
    );
    const cardFailure = new Error('Card lookup failed');
    await assert.rejects(
        fetchVisualPage({
            supabase: makeSupabase({ matches: [match(1, 'related')], ads: [], adsError: cardFailure }),
            options
        }),
        cardFailure
    );
});
