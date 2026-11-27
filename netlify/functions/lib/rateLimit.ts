import { HttpError } from './http';

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();

/**
 * Lightweight in-memory sliding-window rate limiter for Netlify Functions.
 * Protects sensitive operations (student registration verification, bulk uploads)
 * against rapid abuse within warm serverless instances.
 */
export function enforceRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): void {
  const now = Date.now();
  const windowStart = now - windowMs;

  const existing = buckets.get(key) ?? { timestamps: [] };
  const recent = existing.timestamps.filter((ts) => ts > windowStart);

  if (recent.length >= maxRequests) {
    const retryAfterSeconds = Math.ceil((recent[0] + windowMs - now) / 1000);
    throw new HttpError(
      429,
      `Too many requests. Please wait ${Math.max(1, retryAfterSeconds)} seconds and try again.`,
      'RATE_LIMITED'
    );
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });

  // Prevent unbounded map growth across long-lived containers
  if (buckets.size > 5000) {
    for (const [bucketKey, bucket] of buckets.entries()) {
      if (bucket.timestamps.length === 0 || bucket.timestamps[bucket.timestamps.length - 1] <= windowStart) {
        buckets.delete(bucketKey);
      }
    }
  }
}
