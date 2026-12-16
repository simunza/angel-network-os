export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string): RateLimitResult;
  reset(key: string): void;
}

export function createRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  now?: () => number;
}): RateLimiter {
  const store = new Map<string, number[]>();
  const getNow = options.now ?? (() => Date.now());

  return {
    check(key: string): RateLimitResult {
      const current = getNow();
      const windowStart = current - options.windowMs;
      const timestamps = (store.get(key) ?? []).filter((ts) => ts > windowStart);

      if (timestamps.length >= options.maxRequests) {
        const oldest = timestamps[0] ?? current;
        const retryAfterMs = Math.max(0, oldest + options.windowMs - current);
        store.set(key, timestamps);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        };
      }

      timestamps.push(current);
      store.set(key, timestamps);
      return {
        allowed: true,
        remaining: Math.max(0, options.maxRequests - timestamps.length),
        retryAfterSeconds: 0,
      };
    },
    reset(key: string): void {
      store.delete(key);
    },
  };
}

export const magicLinkIpLimiter = createRateLimiter({
  maxRequests: 10,
  windowMs: 15 * 60 * 1000,
});

export const magicLinkEmailLimiter = createRateLimiter({
  maxRequests: 5,
  windowMs: 15 * 60 * 1000,
});

export const intakeIpLimiter = createRateLimiter({
  maxRequests: 15,
  windowMs: 60 * 60 * 1000,
});

export const intakeEmailLimiter = createRateLimiter({
  maxRequests: 5,
  windowMs: 60 * 60 * 1000,
});
