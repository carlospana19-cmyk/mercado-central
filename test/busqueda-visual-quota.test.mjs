import test from 'node:test';
import assert from 'node:assert/strict';
import {
    createVisualQuotaGuard,
    readVisualQuotaConfig
} from '../supabase/functions/busqueda-visual-v2/quota.ts';

const userId = 'cbedddaf-1226-4577-9328-d39caa9208d2';
const config = {
    supabaseUrl: 'https://project.supabase.co',
    anonKey: 'test-anon-key',
    serviceRoleKey: 'test-service-role-key',
    userDailyLimit: 5,
    globalDailyLimit: 100
};

function request(authorization) {
    return new Request('https://local.test/functions/v1/busqueda-visual', {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            ...(authorization ? { authorization } : {})
        },
        body: JSON.stringify({ imagen: 'test-only-image' })
    });
}

function authResponse(id = userId, status = 200) {
    return new Response(JSON.stringify(status === 200 ? { id } : { message: 'denied' }), {
        status,
        headers: { 'content-type': 'application/json' }
    });
}

test('requires explicit valid server limits and a root HTTPS Supabase URL', () => {
    const values = {
        SUPABASE_URL: config.supabaseUrl,
        SUPABASE_ANON_KEY: config.anonKey,
        SUPABASE_SERVICE_ROLE_KEY: config.serviceRoleKey,
        VISUAL_SEARCH_USER_DAILY_LIMIT: '5',
        VISUAL_SEARCH_GLOBAL_DAILY_LIMIT: '100'
    };
    assert.deepEqual(readVisualQuotaConfig(name => values[name]), config);
    assert.throws(() => readVisualQuotaConfig(name =>
        name === 'VISUAL_SEARCH_USER_DAILY_LIMIT' ? '0' : values[name]));
    assert.throws(() => readVisualQuotaConfig(name =>
        name === 'SUPABASE_URL' ? 'http://project.supabase.co' : values[name]));
    assert.throws(() => readVisualQuotaConfig(name =>
        name === 'VISUAL_SEARCH_GLOBAL_DAILY_LIMIT' ? undefined : values[name]));
});

test('validates the session server-side then reserves using service credentials and configured limits', async () => {
    const calls = [];
    const guard = createVisualQuotaGuard({
        getConfig: () => config,
        fetcher: async (url, options) => {
            calls.push({ url: String(url), options });
            return calls.length === 1
                ? authResponse()
                : Response.json([{ allowed: true }]);
        }
    });

    assert.deepEqual(await guard(request('Bearer user-session-token')), { allowed: true });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://project.supabase.co/auth/v1/user');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer user-session-token');
    assert.equal(calls[0].options.headers.apikey, config.anonKey);
    assert.equal(
        calls[1].url,
        'https://project.supabase.co/rest/v1/rpc/mc_reservar_cuota_busqueda_visual'
    );
    assert.equal(calls[1].options.headers.Authorization, `Bearer ${config.serviceRoleKey}`);
    assert.equal(calls[1].options.headers.apikey, config.serviceRoleKey);
    assert.deepEqual(JSON.parse(calls[1].options.body), {
        p_user_id: userId,
        p_user_daily_limit: 5,
        p_global_daily_limit: 100
    });
});

test('rejects visitors before quota reservation', async () => {
    let fetchCalls = 0;
    const guard = createVisualQuotaGuard({
        getConfig: () => config,
        fetcher: async () => {
            fetchCalls++;
            return authResponse();
        }
    });

    assert.deepEqual(await guard(request()), {
        allowed: false,
        reason: 'unauthenticated'
    });
    assert.equal(fetchCalls, 0);
});

test('rejects invalid or expired sessions without contacting the quota RPC', async () => {
    for (const response of [
        authResponse(null, 401),
        authResponse('not-a-user-id')
    ]) {
        let fetchCalls = 0;
        const guard = createVisualQuotaGuard({
            getConfig: () => config,
            fetcher: async () => {
                fetchCalls++;
                return response;
            }
        });
        assert.deepEqual(await guard(request('Bearer invalid-token')), {
            allowed: false,
            reason: 'unauthenticated'
        });
        assert.equal(fetchCalls, 1);
    }
});

test('maps atomic quota denial to a limit decision', async () => {
    const guard = createVisualQuotaGuard({
        getConfig: () => config,
        fetcher: async url => String(url).includes('/auth/v1/user')
            ? authResponse()
            : Response.json([{ allowed: false }])
    });

    assert.deepEqual(await guard(request('Bearer user-session-token')), {
        allowed: false,
        reason: 'limit'
    });
});

test('fails closed when session validation or quota storage is unavailable', async () => {
    for (const failedCall of ['auth', 'quota']) {
        let calls = 0;
        const guard = createVisualQuotaGuard({
            getConfig: () => config,
            fetcher: async () => {
                calls++;
                if (failedCall === 'auth' || calls === 2) {
                    return new Response('unavailable', { status: 503 });
                }
                return authResponse();
            }
        });

        await assert.rejects(
            guard(request('Bearer user-session-token')),
            /failed/
        );
    }
});
