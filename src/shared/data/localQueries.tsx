// Cached reads of this device's saved data. Screens showing the same data share one load, and every saved change, from
// this page, another tab or sync, refreshes what is on screen. Writes go through the repositories.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { academicRepository } from '../features/academic/data-access/academicStore';

export type LocalQuery<T> = { status: 'loading' } | { status: 'failed' } | { status: 'loaded'; value: T };

const localKey = 'local';

// The data is on the device, so queries run offline, and only a change notification makes them out of date.
export function createLocalQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: {
    queries: { networkMode: 'always', staleTime: Infinity, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
    mutations: { networkMode: 'always' },
  } });
}

export function refreshOnChange(client: QueryClient, subscribe: (listener: () => void) => () => void): () => void {
  return subscribe(() => {
    // A load already under way may have read the data before the change. Refreshing restarts it only for a screen that is
    // open and already shows data, so the others are stopped first.
    void client.cancelQueries({ queryKey: [localKey], predicate: query => query.state.data === undefined || !query.isActive() })
      .then(() => client.invalidateQueries({ queryKey: [localKey] }));
  });
}

export function LocalQueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(createLocalQueryClient);
  // Every kind of change is heard here, because lists of one kind depend on others, such as tasks on their modules.
  useEffect(() => refreshOnChange(client, academicRepository.subscribe), [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export function useLocalQuery<T>(key: readonly string[], load: () => Promise<T>): { query: LocalQuery<T>; retry(): void } {
  const result = useQuery({ queryKey: [localKey, ...key], queryFn: load });
  const { data, isSuccess } = result;
  const failed = result.isError && !result.isFetching;
  // Keeps its identity between renders, so effects can follow a refresh.
  const query = useMemo<LocalQuery<T>>(() => isSuccess ? { status: 'loaded', value: data }
    : { status: failed ? 'failed' : 'loading' }, [data, isSuccess, failed]);
  return { query, retry: () => { void result.refetch(); } };
}
