import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { MessageEvent } from '@nestjs/common';
import { NotificationStatus, Prisma } from '@prisma/client';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';
import { ContentPreferencesService } from '../content-preferences/content-preferences.service';
import { visibleAvatar } from '../../common/privacy/character-privacy';
import {
  NOTIFICATION_ENTITY,
  NOTIFICATION_TYPES,
  type NotificationEntityType,
  type NotificationType,
} from './notification-types';
import { ListNotificationsQueryDto } from './dto/notification.dto';

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

// Un relato popular puede notificar a miles de seguidores de una vez. El INSERT
// se trocea para no emitir una sola sentencia gigantesca: tamaño abajo = menos
// presión sobre el planificador de Postgres y fallos más baratos de reintentar.
const CREATE_BATCH_SIZE = 500;

// La escritura masiva no se hace dentro de la petición que origina el aviso: se
// encola y un único worker la drena en segundo plano. La cola tiene un tope en
// lotes para que una avalancha nunca deje a la instancia sin memoria; por encima
// del tope se descartan avisos (son efímeros y la bandeja se poda igualmente).
const DISPATCH_QUEUE_CAP = 24;

export interface CreateNotificationInput {
  /** Destinatario. */
  userId: string;
  type: NotificationType;
  entityType: NotificationEntityType;
  entityId?: string | null;
  /** Personaje que provocó el aviso. Nulo en avisos de sistema. */
  actorCharacterId?: string | null;
  /**
   * Cuenta dueña del personaje actor. Si coincide con el destinatario, el aviso
   * se descarta: nadie debería recibir una notificación por algo que hizo él
   * mismo. Es opcional para no obligar a resolverlo en cada llamada.
   */
  actorUserId?: string | null;
}

const NOTIFICATION_SELECT = {
  id: true,
  type: true,
  status: true,
  entityType: true,
  entityId: true,
  actorCharacterId: true,
  count: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

type NotificationRow = Prisma.NotificationGetPayload<{ select: typeof NOTIFICATION_SELECT }>;

export interface NotificationActor {
  name: string;
  avatarUrl: string | null;
}

export interface NotificationStory {
  id: string;
  title: string;
  author: { name: string; avatarUrl: string | null } | null;
}

export interface NotificationView {
  id: string;
  type: string;
  status: NotificationStatus;
  entityType: string;
  entityId: string | null;
  /** Cuántos eventos agrupa este aviso (1 = aviso individual). */
  count: number;
  createdAt: Date;
  actor: NotificationActor | null;
  story: NotificationStory | null;
}

/**
 * Bandeja de notificaciones. Los avisos se crean desde otros módulos (seguir,
 * comentar, acompañar, publicar una etapa) y aquí solo se persisten y se leen.
 * Crear un aviso nunca debe romper la acción que lo origina: si la inserción
 * falla, se registra el fallo y se continúa.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  /** Lotes pendientes de insertar (fan-out de relatos seguidos). */
  private readonly queue: Prisma.NotificationCreateManyInput[][] = [];
  private processing = false;

  /** Avisos en tiempo real: cada usuario recibe solo sus propios eventos. */
  private readonly events = new Subject<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly contentPreferences: ContentPreferencesService,
  ) {}

  // --- Escritura ------------------------------------------------------------

  /** Flujo SSE del usuario: avisos y latido para mantener viva la conexión. */
  stream(userId: string): Observable<MessageEvent> {
    return merge(
      this.events.pipe(
        filter((id) => id === userId),
        map(() => ({ data: { type: 'notifications' } })),
      ),
      interval(25_000).pipe(map(() => ({ data: { type: 'ping' } }))),
    );
  }

  async create(input: CreateNotificationInput): Promise<void> {
    if (this.isSelfNotification(input)) {
      return;
    }
    if (!(await this.inAppEnabled(input))) {
      return;
    }

    try {
      await this.prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          actorCharacterId: input.actorCharacterId ?? null,
        },
      });
      this.events.next(input.userId);
    } catch (error) {
      this.logger.warn(
        `No se pudo crear la notificación ${input.type}: ${(error as Error).message}`,
      );
    }
  }

  /**
   * Crea o agrupa un aviso. Los comentarios y los acompañamientos de un mismo
   * relato no generan una fila por evento: mientras el aviso siga sin leer, se
   * incrementa su `count`, se actualiza el actor y se refresca la fecha para que
   * vuelva al principio de la bandeja. Así una conversación o una oleada de
   * "Estoy contigo" ocupa un único aviso en lugar de decenas.
   *
   * Igual que `create`, nunca rompe la acción que lo origina.
   */
  async createAggregated(input: CreateNotificationInput): Promise<void> {
    if (this.isSelfNotification(input)) {
      return;
    }
    if (!(await this.inAppEnabled(input))) {
      return;
    }

    try {
      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: input.userId,
          type: input.type,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          status: NotificationStatus.UNREAD,
        },
        select: { id: true },
      });

      if (existing) {
        await this.prisma.notification.update({
          where: { id: existing.id },
          data: {
            count: { increment: 1 },
            actorCharacterId: input.actorCharacterId ?? null,
            createdAt: new Date(),
          },
        });
        this.events.next(input.userId);
        return;
      }

      await this.prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          actorCharacterId: input.actorCharacterId ?? null,
        },
      });
      this.events.next(input.userId);
    } catch (error) {
      this.logger.warn(
        `No se pudo agrupar la notificación ${input.type}: ${(error as Error).message}`,
      );
    }
  }

  /** Versión por lotes (una etapa nueva avisa a todos los seguidores). */
  async createMany(inputs: CreateNotificationInput[]): Promise<void> {
    const initial = inputs.filter((input) => !this.isSelfNotification(input));
    if (initial.length === 0) {
      return;
    }

    // Una sola consulta por lote: se omiten los avisos sociales de quien los
    // desactivó, pero moderación/sistema siempre llegan.
    const userIds = [...new Set(initial.map((input) => input.userId))];
    let disabledIds = new Set<string>();
    try {
      const disabled = await this.prisma.userPreference.findMany({
        where: { userId: { in: userIds }, notificationsEnabled: false },
        select: { userId: true },
      });
      disabledIds = new Set(disabled.map((row) => row.userId));
    } catch (error) {
      // Un fallo leyendo preferencias no debe impedir el aviso ni la acción
      // que lo originó: se entrega con el valor por defecto.
      this.logger.warn(
        `No se pudieron leer preferencias de avisos: ${(error as Error).message}`,
      );
    }
    const batch = initial.filter(
      (input) => this.isCritical(input.type) || !disabledIds.has(input.userId),
    );

    if (batch.length === 0) {
      return;
    }

    const rows = batch.map((input) => ({
      userId: input.userId,
      type: input.type,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      actorCharacterId: input.actorCharacterId ?? null,
    }));

    // No se espera a la escritura: encolar y devolver. El worker drena la cola
    // en segundo plano, así que publicar una etapa no paga el coste de avisar a
    // todos sus seguidores y una avalancha no puede saturar la base.
    let enqueued = 0;
    for (let i = 0; i < rows.length; i += CREATE_BATCH_SIZE) {
      const chunk = rows.slice(i, i + CREATE_BATCH_SIZE);
      if (this.queue.length >= DISPATCH_QUEUE_CAP) {
        this.logger.warn(
          `Cola de notificaciones llena (${this.queue.length} lotes): descartando ${chunk.length} avisos.`,
        );
        continue;
      }
      this.queue.push(chunk);
      enqueued += 1;
    }

    if (enqueued > 0) {
      void this.drain();
    }
  }

  /** Drena la cola de escritura con un solo worker: serializa los INSERT y limita la presión sobre Postgres. */
  private async drain(): Promise<void> {
    if (this.processing) {
      return;
    }
    this.processing = true;
    try {
      while (this.queue.length > 0) {
        const chunk = this.queue.shift()!;
        try {
          await this.prisma.notification.createMany({ data: chunk });
          for (const userId of new Set(chunk.map((row) => row.userId))) {
            this.events.next(userId);
          }
        } catch (error) {
          // Un lote roto no debe impedir que el resto de avisos lleguen.
          this.logger.warn(`No se pudieron crear notificaciones: ${(error as Error).message}`);
        }
      }
    } finally {
      this.processing = false;
    }
  }

  /** Espera a que la cola de escritura quede vacía (pruebas y apagado ordenado). */
  async flush(): Promise<void> {
    while (this.queue.length > 0 || this.processing) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  private isSelfNotification(input: CreateNotificationInput): boolean {
    return Boolean(input.actorUserId) && input.actorUserId === input.userId;
  }

  private isCritical(type: string): boolean {
    return type === NOTIFICATION_TYPES.MODERATION || type === NOTIFICATION_TYPES.SYSTEM;
  }

  private async inAppEnabled(input: CreateNotificationInput): Promise<boolean> {
    if (this.isCritical(input.type)) {
      return true;
    }

    try {
      const preference = await this.prisma.userPreference.findUnique({
        where: { userId: input.userId },
        select: { notificationsEnabled: true },
      });

      // Sin fila de preferencias se mantiene el comportamiento por defecto.
      return preference?.notificationsEnabled !== false;
    } catch (error) {
      this.logger.warn(
        `No se pudo leer la preferencia de avisos: ${(error as Error).message}`,
      );
      return true;
    }
  }

  // --- Lectura --------------------------------------------------------------

  async list(userId: string, query: ListNotificationsQueryDto) {
    const take = Math.min(Math.max(query.limit ?? DEFAULT_PAGE_SIZE, 1), MAX_PAGE_SIZE);
    const blockedIds = await this.contentPreferences.blockedEitherWayCharacterIds(userId);
    const visibleFilter =
      blockedIds.length > 0
        ? {
            OR: [
              { actorCharacterId: null },
              { actorCharacterId: { notIn: blockedIds } },
            ],
          }
        : {};

    const rows = await this.prisma.notification.findMany({
      where: {
        userId,
        ...(query.unreadOnly ? { status: NotificationStatus.UNREAD } : {}),
        ...visibleFilter,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: NOTIFICATION_SELECT,
    });

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;

    const [actors, stories, unread] = await Promise.all([
      this.resolveActors(page),
      this.resolveStories(page),
      this.unreadCount(userId, blockedIds),
    ]);

    return {
      items: page.map((row) => this.toView(row, actors, stories)),
      nextCursor: hasMore ? page[page.length - 1].id : null,
      unreadCount: unread,
    };
  }

  async unreadCount(userId: string, blockedIds?: string[]): Promise<number> {
    const ids =
      blockedIds ?? (await this.contentPreferences.blockedEitherWayCharacterIds(userId));

    return this.prisma.notification.count({
      where: {
        userId,
        status: NotificationStatus.UNREAD,
        ...(ids.length > 0
          ? {
              OR: [
                { actorCharacterId: null },
                { actorCharacterId: { notIn: ids } },
              ],
            }
          : {}),
      },
    });
  }

  async markRead(userId: string, id: string): Promise<{ id: string; status: 'READ' }> {
    const result = await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { status: NotificationStatus.READ },
    });

    // `updateMany` no distingue "no existe" de "ya estaba leída": para poder
    // responder 404 con propiedad se comprueba la existencia.
    if (result.count === 0) {
      const exists = await this.prisma.notification.findFirst({
        where: { id, userId },
        select: { id: true },
      });
      if (!exists) {
        throw new NotFoundException('Esa notificación no existe.');
      }
    }

    this.events.next(userId);
    return { id, status: 'READ' };
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, status: NotificationStatus.UNREAD },
      data: { status: NotificationStatus.READ },
    });

    this.events.next(userId);
    return { updated: result.count };
  }

  // --- Apoyo ----------------------------------------------------------------

  private async resolveActors(rows: NotificationRow[]): Promise<Map<string, NotificationActor>> {
    const ids = [
      ...new Set(
        rows
          .map((row) => row.actorCharacterId)
          .filter((id): id is string => typeof id === 'string'),
      ),
    ];
    if (ids.length === 0) {
      return new Map();
    }

    const characters = await this.prisma.character.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, avatarUrl: true, privacySettings: true },
    });

    return new Map(
      characters.map((character) => [
        character.id,
        { name: character.name, avatarUrl: visibleAvatar(character) },
      ]),
    );
  }

  private async resolveStories(rows: NotificationRow[]): Promise<Map<string, NotificationStory>> {
    const ids = [
      ...new Set(
        rows
          .filter((row) => row.entityType === NOTIFICATION_ENTITY.STORY && row.entityId)
          .map((row) => row.entityId as string),
      ),
    ];
    if (ids.length === 0) {
      return new Map();
    }

    const stories = await this.prisma.story.findMany({
      // Los avisos de un relato retirado no repiten su título original.
      where: { id: { in: ids }, status: { notIn: ['DELETED', 'WITHDRAWN'] } },
      select: {
        id: true,
        title: true,
        character: { select: { name: true, avatarUrl: true, privacySettings: true } },
      },
    });

    return new Map(
      stories.map((story) => [
        story.id,
        {
          id: story.id,
          title: story.title,
          author: story.character
            ? { name: story.character.name, avatarUrl: visibleAvatar(story.character) }
            : null,
        },
      ]),
    );
  }

  private toView(
    row: NotificationRow,
    actors: Map<string, NotificationActor>,
    stories: Map<string, NotificationStory>,
  ): NotificationView {
    return {
      id: row.id,
      type: row.type,
      status: row.status,
      entityType: row.entityType,
      entityId: row.entityId,
      count: row.count,
      createdAt: row.createdAt,
      actor: row.actorCharacterId ? (actors.get(row.actorCharacterId) ?? null) : null,
      story:
        row.entityType === NOTIFICATION_ENTITY.STORY && row.entityId
          ? (stories.get(row.entityId) ?? null)
          : null,
    };
  }
}
