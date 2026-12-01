import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { StoriesService } from './stories.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { QuotaService } from '../../common/quota/quota.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { TreeService } from '../tree/tree.service.js';
import { ContentPreferencesService } from '../content-preferences/content-preferences.service.js';

function detailRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'story-1',
    title: 'Hoy dejé de fingir',
    visibility: 'PUBLIC',
    status: 'DRAFT',
    createdAt: new Date('2026-01-01T10:00:00Z'),
    updatedAt: new Date('2026-01-01T10:00:00Z'),
    character: { name: 'LuzEnPausa', avatarUrl: null },
    categories: [{ category: { name: 'Relaciones' } }],
    emotions: [{ emotion: { name: 'Esperanza', colorHex: '#37a978' } }],
    tags: [{ tag: { name: 'Autoestima' } }],
    updates: [
      {
        id: 'upd-1',
        content: 'No pasó nada extraordinario.',
        mediaAssetId: null,
        audioAssetId: null,
        stageOrder: 1,
        createdAt: new Date('2026-01-01T10:00:00Z'),
        mediaAsset: null,
        audioAsset: null,
      },
    ],
    _count: { comments: 0, companionships: 0, followers: 0 },
    ...overrides,
  };
}

describe('StoriesService', () => {
  let service: StoriesService;
  let prisma: any;
  let quota: { consume: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    prisma = {
      character: { findUnique: vi.fn() },
      story: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn(),
        delete: vi.fn(),
      },
      bookmark: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      notification: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      storyUpdate: {
        count: vi.fn().mockResolvedValue(0),
        aggregate: vi.fn().mockResolvedValue({ _max: { stageOrder: 0 } }),
        create: vi.fn(),
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn(),
        delete: vi.fn(),
        updateMany: vi.fn(),
      },
      storyCategory: { deleteMany: vi.fn(), createMany: vi.fn() },
      storyEmotion: { deleteMany: vi.fn(), createMany: vi.fn() },
      storyTag: { deleteMany: vi.fn(), createMany: vi.fn() },
      category: { findMany: vi.fn().mockResolvedValue([]) },
      emotion: { findMany: vi.fn().mockResolvedValue([]) },
      tag: { findMany: vi.fn().mockResolvedValue([]) },
      mediaAsset: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      analyticsEvent: { create: vi.fn().mockResolvedValue({}) },
      follower: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
      report: { findFirst: vi.fn(), create: vi.fn().mockResolvedValue({ id: 'rep-1' }) },
    };

    (prisma as { $transaction?: unknown }).$transaction = vi.fn((callback: (tx: unknown) => unknown) =>
      callback(prisma),
    );

    quota = { consume: vi.fn().mockResolvedValue({ allowed: true, limit: 20, remaining: 19, retryAfterSeconds: 0 }) };

    const notifications = {
      create: vi.fn().mockResolvedValue(undefined),
      createMany: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StoriesService,
        { provide: PrismaService, useValue: prisma },
        { provide: QuotaService, useValue: quota },
        { provide: NotificationsService, useValue: notifications },
        { provide: TreeService, useValue: { award: vi.fn().mockResolvedValue(true) } },
        { provide: ContentPreferencesService, useValue: {
          hiddenAuthorNames: vi.fn().mockResolvedValue([]),
          hiddenCharacterIds: vi.fn().mockResolvedValue([]),
          blockedByCharacterIds: vi.fn().mockResolvedValue([]),
          blockedRelation: vi.fn().mockResolvedValue(false),
        } },
      ],
    }).compile();

    service = module.get<StoriesService>(StoriesService);
  });

  it('exige un personaje antes de publicar', async () => {
    prisma.character.findUnique.mockResolvedValue(null);

    await expect(
      service.create('user-1', { title: 'Título', content: 'Cuerpo' } as any),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.story.create).not.toHaveBeenCalled();
  });

  it('rechaza una categoría fuera del catálogo', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.category.findMany.mockResolvedValue([]); // "Fantasma" no existe

    await expect(
      service.create('user-1', {
        title: 'Título',
        content: 'Cuerpo',
        categories: ['Fantasma'],
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.story.create).not.toHaveBeenCalled();
  });

  it('crea el relato como borrador con su primera etapa', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.story.create.mockResolvedValue(detailRow());

    const result = await service.create('user-1', {
      title: '  Hoy dejé de fingir  ',
      content: 'No pasó nada extraordinario.',
    } as any);

    expect(prisma.story.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          characterId: 'char-1',
          title: 'Hoy dejé de fingir',
          status: 'DRAFT',
          updates: {
            create: {
              content: 'No pasó nada extraordinario.',
              mediaAssetId: null,
              audioAssetId: null,
              stageOrder: 1,
            },
          },
        }),
      }),
    );
    expect(result.status).toBe('DRAFT');
    expect(result.updates).toHaveLength(1);
    expect(result.author).toEqual({ name: 'LuzEnPausa', avatarUrl: null });
    expect(prisma.analyticsEvent.create).toHaveBeenCalled();
  });

  it('guarda una tarjeta visual y la transcripción del audio', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.mediaAsset.findFirst.mockResolvedValue({ id: 'aud-1', entityType: 'NONE' });
    prisma.story.create.mockResolvedValue(detailRow({ visualCardTheme: 'lavender' }));

    const result = await service.create('user-1', {
      title: 'Una tarjeta',
      content: 'Texto de la tarjeta',
      audioAssetId: '11111111-1111-4111-8111-111111111111',
      audioTranscript: 'Esto es lo que dice el audio.',
      visualCardTheme: 'lavender',
    } as any);

    expect(prisma.story.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          visualCardTheme: 'lavender',
          updates: {
            create: expect.objectContaining({
              transcript: 'Esto es lo que dice el audio.',
            }),
          },
        }),
      }),
    );
    expect(result.visualCardTheme).toBe('lavender');
  });

  it('guarda la preferencia de acompañamiento y un estilo de tarjeta v58', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.story.create.mockResolvedValue(
      detailRow({ visualCardTheme: 'night', accompaniment: 'experiences' }),
    );

    const result = await service.create('user-1', {
      title: 'Una noche larga',
      content: 'Quiero leer cómo lo vivieron otras personas.',
      visualCardTheme: 'night',
      accompaniment: 'experiences',
    } as any);

    expect(prisma.story.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ visualCardTheme: 'night', accompaniment: 'experiences' }),
      }),
    );
    expect(result.accompaniment).toBe('experiences');
  });

  it('rechaza una transcripción sin audio', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });

    await expect(
      service.create('user-1', {
        title: 'Sin audio',
        content: 'Cuerpo',
        audioTranscript: 'No hay audio que transcribir.',
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.story.create).not.toHaveBeenCalled();
  });

  it('publica directamente si publish es true', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.story.create.mockResolvedValue(detailRow({ status: 'PUBLISHED' }));

    await service.create('user-1', { title: 'Título', content: 'Cuerpo', publish: true } as any);

    expect(prisma.story.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PUBLISHED' }) }),
    );
  });

  it('corta si se supera la cuota de publicación', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    quota.consume.mockResolvedValue({ allowed: false, limit: 20, remaining: 0, retryAfterSeconds: 30 });

    await expect(
      service.create('user-1', { title: 'Título', content: 'Cuerpo' } as any),
    ).rejects.toBeInstanceOf(HttpException);
    expect(prisma.story.create).not.toHaveBeenCalled();
  });

  it('respeta el máximo de relatos por personaje', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.story.count.mockResolvedValue(500);

    await expect(
      service.create('user-1', { title: 'Título', content: 'Cuerpo' } as any),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('no permite adjuntar un archivo ajeno o ya en uso', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.mediaAsset.findFirst.mockResolvedValue(null);

    await expect(
      service.create('user-1', {
        title: 'Título',
        content: 'Cuerpo',
        mediaAssetId: '11111111-1111-4111-8111-111111111111',
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.mediaAsset.findFirst.mockResolvedValue({ id: 'm1', entityType: 'STORY_MEDIA' });
    await expect(
      service.create('user-1', {
        title: 'Título',
        content: 'Cuerpo',
        mediaAssetId: '11111111-1111-4111-8111-111111111111',
      } as any),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('no deja editar un relato que no existe o no es tuyo', async () => {
    prisma.story.findFirst.mockResolvedValue(null);

    await expect(service.getOwnedDetail('user-1', 'story-x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('publica un borrador y lo vuelve a borrador', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'DRAFT',
      visibility: 'PUBLIC',
    });
    prisma.story.findUnique.mockResolvedValue(detailRow({ status: 'PUBLISHED' }));

    const published = await service.publish('user-1', 'story-1');
    expect(prisma.story.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'PUBLISHED' }) }),
    );
    expect(published.status).toBe('PUBLISHED');
  });

  it('no publica un relato que ya no es borrador', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'HIDDEN',
      visibility: 'PUBLIC',
    });

    await expect(service.publish('user-1', 'story-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('añade una etapa con el siguiente número de orden', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
    });
    prisma.storyUpdate.aggregate.mockResolvedValue({ _max: { stageOrder: 3 } });
    prisma.storyUpdate.create.mockResolvedValue({
      id: 'upd-4',
      content: 'Cuarta etapa',
      mediaAssetId: null,
      stageOrder: 4,
      createdAt: new Date(),
      mediaAsset: null,
    });

    const stage = await service.addUpdate('user-1', 'story-1', { content: 'Cuarta etapa' } as any);

    expect(prisma.storyUpdate.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ storyId: 'story-1', stageOrder: 4 }),
      }),
    );
    expect(stage.stageOrder).toBe(4);
  });

  it('impone un tope de etapas por relato', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
    });
    prisma.storyUpdate.count.mockResolvedValue(100);

    await expect(
      service.addUpdate('user-1', 'story-1', { content: 'Otra' } as any),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.storyUpdate.create).not.toHaveBeenCalled();
  });

  it('retira un relato publicado sin liberar sus archivos', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
    });
    prisma.story.update.mockResolvedValue(undefined);
    prisma.story.findUnique.mockResolvedValue(
      detailRow({ status: 'WITHDRAWN', withdrawnAt: new Date() }),
    );

    await service.withdraw('user-1', 'story-1');

    expect(prisma.story.update).toHaveBeenCalledWith({
      where: { id: 'story-1' },
      data: expect.objectContaining({
        status: 'WITHDRAWN',
        withdrawnAt: expect.any(Date),
      }),
    });
    // El retiro es reversible: la etapa y sus medios siguen intactos.
    expect(prisma.storyUpdate.updateMany).not.toHaveBeenCalled();
    expect(prisma.mediaAsset.updateMany).not.toHaveBeenCalled();
  });

  it('solo retira relatos publicados', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'DRAFT',
      visibility: 'PUBLIC',
    });

    await expect(service.withdraw('user-1', 'story-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.story.update).not.toHaveBeenCalled();
  });

  it('restaura un relato retirado y limpia la fecha de retiro', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'WITHDRAWN',
      visibility: 'PUBLIC',
    });
    prisma.story.findUnique.mockResolvedValue(
      detailRow({ status: 'PUBLISHED', withdrawnAt: null }),
    );

    await service.restore('user-1', 'story-1');

    expect(prisma.story.update).toHaveBeenCalledWith({
      where: { id: 'story-1' },
      data: expect.objectContaining({
        status: 'PUBLISHED',
        withdrawnAt: null,
      }),
    });
  });

  it('no restaura un relato que no está retirado', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
    });

    await expect(service.restore('user-1', 'story-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('exige retirar un relato publicado antes de eliminarlo definitivamente', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
    });

    await expect(service.remove('user-1', 'story-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.story.update).not.toHaveBeenCalled();
  });

  it('elimina definitivamente un relato retirado y libera sus archivos', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      characterId: 'char-1',
      status: 'WITHDRAWN',
      visibility: 'PUBLIC',
    });
    prisma.storyUpdate.findMany.mockResolvedValue([{ mediaAssetId: 'm1' }]);

    const result = await service.remove('user-1', 'story-1');

    expect(prisma.story.delete).toHaveBeenCalledWith({ where: { id: 'story-1' } });
    expect(prisma.mediaAsset.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { entityType: 'NONE', entityId: null } }),
    );
    expect(prisma.bookmark.deleteMany).toHaveBeenCalledWith({
      where: { targetType: 'STORY', targetId: 'story-1' },
    });
    expect(result).toEqual({ id: 'story-1' });
  });

  it('lista solo los relatos retirados propios', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.story.findMany.mockResolvedValue([]);

    await expect(service.listWithdrawn('user-1', {})).resolves.toEqual({
      items: [],
      nextCursor: null,
    });

    expect(prisma.story.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { characterId: 'char-1', status: 'WITHDRAWN' },
      }),
    );
  });

  it('muestra un tombstone sin contenido a quien podía ver un relato retirado', async () => {
    prisma.story.findFirst
      .mockResolvedValueOnce({
        id: 'story-1',
        status: 'WITHDRAWN',
        visibility: 'PUBLIC',
        characterId: 'char-2',
        character: { userId: 'otra-persona' },
      })
      .mockResolvedValueOnce({
        id: 'story-1',
        status: 'WITHDRAWN',
        visibility: 'PUBLIC',
        characterId: 'char-2',
        withdrawnAt: new Date('2026-10-20T10:00:00Z'),
        createdAt: new Date('2026-10-01T10:00:00Z'),
        updatedAt: new Date('2026-10-20T10:00:00Z'),
        character: { name: 'LuzEnPausa', avatarUrl: null },
      });

    const result = (await service.getViewable('user-1', 'story-1')) as any;

    expect(result.status).toBe('WITHDRAWN');
    expect(result.title).toBe('Relato retirado por su autor');
    expect(result.updates).toEqual([]);
    expect(result.withdrawn).toBe(true);
  });

  it('el enlace público de un relato retirado no expone su contenido', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      status: 'WITHDRAWN',
      visibility: 'PUBLIC',
      characterId: 'char-2',
      withdrawnAt: new Date('2026-10-20T10:00:00Z'),
      createdAt: new Date('2026-10-01T10:00:00Z'),
      updatedAt: new Date('2026-10-20T10:00:00Z'),
      character: { name: 'LuzEnPausa', avatarUrl: null },
    });

    const result = (await service.getPublic('story-1')) as any;

    expect(result.status).toBe('WITHDRAWN');
    expect(result.title).toBe('Relato retirado por su autor');
    expect(result.updates).toEqual([]);
    expect(result.mediaUrl).toBeUndefined();
  });

  it('adjunta imagen y audio en la primera etapa', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.mediaAsset.findFirst.mockResolvedValue({ id: 'asset-1', entityType: 'NONE' });
    prisma.story.create.mockResolvedValue(detailRow());

    await service.create('user-1', {
      title: 'Título',
      content: 'Cuerpo',
      mediaAssetId: '11111111-1111-4111-8111-111111111111',
      audioAssetId: '22222222-2222-4222-8222-222222222222',
    } as any);

    expect(prisma.story.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          updates: {
            create: expect.objectContaining({ mediaAssetId: 'asset-1', audioAssetId: 'asset-1' }),
          },
        }),
      }),
    );
    // Los dos adjuntos quedan marcados como en uso.
    expect(prisma.mediaAsset.update).toHaveBeenCalledTimes(2);
  });

  it('permite publicar solo con imagen (sin texto)', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.mediaAsset.findFirst.mockResolvedValue({ id: 'asset-1', entityType: 'NONE' });
    prisma.story.create.mockResolvedValue(detailRow({ updates: [{ id: 'upd-1', content: '', mediaAssetId: 'asset-1', audioAssetId: null, stageOrder: 1, createdAt: new Date(), mediaAsset: { fileUrl: 'http://x/i.webp' }, audioAsset: null }] }));

    const result = await service.create('user-1', {
      title: 'Imagen del atardecer',
      content: '',
      mediaAssetId: '11111111-1111-4111-8111-111111111111',
    } as any);

    expect(result.id).toBe('story-1');
    expect(result.updates[0].content).toBe('');
  });

  it('permite publicar solo con audio (sin texto ni imagen)', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.mediaAsset.findFirst.mockResolvedValue({ id: 'asset-2', entityType: 'NONE' });
    prisma.story.create.mockResolvedValue(detailRow({ updates: [{ id: 'upd-1', content: '', mediaAssetId: null, audioAssetId: 'asset-2', stageOrder: 1, createdAt: new Date(), mediaAsset: null, audioAsset: { fileUrl: 'http://x/a.mp3' } }] }));

    const result = await service.create('user-1', {
      title: 'Audio de la mañana',
      content: undefined,
      audioAssetId: '22222222-2222-4222-8222-222222222222',
    } as any);

    expect(result.id).toBe('story-1');
    expect(result.updates[0].audioUrl).toBe('http://x/a.mp3');
  });

  it('rechaza publicar sin texto, imagen ni audio', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });

    await expect(
      service.create('user-1', { title: 'Título', content: '' } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.story.create).not.toHaveBeenCalled();
  });

  it('el propietario ve su propio borrador', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      status: 'DRAFT',
      visibility: 'PRIVATE',
      characterId: 'char-1',
      character: { userId: 'user-1' },
    });
    prisma.story.findUnique.mockResolvedValue(detailRow());

    const result = await service.getViewable('user-1', 'story-1');
    expect(result.id).toBe('story-1');
  });

  it('un seguidor ve un relato para seguidores', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      status: 'PUBLISHED',
      visibility: 'FOLLOWERS',
      characterId: 'char-2',
      character: { userId: 'otra-persona' },
    });
    prisma.follower.count.mockResolvedValue(1);
    prisma.story.findUnique.mockResolvedValue(
      detailRow({ status: 'PUBLISHED', visibility: 'FOLLOWERS' }),
    );

    const result = await service.getViewable('user-1', 'story-1');
    expect(result.id).toBe('story-1');
  });

  it('un no seguidor no ve un relato para seguidores', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      status: 'PUBLISHED',
      visibility: 'FOLLOWERS',
      characterId: 'char-2',
      character: { userId: 'otra-persona' },
    });
    prisma.follower.count.mockResolvedValue(0);

    await expect(service.getViewable('user-1', 'story-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('un relato privado no se ve desde fuera', async () => {
    prisma.story.findFirst.mockResolvedValue({
      id: 'story-1',
      status: 'PUBLISHED',
      visibility: 'PRIVATE',
      characterId: 'char-2',
      character: { userId: 'otra-persona' },
    });

    await expect(service.getViewable('user-1', 'story-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('el feed de seguidos queda vacío si no hay personaje', async () => {
    prisma.character.findUnique.mockResolvedValue(null);

    await expect(service.listFollowing('user-1', {} as any)).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it('el feed de seguidos consulta solo a los personajes seguidos, sin duplicar', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1' });
    prisma.follower.findMany.mockResolvedValue([
      { followingCharacterId: 'char-2' },
      { followingCharacterId: 'char-2' },
    ]);
    prisma.story.findMany.mockResolvedValue([]);

    await service.listFollowing('user-1', {} as any);

    expect(prisma.story.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          characterId: { in: ['char-2'] },
          status: 'PUBLISHED',
          visibility: { in: ['PUBLIC', 'FOLLOWERS'] },
        }),
      }),
    );
  });

  it('devuelve el feed unificado vacío', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1', interests: [] });
    prisma.story.findMany.mockResolvedValue([]);

    await expect(service.getFeed('user-1')).resolves.toEqual({ items: [] });
  });

  it('las recomendadas priorizan los relatos afines a los intereses', async () => {
    const base = {
      title: 'T',
      visibility: 'PUBLIC',
      createdAt: new Date(),
      updatedAt: new Date(),
      characterId: 'char-a',
      character: { name: 'A', avatarUrl: null },
      categories: [],
      emotions: [],
      updates: [],
      _count: { updates: 1, comments: 0, companionships: 0 },
    };
    const match = { ...base, id: 'match', tags: [{ tag: { name: 'Esperanza' } }] };
    const other = { ...base, id: 'other', tags: [] };

    prisma.character.findUnique.mockResolvedValue({
      id: 'char-1',
      interests: [{ interest: { name: 'Esperanza' } }],
    });
    prisma.follower.findMany.mockResolvedValue([]);
    // perfil (propios), piscina, populares y vistas completas.
    prisma.story.findMany
      .mockResolvedValueOnce([])                    // relatos propios (perfil)
      .mockResolvedValueOnce([other, match])        // piscina de candidatos
      .mockResolvedValueOnce([])                    // populares
      .mockResolvedValueOnce([other, match])        // vistas completas
      .mockResolvedValue([]);

    const feed = await service.getFeed('user-1');

    expect(feed.items).toHaveLength(2);
    expect(feed.items[0].id).toBe('match');
  });

  const taxoRow = (id: string, overrides: Record<string, unknown>) => ({
    id,
    title: 'T',
    visibility: 'PUBLIC',
    createdAt: new Date(),
    updatedAt: new Date(),
    characterId: 'char-a',
    character: { name: 'A', avatarUrl: null },
    categories: [],
    emotions: [],
    tags: [],
    updates: [],
    _count: { updates: 1, comments: 0, companionships: 0 },
    ...overrides,
  });

  it('el ultimo relato propio reciente se fija por delante de las recomendaciones', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1', interests: [] });
    prisma.follower.findMany.mockResolvedValue([]);
    const own = taxoRow('own', { characterId: 'char-1' });
    const other = taxoRow('other', { characterId: 'char-a' });

    prisma.story.findMany
      .mockResolvedValueOnce([])                 // relatos propios (perfil)
      .mockResolvedValueOnce([own, other])       // piscina de candidatos
      .mockResolvedValueOnce([])                 // populares
      .mockResolvedValueOnce([own, other])       // vistas completas
      .mockResolvedValueOnce([own]);             // propio reciente

    const feed = await service.getFeed('user-1');
    expect(feed.items.map((item) => item.id)).toEqual(['own', 'other']);
  });

  it('las categorias que el autor ya usa influyen en la recomendacion', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1', interests: [] });
    prisma.follower.findMany.mockResolvedValue([]);
    const authored = [{ categories: [{ category: { name: 'Esperanza' } }], emotions: [], tags: [] }];
    const c1 = taxoRow('c1', { categories: [{ category: { name: 'Trabajo' } }] });
    const c2 = taxoRow('c2', { categories: [{ category: { name: 'Esperanza' } }] });
    prisma.story.findMany
      .mockResolvedValueOnce(authored)             // relatos propios (perfil)
      .mockResolvedValueOnce([c1, c2])             // piscina de candidatos
      .mockResolvedValueOnce([])                   // populares
      .mockResolvedValueOnce([c1, c2])             // vistas completas
      .mockResolvedValue([]);

    const feed = await service.getFeed('user-1');
    expect(feed.items[0].id).toBe('c2');
  });

  it('las emociones que el autor ya usa influyen en la recomendacion', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1', interests: [] });
    prisma.follower.findMany.mockResolvedValue([]);
    const authored = [{ categories: [], emotions: [{ emotion: { name: 'Tristeza' } }], tags: [] }];
    const e1 = taxoRow('e1', { emotions: [{ emotion: { name: 'Calma', colorHex: null } }] });
    const e2 = taxoRow('e2', { emotions: [{ emotion: { name: 'Tristeza', colorHex: null } }] });
    prisma.story.findMany
      .mockResolvedValueOnce(authored)             // relatos propios (perfil)
      .mockResolvedValueOnce([e1, e2])             // piscina de candidatos
      .mockResolvedValueOnce([])                   // populares
      .mockResolvedValueOnce([e1, e2])             // vistas completas
      .mockResolvedValue([]);

    const feed = await service.getFeed('user-1');
    expect(feed.items[0].id).toBe('e2');
  });

  it('las etiquetas que el autor ya usa influyen en la recomendacion', async () => {
    prisma.character.findUnique.mockResolvedValue({ id: 'char-1', interests: [] });
    prisma.follower.findMany.mockResolvedValue([]);
    const t1 = taxoRow('t1', { tags: [{ tag: { name: 'Trabajo' } }] });
    const t2 = taxoRow('t2', { tags: [{ tag: { name: 'Autoestima' } }] });
    prisma.story.findMany
      .mockResolvedValueOnce([{ categories: [], emotions: [], tags: [{ tag: { name: 'Autoestima' } }] }])  // propios
      .mockResolvedValueOnce([t1, t2])                                     // piscina
      .mockResolvedValueOnce([])                                           // populares
      .mockResolvedValueOnce([t1, t2])                                     // vistas completas
      .mockResolvedValue([]);

    const feed = await service.getFeed('user-1');
    expect(feed.items[0].id).toBe('t2');
  });

  describe('reportStory', () => {
    it('notifica 404 si el relato no existe o está dado de baja', async () => {
      prisma.story.findFirst.mockResolvedValue(null);

      await expect(
        service.reportStory('user-1', 'story-1', { reason: 'OFFENSIVE' } as any),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.report.create).not.toHaveBeenCalled();
    });

    it('rechaza reportar el propio relato', async () => {
      prisma.story.findFirst.mockResolvedValue({
        id: 'story-1',
        character: { userId: 'user-1' },
      });

      await expect(
        service.reportStory('user-1', 'story-1', { reason: 'OFFENSIVE' } as any),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.report.create).not.toHaveBeenCalled();
    });

    it('rechaza un reporte duplicado', async () => {
      prisma.story.findFirst.mockResolvedValue({
        id: 'story-1',
        character: { userId: 'owner-1' },
      });
      prisma.report.findFirst.mockResolvedValue({ id: 'rep-0' });

      await expect(
        service.reportStory('user-1', 'story-1', { reason: 'OFFENSIVE' } as any),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.report.create).not.toHaveBeenCalled();
    });

    it('registra el reporte de un relato ajeno', async () => {
      prisma.story.findFirst.mockResolvedValue({
        id: 'story-1',
        character: { userId: 'owner-1' },
      });
      prisma.report.findFirst.mockResolvedValue(null);

      const result = await service.reportStory('user-1', 'story-1', { reason: 'OFFENSIVE' } as any);

      expect(prisma.report.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          reporterUserId: 'user-1',
          reportedType: 'STORY',
          reportedId: 'story-1',
          reason: 'OFFENSIVE',
        }),
      });
      expect(result).toEqual({ reported: true });
    });
  });

  it('los listados públicos excluyen relatos no legibles por invitados', async () => {
    prisma.story.findMany.mockResolvedValue([]);

    await service.listPublic({ limit: 5 } as any);
    expect(prisma.story.findMany.mock.calls[0][0].where).toMatchObject({
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
      guestReadable: true,
    });

    await service.listPublicByIds(['story-1']);
    const lastCall = prisma.story.findMany.mock.calls.at(-1)?.[0];
    expect(lastCall?.where).toMatchObject({
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
      guestReadable: true,
    });
  });
});
