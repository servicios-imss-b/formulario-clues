export function initRumMonitoring(getQueueSize: () => Promise<number>) {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') {
    return;
  }

  let lcpMs: number | undefined;

  try {
    const lcpObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) {
        lcpMs = Math.round(last.startTime);
      }
    });
    lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    // Algunos navegadores móviles no exponen LCP
  }

  const sendTelemetry = async () => {
    if (!navigator.onLine) return;
    try {
      const navEntry = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined;
      const ttfbMs = navEntry
        ? Math.round(navEntry.responseStart - navEntry.requestStart)
        : undefined;
      const conn = (
        navigator as Navigator & {
          connection?: { effectiveType?: string };
        }
      ).connection;
      const queueSize = await getQueueSize();

      await fetch('/api/telemetry/rum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route: window.location.pathname,
          lcpMs,
          ttfbMs,
          connectionType: conn?.effectiveType || 'desconocida',
          offlineQueueSize: queueSize,
        }),
        keepalive: true,
      });
    } catch {
      // Silencioso en modo sin conexión
    }
  };

  window.addEventListener('load', () => {
    setTimeout(sendTelemetry, 2500);
  });
}
