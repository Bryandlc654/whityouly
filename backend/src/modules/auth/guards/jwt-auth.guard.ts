import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { sessionExpired } from '../auth-error-codes';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  /**
   * Passport devuelve los fallos de firma/caducidad como errores genéricos sin
   * cuerpo. Se normalizan a `SESSION_EXPIRED` para que la web renueve el token
   * una vez; los 401 que ya traen un código propio (por ejemplo cuenta inactiva)
   * se conservan tal cual.
   */
  handleRequest<TUser = unknown>(
    err: unknown,
    user: TUser,
    info: unknown,
    context: ExecutionContext,
    status?: unknown,
  ): TUser {
    if (err instanceof UnauthorizedException) {
      throw err;
    }
    if (err) {
      throw sessionExpired('Token inválido');
    }
    if (!user) {
      throw sessionExpired('Sesión cerrada o expirada');
    }
    return super.handleRequest(err, user, info, context, status);
  }
}
