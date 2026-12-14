import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { MailService } from '../../common/mail/mail.service';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { env } from '../../config/env';
import { UsersService } from './users.service';
import { SessionsService } from '../auth/sessions.service';
import { PasswordBreachService } from '../auth/password-breach.service';
import {
  ChangePasswordDto,
  ConfirmEmailChangeDto,
  DeleteAccountDto,
  RequestEmailChangeDto,
  UpdatePreferencesDto,
} from './dto/account.dto';

interface EmailChangeToken {
  sub?: string;
  email?: string;
  /** Correo que tenía la cuenta cuando se pidió el cambio: ata el token al estado. */
  from?: string;
  type?: string;
}

const CONFIRMATION_WORD = 'ELIMINAR';

/** Escapa valores de usuario antes de interpolarlos en HTML de correo. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly sessionsService: SessionsService,
    private readonly passwordBreachService: PasswordBreachService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
  ) {}

  /** Estado de la cuenta tal y como lo necesita la pantalla de configuración. */
  async getAccount(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isEmailVerified: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    const [preferences, characters, mediaCount, activeSessions, deletion] = await Promise.all([
      this.prisma.userPreference.findUnique({ where: { userId } }),
      this.prisma.character.count({ where: { userId } }),
      this.prisma.mediaAsset.count({ where: { userId } }),
      this.sessionsService.listActiveForUser(userId),
      this.prisma.accountDeletionRequest.findFirst({
        where: { userId, completedAt: null, cancelledAt: null },
        orderBy: { requestedAt: 'desc' },
      }),
    ]);

    return {
      ...user,
      preferences: preferences
        ? {
            emailNotifications: preferences.emailNotifications,
            pushNotifications: preferences.pushNotifications,
            notificationsEnabled: preferences.notificationsEnabled,
            readingSize: preferences.readingSize,
            theme: preferences.theme,
            palette: preferences.palette ?? 'violet',
            language: preferences.language,
            countryCode: preferences.countryCode,
          }
        : {
            emailNotifications: true,
            pushNotifications: true,
            notificationsEnabled: true,
            readingSize: 'NORMAL',
            theme: 'light',
            palette: 'violet',
            language: 'es',
            countryCode: null,
          },
      usage: { characters, media: mediaCount },
      activeSessions: activeSessions.length,
      deletion: deletion ? this.toDeletionView(deletion) : null,
    };
  }

  /**
   * Guarda solo los campos enviados. Un `upsert` evita tener que crear la fila de
   * preferencias en el registro: si no existe, nace con los valores por defecto.
   */
  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    await this.assertExists(userId);

    const preferences = await this.prisma.userPreference.upsert({
      where: { userId },
      create: { userId, ...this.definedFields(dto) },
      update: this.definedFields(dto),
      select: {
        emailNotifications: true,
        pushNotifications: true,
        notificationsEnabled: true,
        readingSize: true,
        theme: true,
        palette: true,
        language: true,
        countryCode: true,
      },
    });

    return preferences;
  }

  /**
   * Cambio de contraseña desde la sesión activa. Se confirma con la contraseña
   * actual para que una sesión robada no pueda dejar la cuenta sin salida, y se
   * cierran todas las sesiones porque el resto de dispositivos tendrían una
   * contraseña que ya no es válida.
   */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true },
    });

    if (!user?.passwordHash) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    await this.assertCurrentPassword(user.passwordHash, dto.currentPassword);

    if (await bcrypt.compare(dto.newPassword, user.passwordHash)) {
      throw new BadRequestException('La nueva contraseña debe ser distinta de la actual.');
    }

    if (await this.passwordBreachService.isBreached(dto.newPassword)) {
      throw new BadRequestException(
        'Esta contraseña apareció en filtraciones de datos conocidas. Por favor, elige una diferente.',
      );
    }

    await this.usersService.updatePassword(user.id, dto.newPassword);
    const revoked = await this.sessionsService.revokeAllForUser(user.id);
    const language = await this.usersService.getLanguage(user.id);

    this.dispatchMail(
      this.passwordChangedMessage(user.email, language),
      'notificación de cambio de contraseña',
    );

    return {
      message: 'Contraseña actualizada. Vuelve a iniciar sesión en este dispositivo.',
      revokedSessions: revoked,
    };
  }

  /**
   * Paso 1 del cambio de correo: se manda un enlace al correo nuevo. El token va
   * firmado con un secreto ligado al hash de contraseña, así que queda invalidado
   * si se cambia la contraseña o si se usa dos veces.
   */
  async requestEmailChange(userId: string, dto: RequestEmailChangeDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true },
    });

    if (!user?.passwordHash) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    await this.assertCurrentPassword(user.passwordHash, dto.currentPassword);

    const newEmail = dto.newEmail.trim().toLowerCase();
    if (newEmail === user.email) {
      throw new BadRequestException('El correo nuevo es el mismo que ya usas.');
    }

    const taken = await this.prisma.user.findUnique({
      where: { email: newEmail },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException('Ese correo ya está en uso por otra cuenta.');
    }

    const token = await this.jwtService.signAsync(
      { sub: user.id, email: newEmail, from: user.email, type: 'email-change' },
      { secret: this.emailChangeSecret(user.passwordHash), expiresIn: env.jwtEmailChangeExpiresIn },
    );

    const confirmLink = `${env.frontendUrl}/confirm-email?token=${encodeURIComponent(token)}`;
    const language = await this.usersService.getLanguage(user.id);

    this.dispatchMail(
      this.emailChangeConfirmationMessage(newEmail, language, confirmLink),
      'confirmación de cambio de correo',
    );

    // Aviso al correo antiguo: es la única señal para la persona titular si alguien
    // intenta quedarse con la cuenta.
    this.dispatchMail(
      this.emailChangeWarningMessage(user.email, language),
      'aviso de cambio de correo',
    );

    return {
      message: `Te hemos enviado un enlace a ${newEmail}. El cambio se aplica al confirmarlo.`,
    };
  }

  /**
   * Paso 2: se verifica el token y se aplica el cambio. El correo queda
   * verificado porque es el propio usuario quien tiene acceso a esa bandeja. Las
   * sesiones se cierran para que un dispositivo antiguo no siga con el correo
   * anterior.
   */
  async confirmEmailChange(dto: ConfirmEmailChangeDto) {
    const decoded = this.jwtService.decode(dto.token) as EmailChangeToken | null;
    if (!decoded?.sub || decoded.type !== 'email-change' || !decoded.email) {
      throw new BadRequestException('El enlace es inválido o ha expirado.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, email: true, passwordHash: true },
    });

    if (!user?.passwordHash) {
      throw new BadRequestException('El enlace es inválido o ha expirado.');
    }

    // Uso único sin necesidad de guardar el token: el enlace lleva el correo que
    // tenía la cuenta al pedirlo. Al aplicarse, el correo deja de coincidir y el
    // mismo enlace deja de servir, igual que si se hubiera usado dos veces.
    if (decoded.from !== user.email) {
      throw new BadRequestException('El enlace es inválido, ya se usó o ha expirado.');
    }

    try {
      await this.jwtService.verifyAsync(dto.token, {
        secret: this.emailChangeSecret(user.passwordHash),
        algorithms: ['HS256'],
      });
    } catch {
      throw new BadRequestException('El enlace es inválido, ya se usó o ha expirado.');
    }

    const newEmail = decoded.email.trim().toLowerCase();

    // Si el correo nuevo se ocupó mientras tanto, el cambio no se aplica.
    const taken = await this.prisma.user.findFirst({
      where: { email: newEmail, NOT: { id: user.id } },
      select: { id: true },
    });
    if (taken) {
      throw new ConflictException('Ese correo ya está en uso por otra cuenta.');
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { email: newEmail, isEmailVerified: true },
      select: { id: true, email: true, isEmailVerified: true },
    });

    await this.sessionsService.revokeAllForUser(user.id);

    return { message: 'Correo actualizado. Vuelve a iniciar sesión.', email: updated.email };
  }

  /**
   * Solicita la baja reversible. La cuenta pasa a DELETION_PENDING y podrá
   * cancelarse hasta la fecha `eligibleAt`; la purga real la ejecuta un proceso
   * programado, nunca esta petición.
   */
  async requestDeletion(userId: string, dto: DeleteAccountDto, currentSessionId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true, role: true, status: true },
    });

    if (!user?.passwordHash) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    await this.assertCurrentPassword(user.passwordHash, dto.currentPassword);

    if (dto.confirmation?.trim().toUpperCase() !== CONFIRMATION_WORD) {
      throw new BadRequestException(`Escribe ${CONFIRMATION_WORD} para confirmar la baja.`);
    }

    if (user.status === 'DELETED') {
      throw new ConflictException('Esta cuenta ya fue eliminada.');
    }

    if (user.status !== 'ACTIVE' && user.status !== 'DELETION_PENDING') {
      throw new ConflictException('Esta cuenta no puede solicitar la baja en su estado actual.');
    }

    if (user.role === 'SUPERADMIN') {
      const otherSuperadmins = await this.prisma.user.count({
        where: { role: 'SUPERADMIN', status: 'ACTIVE', NOT: { id: user.id } },
      });
      if (otherSuperadmins === 0) {
        throw new ConflictException(
          'Eres la última cuenta con permisos de SUPERADMIN. Promociona a otra persona antes de darte de baja.',
        );
      }
    }

    const pending = await this.prisma.accountDeletionRequest.findFirst({
      where: { userId, completedAt: null, cancelledAt: null },
      orderBy: { requestedAt: 'desc' },
    });

    if (pending) {
      throw new ConflictException(
        'Ya tienes una solicitud de baja pendiente. Puedes cancelarla desde Configuración.',
      );
    }

    const now = new Date();
    const eligibleAt = new Date(now.getTime() + env.deletion.graceDays * 24 * 60 * 60_000);

    const result = await this.prisma.$transaction(async (tx) => {
      const request = await tx.accountDeletionRequest.create({
        data: { userId, requestedAt: now, eligibleAt },
      });

      await tx.user.update({
        where: { id: userId },
        data: { status: 'DELETION_PENDING' },
      });

      // Cerrar las demás sesiones reduce el riesgo si la solicitud no la hizo
      // la persona titular. La sesión actual se conserva para que pueda ver el
      // estado pendiente y cancelar la baja en la misma pantalla.
      const revoked = await tx.session.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
        },
        data: { revokedAt: now },
      });

      return { request, revoked: revoked.count };
    });

    const language = await this.usersService.getLanguage(user.id);

    this.dispatchMail(
      this.deletionRequestMessage(user.email, language, eligibleAt),
      'aviso de baja programada',
    );

    return {
      message: 'Solicitud de baja registrada.',
      deletion: this.toDeletionView(result.request),
      revokedSessions: result.revoked,
    };
  }

  async getDeletion(userId: string) {
    const [user, request] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { status: true },
      }),
      this.prisma.accountDeletionRequest.findFirst({
        where: { userId, completedAt: null, cancelledAt: null },
        orderBy: { requestedAt: 'desc' },
      }),
    ]);

    if (!user) {
      throw new NotFoundException('Cuenta no encontrada.');
    }

    return {
      status: user.status,
      deletion: request ? this.toDeletionView(request) : null,
    };
  }

  async cancelDeletion(userId: string) {
    const request = await this.prisma.accountDeletionRequest.findFirst({
      where: { userId, completedAt: null, cancelledAt: null },
      orderBy: { requestedAt: 'desc' },
    });

    if (!request) {
      throw new NotFoundException('No hay una solicitud de baja pendiente.');
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const cancelled = await tx.accountDeletionRequest.update({
        where: { id: request.id },
        data: { cancelledAt: now },
      });

      await tx.user.updateMany({
        where: { id: userId, status: 'DELETION_PENDING' },
        data: { status: 'ACTIVE' },
      });

      return cancelled;
    });

    return {
      message: 'Solicitud de baja cancelada. Tu cuenta sigue activa.',
      deletion: this.toDeletionView(updated),
    };
  }

  /** Compatibilidad: la antigua baja inmediata ahora inicia el periodo de gracia. */
  async deleteAccount(userId: string, dto: DeleteAccountDto) {
    return this.requestDeletion(userId, dto);
  }

  private toDeletionView(row: {
    id: string;
    requestedAt: Date;
    eligibleAt: Date;
    cancelledAt: Date | null;
    completedAt: Date | null;
  }) {
    return {
      id: row.id,
      requestedAt: row.requestedAt,
      eligibleAt: row.eligibleAt,
      cancelledAt: row.cancelledAt,
      completedAt: row.completedAt,
    };
  }

  private async assertExists(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new NotFoundException('Cuenta no encontrada.');
    }
  }

  private async assertCurrentPassword(passwordHash: string, currentPassword: string) {
    if (!(await bcrypt.compare(currentPassword, passwordHash))) {
      throw new UnauthorizedException('La contraseña actual no es correcta.');
    }
  }

  /**
   * El token queda atado al hash de contraseña: cambiar la contraseña invalida
   * las confirmaciones pendientes, que es justo lo que debe pasar si alguien
   * empezó a cambiar el correo y luego se arrepintió.
   */
  private emailChangeSecret(passwordHash: string): string {
    return `${env.jwtSecret}:email-change:${passwordHash}`;
  }

  /** Solo los campos presentes: `undefined` en un update borra el valor. */
  private definedFields(dto: UpdatePreferencesDto) {
    return {
      ...(dto.emailNotifications === undefined ? {} : { emailNotifications: dto.emailNotifications }),
      ...(dto.pushNotifications === undefined ? {} : { pushNotifications: dto.pushNotifications }),
      ...(dto.notificationsEnabled === undefined
        ? {}
        : { notificationsEnabled: dto.notificationsEnabled }),
      ...(dto.readingSize === undefined ? {} : { readingSize: dto.readingSize }),
      ...(dto.theme === undefined ? {} : { theme: dto.theme }),
      ...(dto.palette === undefined ? {} : { palette: dto.palette }),
      ...(dto.language === undefined ? {} : { language: dto.language }),
      ...(dto.countryCode === undefined ? {} : { countryCode: dto.countryCode }),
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
        text: 'The password for your account was changed successfully. If this wasn\'t you, reset your password immediately and contact support.',
        html: `
          <h3>Password updated</h3>
          <p>The password for your account was changed successfully.</p>
          <p>If this wasn't you, reset your password immediately and contact support.</p>
        `,
      };
    }

    return {
      to,
      subject: 'Whityouly - Tu contraseña fue actualizada',
      text: 'La contraseña de tu cuenta se cambió correctamente. Si no fuiste tú, restablece tu contraseña de inmediato y contacta a soporte.',
      html: `
          <h3>Contraseña actualizada</h3>
          <p>La contraseña de tu cuenta se cambió correctamente.</p>
          <p>Si no fuiste tú, restablece tu contraseña de inmediato y contacta a soporte.</p>
        `,
    };
  }

  private emailChangeConfirmationMessage(
    to: string,
    language: 'es' | 'en',
    confirmLink: string,
  ): { to: string; subject: string; text: string; html: string } {
    if (language === 'en') {
      return {
        to,
        subject: 'Whityouly - Confirm your new email',
        text: `You asked to change the email for your account. Confirm it with this link (expires in 1 hour): \n\n${confirmLink}\n\nIf this wasn't you, ignore this email and contact support.`,
        html: `
          <h3>Confirm your new email</h3>
          <p>You asked to change your account email to <strong>${escapeHtml(to)}</strong>.</p>
          <a href="${confirmLink}" style="padding: 10px 20px; background-color: #4648d4; color: white; text-decoration: none; border-radius: 5px;">Confirm email change</a>
          <p>Or copy this link: <br/> ${confirmLink}</p>
          <p>If this wasn't you, ignore this message: nothing will change.</p>
        `,
      };
    }

    return {
      to,
      subject: 'Whityouly - Confirma tu nuevo correo',
      text: `Has pedido cambiar el correo de tu cuenta. Confírmalo con este enlace (expira en 1 hora): \n\n${confirmLink}\n\nSi no fuiste tú, ignora este correo y avisa a soporte.`,
      html: `
          <h3>Confirma tu nuevo correo</h3>
          <p>Has pedido cambiar el correo de tu cuenta a <strong>${escapeHtml(to)}</strong>.</p>
          <a href="${confirmLink}" style="padding: 10px 20px; background-color: #4648d4; color: white; text-decoration: none; border-radius: 5px;">Confirmar cambio de correo</a>
          <p>O copia este enlace: <br/> ${confirmLink}</p>
          <p>Si no fuiste tú, ignora este mensaje: nada cambiará.</p>
        `,
    };
  }

  private emailChangeWarningMessage(
    to: string,
    language: 'es' | 'en',
  ): { to: string; subject: string; text: string; html: string } {
    if (language === 'en') {
      return {
        to,
        subject: 'Whityouly - A change to your account email was requested',
        text: `A change to your account email has been requested. If this wasn't you, do nothing: the change only applies when the link sent to the new email is confirmed.`,
        html: `
          <h3>Email change requested</h3>
          <p>A change to your account email has been requested. The change only applies if someone confirms the link sent to the new email.</p>
          <p>If this wasn't you, ignore this message and consider your account safe.</p>
        `,
      };
    }

    return {
      to,
      subject: 'Whityouly - Se ha pedido cambiar el correo de tu cuenta',
      text: `Se ha solicitado cambiar el correo de tu cuenta. Si no fuiste tú, no hagas nada: el cambio solo se aplica al confirmar el enlace enviado al correo nuevo.`,
      html: `
          <h3>Cambio de correo solicitado</h3>
          <p>Se ha solicitado cambiar el correo de tu cuenta. El cambio solo se aplica si alguien confirma el enlace enviado al correo nuevo.</p>
          <p>Si no fuiste tú, ignora este mensaje y consideremos que tu cuenta está a salvo.</p>
        `,
    };
  }

  private deletionRequestMessage(
    to: string,
    language: 'es' | 'en',
    eligibleAt: Date,
  ): { to: string; subject: string; text: string; html: string } {
    const dateLocale = language === 'en' ? 'en-US' : 'es-ES';
    const date = eligibleAt.toLocaleDateString(dateLocale);

    if (language === 'en') {
      return {
        to,
        subject: 'Whityouly - Deletion request received',
        text: `We received your deletion request. Your account will be deleted on ${date} unless you cancel it first by signing in to Settings. If this wasn't you, change your password and contact support.`,
        html: `
          <h3>Deletion request received</h3>
          <p>Your account will be deleted on <strong>${date}</strong> unless you cancel the request first.</p>
          <p>You can cancel it by signing in and going to Settings. If this wasn't you, change your password and contact support as soon as possible.</p>
        `,
      };
    }

    return {
      to,
      subject: 'Whityouly - Solicitud de baja recibida',
      text: `Recibimos tu solicitud de baja. La cuenta se eliminará el ${date} salvo que la canceles antes iniciando sesión en Configuración. Si no fuiste tú, cambia tu contraseña y contacta con soporte.`,
      html: `
          <h3>Solicitud de baja recibida</h3>
          <p>Tu cuenta se eliminará el <strong>${date}</strong> salvo que canceles la solicitud antes.</p>
          <p>Puedes cancelarla iniciando sesión y entrando en Configuración. Si no fuiste tú, cambia tu contraseña y contacta con soporte cuanto antes.</p>
        `,
    };
  }

  private dispatchMail(
    message: { to: string; subject: string; text: string; html: string },
    label: string,
  ): void {
    void this.mailService.sendMail(message).catch((error: Error) => {
      this.logger.error(`Error enviando ${label}: ${error.message}`);
    });
  }
}
