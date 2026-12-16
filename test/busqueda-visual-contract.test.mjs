import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
    MAX_IMAGE_BYTES,
    MAX_REQUEST_BYTES,
    InvalidProviderResponseError,
    VisualInputError,
    parseProviderSuggestion,
    readVisualRequest,
    validateImageDataUrl
} from '../supabase/functions/busqueda-visual-v2/validation.ts';

const validImage = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWMQqfjwH4QZYAwAUuwJ7SYuIloAAAAASUVORK5CYII=';

test('accepts a decodable image fixture and rejects malformed data URLs', async () => {
    const pngBytes = Buffer.from(validImage.split(',')[1], 'base64');
    const decoded = await sharp(pngBytes).raw().toBuffer({ resolveWithObject: true });
    assert.equal(decoded.info.width, 2);
    assert.equal(decoded.info.height, 2);
    assert.equal(validateImageDataUrl(validImage), validImage);
    assert.throws(() => validateImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), VisualInputError);
    assert.throws(() => validateImageDataUrl('data:image/jpeg;base64,***'), VisualInputError);
    assert.throws(() => validateImageDataUrl('data:image/jpeg;base64,/9j/'), VisualInputError);
    assert.throws(
        () => validateImageDataUrl(`data:image/jpeg;base64,${'A'.repeat(Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4)}`),
        error => error instanceof VisualInputError && error.status === 413
    );
});

test('limits streamed JSON bodies and validates the input object before provider use', async () => {
    const oversized = new Request('https://local.test', {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'content-length': String(MAX_REQUEST_BYTES + 1)
        },
        body: '{}'
    });
    await assert.rejects(readVisualRequest(oversized), error => error.status === 413);

    const streamedOversize = new Request('https://local.test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: new ReadableStream({
            start(controller) {
                controller.enqueue(new Uint8Array(MAX_REQUEST_BYTES));
                controller.enqueue(new Uint8Array(1));
                controller.close();
            }
        }),
        duplex: 'half'
    });
    await assert.rejects(readVisualRequest(streamedOversize), error => error.status === 413);

    const arrayBody = new Request('https://local.test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '[]'
    });
    await assert.rejects(readVisualRequest(arrayBody), VisualInputError);

    const badImage = new Request('https://local.test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ imagen: 'data:image/gif;base64,R0lGODlh' })
    });
    await assert.rejects(readVisualRequest(badImage), VisualInputError);
});

test('preserves the legacy response contract while validating optional identity fields', () => {
    assert.deepEqual(
        parseProviderSuggestion('{"texto_busqueda":"Honda Civic","categoria":"Vehículos"}'),
        { texto_busqueda: 'Honda Civic', categoria: 'Vehículos' }
    );
    assert.deepEqual(
        parseProviderSuggestion('{"texto_busqueda":"sedán","categoria":"Categoría arbitraria","tipo_producto":"sedán","marca":null,"modelo":null,"nivel_confianza":"media"}'),
        {
            texto_busqueda: 'sedán',
            categoria: '',
            tipo_producto: 'sedán',
            marca: null,
            modelo: null,
            nivel_confianza: 'media'
        }
    );
});

test('rejects invalid provider types, overlong fields, and confidence values', () => {
    for (const response of [
        '{"texto_busqueda":23,"categoria":"Vehículos"}',
        `{"texto_busqueda":"${'x'.repeat(81)}","categoria":"Vehículos"}`,
        '{"texto_busqueda":"sedán","categoria":"Vehículos","marca":4}',
        '{"texto_busqueda":"sedán","categoria":"Vehículos","nivel_confianza":"segura"}'
    ]) {
        assert.throws(() => parseProviderSuggestion(response), InvalidProviderResponseError);
    }
});
