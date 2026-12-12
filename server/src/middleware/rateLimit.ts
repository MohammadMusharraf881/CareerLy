import type { Request, Response, NextFunction } from 'express';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyGenerator?: (req: Request) => string;
}

/**
 * Dependency-free fixed-window in-memory rate limiter.
 * Suitable for single-process SQLite deployments; swap to Redis for multi-instance production.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, RateLimitBucket>();
  const { windowMs, max, message = 'Too many requests. Please try again later.' } = options;

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(windowMs, 60_000));
  cleanupTimer.unref?.();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key =
      options.keyGenerator?.(req) ??
      `${req.ip || req.socket.remoteAddress || 'unknown'}:${req.baseUrl}`;
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: message });
      return;
    }

    existing.count += 1;
    next();
  };
}
