// The AI backend and the saved connection as TanStack queries. Settings and the AI analysis page both
// read them here, so the Settings note and the backend picker always agree. The usage figures too.
import { useIonViewWillEnter } from '@ionic/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import type { Connection } from '../core';
import {
  type AiBackend,
  analysisUsage,
  hasSavedKey,
  readAnalysisBackend,
  readDailyTokenCap,
  readSavedConnection,
  readSetupDismissed,
  setAnalysisBackend,
  subscribeAnalysis,
} from '../services/analysis';

export const AI_BACKEND_QUERY_KEY = ['ai', 'backend'];
export const AI_CONNECTION_QUERY_KEY = ['ai', 'connection'];
// Whether a key is saved for a connection's origin, keyed under this by the connection. Only the
// answer is held here, never the key.
export const AI_KEY_SAVED_QUERY_KEY = ['ai', 'keySaved'];
export const AI_USAGE_QUERY_KEY = ['ai', 'usage'];
export const AI_DAILY_CAP_QUERY_KEY = ['ai', 'dailyCap'];
export const AI_SETUP_DISMISSED_QUERY_KEY = ['ai', 'setupDismissed'];

// Read once per session, like the appearance settings: the query data is the session's value. A
// local read, so it runs offline too.
const SESSION_VALUE = {
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: Number.POSITIVE_INFINITY,
  networkMode: 'always',
} as const;

export function useAiBackend() {
  return useQuery({
    queryKey: AI_BACKEND_QUERY_KEY,
    queryFn: readAnalysisBackend,
    ...SESSION_VALUE,
  });
}

export function useSavedConnection() {
  return useQuery({
    queryKey: AI_CONNECTION_QUERY_KEY,
    queryFn: readSavedConnection,
    ...SESSION_VALUE,
  });
}

// Whether the List tab's setup card is dismissed for good. Don't show again and a connect set the
// query data.
export function useSetupDismissed() {
  return useQuery({
    queryKey: AI_SETUP_DISMISSED_QUERY_KEY,
    queryFn: readSetupDismissed,
    ...SESSION_VALUE,
  });
}

// The daily token cap. The Daily token limit section sets the query data after a save.
export function useDailyCap() {
  return useQuery({
    queryKey: AI_DAILY_CAP_QUERY_KEY,
    queryFn: readDailyTokenCap,
    ...SESSION_VALUE,
  });
}

// Whether secure storage keeps a key for the connection; read only for a saved connection.
export function useKeySaved(connection: Connection | null | undefined) {
  return useQuery({
    queryKey: [...AI_KEY_SAVED_QUERY_KEY, connection ?? null],
    queryFn: () => (connection ? hasSavedKey(connection) : false),
    enabled: connection !== undefined && connection !== null,
  });
}

export type EffectiveBackend = {
  // Own API key only when it is stored and a connection is saved; undefined until both are read.
  backend: AiBackend | undefined;
  connection: Connection | null | undefined;
};

export function useEffectiveBackend(): EffectiveBackend {
  const { data: stored } = useAiBackend();
  const { data: connection } = useSavedConnection();
  if (stored === undefined || connection === undefined) {
    return { backend: undefined, connection: undefined };
  }
  return { backend: stored === 'own-key' && connection !== null ? 'own-key' : 'none', connection };
}

// Shows the new backend at once, then stores it. When the write fails the previous value comes
// back and this resolves false.
export function useSetAiBackend() {
  const queryClient = useQueryClient();
  return useCallback(
    async (next: AiBackend): Promise<boolean> => {
      const previous = queryClient.getQueryData<AiBackend>(AI_BACKEND_QUERY_KEY);
      queryClient.setQueryData(AI_BACKEND_QUERY_KEY, next);
      try {
        await setAnalysisBackend(next);
        return true;
      } catch {
        queryClient.setQueryData(AI_BACKEND_QUERY_KEY, previous);
        return false;
      }
    },
    [queryClient],
  );
}

// Today's and this month's usage. Read again on every entry to the page that calls it and after
// every analysis event while it is mounted, so the figures follow a run without leaving the page. A
// failed read is not retried until the next entry.
export function useAnalysisUsage() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: AI_USAGE_QUERY_KEY,
    queryFn: () => analysisUsage(Date.now()),
    retry: false,
  });
  useIonViewWillEnter(() => {
    void queryClient.invalidateQueries({ queryKey: AI_USAGE_QUERY_KEY });
  });
  useEffect(
    () =>
      subscribeAnalysis(() => {
        void queryClient.invalidateQueries({ queryKey: AI_USAGE_QUERY_KEY });
      }),
    [queryClient],
  );
  return query;
}
