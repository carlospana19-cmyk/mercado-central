import test from 'node:test';
import assert from 'node:assert/strict';
import {
    appendVisualSearchParams,
    normalizeVisualValue,
    sortVisualAds,
    visualAttribute,
    visualMatchLabel,
    visualModelNearMatch,
    visualPatterns
} from '../visual-search-utils.js';

test('normalizes diacritics, whitespace, and punctuation in catalog values', () => {
    assert.equal(normalizeVisualValue(' KÍA,  SPORTAGE! '), 'kia sportage');
    assert.equal(visualAttribute({
        atributos_clave: '{"marca":"kia ","modelo":"SPORTAGE","color":"BLANCO"}'
    }, 'marca'), 'kia');
    assert.equal(visualAttribute({ atributos_clave: '{' }, 'modelo'), '');
});

test('allows only one-character model typos', () => {
    assert.equal(visualModelNearMatch('Sportage', 'Sportag'), true);
    assert.equal(visualModelNearMatch('Sportage', 'Soprtage'), false);
    assert.equal(visualModelNearMatch('Sportage', 'Picanto'), false);
});

test('keeps exact, candidate, and related groups intact when sorting by price', () => {
    const ads = [
        { id: 'exact-expensive', _visualMatch: 'exact', precio: 500 },
        { id: 'candidate-cheap', _visualMatch: 'candidate', precio: 1 },
        { id: 'related-cheapest', _visualMatch: 'related', precio: 0 },
        { id: 'exact-cheap', _visualMatch: 'exact', precio: 10 }
    ];

    assert.deepEqual(
        sortVisualAds(ads, 'price-asc').map(ad => ad.id),
        ['exact-cheap', 'exact-expensive', 'candidate-cheap', 'related-cheapest']
    );
    assert.deepEqual(
        sortVisualAds(ads, 'price-desc').map(ad => ad.id),
        ['exact-expensive', 'exact-cheap', 'candidate-cheap', 'related-cheapest']
    );
    assert.equal(visualMatchLabel('candidate'), 'Candidato, identidad no confirmada');
});

test('builds safe search patterns without trusting wildcard input', () => {
    assert.deepEqual(visualPatterns('Kia Sportage'), ['%Kia%Sportage%', '%kia%sportage%']);
    assert.deepEqual(visualPatterns('Kia* Sportage%'), ['%Kia%Sportage%', '%kia%sportage%']);
});

test('keeps photo identity only while the editable search phrase is unchanged', () => {
    const visualSearch = {
        texto_busqueda: 'Honda Civic',
        tipo_producto: 'sedán',
        marca: 'Honda',
        modelo: 'Civic',
        categoria: 'Vehículos',
        nivel_confianza: 'alta'
    };
    const params = new URLSearchParams();
    appendVisualSearchParams(params, 'Honda Civic', visualSearch);
    assert.equal(params.get('visual'), '1');
    assert.equal(params.get('visual_brand'), 'Honda');
    assert.equal(params.get('visual_model'), 'Civic');
    assert.equal(params.get('visual_category'), 'Vehículos');
    assert.equal(params.has('visual_year'), false);
    assert.equal(params.has('visual_color'), false);

    const edited = new URLSearchParams();
    appendVisualSearchParams(edited, 'Honda CR-V', visualSearch);
    assert.equal(edited.has('visual'), false);
});
