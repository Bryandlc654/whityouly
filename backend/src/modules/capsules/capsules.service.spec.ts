import { Test, TestingModule } from '@nestjs/testing';
import { CapsulesService } from './capsules.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const DAY_MS = 24 * 60 * 60_000;

describe('CapsulesService', () => {
  let service: CapsulesService;
  let prisma: any;

  const capsule = (overrides: Partial<Record<string, unknown>> = {}) => ({
    id: 'capsule-1',
    userId: 'user-1',
    content: 'Un mensaje muy privado para mi yo del futuro',
    mood: 'esperanza',
    openAt: new Date(Date.now() + 10 * DAY_MS),
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  });

  beforeEach(async () => {
    prisma = {
      capsule: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn(),
        update: vi.fn(),
        findFirst: vi.fn().mockResolvedValue({ id: 'capsule-1' }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [CapsulesService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get(CapsulesService);
  });

  it('no revela contenido ni título de una cápsula sellada', async () => {
    prisma.capsule.findMany.mockResolvedValue([capsule()]);

    const result = await service.list('user-1');

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: 'capsule-1',
      title: 'Cápsula sellada',
      content: null,
      isOpen: false,
    });
    expect(JSON.stringify(result.items[0])).not.toContain('muy privado');
  });

  it('devuelve el contenido completo cuando la cápsula ya está abierta', async () => {
    prisma.capsule.findMany.mockResolvedValue([
      capsule({ openAt: new Date(Date.now() - DAY_MS) }),
    ]);

    const result = await service.list('user-1');

    expect(result.items[0]).toMatchObject({
      title: 'Un mensaje muy privado para mi yo del futuro',
      content: 'Un mensaje muy privado para mi yo del futuro',
      isOpen: true,
    });
  });

  it('crear una cápsula futura devuelve la vista sellada', async () => {
    prisma.capsule.create.mockResolvedValue(capsule());

    const created = await service.create('user-1', {
      content: 'Un mensaje muy privado para mi yo del futuro',
      mood: 'esperanza',
      openAt: new Date(Date.now() + 10 * DAY_MS).toISOString(),
    } as any);

    expect(created).toMatchObject({ content: null, title: 'Cápsula sellada', isOpen: false });
  });

  it('al volver a sellar una cápsula (fecha futura) oculta el contenido', async () => {
    prisma.capsule.update.mockResolvedValue(
      capsule({ openAt: new Date(Date.now() + 5 * DAY_MS) }),
    );

    const updated = await service.update('user-1', 'capsule-1', {
      openAt: new Date(Date.now() + 5 * DAY_MS).toISOString(),
    } as any);

    expect(updated).toMatchObject({ content: null, isOpen: false });
  });
});
