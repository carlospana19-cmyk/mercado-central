import { RESULTS_PER_PAGE } from '../results-order.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../results-logic.js', import.meta.url), 'utf8');
const controller = source.slice(
    source.indexOf('// --- PAGINACIÓN ---'),
    source.indexOf('// --- FUNCIONES DE RENDERIZADO ---')
);

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
    return { promise, resolve, reject };
}

function fixture({ counts = false } = {}) {
    const requests = [];
    const countsPending = [];
    const renders = [];
    const errors = [];
    const fields = {
        'price-min': { value: '' },
        'price-max': { value: '' },
        'sort-select': { value: 'recent' }
    };
    const window = { location: { search: '?visual=1&visual_type=sedan' } };
    const document = {
        getElementById: id => fields[id],
        querySelectorAll: () => []
    };
    const supabase = {
        from() {
            const query = {
                select() { return query; },
                eq() { return query; },
                then(resolve, reject) {
                    const pending = deferred();
                    countsPending.push(pending);
                    return pending.promise.then(resolve, reject);
                }
            };
            return query;
        }
    };
    const context = {
        RESULTS_PER_PAGE,
        window, document, URLSearchParams, supabase,
        DEFAULT_CATEGORIES: counts ? [{ id: 1, parent_id: null, nombre: 'Fixture' }] : [],
        fetchVisualPage: options => {
            const pending = deferred();
            requests.push({ ...pending, options });
            return pending.promise;
        },
        displayFilteredProducts: products => renders.push(products.map(ad => ad.id)),
        displaySubcategoryFilters() {},
        updateSummary() {},
        updateVisualSummary() {},
        displayVisualPaginationControls() {},
        displayPaginationControls() {},
        displayError: message => errors.push(message),
        console: { error() {} }
    };
    const api = vm.runInNewContext(`${controller}
        ({
            loadAndFilterResults,
            resetVisualPagination,
            setPage: value => { currentPage = value; },
            setCursors: value => { visualPageCursors = value; },
            getCursors: () => visualPageCursors
        })`, context);
    return { api, requests, countsPending, renders, errors, fields };
}

const page = (id, cursor = null) => ({
    ads: [{ id }], totalCount: 20, hasNext: Boolean(cursor), nextCursor: cursor
});

test('a late page response cannot overwrite new filters, cards or cursors', async () => {
    const f = fixture();
    f.api.setPage(2);
    f.api.setCursors([null, { id: 'old-cursor' }]);
    const old = f.api.loadAndFilterResults();
    assert.equal(f.requests[0].options.cursor.id, 'old-cursor');

    f.fields['price-min'].value = '500';
    f.api.resetVisualPagination();
    const fresh = f.api.loadAndFilterResults();
    const newCursor = { id: 'new-cursor' };
    f.requests[1].resolve(page('new', newCursor));
    await fresh;
    f.requests[0].resolve(page('old', { id: 'wrong-cursor' }));
    await old;

    assert.deepEqual(f.renders, [['new']]);
    assert.equal(f.api.getCursors()[1], newCursor);
    assert.equal(f.api.getCursors().length, 2);
});

test('a stale failure cannot replace a newer successful result', async () => {
    const f = fixture();
    const old = f.api.loadAndFilterResults();
    f.fields['sort-select'].value = 'price-asc';
    f.api.resetVisualPagination();
    const fresh = f.api.loadAndFilterResults();
    f.requests[1].resolve(page('new'));
    await fresh;
    f.requests[0].reject(new Error('old error'));
    await old;
    assert.deepEqual(f.renders, [['new']]);
    assert.deepEqual(f.errors, []);
});

test('a response superseded during secondary counts cannot render or update cursors', async () => {
    const f = fixture({ counts: true });
    const old = f.api.loadAndFilterResults();
    f.requests[0].resolve(page('old', { id: 'old' }));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(f.countsPending.length, 1);
    f.fields['price-max'].value = '1000';
    f.api.resetVisualPagination();
    const fresh = f.api.loadAndFilterResults();
    f.requests[1].resolve(page('new', { id: 'new' }));
    await new Promise(resolve => setImmediate(resolve));
    f.countsPending[1].resolve({ count: 1 });
    await fresh;
    f.countsPending[0].resolve({ count: 1 });
    await old;
    assert.deepEqual(f.renders, [['new']]);
    assert.equal(f.api.getCursors()[1].id, 'new');
});

test('a missing later-page cursor is an explicit error, not a first-page query', async () => {
    const f = fixture();
    f.api.setPage(2);
    await f.api.loadAndFilterResults();
    assert.equal(f.requests.length, 0);
    assert.equal(f.errors.length, 1);
});

test('visual summary reports the displayed page size and global total in Spanish and English', async () => {
    const patterns = [];
    vm.runInNewContext(
        await readFile(new URL('../i18n/en-ads.js', import.meta.url), 'utf8'),
        {
            mcI18nAdd() {},
            mcI18nPattern(language, pattern, translate) {
                if (language === 'en') patterns.push({ pattern, translate });
            }
        }
    );
    const translate = text => {
        for (const { pattern, translate: handler } of patterns) {
            const match = text.match(pattern);
            if (match) return handler(match);
        }
        return text;
    };
    const snippet = source.slice(
        source.indexOf('function translateResults('),
        source.indexOf('function updateSummary(')
    );
    const summary = { textContent: '' };
    const container = { prepend() {} };
    const window = {};
    const document = {
        getElementById: id => id === 'results-summary' ? summary : container,
        createElement: () => ({ style: {} })
    };
    const update = vm.runInNewContext(`${snippet}\nupdateVisualSummary`, { window, document });
    const ads = Array.from({ length: 12 }, () => ({ _visualMatch: 'related' }));
    const params = new URLSearchParams('visual_type=sedan');
    update(ads, params, 42);
    assert.equal(summary.textContent, 'Mostrados 12 de 42 anuncios.');
    window.mcI18n = { t: translate };
    update(ads, params, 42);
    assert.equal(summary.textContent, 'Showing 12 of 42 ads.');
    assert.equal(translate('Página 2 · 42 anuncios'), 'Page 2 · 42 ads');
    window.mcI18n = null;
    update([], params, 0);
    assert.equal(summary.textContent, 'No encontramos coincidencias para sedan. Prueba otra foto o cambia los filtros.');
    window.mcI18n = { t: translate };
    update([], params, 0);
    assert.equal(summary.textContent, "We couldn't find matches for sedan. Try another photo or change the filters.");
});

test('rerendering category counts preserves selected filters for the next page', () => {
    const snippet = source.slice(
        source.indexOf('function displaySubcategoryFilters('),
        source.indexOf('function displayFilteredProducts(')
    );
    const previous = [{ value: 'Vehículos', checked: true }];
    const next = [{ value: 'Vehículos', checked: false }, { value: 'Hogar', checked: false }];
    const container = {
        innerHTML: '',
        querySelectorAll(selector) {
            return selector.endsWith(':checked') ? previous : next;
        }
    };
    const display = vm.runInNewContext(`${snippet}\ndisplaySubcategoryFilters`, {
        window: { location: { search: '' } },
        document: { getElementById: id => id === 'subcategory-filter-container' ? container : null },
        URLSearchParams,
        esc: value => value
    });
    display([{ nombre: 'Vehículos', count: 4 }, { nombre: 'Hogar', count: 2 }]);
    assert.equal(next[0].checked, true);
    assert.equal(next[1].checked, false);
});
