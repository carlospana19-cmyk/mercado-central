import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

test('translates photo-search session and daily-quota messages', async () => {
    const translations = {};
    const source = await readFile(new URL('../i18n/en-ads.js', import.meta.url), 'utf8');

    runInNewContext(source, {
        mcI18nAdd(language, dictionary) {
            if (language === 'en') Object.assign(translations, dictionary);
        },
        mcI18nPattern() {}
    });

    assert.equal(
        translations['Inicia sesión para buscar con una foto.'],
        'Sign in to search with a photo.'
    );
    assert.equal(translations['Iniciar sesión'], 'Sign in');
    assert.equal(
        translations['No se pudo comprobar la sesión. Intenta de nuevo.'],
        "Couldn't verify your session. Please try again."
    );
    assert.equal(
        translations['Límite diario de búsqueda por foto alcanzado.'],
        'Daily photo-search limit reached.'
    );
});
