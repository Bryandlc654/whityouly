import { UnauthorizedException } from '@nestjs/common';

/** Códigos estables que la web usa para distinguir sesión vencida de un 401 de negocio. */
export const AUTH_ERROR_CODES = {
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  ACCOUNT_INACTIVE: 'ACCOUNT_INACTIVE',
} as const;

export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[keyof typeof AUTH_ERROR_CODES];

export function authUnauthorized(code: AuthErrorCode, message: string): UnauthorizedException {
  return new UnauthorizedException({ statusCode: 401, message, code });
}

export function sessionExpired(message = 'Sesión cerrada o expirada'): UnauthorizedException {
  return authUnauthorized(AUTH_ERROR_CODES.SESSION_EXPIRED, message);
}

export function accountInactive(message = 'La cuenta no está activa'): UnauthorizedException {
  return authUnauthorized(AUTH_ERROR_CODES.ACCOUNT_INACTIVE, message);
}
