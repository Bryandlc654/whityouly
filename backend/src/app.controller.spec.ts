import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaService } from './prisma/prisma.service.js';

describe('AppController', () => {
  let appController: AppController;
  let prisma: { $queryRaw: ReturnType<typeof vi.fn> };
  let response: { status: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    prisma = { $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]) };
    response = { status: vi.fn() };

    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('health', () => {
    it('responde 200 y "ok" cuando la base de datos contesta', async () => {
      const result = await appController.health(response as any);

      expect(result).toEqual({ status: 'ok', db: 'ok' });
      expect(prisma.$queryRaw).toHaveBeenCalled();
      expect(response.status).not.toHaveBeenCalled();
    });

    it('responde 503 y "down" cuando la base de datos falla', async () => {
      prisma.$queryRaw.mockRejectedValue(new Error('connection refused'));

      const result = await appController.health(response as any);

      expect(result).toEqual({ status: 'error', db: 'down' });
      expect(response.status).toHaveBeenCalledWith(503);
      // No se filtra el mensaje del error en la respuesta.
      expect(JSON.stringify(result)).not.toContain('connection refused');
    });
  });
});
