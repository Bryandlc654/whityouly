import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppThrottlerStorage } from './app-throttler.storage.js';
import { env } from '../../config/env.js';
import type { RedisService } from '../redis/redis.service.js';

const original = {
  redisThrottlerTimeoutMs: env.redisThrottlerTimeoutMs,
  redisThrottlerRetryMs: env.redisThrottlerRetryMs,
};

describe('AppThrottlerStorage', () => {
  let evalMock: ReturnType<typeof vi.fn>;
  let redisService: RedisService;

  beforeEach(() => {
    env.redisThrottlerTimeoutMs = 30;
    env.redisThrottlerRetryMs = 5_000;
    evalMock = vi.fn().mockResolvedValue([1, 60_000, 0, 0]);
    redisService = {
      getClient: () => ({ isReady: true, eval: evalMock }),
    } as unknown as RedisService;
  });

  it('usa Redis cuando está disponible', async () => {
    const storage = new AppThrottlerStorage(redisService);
    const result = await storage.increment('k', 60_000, 10, 0, 'default');
    expect(result.totalHits).toBe(1);
    expect(evalMock).toHaveBeenCalledTimes(1);
  });

  it('cae a memoria si Redis lanza error y no sigue golpeando Redis', async () => {
    evalMock.mockRejectedValue(new Error('ECONNREFUSED'));
    const storage = new AppThrottlerStorage(redisService);

    const first = await storage.increment('k', 60_000, 10, 0, 'default');
    const second = await storage.increment('k', 60_000, 10, 0, 'default');

    expect(first.totalHits).toBe(1);
    expect(second.totalHits).toBe(2);
    expect(evalMock).toHaveBeenCalledTimes(1);
  });

  it('aplica timeout y usa memoria si Redis no responde', async () => {
    evalMock.mockImplementation(() => new Promise(() => undefined));
    const storage = new AppThrottlerStorage(redisService);

    const started = Date.now();
    const result = await storage.increment('k', 60_000, 10, 0, 'default');
    const elapsed = Date.now() - started;

    expect(result.totalHits).toBe(1);
    expect(elapsed).toBeLessThan(1_000);
    expect(evalMock).toHaveBeenCalledTimes(1);
  });

  it('usa memoria si el cliente Redis aún no está listo', async () => {
    const notReady = {
      getClient: () => ({ isReady: false, eval: evalMock }),
    } as unknown as RedisService;
    const storage = new AppThrottlerStorage(notReady);

    const result = await storage.increment('k', 60_000, 10, 0, 'default');
    expect(result.totalHits).toBe(1);
    expect(evalMock).not.toHaveBeenCalled();
  });

  it('sin REDIS_URL usa memoria', async () => {
    const storage = new AppThrottlerStorage({ getClient: () => null } as unknown as RedisService);
    const result = await storage.increment('k', 60_000, 10, 0, 'default');
    expect(result.totalHits).toBe(1);
  });

  afterEach(() => {
    env.redisThrottlerTimeoutMs = original.redisThrottlerTimeoutMs;
    env.redisThrottlerRetryMs = original.redisThrottlerRetryMs;
  });
});
