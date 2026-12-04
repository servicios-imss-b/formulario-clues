import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

export interface TraceSpan {
  traceId: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  timestamp: string;
  slow: boolean;
}

export interface RumMetric {
  route: string;
  lcpMs?: number;
  fidMs?: number;
  ttfbMs?: number;
  connectionType?: string;
  offlineQueueSize?: number;
  errorMessage?: string;
  timestamp: string;
}

const MAX_SPANS = 200;
const MAX_RUM = 150;
const spans: TraceSpan[] = [];
const rumMetrics: RumMetric[] = [];

// Caché en memoria TTL (complementaria a Redis en despliegue productivo)
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}
const memoryCache = new Map<string, CacheEntry<unknown>>();

export function cacheGet<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

export function cacheSet<T>(key: string, value: T, ttlMs: number): void {
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function cacheInvalidatePrefix(prefix: string): void {
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}

export function openTelemetryMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const start = process.hrtime.bigint();
  const traceId = crypto.randomUUID();
  res.setHeader('X-Trace-Id', traceId);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    const rounded = Math.round(durationMs * 100) / 100;
    if (req.path.startsWith('/api/')) {
      const span: TraceSpan = {
        traceId,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: rounded,
        timestamp: new Date().toISOString(),
        slow: rounded > 300,
      };
      spans.unshift(span);
      if (spans.length > MAX_SPANS) spans.pop();
    }
  });

  next();
}

export function recordRumMetric(metric: RumMetric) {
  rumMetrics.unshift(metric);
  if (rumMetrics.length > MAX_RUM) rumMetrics.pop();
}

export function getTelemetrySummary() {
  const total = spans.length;
  const errors = spans.filter((s) => s.statusCode >= 500).length;
  const slowCount = spans.filter((s) => s.slow).length;
  const avgMs =
    total > 0
      ? Math.round(
          (spans.reduce((acc, s) => acc + s.durationMs, 0) / total) * 100
        ) / 100
      : 0;
  const sorted = [...spans].map((s) => s.durationMs).sort((a, b) => a - b);
  const p95Ms =
    sorted.length > 0 ? sorted[Math.floor(sorted.length * 0.95)] ?? 0 : 0;

  return {
    backend: {
      totalRequestsSampled: total,
      errorCount: errors,
      slowRequestsOver300ms: slowCount,
      avgLatencyMs: avgMs,
      p95LatencyMs: p95Ms,
      recentSpans: spans.slice(0, 25),
    },
    rum: {
      totalSamples: rumMetrics.length,
      recentSamples: rumMetrics.slice(0, 25),
    },
  };
}
