import test from 'node:test';
import assert from 'node:assert/strict';
import { createVisualSearchHandler } from '../supabase/functions/busqueda-visual-v2/handler.ts';

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWMQqfjwH4QZYAwAUuwJ7SYuIloAAAAASUVORK5CYII=';

function request(body = { imagen: image }, options = {}) {
    return new Request('https://local.test/functions/v1/busqueda-visual', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        ...options
    });
}

function providerResponse(content, status = 200) {
    return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify(content) } }]
    }), { status, headers: { 'content-type': 'application/json' } });
}

function handler(fetcher, options = {}) {
    return createVisualSearchHandler({
        getApiKey: () => 'test-only-key',
        fetcher,
        reserveQuota: async () => ({ allowed: true }),
        ...options
    });
}

test('returns the complete structured identity through the handler', async () => {
    const handle = handler(async () => providerResponse({
        texto_busqueda: 'Honda Civic',
        categoria: 'Vehículos',
        tipo_producto: 'sedán',
        marca: 'Honda',
        modelo: 'Civic',
        nivel_confianza: 'alta'
    }));

    const response = await handle(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        ok: true,
        texto_busqueda: 'Honda Civic',
        categoria: 'Vehículos',
        tipo_producto: 'sedán',
        marca: 'Honda',
        modelo: 'Civic',
        nivel_confianza: 'alta'
    });
});

test('preserves null brand and model without inventing identity', async () => {
    const handle = handler(async () => providerResponse({
        texto_busqueda: 'sedán',
        categoria: 'Vehículos',
        tipo_producto: 'sedán',
        marca: null,
        modelo: null,
        nivel_confianza: 'baja'
    }));

    const result = await (await handle(request())).json();
    assert.equal(result.marca, null);
    assert.equal(result.modelo, null);
    assert.equal(result.nivel_confianza, 'baja');
});

test('rejects invalid input without calling the provider', async () => {
    let providerCalls = 0;
    const handle = handler(async () => {
        providerCalls++;
        return providerResponse({});
    });

    const response = await handle(request({ imagen: 'data:image/jpeg;base64,AQID' }));
    assert.equal(response.status, 400);
    assert.equal(providerCalls, 0);
});

test('fails closed without a server quota guard before calling the provider', async () => {
    let providerCalls = 0;
    const handle = createVisualSearchHandler({
        getApiKey: () => 'test-only-key',
        fetcher: async () => {
            providerCalls++;
            return providerResponse({});
        }
    });

    const response = await handle(request());
    assert.equal(response.status, 503);
    assert.equal(providerCalls, 0);
});

test('does not call the provider when the server quota denies a request', async () => {
    let providerCalls = 0;
    const handle = handler(async () => {
        providerCalls++;
        return providerResponse({});
    }, { reserveQuota: async () => ({ allowed: false, reason: 'limit' }) });

    const response = await handle(request());
    assert.equal(response.status, 429);
    assert.equal(providerCalls, 0);
});

test('requires an authenticated session before calling the provider', async () => {
    let providerCalls = 0;
    const handle = handler(async () => {
        providerCalls++;
        return providerResponse({});
    }, {
        reserveQuota: async () => ({ allowed: false, reason: 'unauthenticated' })
    });

    const response = await handle(request());
    assert.equal(response.status, 401);
    assert.match((await response.json()).error, /Inicia sesión/);
    assert.equal(providerCalls, 0);
});

test('fails closed when quota reservation errors', async () => {
    let providerCalls = 0;
    const handle = handler(async () => {
        providerCalls++;
        return providerResponse({});
    }, { reserveQuota: async () => { throw new Error('test store unavailable'); } });

    const response = await handle(request());
    assert.equal(response.status, 503);
    assert.equal(providerCalls, 0);
});

test('fails closed on an invalid quota decision', async () => {
    let providerCalls = 0;
    const handle = handler(async () => {
        providerCalls++;
        return providerResponse({});
    }, { reserveQuota: async () => ({ allowed: 'yes' }) });

    const response = await handle(request());
    assert.equal(response.status, 503);
    assert.equal(providerCalls, 0);
});

test('keeps provider error bodies out of the public response', async () => {
    const handle = handler(async () => new Response('sensitive provider quota response', {
        status: 429
    }));

    const response = await handle(request());
    const body = await response.text();
    assert.equal(response.status, 502);
    assert.match(body, /No se pudo completar la búsqueda por foto/);
    assert.doesNotMatch(body, /sensitive provider quota response/);
});

test('aborts upstream fetch and returns a timeout response', async () => {
    let upstreamAborted = false;
    const handle = handler((_url, options) => new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => {
            upstreamAborted = true;
            reject(new DOMException('Aborted', 'AbortError'));
        }, { once: true });
    }), { upstreamTimeoutMs: 5 });

    const response = await handle(request());
    assert.equal(response.status, 504);
    assert.equal(upstreamAborted, true);
});

test('propagates request cancellation to upstream and returns 499', async () => {
    let startProvider;
    const providerStarted = new Promise(resolve => { startProvider = resolve; });
    let upstreamSignal;
    const handle = handler((_url, options) => {
        upstreamSignal = options.signal;
        startProvider();
        return new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => {
                reject(new DOMException('Aborted', 'AbortError'));
            }, { once: true });
        });
    });
    const controller = new AbortController();
    const responsePromise = handle(request({ imagen: image }, { signal: controller.signal }));

    await providerStarted;
    controller.abort();

    const response = await responsePromise;
    assert.equal(response.status, 499);
    assert.equal(upstreamSignal.aborted, true);
});

test('times out a stalled request body before calling the provider', async () => {
    let providerCalls = 0;
    const handle = handler(async () => {
        providerCalls++;
        return providerResponse({});
    }, { bodyTimeoutMs: 5 });
    const stalledRequest = new Request('https://local.test/functions/v1/busqueda-visual', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: new ReadableStream({ start() {} }),
        duplex: 'half'
    });

    const response = await handle(stalledRequest);
    assert.equal(response.status, 408);
    assert.equal(providerCalls, 0);
});
