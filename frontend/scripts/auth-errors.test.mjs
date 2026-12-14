import test from 'node:test';
import assert from 'node:assert/strict';
import { isSessionExpiredPayload, isSessionExpiredResponse } from '../src/lib/auth-errors.ts';

test('reconoce el código SESSION_EXPIRED', () => {
  assert.equal(isSessionExpiredPayload({ statusCode: 401, message: 'x', code: 'SESSION_EXPIRED' }), true);
});

test('otros 401 o sin código son de negocio', () => {
  assert.equal(isSessionExpiredPayload({ message: 'La contraseña actual no es correcta.' }), false);
  assert.equal(isSessionExpiredPayload({ code: 'ACCOUNT_INACTIVE' }), false);
  assert.equal(isSessionExpiredPayload(null), false);
  assert.equal(isSessionExpiredPayload([]), false);
});

test('isSessionExpiredResponse solo mira 401 con código de sesión', async () => {
  const expired = new Response(JSON.stringify({ code: 'SESSION_EXPIRED', message: 'sesión' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });
  assert.equal(await isSessionExpiredResponse(expired), true);
  assert.equal((await expired.json()).message, 'sesión');

  const business = new Response(JSON.stringify({ message: 'La contraseña actual no es correcta.' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });
  assert.equal(await isSessionExpiredResponse(business), false);
  assert.equal((await business.json()).message, 'La contraseña actual no es correcta.');

  assert.equal(await isSessionExpiredResponse(new Response('', { status: 401 })), false);
  assert.equal(await isSessionExpiredResponse(new Response('texto', { status: 401 })), false);
  assert.equal(
    await isSessionExpiredResponse(
      new Response(JSON.stringify({ code: 'SESSION_EXPIRED' }), { status: 403 }),
    ),
    false,
  );
});
