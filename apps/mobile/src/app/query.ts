import NetInfo from '@react-native-community/netinfo';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { onlineManager, QueryClient } from '@tanstack/react-query';

import { isRetryable } from '@lib/errors';

import type { KeyValueStore, MockControls } from '@domain';
import type { Persister } from '@tanstack/react-query-persist-client';

/** Cached server data survives restarts for a day; older caches are discarded. */
export const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const QUERY_CACHE_KEY = 'query-cache.v1';

/** Server-state cache (ADR 0003). Retries only errors worth retrying. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Kept at least as long as the persisted cache, so restored data isn't collected.
        gcTime: CACHE_MAX_AGE_MS,
        retry: (count, error) => count < 2 && isRetryable(error),
      },
      mutations: { retry: (count, error) => count < 1 && isRetryable(error) },
    },
  });
}

/**
 * Online = the device has a connection and the dev "offline" switch is off. Queries
 * pause while offline and resume on reconnect; screens show cached data meanwhile.
 * Returns an unsubscribe function.
 */
export function wireOnlineManager(mock: MockControls | undefined): () => void {
  let connected = true;
  const update = () => {
    onlineManager.setOnline(connected && !(mock?.isOffline() ?? false));
  };
  const unsubscribeNet = NetInfo.addEventListener(state => {
    connected = state.isConnected !== false;
    update();
  });
  const unsubscribeMock = mock?.subscribe(update);
  update();
  return () => {
    unsubscribeNet();
    unsubscribeMock?.();
  };
}

/**
 * Persists the query cache on MMKV (ADR 0003), so a cold start shows the last known
 * reports, complaint details and consent instantly, including offline, and then
 * refreshes in the background.
 */
export function createQueryPersister(store: KeyValueStore): Persister {
  // MMKV is synchronous; the persister accepts plain values as well as promises.
  return createAsyncStoragePersister({
    key: QUERY_CACHE_KEY,
    throttleTime: 1000,
    storage: {
      getItem: key => store.getString(key) ?? null,
      setItem: (key, value) => {
        store.setString(key, value);
      },
      removeItem: key => {
        store.remove(key);
      },
    },
  });
}

/** What goes to disk: successful queries, except the session (auth storage owns it). */
export function shouldPersistQuery(query: {
  queryKey: readonly unknown[];
  state: { status: string };
}) {
  return query.state.status === 'success' && query.queryKey[0] !== 'session';
}
