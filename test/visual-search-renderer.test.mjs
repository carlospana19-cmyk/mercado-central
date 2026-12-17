import test from 'node:test';
import assert from 'node:assert/strict';
import { renderResultCards } from '../results-renderer.js';

test('photo results do not add match labels to cards', () => {
    const cards = ['1', '2', '3'].map(id => ({
        dataset: { adId: id },
        badges: [],
        querySelector() {
            return { prepend: badge => this.badges.push(badge) };
        }
    }));
    const container = {
        innerHTML: '',
        querySelectorAll: () => cards
    };
    const previousDocument = globalThis.document;
    globalThis.document = { createElement: () => ({ dataset: {} }) };
    try {
        renderResultCards(container, '<article>anuncios</article>', [
            { id: 1, _visualMatch: 'exact' },
            { id: 2, _visualMatch: 'candidate' },
            { id: 3, _visualMatch: 'related' }
        ]);
    } finally {
        globalThis.document = previousDocument;
    }

    assert.equal(container.innerHTML, '<article>anuncios</article>');
    assert.deepEqual(cards.map(card => card.badges.length), [0, 0, 0]);
});
