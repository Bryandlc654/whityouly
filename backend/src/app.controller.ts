import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AppService } from './app.service.js';
import { PrismaService } from './prisma/prisma.service.js';

@ApiTags('Health')
@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  /**
   * Sonda pública para el balanceador y el monitoreo. Comprueba que la API
   * responde y que la base de datos contesta una consulta trivial. No expone
   * versiones, configuración ni secretos: solo el estado.
   */
  @Get('health')
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @ApiOperation({ summary: 'Estado de la API y de la base de datos' })
  @ApiResponse({ status: 200, description: 'API y base de datos disponibles.' })
  @ApiResponse({ status: 503, description: 'La base de datos no responde.' })
  async health(@Res({ passthrough: true }) res: Response) {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', db: 'ok' };
    } catch {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { status: 'error', db: 'down' };
    }
  }
}
