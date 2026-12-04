import { useCallback, useEffect, useState } from 'react';
import { getAllSyncQueueItems } from '../lib/offlineDb';
import { runPendingSynchronization } from '../lib/syncManager';
import type { SyncQueueItem } from '../types/clues';

export type ConnectionHealth = 'verde' | 'amarillo' | 'rojo';

export function useConnectionAndSync() {
  const [navigatorOnline, setNavigatorOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [serverReachable, setServerReachable] = useState(true);
  const [intermittent, setIntermittent] = useState(false);
  const [queueItems, setQueueItems] = useState<SyncQueueItem[]>([]);
  const [syncingNow, setSyncingNow] = useState(false);

  const refreshQueue = useCallback(async () => {
    try {
      const items = await getAllSyncQueueItems();
      setQueueItems(items);
      return items;
    } catch {
      return [];
    }
  }, []);

  const checkHealthAndSync = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setNavigatorOnline(false);
      setServerReachable(false);
      return;
    }

    setNavigatorOnline(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const start = Date.now();

    try {
      const res = await fetch('/api/health', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const elapsed = Date.now() - start;
      if (res.ok) {
        setServerReachable(true);
        setIntermittent(elapsed > 2200);
        const items = await refreshQueue();
        const hasPending = items.some((i) => i.estado !== 'sincronizado');
        if (hasPending) {
          setSyncingNow(true);
          await runPendingSynchronization((updated) => setQueueItems(updated));
          setSyncingNow(false);
        }
      } else {
        setServerReachable(false);
      }
    } catch {
      setServerReachable(false);
    } finally {
      clearTimeout(timer);
    }
  }, [refreshQueue]);

  useEffect(() => {
    refreshQueue();
    checkHealthAndSync();

    const handleOnline = () => {
      setNavigatorOnline(true);
      checkHealthAndSync();
    };
    const handleOffline = () => {
      setNavigatorOnline(false);
      setServerReachable(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const interval = setInterval(checkHealthAndSync, 20000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, [checkHealthAndSync, refreshQueue]);

  const pendingItems = queueItems.filter((i) => i.estado !== 'sincronizado');

  let status: ConnectionHealth = 'verde';
  if (!navigatorOnline || !serverReachable) {
    status = 'rojo';
  } else if (intermittent || pendingItems.length > 0 || syncingNow) {
    status = 'amarillo';
  }

  return {
    status,
    isOnline: navigatorOnline && serverReachable,
    pendingCount: pendingItems.length,
    queueItems,
    syncingNow,
    triggerSync: checkHealthAndSync,
    refreshQueue,
  };
}
