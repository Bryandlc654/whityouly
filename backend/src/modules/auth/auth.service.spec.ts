import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException, UnauthorizedException, ConflictException } from '@nestjs/common';
import { createHash } from 'crypto';
import { AuthService } from './auth.service.js';
import { UsersService } from '../users/users.service.js';
import { SessionsService } from './sessions.service.js';
import { PasswordBreachService } from './password-breach.service.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { AuthAuditService } from './auth-audit.service.js';
import { CooldownService } from '../../common/cooldown/cooldown.service.js';
import { JwtService } from '@nestjs/jwt';
import { MailService } from '../../common/mail/mail.service.js';
import * as bcrypt from 'bcrypt';
import {
  encryptMfaSecret,
  generateTotpSecret,
  hashRecoveryCode,
  totpCode,
} from '../../common/security/totp.js';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MfaEnableDto, MfaSetupDto } from './dto/auth.dto.js';

interface Mocks {
  usersService: {
    createUser: ReturnType<typeof vi.fn>;
    findByEmail: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    updatePassword: ReturnType<typeof vi.fn>;
    updatePasswordIfMatches: ReturnType<typeof vi.fn>;
    markEmailAsVerified: ReturnType<typeof vi.fn>;
    setEmailVerificationCode: ReturnType<typeof vi.fn>;
    recordEmailVerificationFailure: ReturnType<typeof vi.fn>;
    replaceRecoveryCodes: ReturnType<typeof vi.fn>;
    setMfaSecret: ReturnType<typeof vi.fn>;
    replaceMfaSecret: ReturnType<typeof vi.fn>;
    enableMfa: ReturnType<typeof vi.fn>;
    disableMfa: ReturnType<typeof vi.fn>;
    getLanguage: ReturnType<typeof vi.fn>;
  };
  sessionsService: {
    create: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
    revokeByTokenHash: ReturnType<typeof vi.fn>;
    revokeAllForUser: ReturnType<typeof vi.fn>;
    enforceLimit: ReturnType<typeof vi.fn>;
    deleteExpired: ReturnType<typeof vi.fn>;
    listActiveForUser: ReturnType<typeof vi.fn>;
    revokeIfOwned: ReturnType<typeof vi.fn>;
    revokeAllForUserExcept: ReturnType<typeof vi.fn>;
  };
  passwordBreachService: { isBreached: ReturnType<typeof vi.fn> };
  loginAttemptsService: {
    getStatus: ReturnType<typeof vi.fn>;
    recordFailure: ReturnType<typeof vi.fn>;
    reset: ReturnType<typeof vi.fn>;
    getMfaStatus: ReturnType<typeof vi.fn>;
    recordMfaFailure: ReturnType<typeof vi.fn>;
    resetMfa: ReturnType<typeof vi.fn>;
  };
  auditService: {
    logLoginSuccess: ReturnType<typeof vi.fn>;
    logLoginFailure: ReturnType<typeof vi.fn>;
    logAccountLocked: ReturnType<typeof vi.fn>;
    logPasswordReset: ReturnType<typeof vi.fn>;
    logTokenReuse: ReturnType<typeof vi.fn>;
    logSessionRevoked: ReturnType<typeof vi.fn>;
    logMfaChanged: ReturnType<typeof vi.fn>;
  };
  cooldownService: { consume: ReturnType<typeof vi.fn> };
  jwtService: {
    signAsync: ReturnType<typeof vi.fn>;
    verifyAsync: ReturnType<typeof vi.fn>;
    decode: ReturnType<typeof vi.fn>;
  };
  mailerService: { sendMail: ReturnType<typeof vi.fn> };
}

describe('AuthService', () => {
  let service: AuthService;
  let mocks: Mocks;

  beforeEach(async () => {
    mocks = {
      usersService: {
        createUser: vi.fn(),
        findByEmail: vi.fn(),
        findById: vi.fn(),
        updatePassword: vi.fn(),
        updatePasswordIfMatches: vi.fn().mockResolvedValue(true),
        markEmailAsVerified: vi.fn(),
        setEmailVerificationCode: vi.fn().mockResolvedValue(undefined),
        recordEmailVerificationFailure: vi.fn().mockResolvedValue(1),
        replaceRecoveryCodes: vi.fn().mockResolvedValue(undefined),
        setMfaSecret: vi.fn().mockResolvedValue(undefined),
        replaceMfaSecret: vi.fn().mockResolvedValue(undefined),
        enableMfa: vi.fn().mockResolvedValue(undefined),
        disableMfa: vi.fn().mockResolvedValue(undefined),
        getLanguage: vi.fn().mockResolvedValue('es'),
      },
      sessionsService: {
        create: vi.fn().mockResolvedValue({}),
        findById: vi.fn(),
        revoke: vi.fn(),
        revokeByTokenHash: vi.fn(),
        revokeAllForUser: vi.fn(),
        enforceLimit: vi.fn().mockResolvedValue(0),
        deleteExpired: vi.fn().mockResolvedValue(0),
        listActiveForUser: vi.fn().mockResolvedValue([]),
        revokeIfOwned: vi.fn().mockResolvedValue(true),
        revokeAllForUserExcept: vi.fn().mockResolvedValue(2),
      },
      passwordBreachService: { isBreached: vi.fn().mockResolvedValue(false) },
      loginAttemptsService: {
        getStatus: vi.fn().mockResolvedValue({ locked: false, retryAfterSeconds: 0, delayMs: 0 }),
        recordFailure: vi.fn().mockResolvedValue(undefined),
        reset: vi.fn().mockResolvedValue(undefined),
        getMfaStatus: vi.fn().mockResolvedValue({ locked: false, retryAfterSeconds: 0, delayMs: 0 }),
        recordMfaFailure: vi.fn().mockResolvedValue(undefined),
        resetMfa: vi.fn().mockResolvedValue(undefined),
      },
      auditService: {
        logLoginSuccess: vi.fn().mockResolvedValue(undefined),
        logLoginFailure: vi.fn().mockResolvedValue(undefined),
        logAccountLocked: vi.fn().mockResolvedValue(undefined),
        logPasswordReset: vi.fn().mockResolvedValue(undefined),
        logTokenReuse: vi.fn().mockResolvedValue(undefined),
        logSessionRevoked: vi.fn().mockResolvedValue(undefined),
        logMfaChanged: vi.fn().mockResolvedValue(undefined),
      },
      cooldownService: {
        consume: vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 }),
      },
      jwtService: {
        signAsync: vi.fn().mockResolvedValue('signed-token'),
        verifyAsync: vi.fn(),
        decode: vi.fn().mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 3600 }),
      },
      mailerService: { sendMail: vi.fn().mockResolvedValue(undefined) },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UsersService, useValue: mocks.usersService },
        { provide: SessionsService, useValue: mocks.sessionsService },
        { provide: PasswordBreachService, useValue: mocks.passwordBreachService },
        { provide: LoginAttemptsService, useValue: mocks.loginAttemptsService },
        { provide: AuthAuditService, useValue: mocks.auditService },
        { provide: CooldownService, useValue: mocks.cooldownService },
        { provide: JwtService, useValue: mocks.jwtService },
        { provide: MailService, useValue: mocks.mailerService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('registra al usuario, envía el correo de verificación y NO devuelve tokens', async () => {
    mocks.usersService.createUser.mockResolvedValue({ id: 'user-1', email: 'user@example.com' });

    const result = await service.register({
      email: 'user@example.com',
      password: 'Secret123',
      birthDate: '1990-01-01',
      acceptTerms: true,
    } as any);

    expect(mocks.usersService.createUser).toHaveBeenCalledWith({
      email: 'user@example.com',
      passwordHash: 'Secret123',
      birthDate: new Date('1990-01-01'),
      termsAcceptedAt: expect.any(Date),
    });
    expect(mocks.mailerService.sendMail).toHaveBeenCalledTimes(1);
    expect(result).not.toHaveProperty('accessToken');
    expect(result).not.toHaveProperty('refreshToken');
    expect(result.message).toContain('Cuenta creada');
  });

  it('rechaza el registro si la contraseña está filtrada', async () => {
    mocks.passwordBreachService.isBreached.mockResolvedValue(true);

    await expect(
      service.register({
      email: 'user@example.com',
      password: 'Secret123',
      birthDate: '1990-01-01',
      acceptTerms: true,
    } as any),
    ).rejects.toThrow();
    expect(mocks.usersService.createUser).not.toHaveBeenCalled();
  });

  it('rechaza el registro de una persona menor de edad', async () => {
    const nearlyAdult = new Date();
    nearlyAdult.setUTCFullYear(nearlyAdult.getUTCFullYear() - 17);

    await expect(
      service.register({
        email: 'menor@example.com',
        password: 'Secret123',
        birthDate: nearlyAdult.toISOString().slice(0, 10),
        acceptTerms: true,
      } as any),
    ).rejects.toThrow(/18 años/);
    expect(mocks.usersService.createUser).not.toHaveBeenCalled();
  });

  it('no revela si el correo ya está registrado', async () => {
    mocks.usersService.createUser.mockRejectedValue(new ConflictException('ya existe'));

    const result = await service.register({
      email: 'user@example.com',
      password: 'Secret123',
      birthDate: '1990-01-01',
      acceptTerms: true,
    });

    expect(result.message).toContain('Cuenta creada');
    expect(mocks.mailerService.sendMail).not.toHaveBeenCalled();
  });

  it('revoca todas las sesiones al reutilizar un refresh token rotado fuera de la ventana de gracia', async () => {
    mocks.jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'user@example.com',
      sid: 'session-1',
      type: 'refresh',
    });
    mocks.sessionsService.findById.mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      // El hash almacenado coincide con el token presentado, pero la sesión fue
      // rotada hace más de la ventana de gracia.
      refreshToken: createHash('sha256').update('refresh-token').digest('hex'),
      revokedAt: new Date(Date.now() - 60_000),
      revokedReason: 'ROTATED',
      expiresAt: new Date(Date.now() + 60_000),
      absoluteExpiresAt: new Date(Date.now() + 86_400_000),
    });

    await expect(service.refresh('refresh-token')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(mocks.sessionsService.revokeAllForUser).toHaveBeenCalledWith('user-1', 'SECURITY');
    expect(mocks.auditService.logTokenReuse).toHaveBeenCalled();
    expect(mocks.sessionsService.create).not.toHaveBeenCalled();
  });

  it('trata como carrera benigna un refresh en los 30 s posteriores a la rotación', async () => {
    const absoluteExpiresAt = new Date(Date.now() + 10 * 86_400_000);
    mocks.jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'user@example.com',
      sid: 'session-1',
      type: 'refresh',
    });
    mocks.sessionsService.findById.mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      refreshToken: createHash('sha256').update('refresh-token').digest('hex'),
      revokedAt: new Date(Date.now() - 5_000),
      revokedReason: 'ROTATED',
      expiresAt: new Date(Date.now() + 60_000),
      absoluteExpiresAt,
    });
    mocks.usersService.findById.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      status: 'ACTIVE',
    });

    const result = await service.refresh('refresh-token');

    expect(result.accessToken).toBeDefined();
    expect(mocks.sessionsService.revokeAllForUser).not.toHaveBeenCalled();
    expect(mocks.auditService.logTokenReuse).not.toHaveBeenCalled();
    // No se reescribe `revokedAt`: eso reiniciaría la ventana en cada reintento.
    expect(mocks.sessionsService.revoke).not.toHaveBeenCalled();
    expect(mocks.sessionsService.create.mock.calls[0][0].absoluteExpiresAt).toEqual(
      absoluteExpiresAt,
    );
  });

  it('no aplica la gracia a una sesión cerrada por logout, aunque sea reciente', async () => {
    mocks.jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'user@example.com',
      sid: 'session-1',
      type: 'refresh',
    });
    mocks.sessionsService.findById.mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      refreshToken: createHash('sha256').update('refresh-token').digest('hex'),
      revokedAt: new Date(Date.now() - 1_000),
      revokedReason: 'LOGOUT',
      expiresAt: new Date(Date.now() + 60_000),
      absoluteExpiresAt: new Date(Date.now() + 86_400_000),
    });

    await expect(service.refresh('refresh-token')).rejects.toBeInstanceOf(UnauthorizedException);
    // Un cierre legítimo no es un robo: no debe tumbar las sesiones nuevas.
    expect(mocks.sessionsService.revokeAllForUser).not.toHaveBeenCalled();
    expect(mocks.auditService.logTokenReuse).not.toHaveBeenCalled();
    expect(mocks.sessionsService.create).not.toHaveBeenCalled();
  });

  it('no aplica la gracia a una sesión cerrada por seguridad', async () => {
    mocks.jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'user@example.com',
      sid: 'session-1',
      type: 'refresh',
    });
    mocks.sessionsService.findById.mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      refreshToken: createHash('sha256').update('refresh-token').digest('hex'),
      revokedAt: new Date(Date.now() - 1_000),
      revokedReason: 'SECURITY',
      expiresAt: new Date(Date.now() + 60_000),
      absoluteExpiresAt: new Date(Date.now() + 86_400_000),
    });

    await expect(service.refresh('refresh-token')).rejects.toBeInstanceOf(UnauthorizedException);
    // Igual que el logout: la sesión ya estaba revocada, no hay alarma global.
    expect(mocks.sessionsService.revokeAllForUser).not.toHaveBeenCalled();
    expect(mocks.sessionsService.create).not.toHaveBeenCalled();
  });

  it('rechaza un refresh token que no corresponde a la sesión', async () => {
    mocks.jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'user@example.com',
      sid: 'session-1',
      type: 'refresh',
    });
    mocks.sessionsService.findById.mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      refreshToken: 'hash-de-otro-token',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(service.refresh('refresh-token')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(mocks.sessionsService.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('conserva el tope absoluto de la sesión al rotar el refresh token', async () => {
    const absoluteExpiresAt = new Date(Date.now() + 10 * 86_400_000);
    const tokenHash = createHash('sha256').update('refresh-token').digest('hex');

    mocks.jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'user@example.com',
      sid: 'session-1',
      type: 'refresh',
    });
    mocks.sessionsService.findById.mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      refreshToken: tokenHash,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86_400_000),
      absoluteExpiresAt,
    });
    mocks.usersService.findById.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      status: 'ACTIVE',
    });

    await service.refresh('refresh-token');

    const created = mocks.sessionsService.create.mock.calls[0][0];
    expect(created.absoluteExpiresAt).toEqual(absoluteExpiresAt);
    expect(created.expiresAt.getTime()).toBeLessThanOrEqual(absoluteExpiresAt.getTime());
    expect(mocks.sessionsService.revoke).toHaveBeenCalledWith('session-1', 'ROTATED');
  });

  it('rechaza una sesión cuyo tope absoluto ya venció', async () => {
    const tokenHash = createHash('sha256').update('refresh-token').digest('hex');

    mocks.jwtService.verifyAsync.mockResolvedValue({
      sub: 'user-1',
      email: 'user@example.com',
      sid: 'session-1',
      type: 'refresh',
    });
    mocks.sessionsService.findById.mockResolvedValue({
      id: 'session-1',
      userId: 'user-1',
      refreshToken: tokenHash,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86_400_000),
      absoluteExpiresAt: new Date(Date.now() - 1_000),
    });

    await expect(service.refresh('refresh-token')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(mocks.sessionsService.create).not.toHaveBeenCalled();
  });

  it('bloquea el login cuando la cuenta supera los intentos fallidos', async () => {
    mocks.loginAttemptsService.getStatus.mockResolvedValue({
      locked: true,
      retryAfterSeconds: 120,
    });

    await expect(
      service.login({ email: 'user@example.com', password: 'Secret123' } as any),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(mocks.auditService.logAccountLocked).toHaveBeenCalled();
    expect(mocks.usersService.findByEmail).not.toHaveBeenCalled();
  });

  it('registra el fallo y responde con un error genérico', async () => {
    mocks.usersService.findByEmail.mockResolvedValue(null);

    await expect(
      service.login({ email: 'user@example.com', password: 'Secret123' } as any),
    ).rejects.toThrow('Credenciales inválidas');

    expect(mocks.loginAttemptsService.recordFailure).toHaveBeenCalledWith(
      'user@example.com',
      'unknown',
    );
    expect(mocks.auditService.logLoginFailure).toHaveBeenCalled();
  });

  describe('verificación MFA', () => {
    const mfaUser = (overrides: Record<string, unknown> = {}) => ({
      id: 'user-1',
      email: 'user@example.com',
      status: 'ACTIVE',
      mfaEnabled: true,
      // Secreto cifrado de mentira: el descifrado falla y la verificación cae al
      // código de recuperación, que es lo que ejercitan estas pruebas.
      mfaSecret: 'encrypted-secret',
      mfaRecoveryCodes: [],
      ...overrides,
    });

    beforeEach(() => {
      mocks.jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', type: 'mfa' });
      mocks.usersService.findById.mockResolvedValue(mfaUser());
    });

    it('bloquea la verificación cuando la cuenta acumula fallos', async () => {
      mocks.loginAttemptsService.getMfaStatus.mockResolvedValue({
        locked: true,
        retryAfterSeconds: 600,
        delayMs: 0,
      });

      await expect(service.verifyMfaLogin('challenge', '123456')).rejects.toThrow(
        /Demasiados códigos/,
      );
      expect(mocks.loginAttemptsService.recordMfaFailure).not.toHaveBeenCalled();
      expect(mocks.sessionsService.create).not.toHaveBeenCalled();
    });

    it('cuenta el código incorrecto para poder bloquear el desafío', async () => {
      await expect(service.verifyMfaLogin('challenge', '123456')).rejects.toThrow(
        'Código de verificación incorrecto.',
      );

      expect(mocks.loginAttemptsService.recordMfaFailure).toHaveBeenCalledWith('user-1');
      expect(mocks.sessionsService.create).not.toHaveBeenCalled();
    });

    it('un código válido limpia los fallos y emite la sesión', async () => {
      const code = 'ABCD-EFGH';
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({ mfaRecoveryCodes: [hashRecoveryCode(code)] }),
      );

      const result = await service.verifyMfaLogin('challenge', code);

      expect(result.accessToken).toBeDefined();
      expect(mocks.loginAttemptsService.resetMfa).toHaveBeenCalledWith('user-1');
      expect(mocks.usersService.replaceRecoveryCodes).toHaveBeenCalled();
      expect(mocks.sessionsService.create).toHaveBeenCalled();
    });
  });

  it('restablece la contraseña, revoca sesiones y notifica por correo', async () => {
    mocks.jwtService.decode.mockReturnValue({ sub: 'user-1', type: 'password-reset' });
    mocks.jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', type: 'password-reset' });
    mocks.usersService.findById.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: 'old-hash',
    });

    const result = await service.resetPassword({
      token: 'reset-token',
      newPassword: 'NewSecret123',
    } as any);

    expect(mocks.usersService.updatePasswordIfMatches).toHaveBeenCalledWith(
      'user-1',
      'old-hash',
      'NewSecret123',
    );
    expect(mocks.sessionsService.revokeAllForUser).toHaveBeenCalledWith('user-1');
    expect(mocks.auditService.logPasswordReset).toHaveBeenCalled();
    expect(mocks.mailerService.sendMail).toHaveBeenCalled();
    expect(result.message).toContain('Contraseña actualizada');
  });

  it('rechaza un token de recuperación ya usado (update condicional falla)', async () => {
    mocks.jwtService.decode.mockReturnValue({ sub: 'user-1', type: 'password-reset' });
    mocks.jwtService.verifyAsync.mockResolvedValue({ sub: 'user-1', type: 'password-reset' });
    mocks.usersService.findById.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: 'old-hash',
    });
    mocks.usersService.updatePasswordIfMatches.mockResolvedValue(false);

    await expect(
      service.resetPassword({ token: 'reset-token', newPassword: 'NewSecret123' } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mocks.sessionsService.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('no revela si el correo existe en forgot-password', async () => {
    mocks.usersService.findByEmail.mockResolvedValue(null);

    const result = await service.forgotPassword({ email: 'nadie@example.com' } as any);

    expect(mocks.mailerService.sendMail).not.toHaveBeenCalled();
    expect(result.message).toContain('Si el correo existe');
  });

  it('envía la recuperación en inglés cuando la preferencia es en', async () => {
    mocks.usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: 'hash',
    });
    mocks.usersService.getLanguage.mockResolvedValue('en');

    await service.forgotPassword({ email: 'user@example.com' } as any);

    const mail = mocks.mailerService.sendMail.mock.calls[0][0];
    expect(mail.subject).toBe('Whityouly - Password recovery');
    expect(mail.text).toContain('reset your password');
    expect(mail.html).toContain('Reset Password');
  });

  it('mantiene la recuperación en español para cualquier otra preferencia', async () => {
    mocks.usersService.findByEmail.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      passwordHash: 'hash',
    });
    mocks.usersService.getLanguage.mockResolvedValue('es');

    await service.forgotPassword({ email: 'user@example.com' } as any);

    const mail = mocks.mailerService.sendMail.mock.calls[0][0];
    expect(mail.subject).toBe('Whityouly - Recuperación de contraseña');
    expect(mail.text).toContain('restablecer tu contraseña');
    expect(mail.html).toContain('Restablecer Contraseña');
  });

  it('marca la sesión actual al listar sesiones', async () => {
    mocks.sessionsService.listActiveForUser.mockResolvedValue([
      { id: 'current', deviceInfo: 'dev', ipAddress: '1.2.3.4', createdAt: new Date(), expiresAt: new Date() },
      { id: 'other', deviceInfo: null, ipAddress: null, createdAt: new Date(), expiresAt: new Date() },
    ]);

    const sessions = await service.listSessions('user-1', 'current');

    expect(sessions).toHaveLength(2);
    expect(sessions[0].current).toBe(true);
    expect(sessions[1].current).toBe(false);
  });

  it('devuelve 404 si la sesión a cerrar no pertenece al usuario', async () => {
    mocks.sessionsService.revokeIfOwned.mockResolvedValue(false);

    await expect(service.revokeSession('user-1', 'session-x', 'current')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(mocks.auditService.logSessionRevoked).not.toHaveBeenCalled();
  });

  it('revoca las demás sesiones conservando la actual', async () => {
    mocks.sessionsService.revokeAllForUserExcept.mockResolvedValue(3);

    const result = await service.revokeOtherSessions('user-1', 'current');

    expect(mocks.sessionsService.revokeAllForUserExcept).toHaveBeenCalledWith('user-1', 'current');
    expect(result.revokedCount).toBe(3);
  });
  describe('verificación por código', () => {
    const codeFromMail = () => {
      const subject: string = mocks.mailerService.sendMail.mock.calls[0][0].subject;
      return subject.slice(0, 6);
    };
    const storedHash = () => mocks.usersService.setEmailVerificationCode.mock.calls[0][1] as string;

    beforeEach(async () => {
      mocks.usersService.createUser.mockResolvedValue({ id: 'user-1', email: 'user@example.com', passwordHash: 'h', isEmailVerified: false });
      await service.register({
        email: 'user@example.com',
        password: 'Secret123',
        birthDate: '1990-01-01',
        acceptTerms: true,
      } as any);
    });

    it('envía un código de 6 dígitos y guarda solo su hash', () => {
      const code = codeFromMail();
      expect(code).toMatch(/^\d{6}$/);
      expect(storedHash()).not.toContain(code);
      expect(mocks.mailerService.sendMail.mock.calls[0][0].text).toContain(code);
    });

    it('verifica el correo con el código correcto', async () => {
      mocks.usersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        isEmailVerified: false,
        emailVerificationCodeHash: storedHash(),
        emailVerificationCodeExpiresAt: new Date(Date.now() + 60_000),
        emailVerificationAttempts: 0,
      });
      const result = await service.verifyEmailCode({ email: 'user@example.com', code: codeFromMail() });
      expect(mocks.usersService.markEmailAsVerified).toHaveBeenCalledWith('user-1');
      expect(result.message).toContain('verificado');
    });

    it('rechaza un código incorrecto y cuenta el intento', async () => {
      const wrong = codeFromMail() === '000000' ? '111111' : '000000';
      mocks.usersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        isEmailVerified: false,
        emailVerificationCodeHash: storedHash(),
        emailVerificationCodeExpiresAt: new Date(Date.now() + 60_000),
        emailVerificationAttempts: 0,
      });
      await expect(service.verifyEmailCode({ email: 'user@example.com', code: wrong })).rejects.toThrow();
      expect(mocks.usersService.recordEmailVerificationFailure).toHaveBeenCalledWith('user-1');
      expect(mocks.usersService.markEmailAsVerified).not.toHaveBeenCalled();
    });

    it('rechaza un código vencido aunque sea correcto', async () => {
      mocks.usersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        isEmailVerified: false,
        emailVerificationCodeHash: storedHash(),
        emailVerificationCodeExpiresAt: new Date(Date.now() - 1),
        emailVerificationAttempts: 0,
      });
      await expect(service.verifyEmailCode({ email: 'user@example.com', code: codeFromMail() })).rejects.toThrow(/expirado/);
      expect(mocks.usersService.markEmailAsVerified).not.toHaveBeenCalled();
    });

    it('no confirma si la cuenta ya estaba verificada sin validar el código', async () => {
      mocks.usersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        email: 'user@example.com',
        isEmailVerified: true,
        emailVerificationCodeHash: 'aa',
        emailVerificationCodeExpiresAt: new Date(Date.now() + 60_000),
        emailVerificationAttempts: 0,
      });

      await expect(
        service.verifyEmailCode({ email: 'user@example.com', code: '123456' }),
      ).rejects.toThrow(/incorrecto o ha expirado/);
      expect(mocks.usersService.markEmailAsVerified).not.toHaveBeenCalled();
    });

    it('bloquea tras agotar los intentos aunque el código sea correcto', async () => {
      mocks.usersService.findByEmail.mockResolvedValue({
        id: 'user-1',
        isEmailVerified: false,
        emailVerificationCodeHash: storedHash(),
        emailVerificationCodeExpiresAt: new Date(Date.now() + 60_000),
        emailVerificationAttempts: 5,
      });
      await expect(service.verifyEmailCode({ email: 'user@example.com', code: codeFromMail() })).rejects.toThrow(/incorrecto o ha expirado/);
      expect(mocks.usersService.markEmailAsVerified).not.toHaveBeenCalled();
    });
  });

  describe('alta y reconfiguración de MFA', () => {
    const password = 'Secret123';
    let passwordHash: string;

    beforeAll(async () => {
      passwordHash = await bcrypt.hash(password, 4);
    });

    const mfaUser = (overrides: Record<string, unknown> = {}) => ({
      id: 'user-1',
      email: 'user@example.com',
      status: 'ACTIVE',
      passwordHash,
      mfaEnabled: false,
      mfaSecret: null,
      mfaRecoveryCodes: [],
      ...overrides,
    });

    it('el DTO exige currentPassword en setup y enable (400 en el controlador)', async () => {
      const setupErrors = await validate(plainToInstance(MfaSetupDto, {}));
      const enableErrors = await validate(
        plainToInstance(MfaEnableDto, { code: '123456' }),
      );

      expect(setupErrors.some((error) => error.property === 'currentPassword')).toBe(true);
      expect(enableErrors.some((error) => error.property === 'currentPassword')).toBe(true);
    });

    it('no genera el secreto sin la contraseña actual', async () => {
      mocks.usersService.findById.mockResolvedValue(mfaUser());

      await expect(
        service.setupMfa('user-1', { currentPassword: '' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(mocks.usersService.setMfaSecret).not.toHaveBeenCalled();
    });

    it('rechaza la contraseña incorrecta al iniciar el alta', async () => {
      mocks.usersService.findById.mockResolvedValue(mfaUser());

      await expect(
        service.setupMfa('user-1', { currentPassword: 'OtraClave123' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(mocks.usersService.setMfaSecret).not.toHaveBeenCalled();
    });

    it('genera el secreto con la contraseña correcta', async () => {
      mocks.usersService.findById.mockResolvedValue(mfaUser());

      const result = await service.setupMfa('user-1', { currentPassword: password });

      expect(result.secret).toMatch(/^[A-Z2-7]+$/);
      expect(result.otpauthUrl).toContain('otpauth://totp/');
      expect(mocks.usersService.setMfaSecret).toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
      );
    });

    it('no activa MFA sin la contraseña actual', async () => {
      const secret = generateTotpSecret();
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({ mfaSecret: encryptMfaSecret(secret) }),
      );

      await expect(
        service.enableMfa('user-1', { code: totpCode(secret), currentPassword: '' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(mocks.usersService.enableMfa).not.toHaveBeenCalled();
    });

    it('rechaza la contraseña incorrecta al confirmar el alta', async () => {
      const secret = generateTotpSecret();
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({ mfaSecret: encryptMfaSecret(secret) }),
      );

      await expect(
        service.enableMfa('user-1', {
          code: totpCode(secret),
          currentPassword: 'OtraClave123',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(mocks.usersService.enableMfa).not.toHaveBeenCalled();
    });

    it('activa MFA con contraseña correcta y código válido, y lo audita', async () => {
      const secret = generateTotpSecret();
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({ mfaSecret: encryptMfaSecret(secret) }),
      );

      const result = await service.enableMfa(
        'user-1',
        { code: totpCode(secret), currentPassword: password },
        'session-1',
      );

      expect(result.recoveryCodes).toHaveLength(8);
      expect(mocks.usersService.enableMfa).toHaveBeenCalledTimes(1);
      expect(mocks.sessionsService.revokeAllForUserExcept).toHaveBeenCalledWith(
        'user-1',
        'session-1',
      );
      expect(mocks.auditService.logMfaChanged).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', reason: 'enabled' }),
      );
    });

    it('bloquea la reconfiguración sin un código vigente sin tocar el secreto', async () => {
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({ mfaEnabled: true, mfaSecret: 'encrypted-secret' }),
      );

      await expect(
        service.setupMfa('user-1', { currentPassword: password }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(mocks.usersService.replaceMfaSecret).not.toHaveBeenCalled();
      expect(mocks.usersService.setMfaSecret).not.toHaveBeenCalled();
    });

    it('reconfigura con un código de recuperación válido sin desactivar MFA', async () => {
      const recoveryCode = 'ABCD-EFGH';
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({
          mfaEnabled: true,
          mfaSecret: 'encrypted-secret',
          mfaRecoveryCodes: [hashRecoveryCode(recoveryCode)],
        }),
      );

      const result = await service.setupMfa('user-1', {
        currentPassword: password,
        code: recoveryCode,
      });

      expect(result.secret).toBeDefined();
      expect(mocks.usersService.replaceMfaSecret).toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
      );
      expect(mocks.usersService.setMfaSecret).not.toHaveBeenCalled();
    });

    it('rechaza con 401 un código de reconfiguración incorrecto', async () => {
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({ mfaEnabled: true, mfaSecret: 'encrypted-secret' }),
      );

      await expect(
        service.setupMfa('user-1', { currentPassword: password, code: '123456' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(mocks.usersService.replaceMfaSecret).not.toHaveBeenCalled();
    });

    it('regenera códigos de recuperación con contraseña y TOTP vigente', async () => {
      const secret = generateTotpSecret();
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({
          mfaEnabled: true,
          mfaSecret: encryptMfaSecret(secret),
          mfaRecoveryCodes: ['hash-viejo'],
        }),
      );

      const result = await service.regenerateRecoveryCodes('user-1', {
        currentPassword: password,
        code: totpCode(secret),
      });

      expect(result.recoveryCodes).toHaveLength(8);
      expect(mocks.usersService.replaceRecoveryCodes).toHaveBeenCalledWith(
        'user-1',
        expect.arrayContaining([expect.any(String)]),
      );
      expect(mocks.usersService.replaceRecoveryCodes.mock.calls[0][1]).toHaveLength(8);
      expect(mocks.auditService.logMfaChanged).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-1', reason: 'recovery_codes_regenerated' }),
      );
    });

    it('no regenera códigos con contraseña incorrecta o MFA inactivo', async () => {
      const secret = generateTotpSecret();
      mocks.usersService.findById.mockResolvedValue(
        mfaUser({ mfaEnabled: true, mfaSecret: encryptMfaSecret(secret) }),
      );
      await expect(
        service.regenerateRecoveryCodes('user-1', {
          currentPassword: 'OtraClave123',
          code: totpCode(secret),
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      mocks.usersService.findById.mockResolvedValue(mfaUser());
      await expect(
        service.regenerateRecoveryCodes('user-1', {
          currentPassword: password,
          code: '123456',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(mocks.usersService.replaceRecoveryCodes).not.toHaveBeenCalled();
    });
  });

  it('marca con SESSION_EXPIRED los 401 de refresh y no con los de negocio', async () => {
    mocks.jwtService.verifyAsync.mockRejectedValue(new Error('expired'));
    try {
      await service.refresh('refresh-token');
      throw new Error('Debió fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(UnauthorizedException);
      expect((error as UnauthorizedException).getResponse()).toMatchObject({
        statusCode: 401,
        code: 'SESSION_EXPIRED',
      });
    }

    const business = new UnauthorizedException('La contraseña actual no es correcta.');
    expect(business.getResponse()).not.toMatchObject({ code: 'SESSION_EXPIRED' });
  });
});
