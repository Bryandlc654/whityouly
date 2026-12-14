import test from 'node:test';
import assert from 'node:assert/strict';
import { adminFetchWithDeps, withAttemptTimeout } from '../src/lib/admin-request.ts';

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

function deps(overrides = {}) {
  return {
    fetchWithAuth: async () => json(200, { ok: true }),
    waitForStepUp: async () => 'step-up-token',
    readStoredStepUp: () => null,
    storeStepUp: () => {},
    onMfaEnrollRequired: () => {},
    timeoutMs: 50,
    ...overrides,
  };
}

test('el reintento tras un step-up lento usa una señal nueva y no abortada', async () => {
  const signals = [];
  const tokens = [];
  let calls = 0;
  const options = deps({
    timeoutMs: 15,
    waitForStepUp: () =>
      new Promise((resolve) => {
        setTimeout(() => resolve('step-up-token'), 40);
      }),
    storeStepUp: (token) => tokens.push(token),
    fetchWithAuth: async (_input, init) => {
      calls += 1;
      signals.push(init.signal);
      if (calls === 1) return json(403, { code: 'STEP_UP_REQUIRED' });
      assert.equal(init.headers['x-step-up'], 'step-up-token');
      assert.equal(init.signal.aborted, false);
      return json(200, { ok: true });
    },
  });

  const response = await adminFetchWithDeps('/admin/test', {}, options);

  assert.equal(response.status, 200);
  assert.equal(calls, 2);
  assert.equal(tokens.length, 1);
  assert.notEqual(signals[0], signals[1]);
  assert.equal(signals[1].aborted, false);
});

test('cada intento se aborta por su propio timeout', async () => {
  const options = deps({
    timeoutMs: 20,
    fetchWithAuth: (_input, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener(
          'abort',
          () => reject(init.signal.reason),
          { once: true },
        );
      }),
  });

  await assert.rejects(
    adminFetchWithDeps('/admin/test', {}, options),
    (error) => error?.name === 'TimeoutError',
  );
});

test('una cancelación externa se propaga de inmediato', async () => {
  const controller = new AbortController();
  const timeout = withAttemptTimeout({ signal: controller.signal }, 5000);
  assert.equal(timeout.init.signal.aborted, false);
  controller.abort(new DOMException('Cancelado', 'AbortError'));
  assert.equal(timeout.init.signal.aborted, true);
  assert.equal(timeout.init.signal.reason?.name, 'AbortError');
  timeout.cleanup();
});

test('un 403 de negocio no abre step-up', async () => {
  let waitCalls = 0;
  const options = deps({
    waitForStepUp: async () => {
      waitCalls += 1;
      return null;
    },
    fetchWithAuth: async () => json(403, { code: 'FORBIDDEN' }),
  });
  const response = await adminFetchWithDeps('/admin/test', {}, options);
  assert.equal(response.status, 403);
  assert.equal(waitCalls, 0);
});

test('MFA_ENROLL_REQUIRED avisa a la UI y no espera step-up', async () => {
  let enroll = 0;
  let waitCalls = 0;
  const options = deps({
    onMfaEnrollRequired: () => {
      enroll += 1;
    },
    waitForStepUp: async () => {
      waitCalls += 1;
      return null;
    },
    fetchWithAuth: async () => json(403, { code: 'MFA_ENROLL_REQUIRED' }),
  });
  const response = await adminFetchWithDeps('/admin/test', {}, options);
  assert.equal(response.status, 403);
  assert.equal(enroll, 1);
  assert.equal(waitCalls, 0);
});
