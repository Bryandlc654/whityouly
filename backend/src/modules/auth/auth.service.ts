import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { UsersService } from '../users/users.service';
import { JwtService } from '@nestjs/jwt';
import {
  RegisterDto,
  LoginDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  ResendVerificationDto,
  VerifyEmailCodeDto,
  MfaSetupDto,
  MfaEnableDto,
} from './dto/auth.dto';
import * as bcrypt from 'bcrypt';
import { MailService } from '../../common/mail/mail.service';
import { User } from '@prisma/client';
import { createHash, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import { env } from '../../config/env';
import { SessionsService } from './sessions.service';
import { PasswordBreachService } from './password-breach.service';
import { LoginAttemptsService } from './login-attempts.service';
import { AuthAuditService } from './auth-audit.service';
import { accountInactive, sessionExpired } from './auth-error-codes';
import { CooldownService } from '../../common/cooldown/cooldown.service';
import {
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  otpauthUrl,
  verifyTotp,
} from '../../common/security/totp';

// Hash de referencia (contraseña aleatoria) para igualar el tiempo de respuesta
// cuando el usuario no existe y evitar enumeración de cuentas por timing.
/** Vigencia y número de intentos del código de verificación de correo. */
const EMAIL_CODE_TTL_MS = 15 * 60_000;
const EMAIL_CODE_MAX_ATTEMPTS = 5;

/**
 * Ventana en la que un refresh token recién rotado se interpreta como una
 * carrera entre pestañas/dispositivos y no como un robo. Dos pestañas que
 * refrescan a la vez comparten la misma cookie: la segunda llega con un token
 * que la primera acaba de revocar. Sin esta ventana, ese caso normal cerraba
 * todas las sesiones de la persona.
 */
const REFRESH_RACE_GRACE_MS = 30_000;

const DUMMY_HASH ='$2b$12$VgDJYavMipaIb6jpsflBMGTdsOddUxJyjv8XXDC0dzuEqZfkbURu0';

export interface SessionMeta {
  ipAddress?: string | null;
  deviceInfo?: string | null;
}

interface TokenPayload {
  sub: string;
  email: string;
  sid?: string;
  type?: string;
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** Convierte duraciones tipo `15m`, `30d` a milisegundos. */
function durationToMs(value: string): number {
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?$/i.exec(value.trim());
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = (match[2] ?? 'ms').toLowerCase() as 'ms' | 's' | 'm' | 'h' | 'd' | 'w';
  const factors = {
    ms: 1,
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
    w: 604_800_000,
  };
  return Math.floor(amount * factors[unit]);
}

// Comparación en tiempo constante para hashes del mismo largo.
const safeEqual = (a: string, b: string): boolean => {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
};

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private sessionsService: SessionsService,
    private jwtService: JwtService,
    private mailService: MailService,
    private passwordBreachService: PasswordBreachService,
    private loginAttemptsService: LoginAttemptsService,
    private auditService: AuthAuditService,
    private cooldownService: CooldownService,
  ) {}

  async register(registerDto: RegisterDto) {
    const birthDate = this.assertAdult(registerDto.birthDate);
    await this.assertPasswordNotBreached(registerDto.password);

    // La respuesta es idéntica exista o no el correo: un 409 permitía averiguar
    // qué direcciones tienen cuenta. Si ya existe, no se envía nada y la
    // persona puede usar login o recuperación.
    const generic = {
      message: 'Cuenta creada. Por favor, revisa tu correo electrónico para verificarla.',
    };

    let user: User;
    try {
      user = await this.usersService.createUser({
        email: registerDto.email,
        passwordHash: registerDto.password,
        birthDate,
        termsAcceptedAt: new Date(),
      });
    } catch (error) {
      if (error instanceof ConflictException) {
        return generic;
      }
      throw error;
    }

    await this.sendVerificationEmail(user);
    return generic;
  }

  async login(loginDto: LoginDto, meta: SessionMeta = {}) {
    const ip = meta.ipAddress ?? 'unknown';
    const lockStatus = await this.loginAttemptsService.getStatus(loginDto.email, ip);
    if (lockStatus.locked) {
      await this.auditService.logAccountLocked({
        ip: meta.ipAddress,
        deviceInfo: meta.deviceInfo,
        reason: 'locked',
      });
      throw new UnauthorizedException(
        `Demasiados intentos fallidos. Inténtalo de nuevo en ${lockStatus.retryAfterSeconds} segundos.`,
      );
    }

    // Retardo progresivo por cuenta: frena el ataque distribuido sin dejar la
    // cuenta inaccesible para su dueño.
    if (lockStatus.delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, lockStatus.delayMs));
    }

    const user = await this.usersService.findByEmail(loginDto.email);

    // Comparamos siempre contra un hash válido para no filtrar si el correo existe.
    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );

    if (!user || !user.passwordHash || !isPasswordValid) {
      await this.loginAttemptsService.recordFailure(loginDto.email, ip);
      await this.auditService.logLoginFailure({
        userId: user?.id ?? null,
        ip: meta.ipAddress,
        deviceInfo: meta.deviceInfo,
        reason: 'invalid_credentials',
      });
      throw new UnauthorizedException('Credenciales inválidas');
    }

    // DELETION_PENDING sigue pudiendo entrar para consultar la fecha y cancelar
    // la baja. Los permisos administrativos, en cambio, exigen ACTIVE.
    if (user.status !== 'ACTIVE' && user.status !== 'DELETION_PENDING') {
      await this.auditService.logLoginFailure({
        userId: user.id,
        ip: meta.ipAddress,
        deviceInfo: meta.deviceInfo,
        reason: `status_${user.status.toLowerCase()}`,
      });
      throw new UnauthorizedException('Tu cuenta no está activa');
    }

    if (!user.isEmailVerified) {
      throw new UnauthorizedException('Por favor, verifica tu correo electrónico antes de iniciar sesión');
    }

    // Con MFA activo no se emite sesión todavía: se devuelve un desafío de
    // corta vida y el código se valida en /auth/mfa/verify-login.
    if (user.mfaEnabled) {
      const challengeToken = await this.jwtService.signAsync(
        { sub: user.id, type: 'mfa' },
        { secret: env.jwtSecret, expiresIn: '5m' },
      );
      return { mfaRequired: true as const, challengeToken };
    }

    // Éxito: limpiamos el contador de fallos y registramos el evento.
    await this.loginAttemptsService.reset(loginDto.email, ip);

    // Actualización transparente del costo del hash si la política cambió.
    if (this.usersService.isPasswordHashOutdated(user.passwordHash)) {
      await this.usersService.updatePassword(user.id, loginDto.password);
    }

    await this.auditService.logLoginSuccess({
      userId: user.id,
      ip: meta.ipAddress,
      deviceInfo: meta.deviceInfo,
    });

    return this.issueSession(user, meta);
  }

  async verifyMfaLogin(
    challengeToken: string,
    code: string,
    meta: SessionMeta = {},
  ) {
    let payload: TokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<TokenPayload>(challengeToken, {
        secret: env.jwtSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('El desafío de verificación expiró. Inicia sesión de nuevo.');
    }

    if (!payload.sub || payload.type !== 'mfa') {
      throw new UnauthorizedException('El desafío de verificación no es válido.');
    }

    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.mfaEnabled || !user.mfaSecret) {
      throw new UnauthorizedException('La verificación en dos pasos no está activa.');
    }
    if (user.status !== 'ACTIVE' && user.status !== 'DELETION_PENDING') {
      throw new UnauthorizedException('Tu cuenta no está activa');
    }

    // El desafío es un JWT sin estado, pero con el contador de fallos deja de
    // servir: el bloqueo (15 min por defecto) dura más que su vida (5 min).
    const mfaLock = await this.loginAttemptsService.getMfaStatus(user.id);
    if (mfaLock.locked) {
      throw new UnauthorizedException(
        `Demasiados códigos incorrectos. Inténtalo de nuevo en ${mfaLock.retryAfterSeconds} segundos.`,
      );
    }

    const result = await this.consumeMfaCode(user, code);
    if (!result.valid) {
      await this.loginAttemptsService.recordMfaFailure(user.id);
      throw new UnauthorizedException('Código de verificación incorrecto.');
    }

    await this.loginAttemptsService.resetMfa(user.id);
    await this.loginAttemptsService.reset(user.email, meta.ipAddress ?? 'unknown');
    await this.auditService.logLoginSuccess({
      userId: user.id,
      ip: meta.ipAddress,
      deviceInfo: meta.deviceInfo,
    });

    return this.issueSession(user, meta);
  }

  async mfaStatus(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('La cuenta ya no existe.');
    }
    return {
      enabled: user.mfaEnabled,
      recoveryCodesRemaining: user.mfaRecoveryCodes.length,
    };
  }

  /**
   * Genera un secreto nuevo. No queda activo hasta confirmarlo con un código.
   * Exige la contraseña actual: el token de acceso por sí solo no autoriza el
   * alta (una sesión robada podría enrolar su propio autenticador). Si MFA ya
   * está activo, además hay que demostrar que se tiene un código vigente.
   */
  async setupMfa(userId: string, dto: MfaSetupDto) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('La cuenta ya no existe.');
    }

    await this.assertCurrentPassword(user, dto.currentPassword);

    if (user.mfaEnabled) {
      if (!dto.code) {
        throw new BadRequestException(
          'Para reconfigurar la verificación en dos pasos, introduce un código actual.',
        );
      }
      if (!(await this.consumeMfaCode(user, dto.code)).valid) {
        throw new UnauthorizedException('Código de verificación incorrecto.');
      }
    }

    const secret = generateTotpSecret();
    const encrypted = encryptMfaSecret(secret);

    if (user.mfaEnabled) {
      // Reconfiguración: se conserva MFA activo (sin ventana de downgrade) y se
      // sustituye el secreto. Los códigos de recuperación actuales siguen
      // sirviendo hasta confirmar el nuevo autenticador.
      await this.usersService.replaceMfaSecret(user.id, encrypted);
    } else {
      await this.usersService.setMfaSecret(user.id, encrypted);
    }

    return {
      secret,
      otpauthUrl: otpauthUrl(user.email, secret),
    };
  }

  async enableMfa(
    userId: string,
    dto: MfaEnableDto,
    sessionId?: string,
    meta: SessionMeta = {},
  ) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('La cuenta ya no existe.');
    }

    await this.assertCurrentPassword(user, dto.currentPassword);

    if (!user.mfaSecret) {
      throw new BadRequestException('Primero genera el secreto de verificación.');
    }

    let secret: string;
    try {
      secret = decryptMfaSecret(user.mfaSecret);
    } catch {
      throw new BadRequestException('El secreto de verificación es inválido. Genera uno nuevo.');
    }
    if (!verifyTotp(secret, dto.code)) {
      throw new BadRequestException('El código no es válido. Revisa la hora de tu dispositivo.');
    }

    const wasEnabled = user.mfaEnabled;
    const recoveryCodes = generateRecoveryCodes();
    await this.usersService.enableMfa(
      user.id,
      recoveryCodes.map((item) => hashRecoveryCode(item)),
    );

    // Cualquier sesión abierta antes de activar MFA pudo ser el motivo de la
    // activación: se cierran las demás y se conserva la actual.
    if (sessionId) {
      await this.sessionsService.revokeAllForUserExcept(user.id, sessionId);
    } else {
      await this.sessionsService.revokeAllForUser(user.id);
    }

    await this.auditService.logMfaChanged({
      userId: user.id,
      ip: meta.ipAddress,
      deviceInfo: meta.deviceInfo,
      reason: wasEnabled ? 'reconfigured' : 'enabled',
    });

    return { recoveryCodes };
  }

  async disableMfa(userId: string, sessionId: string | undefined, password: string, code: string) {
    const user = await this.usersService.findById(userId);
    if (!user?.passwordHash || !user.mfaSecret) {
      throw new BadRequestException('La verificación en dos pasos no está activa.');
    }
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('La contraseña actual no es correcta.');
    }
    if (!(await this.consumeMfaCode(user, code)).valid) {
      throw new UnauthorizedException('Código de verificación incorrecto.');
    }

    await this.usersService.disableMfa(user.id);
    if (sessionId) {
      await this.sessionsService.revokeAllForUserExcept(user.id, sessionId);
    } else {
      await this.sessionsService.revokeAllForUser(user.id);
    }

    return { enabled: false };
  }

  /**
   * Regenera los códigos de recuperación sin desactivar MFA. Exige contraseña
   * actual y un código TOTP vigente; los códigos anteriores dejan de servir.
   */
  async regenerateRecoveryCodes(
    userId: string,
    dto: MfaEnableDto,
    meta: SessionMeta = {},
  ) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('La cuenta ya no existe.');
    }
    await this.assertCurrentPassword(user, dto.currentPassword);
    if (!user.mfaEnabled || !user.mfaSecret) {
      throw new BadRequestException('La verificación en dos pasos no está activa.');
    }

    let secret: string;
    try {
      secret = decryptMfaSecret(user.mfaSecret);
    } catch {
      throw new BadRequestException('El secreto de verificación es inválido. Genera uno nuevo.');
    }
    if (!verifyTotp(secret, dto.code)) {
      throw new BadRequestException('El código no es válido. Revisa la hora de tu dispositivo.');
    }

    const recoveryCodes = generateRecoveryCodes();
    await this.usersService.replaceRecoveryCodes(
      user.id,
      recoveryCodes.map((item) => hashRecoveryCode(item)),
    );
    await this.auditService.logMfaChanged({
      userId: user.id,
      ip: meta.ipAddress,
      deviceInfo: meta.deviceInfo,
      reason: 'recovery_codes_regenerated',
    });
    return { recoveryCodes };
  }

  /** Token breve que autoriza una acción administrativa destructiva. */
  async stepUp(userId: string, code: string) {
    const user = await this.usersService.findById(userId);
    if (!user?.mfaEnabled || !user.mfaSecret) {
      throw new ForbiddenException('Activa la verificación en dos pasos antes de continuar.');
    }

    if (!(await this.consumeMfaCode(user, code)).valid) {
      throw new UnauthorizedException('Código de verificación incorrecto.');
    }

    const stepUpToken = await this.jwtService.signAsync(
      { sub: userId, type: 'step-up' },
      { secret: env.jwtSecret, expiresIn: env.mfaStepUpExpiresIn },
    );

    return { stepUpToken, expiresInSeconds: 300 };
  }

  /**
   * Valida la contraseña de la cuenta para operaciones sensibles sobre MFA.
   * Se compara siempre contra un hash válido para no filtrar el estado de la
   * cuenta por tiempo de respuesta.
   */
  private async assertCurrentPassword(user: User, password: string): Promise<void> {
    if (typeof password !== 'string' || password === '') {
      throw new UnauthorizedException('La contraseña actual no es correcta.');
    }

    const isValid = await bcrypt.compare(password, user.passwordHash ?? DUMMY_HASH);
    if (!user.passwordHash || !isValid) {
      throw new UnauthorizedException('La contraseña actual no es correcta.');
    }
  }

  private async consumeMfaCode(
    user: User,
    code: string,
  ): Promise<{ valid: boolean }> {
    if (user.mfaSecret) {
      try {
        if (verifyTotp(decryptMfaSecret(user.mfaSecret), code)) {
          return { valid: true };
        }
      } catch {
        /* secreto corrupto: se intenta con el código de recuperación */
      }
    }

    const hash = hashRecoveryCode(code);
    if (user.mfaRecoveryCodes.includes(hash)) {
      const remaining = user.mfaRecoveryCodes.filter((item) => item !== hash);
      await this.usersService.replaceRecoveryCodes(user.id, remaining);
      return { valid: true };
    }

    return { valid: false };
  }

  async refresh(refreshToken: string, meta: SessionMeta = {}) {
    let payload: TokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<TokenPayload>(refreshToken, {
        secret: env.jwtRefreshSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw sessionExpired('Refresh token inválido o expirado');
    }

    if (payload.type !== 'refresh' || !payload.sid) {
      throw sessionExpired('Refresh token inválido o expirado');
    }

    const session = await this.sessionsService.findById(payload.sid);
    if (!session) {
      throw sessionExpired('Refresh token inválido o expirado');
    }

    // El token debe corresponder exactamente a la sesión (comparación en tiempo constante).
    if (!safeEqual(session.refreshToken, hashToken(refreshToken))) {
      throw sessionExpired('Refresh token inválido o expirado');
    }

    // Reutilización de un token ya rotado/revocado => posible robo:
    // revocamos todas las sesiones del usuario (respuesta defensiva). La única
    // excepción es una rotación de hace unos segundos: dos pestañas refrescando
    // a la vez comparten cookie y la segunda llega con un token recién rotado.
    // Un cierre por logout, cambio de contraseña o seguridad (`LOGOUT`,
    // `REVOKED`, `SECURITY`) nunca entra en la gracia.
    if (session.revokedAt) {
      const revokedAgoMs = Date.now() - session.revokedAt.getTime();
      const isBenignRace =
        session.revokedReason === 'ROTATED' && revokedAgoMs < REFRESH_RACE_GRACE_MS;

      if (!isBenignRace) {
        // Una sesión cerrada por logout, cambio de contraseña, baja o seguridad
        // no es un robo: solo se rechaza. Revocar todo aquí cerraba también las
        // sesiones nuevas del resto de dispositivos.
        if (session.revokedReason !== 'ROTATED') {
          throw sessionExpired('La sesión ya no está activa');
        }
        await this.sessionsService.revokeAllForUser(session.userId, 'SECURITY');
        await this.auditService.logTokenReuse({
          userId: session.userId,
          ip: meta.ipAddress,
          deviceInfo: meta.deviceInfo,
          reason: 'rotated_token_reuse',
        });
        throw sessionExpired('Refresh token reutilizado: sesiones revocadas por seguridad');
      }
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      throw sessionExpired('La sesión ha expirado');
    }

    const absoluteExpiresAt = session.absoluteExpiresAt ?? session.expiresAt;
    if (absoluteExpiresAt.getTime() <= Date.now()) {
      throw sessionExpired('La sesión ha expirado');
    }

    const user = await this.usersService.findById(session.userId);
    if (!user || (user.status !== 'ACTIVE' && user.status !== 'DELETION_PENDING')) {
      throw accountInactive('La cuenta no está activa');
    }

    // Rotación: se revoca la sesión actual y se emite una nueva, conservando el
    // tope absoluto para que la actividad no alargue la sesión indefinidamente.
    // Se marca `ROTATED`: es el único motivo que habilita la ventana de gracia.
    // Si ya estaba revocada (carrera benigna) no se vuelve a escribir
    // `revokedAt`: hacerlo reiniciaría la ventana en cada reintento.
    if (!session.revokedAt) {
      await this.sessionsService.revoke(session.id, 'ROTATED');
    }
    return this.issueSession(user, meta, absoluteExpiresAt);
  }

  async logout(refreshToken: string) {
    if (refreshToken) {
      await this.sessionsService.revokeByTokenHash(hashToken(refreshToken));
    }
    return { message: 'Sesión cerrada exitosamente.' };
  }

  async logoutAll(userId: string) {
    await this.sessionsService.revokeAllForUser(userId, 'LOGOUT');
    return { message: 'Todas las sesiones han sido cerradas.' };
  }

  async listSessions(userId: string, currentSessionId?: string) {
    const sessions = await this.sessionsService.listActiveForUser(userId);

    return sessions.map((session) => ({
      id: session.id,
      deviceInfo: session.deviceInfo,
      ipAddress: session.ipAddress,
      createdAt: session.createdAt,
      expiresAt: session.expiresAt,
      current: session.id === currentSessionId,
    }));
  }

  async revokeSession(
    userId: string,
    sessionId: string,
    currentSessionId?: string,
    meta: SessionMeta = {},
  ) {
    const revoked = await this.sessionsService.revokeIfOwned(sessionId, userId);
    if (!revoked) {
      // No existe, no es del usuario o ya estaba revocada: no revelamos cuál.
      throw new NotFoundException('Sesión no encontrada');
    }

    await this.auditService.logSessionRevoked({
      userId,
      ip: meta.ipAddress,
      deviceInfo: meta.deviceInfo,
      reason: sessionId === currentSessionId ? 'self' : 'other',
    });

    return { message: 'Sesión cerrada exitosamente.' };
  }

  async revokeOtherSessions(
    userId: string,
    currentSessionId?: string,
    meta: SessionMeta = {},
  ) {
    const revokedCount = currentSessionId
      ? await this.sessionsService.revokeAllForUserExcept(userId, currentSessionId)
      : await this.sessionsService.revokeAllForUser(userId);

    await this.auditService.logSessionRevoked({
      userId,
      ip: meta.ipAddress,
      deviceInfo: meta.deviceInfo,
      reason: 'others',
    });

    return {
      message: `Se cerraron ${revokedCount} sesiones en otros dispositivos.`,
      revokedCount,
    };
  }

  async verifyEmail(token: string) {
    if (!token) {
      throw new BadRequestException('El enlace de verificación es inválido o ha expirado');
    }

    // Primero se valida la firma; no se confía en el `sub` de un token sin
    // verificar. Después se comprueba que el token siga correspondiendo al
    // estado actual de la cuenta (uso único).
    let payload: TokenPayload & { ph?: string };
    try {
      payload = await this.jwtService.verifyAsync<TokenPayload & { ph?: string }>(token, {
        secret: env.jwtSecret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new BadRequestException('El enlace de verificación es inválido o ha expirado');
    }

    if (!payload.sub || payload.type !== 'email-verification') {
      throw new BadRequestException('El enlace de verificación es inválido o ha expirado');
    }

    const user = await this.usersService.findById(payload.sub);
    if (
      !user ||
      user.isEmailVerified ||
      payload.ph !== this.verificationState(user)
    ) {
      throw new BadRequestException(
        'El enlace de verificación es inválido, ya fue usado o ha expirado',
      );
    }

    await this.usersService.markEmailAsVerified(user.id);

    return { message: 'Correo verificado exitosamente. Ya puedes iniciar sesión.' };
  }

  /**
   * Verificación por código de 6 dígitos. El mensaje de error es el mismo para
   * correo inexistente, código incorrecto o vencido, para no filtrar cuentas.
   */
  async verifyEmailCode(dto: VerifyEmailCodeDto) {
    const invalid = 'El código es incorrecto o ha expirado.';
    const user = await this.usersService.findByEmail(dto.email);
    if (!user) {
      throw new BadRequestException(invalid);
    }
    // No se confirma si la cuenta ya estaba verificada antes de validar el
    // código: hacerlo permitía enumerar correos registrados.
    if (
      user.isEmailVerified ||
      !user.emailVerificationCodeHash ||
      !user.emailVerificationCodeExpiresAt ||
      user.emailVerificationCodeExpiresAt.getTime() < Date.now() ||
      user.emailVerificationAttempts >= EMAIL_CODE_MAX_ATTEMPTS
    ) {
      throw new BadRequestException(invalid);
    }

    const expected = Buffer.from(user.emailVerificationCodeHash, 'hex');
    const received = Buffer.from(this.hashEmailCode(user.id, dto.code), 'hex');
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
      await this.usersService.recordEmailVerificationFailure(user.id);
      throw new BadRequestException(invalid);
    }

    await this.usersService.markEmailAsVerified(user.id);
    return { message: 'Correo verificado exitosamente. Ya puedes iniciar sesión.' };
  }

  async resendVerification(dto: ResendVerificationDto) {
    const user = await this.usersService.findByEmail(dto.email);
    const message = 'Si el correo requiere verificación, se ha enviado un nuevo código.';

    if (!user || user.isEmailVerified) {
      return { message };
    }

    const cooldown = await this.cooldownService.consume(
      `email-verification:${user.id}`,
      env.emailResendCooldownMs,
    );
    if (!cooldown.allowed) {
      return { message };
    }

    await this.sendVerificationEmail(user);
    return { message };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const genericMessage = { message: 'Si el correo existe, se ha enviado un enlace de recuperación.' };

    const user = await this.usersService.findByEmail(dto.email);
    if (!user || !user.passwordHash) {
      // Por seguridad, devolvemos success incluso si no existe, para no filtrar emails
      return genericMessage;
    }

    // Cooldown por cuenta: evita el spam de correos a un mismo destinatario.
    const cooldown = await this.cooldownService.consume(
      `password-reset:${user.id}`,
      env.passwordResetCooldownMs,
    );
    if (!cooldown.allowed) {
      return genericMessage;
    }

    // Token con propósito explícito, firmado con un secreto ligado al hash actual:
    // si la contraseña cambia, el token queda invalidado automáticamente (uso único).
    const secret = env.jwtSecret + user.passwordHash;
    const token = await this.jwtService.signAsync(
      { sub: user.id, email: user.email, type: 'password-reset' },
      { secret, expiresIn: env.jwtPasswordResetExpiresIn },
    );

    const resetLink = `${env.frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;
    const language = await this.usersService.getLanguage(user.id);

    // Envío no bloqueante: la respuesta no depende del SMTP (evita filtrar por
    // tiempo si el correo existe) y no mantiene ocupado el request.
    this.dispatchMail(
      this.passwordResetMessage(user.email, language, resetLink),
      'correo de recuperación',
    );

    return genericMessage;
  }

  async resetPassword(dto: ResetPasswordDto) {
    await this.assertPasswordNotBreached(dto.newPassword);

    // Decodificamos para obtener el usuario; la firma se verifica después con
    // un secreto derivado del hash de contraseña actual.
    const decoded = this.jwtService.decode(dto.token) as { sub?: string; type?: string } | null;
    if (!decoded?.sub || decoded.type !== 'password-reset') {
      throw new BadRequestException('El token es inválido o ya expiró');
    }

    const user = await this.usersService.findById(decoded.sub);
    if (!user || !user.passwordHash) {
      throw new BadRequestException('El token es inválido o ya expiró');
    }

    const secret = env.jwtSecret + user.passwordHash;
    try {
      await this.jwtService.verifyAsync(dto.token, { secret, algorithms: ['HS256'] });
    } catch {
      throw new BadRequestException('El token es inválido, ya fue usado o expiró');
    }

    // Update condicional y atómico: si el hash ya cambió (token reutilizado en
    // paralelo), no actualiza y devolvemos error.
    const updated = await this.usersService.updatePasswordIfMatches(
      user.id,
      user.passwordHash,
      dto.newPassword,
    );
    if (!updated) {
      throw new BadRequestException('El token es inválido, ya fue usado o expiró');
    }

    // Cerramos todas las sesiones por seguridad tras un cambio de contraseña
    await this.sessionsService.revokeAllForUser(user.id);

    await this.auditService.logPasswordReset({
      userId: user.id,
      email: user.email,
    });

    await this.sendPasswordChangedEmail(user);

    return { message: 'Contraseña actualizada exitosamente. Ya puedes iniciar sesión.' };
  }

  private async issueSession(user: User, meta: SessionMeta, absoluteExpiresAt?: Date) {
    const sessionId = randomUUID();
    const basePayload = { sub: user.id, email: user.email, sid: sessionId };
    const now = Date.now();

    // Tope absoluto: se fija al iniciar sesión y se conserva en cada rotación.
    const absolute = absoluteExpiresAt ?? new Date(now + env.sessionAbsoluteDays * 86_400_000);
    const remainingMs = absolute.getTime() - now;
    if (remainingMs <= 0) {
      throw sessionExpired('La sesión ha expirado. Inicia sesión de nuevo.');
    }

    const accessToken = await this.jwtService.signAsync(
      { ...basePayload, type: 'access' },
      { expiresIn: env.jwtAccessExpiresIn },
    );

    // El refresh token nunca dura más que el tope absoluto de la sesión.
    const configuredRefreshMs = durationToMs(env.jwtRefreshExpiresIn);
    const refreshTtlMs = Math.min(
      configuredRefreshMs > 0 ? configuredRefreshMs : remainingMs,
      remainingMs,
    );
    const refreshExpiresInSeconds = Math.max(1, Math.floor(refreshTtlMs / 1_000));

    const refreshToken = await this.jwtService.signAsync(
      { ...basePayload, type: 'refresh' },
      { secret: env.jwtRefreshSecret, expiresIn: refreshExpiresInSeconds },
    );

    const refreshTokenExpiresAt = new Date(now + refreshExpiresInSeconds * 1_000);

    await this.sessionsService.create({
      id: sessionId,
      userId: user.id,
      refreshTokenHash: hashToken(refreshToken),
      expiresAt: refreshTokenExpiresAt,
      absoluteExpiresAt: absolute,
      ipAddress: meta.ipAddress ?? null,
      deviceInfo: meta.deviceInfo ?? null,
    });

    // Límite de sesiones activas por usuario (revoca las más antiguas).
    await this.sessionsService.enforceLimit(user.id, env.maxSessionsPerUser);

    return { accessToken, refreshToken, refreshTokenExpiresAt };
  }

  private async sendVerificationEmail(user: User) {
    const token = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        type: 'email-verification',
        ph: this.verificationState(user),
      },
      { secret: env.jwtSecret, expiresIn: env.jwtEmailVerificationExpiresIn },
    );
    const verifyLink = `${env.frontendUrl}/verify-email?token=${encodeURIComponent(token)}`;

    // Código de 6 dígitos (con ceros a la izquierda). Solo se guarda su hash.
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.usersService.setEmailVerificationCode(
      user.id,
      this.hashEmailCode(user.id, code),
      new Date(Date.now() + EMAIL_CODE_TTL_MS),
    );

    const language = await this.usersService.getLanguage(user.id);

    try {
      await this.mailService.sendMail(
        this.verificationEmailMessage(user.email, language, code, verifyLink),
      );
    } catch (e) {
      // No bloqueamos el registro por un fallo del proveedor de correo,
      // pero lo registramos para poder diagnosticarlo.
      console.error('Error enviando correo de verificación:', e instanceof Error ? e.message : 'error');
    }
  }

  private hashEmailCode(userId: string, code: string): string {
    return createHash('sha256').update(`${env.jwtSecret}:email-code:${userId}:${code}`).digest('hex');
  }

  // El secreto depende del estado de verificación: una vez verificado, el token
  // deja de ser válido (uso único) sin necesidad de almacenar el token en la BD.
  /**
   * Huella del estado que hace el enlace de un solo uso: al verificar el correo
   * (o cambiar la contraseña) deja de coincidir. No es un secreto; la firma sí.
   */
  private verificationState(user: Pick<User, 'passwordHash' | 'isEmailVerified'>): string {
    return createHash('sha256')
      .update(`${user.passwordHash ?? 'none'}:${user.isEmailVerified ? 'done' : 'pending'}`)
      .digest('hex')
      .slice(0, 32);
  }

  private async assertPasswordNotBreached(password: string) {
    const isBreached = await this.passwordBreachService.isBreached(password);
    if (isBreached) {
      throw new BadRequestException(
        'Esta contraseña apareció en filtraciones de datos conocidas. Por favor, elige una diferente.',
      );
    }
  }

  /** La edad y el consentimiento se validan en servidor, no solo en la UI. */
  private assertAdult(rawBirthDate: string): Date {
    const birthDate = new Date(rawBirthDate);
    if (Number.isNaN(birthDate.getTime())) {
      throw new BadRequestException('La fecha de nacimiento no es válida.');
    }

    const today = new Date();
    if (birthDate.getTime() > today.getTime()) {
      throw new BadRequestException('La fecha de nacimiento no es válida.');
    }

    let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
    const month = today.getUTCMonth() - birthDate.getUTCMonth();
    if (month < 0 || (month === 0 && today.getUTCDate() < birthDate.getUTCDate())) {
      age -= 1;
    }

    if (age < 18) {
      throw new BadRequestException(
        'Debes tener al menos 18 años para crear una cuenta en Withyouly.',
      );
    }

    return birthDate;
  }

  private async sendPasswordChangedEmail(user: User) {
    const language = await this.usersService.getLanguage(user.id);
    this.dispatchMail(
      this.passwordChangedMessage(user.email, language),
      'notificación de cambio de contraseña',
    );
  }

  private passwordResetMessage(
    to: string,
    language: 'es' | 'en',
    resetLink: string,
  ): { to: string; subject: string; text: string; html: string } {
    if (language === 'en') {
      return {
        to,
        subject: 'Whityouly - Password recovery',
        text: `Hello, you requested to reset your password. Open the following link (expires in 15 minutes): \n\n${resetLink}\n\nIf this wasn't you, ignore this email.`,
        html: `
          <h3>Password recovery</h3>
          <p>You requested to reset your password. Click the following button (expires in 15 minutes):</p>
          <a href="${resetLink}" style="padding: 10px 20px; background-color: #4648d4; color: white; text-decoration: none; border-radius: 5px;">Reset Password</a>
          <p>Or copy this link: <br/> ${resetLink}</p>
        `,
      };
    }

    return {
      to,
      subject: 'Whityouly - Recuperación de contraseña',
      text: `Hola, has solicitado restablecer tu contraseña. Ingresa al siguiente enlace (expira en 15 minutos): \n\n${resetLink}\n\nSi no fuiste tú, ignora este correo.`,
      html: `
          <h3>Recuperación de contraseña</h3>
          <p>Has solicitado restablecer tu contraseña. Haz clic en el siguiente botón (expira en 15 minutos):</p>
          <a href="${resetLink}" style="padding: 10px 20px; background-color: #4648d4; color: white; text-decoration: none; border-radius: 5px;">Restablecer Contraseña</a>
          <p>O copia este enlace: <br/> ${resetLink}</p>
        `,
    };
  }

  private verificationEmailMessage(
    to: string,
    language: 'es' | 'en',
    code: string,
    verifyLink: string,
  ): { to: string; subject: string; text: string; html: string } {
    if (language === 'en') {
      return {
        to,
        subject: `${code} is your Withyouly verification code`,
        text:
          `Welcome to Withyouly.\n\nYour verification code is: ${code}\n\n` +
          `It expires in 15 minutes. You can also verify your account with this link:\n${verifyLink}\n\n` +
          'If you did not create an account, ignore this email.',
        html: `
          <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; color: #151b2d;">
            <h2 style="margin: 0 0 8px; color: #5b3df5;">Welcome to Withyouly</h2>
            <p style="margin: 0 0 24px; color: #4a5068;">Just one step left. Enter this code to verify your email:</p>
            <div style="font-size: 36px; font-weight: 700; letter-spacing: 10px; text-align: center; padding: 18px 0; background: #f1edff; border-radius: 14px; color: #151b2d;">${code}</div>
            <p style="margin: 16px 0 28px; font-size: 14px; color: #6b7184;">The code expires in 15 minutes.</p>
            <p style="margin: 0 0 12px; font-size: 14px; color: #4a5068;">Prefer a link? You can also verify from here:</p>
            <a href="${verifyLink}" style="display: inline-block; padding: 12px 22px; background-color: #5b3df5; color: #ffffff; text-decoration: none; border-radius: 10px; font-weight: 600;">Verify my account</a>
            <p style="margin: 28px 0 0; font-size: 12px; color: #9aa0b2;">If you did not create a Withyouly account, ignore this email.</p>
          </div>
        `,
      };
    }

    return {
      to,
      subject: `${code} es tu código de verificación de Withyouly`,
      text:
        `Bienvenido a Withyouly.\n\nTu código de verificación es: ${code}\n\n` +
        `Vence en 15 minutos. También puedes verificar tu cuenta con este enlace:\n${verifyLink}\n\n` +
        'Si no creaste una cuenta, ignora este correo.',
      html: `
          <div style="font-family: Arial, Helvetica, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 24px; color: #151b2d;">
            <h2 style="margin: 0 0 8px; color: #5b3df5;">Bienvenido a Withyouly</h2>
            <p style="margin: 0 0 24px; color: #4a5068;">Solo falta un paso. Ingresa este código para verificar tu correo:</p>
            <div style="font-size: 36px; font-weight: 700; letter-spacing: 10px; text-align: center; padding: 18px 0; background: #f1edff; border-radius: 14px; color: #151b2d;">${code}</div>
            <p style="margin: 16px 0 28px; font-size: 14px; color: #6b7184;">El código vence en 15 minutos.</p>
            <p style="margin: 0 0 12px; font-size: 14px; color: #4a5068;">¿Prefieres un enlace? También puedes verificar desde aquí:</p>
            <a href="${verifyLink}" style="display: inline-block; padding: 12px 22px; background-color: #5b3df5; color: #ffffff; text-decoration: none; border-radius: 10px; font-weight: 600;">Verificar mi cuenta</a>
            <p style="margin: 28px 0 0; font-size: 12px; color: #9aa0b2;">Si no creaste una cuenta en Withyouly, ignora este correo.</p>
          </div>
        `,
    };
  }

  private passwordChangedMessage(
    to: string,
    language: 'es' | 'en',
  ): { to: string; subject: string; text: string; html: string } {
    if (language === 'en') {
      return {
        to,
        subject: 'Whityouly - Your password was updated',
        text: 'The password for your account was reset successfully. If this wasn\'t you, reset your password immediately and contact support.',
        html: `
          <h3>Password updated</h3>
          <p>The password for your account was reset successfully.</p>
          <p>If this wasn't you, reset your password immediately and contact support.</p>
        `,
      };
    }

    return {
      to,
      subject: 'Whityouly - Tu contraseña fue actualizada',
      text: 'La contraseña de tu cuenta fue restablecida correctamente. Si no fuiste tú, restablece tu contraseña de inmediato y contacta a soporte.',
      html: `
          <h3>Contraseña actualizada</h3>
          <p>La contraseña de tu cuenta fue restablecida correctamente.</p>
          <p>Si no fuiste tú, restablece tu contraseña de inmediato y contacta a soporte.</p>
        `,
    };
  }

  private dispatchMail(
    message: { to: string; subject: string; text: string; html: string },
    label: string,
  ): void {
    void this.mailService.sendMail(message).catch((error: Error) => {
      console.error(`Error enviando ${label}:`, error.message);
    });
  }
}
