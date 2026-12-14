import { Test, TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../common/translation/translate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../common/translation/translate')>();
  return { ...actual, translateStory: vi.fn(actual.translateStory) };
});

import * as translation from '../../common/translation/translate';
import { env } from '../../config/env.js';
import { StoriesService } from './stories.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { QuotaService } from '../../common/quota/quota.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { TreeService } from '../tree/tree.service.js';
import { ContentPreferencesService } from '../content-preferences/content-preferences.service.js';

const original = { ...env.translation };
const translateSpy = vi.mocked(translation.translateStory);

function detailRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'story-1',
    title: 'Título público',
    language: 'es',
    visibility: 'PUBLIC',
    status: 'PUBLISHED',
    translations: null,
    createdAt: new Date('2026-12-14T10:00:00Z'),
    updatedAt: new Date('2026-12-14T10:00:00Z'),
    character: { name: 'LuzEnPausa', avatarUrl: null },
    categories: [],
    emotions: [],
    tags: [],
    updates: [
      {
        id: 'upd-1',
        content: 'Contenido público del relato.',
        mediaAssetId: null,
        audioAssetId: null,
        stageOrder: 1,
        createdAt: new Date('2026-12-14T10:00:00Z'),
        mediaAsset: null,
        audioAsset: null,
      },
    ],
    _count: { comments: 0, companionships: 0, followers: 0 },
    ...overrides,
  };
}

describe('StoriesService · traducción', () => {
  let service: StoriesService;
  let prisma: any;

  beforeEach(async () => {
    Object.assign(env.translation, original, {
      provider: 'fake',
      targetLanguage: 'en',
      maxChars: 6000,
      dailyCharLimit: 100000,
      cacheTtlMs: 30 * 24 * 60 * 60_000,
    });
    translation.resetTranslationBudgetForTests();
    translateSpy.mockClear();

    prisma = {
      character: { findUnique: vi.fn().mockResolvedValue({ id: 'char-1' }) },
      story: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn().mockResolvedValue({}),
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
    prisma.$transaction = vi.fn((callback: (tx: unknown) => unknown) => callback(prisma));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StoriesService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: QuotaService,
          useValue: {
            consume: vi.fn().mockResolvedValue({
              allowed: true,
              limit: 20,
              remaining: 19,
              retryAfterSeconds: 0,
            }),
          },
        },
        {
          provide: NotificationsService,
          useValue: { create: vi.fn(), createMany: vi.fn() },
        },
        { provide: TreeService, useValue: { award: vi.fn().mockResolvedValue(true) } },
        {
          provide: ContentPreferencesService,
          useValue: {
            hiddenAuthorNames: vi.fn().mockResolvedValue([]),
            hiddenCharacterIds: vi.fn().mockResolvedValue([]),
            blockedByCharacterIds: vi.fn().mockResolvedValue([]),
            blockedRelation: vi.fn().mockResolvedValue(false),
          },
        },
      ],
    }).compile();

    service = module.get<StoriesService>(StoriesService);
  });

  afterEach(() => {
    Object.assign(env.translation, original);
    translation.resetTranslationBudgetForTests();
  });

  const store = (story: Record<string, unknown>, content = 'Contenido público del relato.') =>
    (service as unknown as { storeTranslation: (s: unknown, c: string) => Promise<void> }).storeTranslation(
      story,
      content,
    );

  it('no llama al proveedor para borradores, privados ni retirados', async () => {
    await store({
      id: 'story-1',
      title: 'Título',
      language: 'es',
      translations: null,
      status: 'DRAFT',
      visibility: 'PUBLIC',
    });
    await store({
      id: 'story-1',
      title: 'Título',
      language: 'es',
      translations: null,
      status: 'PUBLISHED',
      visibility: 'PRIVATE',
    });
    await store({
      id: 'story-1',
      title: 'Título',
      language: 'es',
      translations: null,
      status: 'WITHDRAWN',
      visibility: 'PUBLIC',
    });

    expect(translateSpy).not.toHaveBeenCalled();
    expect(prisma.story.update).not.toHaveBeenCalled();
  });

  it('traduce un relato público, guarda metadatos y reutiliza la caché vigente', async () => {
    const story = {
      id: 'story-1',
      title: 'Título público',
      language: 'es',
      translations: null as Record<string, unknown> | null,
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
    };

    await store(story);

    expect(translateSpy).toHaveBeenCalledTimes(1);
    expect(prisma.story.update).toHaveBeenCalledTimes(1);
    const savedMap = prisma.story.update.mock.calls[0][0].data.translations;
    expect(savedMap.en.title).toBe('[en] Título público');
    expect(savedMap.en.content).toBe('[en] Contenido público del relato.');
    expect(savedMap.en.sourceHash).toMatch(/^[a-f0-9]{64}$/);
    expect(Number.isFinite(Date.parse(savedMap.en.translatedAt))).toBe(true);

    // Segunda pasada con el mismo origen: caché vigente, cero llamadas nuevas.
    await store({ ...story, translations: savedMap });
    expect(translateSpy).toHaveBeenCalledTimes(1);
    expect(prisma.story.update).toHaveBeenCalledTimes(1);

    // Si cambia el contenido, la huella invalida y se vuelve a traducir.
    await store({ ...story, translations: savedMap }, 'Contenido editado.');
    expect(translateSpy).toHaveBeenCalledTimes(2);
    expect(prisma.story.update).toHaveBeenCalledTimes(2);
  });

  it('traduce y guarda todas las etapas del relato', async () => {
    const story = {
      id: 'story-1',
      title: 'Título público',
      language: 'es',
      translations: null as Record<string, unknown> | null,
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
    };

    await (
      service as unknown as {
        storeTranslation: (s: unknown, c: string, stages?: string[]) => Promise<void>;
      }
    ).storeTranslation(story, 'Apertura', ['Apertura', 'Segunda etapa', 'Tercera etapa']);

    const savedMap = prisma.story.update.mock.calls[0][0].data.translations;
    expect(savedMap.en.stages).toEqual([
      '[en] Apertura',
      '[en] Segunda etapa',
      '[en] Tercera etapa',
    ]);
    expect(savedMap.en.content).toBe('[en] Apertura');
  });

  it('si el proveedor falla conserva el original y limpia una traducción obsoleta', async () => {
    env.translation.provider = 'deepl';
    env.translation.apiKey = '';

    await store({
      id: 'story-1',
      title: 'Título',
      language: 'es',
      translations: {
        en: { title: 'Old', content: 'Old content', sourceHash: 'stale', translatedAt: '2026-01-01T00:00:00Z' },
      },
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
    });

    expect(prisma.story.update).toHaveBeenCalledWith({
      where: { id: 'story-1' },
      data: { translations: {} },
    });
  });

  it('publica sin esperar la traducción y la completa en segundo plano', async () => {
    prisma.story.create.mockResolvedValue(detailRow());
    prisma.story.findUnique.mockResolvedValue({
      id: 'story-1',
      title: 'Título público',
      language: 'es',
      translations: null,
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
      updates: [{ content: 'Contenido público del relato.' }],
    });

    const result = await service.create('user-1', {
      title: 'Título público',
      content: 'Contenido público del relato.',
      publish: true,
      visibility: 'PUBLIC',
    } as any);

    expect(result.id).toBe('story-1');
    await vi.waitFor(() => expect(prisma.story.update).toHaveBeenCalled());
    expect(translateSpy).toHaveBeenCalledTimes(1);
    const saved = prisma.story.update.mock.calls[0][0].data.translations;
    expect(saved.en.title).toBe('[en] Título público');
  });

  it('un borrador no programa traducción', async () => {
    prisma.story.create.mockResolvedValue(
      detailRow({ status: 'DRAFT', visibility: 'PUBLIC' }),
    );

    await service.create('user-1', {
      title: 'Título público',
      content: 'Contenido público del relato.',
      publish: false,
      visibility: 'PUBLIC',
    } as any);

    await Promise.resolve();
    expect(translateSpy).not.toHaveBeenCalled();
    expect(prisma.story.findUnique).not.toHaveBeenCalled();
    expect(prisma.story.update).not.toHaveBeenCalled();
  });
});
