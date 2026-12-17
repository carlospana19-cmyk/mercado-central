import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { appendVisualSearchParams } from '../visual-search-utils.js';

const source = await readFile(new URL('../busqueda-visual.js', import.meta.url), 'utf8');
const importStatement = 'import { appendVisualSearchParams } from "./visual-search-utils.js";';
assert.ok(source.includes(importStatement));
const script = source.replace(importStatement, '');

async function waitFor(predicate) {
    for (let i = 0; i < 100; i++) {
        if (predicate()) return;
        await new Promise(resolve => setImmediate(resolve));
    }
    throw new Error('Timed out waiting for photo search');
}

function fixture({ session = true, response, pending = false } = {}) {
    const requests = [];
    let resolveResponse;
    const responsePromise = pending
        ? new Promise(resolve => { resolveResponse = resolve; })
        : Promise.resolve(response);
    const document = { readyState: 'complete' };

    class Element {
        constructor(tag) {
            this.tagName = tag;
            this.style = {};
            this.children = [];
            this.listeners = {};
            this.value = '';
        }
        appendChild(child) { child.parentElement = this; this.children.push(child); return child; }
        remove() {
            if (this.parentElement) {
                this.parentElement.children = this.parentElement.children.filter(child => child !== this);
            }
        }
        setAttribute(name, value) { this[name] = value; }
        addEventListener(name, callback) { this.listeners[name] = callback; }
        dispatch(name, event = {}) { this.listeners[name]?.(event); }
        click() { this.clicks = (this.clicks || 0) + 1; this.dispatch('click'); }
        focus() { document.activeElement = this; }
        closest() { return this.parentElement; }
        querySelector(selector) {
            if (selector !== '#bv-cancelar') return null;
            const button = new Element('button');
            button.id = 'bv-cancelar';
            return this.appendChild(button);
        }
        getContext() { return { drawImage() {} }; }
        toDataURL() { return 'data:image/jpeg;base64,fixture'; }
    }

    document.body = new Element('body');
    const field = document.body.appendChild(new Element('div'));
    const input = field.appendChild(new Element('input'));
    input.id = 'mainSearchInput';
    input.value = 'búsqueda escrita';
    document.activeElement = input;
    document.contains = () => true;
    document.createElement = tag => new Element(tag);
    document.createTextNode = text => ({ textContent: text });
    document.getElementById = id => {
        function find(element) {
            if (element.id === id) return element;
            for (const child of element.children || []) {
                const match = find(child);
                if (match) return match;
            }
            return null;
        }
        return find(document.body);
    };

    const window = {
        location: { href: '' },
        addEventListener() {},
        supabase: {
            auth: {
                getSession: async () => ({
                    data: { session: session ? { access_token: 'test-token' } : null },
                    error: null
                })
            }
        }
    };
    class FakeImage {
        constructor() { this.naturalWidth = this.width = 2; this.naturalHeight = this.height = 2; }
        set src(_value) { queueMicrotask(() => this.onload()); }
    }
    const context = {
        window, document, appendVisualSearchParams, URLSearchParams, AbortController,
        URL: { createObjectURL: () => 'blob:fixture', revokeObjectURL() {} },
        Image: FakeImage,
        getComputedStyle: () => ({ position: 'static' }),
        fetch: (url, options) => { requests.push({ url, options }); return responsePromise; },
        setTimeout: (callback, ms) => {
            const timer = setTimeout(callback, ms);
            timer.unref();
            return timer;
        },
        clearTimeout
    };
    vm.runInNewContext(script, context);

    return {
        window, document, input, requests, resolveResponse,
        async ready() {
            await waitFor(() => document.getElementById('btn-camara-bv'));
            await new Promise(resolve => setImmediate(resolve));
        },
        selectPhoto() {
            const file = document.getElementById('bv-file');
            file.files = [{ type: 'image/png', size: 10 }];
            file.dispatch('change');
        }
    };
}

function serverResponse(data, status = 200) {
    return { status, ok: status >= 200 && status < 300, json: async () => data };
}

test('authenticated photo opens visual results without editing or confirmation', async () => {
    const f = fixture({ response: serverResponse({
        ok: true, texto_busqueda: 'Honda Civic', tipo_producto: 'sedan',
        marca: 'Honda', modelo: 'Civic', categoria: 'Vehículos', nivel_confianza: 'alta'
    }) });
    await f.ready();
    f.selectPhoto();
    await waitFor(() => f.window.location.href);

    const url = new URL(f.window.location.href, 'https://example.test/');
    assert.equal(url.pathname, '/resultados.html');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
        visual: '1', visual_type: 'sedan', visual_brand: 'Honda', visual_model: 'Civic',
        visual_confidence: 'alta', visual_category: 'Vehículos'
    });
    assert.equal(f.input.value, 'búsqueda escrita');
    assert.equal(f.document.getElementById('bv-confirmacion'), null);
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].options.headers.Authorization, 'Bearer test-token');
});

test('photo without identity falls back to type and low confidence', async () => {
    const f = fixture({ response: serverResponse({
        ok: true, texto_busqueda: 'bicicleta', categoria: 'Deportes'
    }) });
    await f.ready();
    f.selectPhoto();
    await waitFor(() => f.window.location.href);
    const params = new URL(f.window.location.href, 'https://example.test/').searchParams;
    assert.equal(params.get('visual_type'), 'bicicleta');
    assert.equal(params.get('visual_confidence'), 'baja');
    assert.equal(params.get('visual_category'), 'Deportes');
    assert.equal(params.has('visual_brand'), false);
    assert.equal(params.has('visual_model'), false);
});

test('guest is invited to sign in without opening a picker or sending a photo', async () => {
    const f = fixture({ session: false });
    await f.ready();
    f.document.getElementById('btn-camara-bv').click();
    assert.equal(f.document.getElementById('bv-file').clicks, undefined);
    assert.ok(f.document.body.children.some(child =>
        child.children?.some(item => item.textContent?.includes('Inicia sesión'))));
    assert.equal(f.requests.length, 0);
    assert.equal(f.window.location.href, '');
});

test('cancelled request cannot navigate even if a late response arrives', async () => {
    const f = fixture({ pending: true });
    await f.ready();
    f.selectPhoto();
    await waitFor(() => f.requests.length === 1);
    f.document.getElementById('bv-cancelar').click();
    f.resolveResponse(serverResponse({ ok: true, texto_busqueda: 'bicicleta' }));
    await waitFor(() => !f.document.getElementById('btn-camara-bv').disabled);
    assert.equal(f.requests.length, 1);
    assert.equal(f.window.location.href, '');
    assert.equal(f.input.value, 'búsqueda escrita');
});

test('server errors and invalid responses do not navigate', async () => {
    for (const response of [
        serverResponse({ ok: false, error: 'Error de prueba' }, 500),
        serverResponse({ ok: true })
    ]) {
        const f = fixture({ response });
        await f.ready();
        f.selectPhoto();
        await waitFor(() => f.requests.length === 1 &&
            !f.document.getElementById('btn-camara-bv').disabled);
        assert.equal(f.window.location.href, '');
        assert.ok(f.document.body.children.some(child => child.role === 'alert'));
        assert.equal(f.requests.length, 1);
    }
});
