import type { IncomingMessage } from 'node:http';
import { isIPv6 } from 'node:net';

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface FailureLimiter {
  check: (key: string) => RateLimitResult;
  recordFailure: (key: string) => RateLimitResult;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const DEFAULT_MAX_BUCKETS = 1_000;
const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const IPV4_MAPPED_RE = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

function expandIpv6Prefix64(ip: string): string {
  const clean = ip.split('%')[0] ?? ip;
  const [leftRaw, rightRaw] = clean.split('::');
  const left = leftRaw ? leftRaw.split(':').filter(Boolean) : [];
  const right = rightRaw ? rightRaw.split(':').filter(Boolean) : [];
  const missing = rightRaw !== undefined ? Math.max(0, 8 - left.length - right.length) : 0;
  const parts = [...left, ...Array<string>(missing).fill('0'), ...right];
  const prefix = parts.slice(0, 4).map((hex) => hex.padStart(4, '0').toLowerCase());
  return `${prefix.join(':')}/64`;
}

export function normalizeClientIp(raw: string): string {
  const trimmed = raw.trim();
  const mapped = IPV4_MAPPED_RE.exec(trimmed);
  if (mapped?.[1]) return mapped[1];
  if (isIPv6(trimmed)) return expandIpv6Prefix64(trimmed);
  return trimmed || 'unknown';
}

export function extractClientIp(req: IncomingMessage, trustProxy = true): string {
  const remote = req.socket.remoteAddress ?? 'unknown';
  if (trustProxy && LOOPBACK_ADDRS.has(remote)) {
    const raw = req.headers['x-forwarded-for'];
    const combined = Array.isArray(raw) ? raw.join(',') : raw;
    const parts = combined?.split(',').map((s) => s.trim()).filter(Boolean) ?? [];
    const rightmost = parts[parts.length - 1];
    if (rightmost) return normalizeClientIp(rightmost);
  }
  return normalizeClientIp(remote);
}

function pruneAndCapBuckets(
  buckets: Map<string, RateBucket>,
  now: number,
  maxBuckets: number,
  state: { lastSweepAt: number },
): void {
  if (buckets.size < maxBuckets) return;
  if (now - state.lastSweepAt >= 1_000) {
    for (const [k, b] of buckets) {
      if (now >= b.resetAt) buckets.delete(k);
    }
    state.lastSweepAt = now;
  }
  while (buckets.size >= maxBuckets) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

function retrySeconds(resetAt: number, now: number): number {
  return Math.max(1, Math.ceil((resetAt - now) / 1000));
}

export function createRateLimiter(config: RateLimitConfig): (key: string) => RateLimitResult {
  const buckets = new Map<string, RateBucket>();
  const maxBuckets = config.maxBuckets ?? DEFAULT_MAX_BUCKETS;
  const sweepState = { lastSweepAt: 0 };

  return (key: string) => {
    const now = Date.now();
    const bucket = buckets.get(key);
    if (bucket && now < bucket.resetAt) {
      if (bucket.count >= config.maxRequests) {
        return { allowed: false, retryAfterSec: retrySeconds(bucket.resetAt, now) };
      }
      bucket.count += 1;
      return { allowed: true, retryAfterSec: 0 };
    }
    if (bucket) buckets.delete(key);
    pruneAndCapBuckets(buckets, now, maxBuckets, sweepState);
    buckets.set(key, { count: 1, resetAt: now + config.windowMs });
    return { allowed: true, retryAfterSec: 0 };
  };
}

export function createFailureLimiter(config: RateLimitConfig): FailureLimiter {
  const buckets = new Map<string, RateBucket>();
  const maxBuckets = config.maxBuckets ?? DEFAULT_MAX_BUCKETS;
  const sweepState = { lastSweepAt: 0 };

  const check = (key: string): RateLimitResult => {
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) return { allowed: true, retryAfterSec: 0 };
    if (bucket.count >= config.maxRequests) {
      return { allowed: false, retryAfterSec: retrySeconds(bucket.resetAt, now) };
    }
    return { allowed: true, retryAfterSec: 0 };
  };

  const recordFailure = (key: string): RateLimitResult => {
    const now = Date.now();
    const bucket = buckets.get(key);
    if (bucket && now < bucket.resetAt) {
      bucket.count += 1;
      if (bucket.count >= config.maxRequests) {
        return { allowed: false, retryAfterSec: retrySeconds(bucket.resetAt, now) };
      }
      return { allowed: true, retryAfterSec: 0 };
    }
    if (bucket) buckets.delete(key);
    pruneAndCapBuckets(buckets, now, maxBuckets, sweepState);
    buckets.set(key, { count: 1, resetAt: now + config.windowMs });
    return { allowed: config.maxRequests > 1, retryAfterSec: config.maxRequests > 1 ? 0 : retrySeconds(now + config.windowMs, now) };
  };

  return { check, recordFailure };
}
