import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { JwtAuthGuard } from './jwt-auth.guard';
import { accountInactive } from '../auth-error-codes';

const context = {} as ExecutionContext;

function responseOf(run: () => unknown) {
  try {
    run();
    throw new Error('Debió lanzar UnauthorizedException');
  } catch (error) {
    expect(error).toBeInstanceOf(UnauthorizedException);
    return (error as UnauthorizedException).getResponse();
  }
}

describe('JwtAuthGuard · códigos de sesión', () => {
  const guard = new JwtAuthGuard();

  it('normaliza un token expirado/inválido de Passport a SESSION_EXPIRED', () => {
    expect(responseOf(() => guard.handleRequest(new Error('jwt expired'), null, null, context))).toMatchObject({
      statusCode: 401,
      code: 'SESSION_EXPIRED',
    });
  });

  it('normaliza la ausencia de usuario a SESSION_EXPIRED', () => {
    expect(responseOf(() => guard.handleRequest(null, null, null, context))).toMatchObject({
      statusCode: 401,
      code: 'SESSION_EXPIRED',
    });
  });

  it('conserva el código ACCOUNT_INACTIVE lanzado por la estrategia', () => {
    expect(
      responseOf(() => guard.handleRequest(accountInactive('La cuenta no está activa'), null, null, context)),
    ).toMatchObject({
      statusCode: 401,
      code: 'ACCOUNT_INACTIVE',
      message: 'La cuenta no está activa',
    });
  });

  it('no añade código a los 401 de negocio (contraseña/MFA)', () => {
    expect(
      new UnauthorizedException('La contraseña actual no es correcta.').getResponse(),
    ).toEqual({ message: 'La contraseña actual no es correcta.', error: 'Unauthorized', statusCode: 401 });
  });
});
