import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { RedisService, type RedisClient } from '../redis/redis.service';
import { env } from '../../config/env';
import { RedisThrottlerStorage } from './redis-throttler.storage';

type ThrottlerRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

/**
 * Selecciona el almacén de rate limiting según la configuración:
 * Redis si REDIS_URL está definido (recomendado en producción con varias instancias),
 * o el almacén en memoria por defecto en caso contrario.
 *
 * Si Redis falla o tarda más de `REDIS_THROTTLER_TIMEOUT_MS`, esa petición y las
 * siguientes durante `REDIS_THROTTLER_RETRY_MS` usan el almacén en memoria para
 * no dejar colgadas las peticiones ni devolver 500 por una caída de Redis.
 */
@Injectable()
export class AppThrottlerStorage implements ThrottlerStorage, OnApplicationShutdown {
  private readonly logger = new Logger(AppThrottlerStorage.name);
  private readonly memory = new ThrottlerStorageService();
  private readonly redis: RedisThrottlerStorage | null;
  private readonly client: RedisClient | null;
  private redisDisabledUntil = 0;

  constructor(redisService: RedisService) {
    const client = redisService.getClient();
    this.client = client;
    if (client) {
      this.redis = new RedisThrottlerStorage(client);
      this.logger.log('Rate limiting respaldado por Redis');
    } else {
      this.redis = null;
      this.logger.warn('Rate limiting en memoria (no apto para múltiples instancias)');
    }
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerRecord> {
    const now = Date.now();
    const redisReady = this.redis !== null && this.client?.isReady === true;
    if (!redisReady || now < this.redisDisabledUntil) {
      return this.memory.increment(key, ttl, limit, blockDuration, throttlerName);
    }

    try {
      return await this.withTimeout(
        this.redis!.increment(key, ttl, limit, blockDuration, throttlerName),
      );
    } catch (error) {
      this.redisDisabledUntil = Date.now() + env.redisThrottlerRetryMs;
      this.logger.warn(
        `Redis throttler falló; se usa memoria temporalmente: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return this.memory.increment(key, ttl, limit, blockDuration, throttlerName);
    }
  }

  private withTimeout<T>(promise: Promise<T>): Promise<T> {
    const timeoutMs = Math.max(1, env.redisThrottlerTimeoutMs);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('tiempo de espera de Redis agotado')), timeoutMs);
    });
    return Promise.race([promise, timeout]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  onApplicationShutdown(): void {
    this.memory.onApplicationShutdown();
  }
}
