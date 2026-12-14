import test from 'node:test';
import assert from 'node:assert/strict';
import { performLogout } from '../src/lib/logout-flow.ts';

function deps(overrides = {}) {
  const calls = { requests: 0, cleared: 0, failed: 0, sleeps: [] };
  return {
    calls,
    value: {
      request: async () => {
        calls.requests += 1;
        return new Response('{}', { status: 200 });
      },
      clearSession: () => {
        calls.cleared += 1;
      },
      emitFailed: () => {
        calls.failed += 1;
      },
      sleep: async (ms) => {
        calls.sleeps.push(ms);
      },
      ...overrides,
    },
  };
}

test('200 limpia la sesión sin reintentos', async () => {
  const { calls, value } = deps();
  assert.equal(await performLogout(false, value), true);
  assert.equal(calls.requests, 1);
  assert.equal(calls.cleared, 1);
  assert.equal(calls.failed, 0);
  assert.deepEqual(calls.sleeps, []);
});

test('204 y 401/403 cuentan como cierre confirmado', async () => {
  for (const status of [204, 401, 403]) {
    const { calls, value } = deps({
      request: async () => {
        calls.requests += 1;
        return new Response(status === 204 ? null : '{}', { status });
      },
    });
    assert.equal(await performLogout(false, value), true);
    assert.equal(calls.requests, 1);
    assert.equal(calls.cleared, 1);
    assert.equal(calls.failed, 0);
  }
});

test('error de red: 2 reintentos, evento y sesión intacta', async () => {
  const { calls, value } = deps({
    request: async () => {
      calls.requests += 1;
      throw new TypeError('Failed to fetch');
    },
  });
  assert.equal(await performLogout(false, value), false);
  assert.equal(calls.requests, 3);
  assert.deepEqual(calls.sleeps, [500, 1500]);
  assert.equal(calls.cleared, 0);
  assert.equal(calls.failed, 1);
});

test('500: mismos reintentos y no limpia sesión', async () => {
  const { calls, value } = deps({
    request: async () => {
      calls.requests += 1;
      return new Response('error', { status: 500 });
    },
  });
  assert.equal(await performLogout(true, value), false);
  assert.equal(calls.requests, 3);
  assert.deepEqual(calls.sleeps, [500, 1500]);
  assert.equal(calls.cleared, 0);
  assert.equal(calls.failed, 1);
});

test('un fallo seguido de éxito limpia y no emite evento', async () => {
  const { calls, value } = deps({
    request: async () => {
      calls.requests += 1;
      if (calls.requests === 1) throw new TypeError('offline');
      return new Response('', { status: 200 });
    },
  });
  assert.equal(await performLogout(false, value), true);
  assert.equal(calls.requests, 2);
  assert.deepEqual(calls.sleeps, [500]);
  assert.equal(calls.cleared, 1);
  assert.equal(calls.failed, 0);
});
