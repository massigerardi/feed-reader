// The theme, the reader text size and Load images automatically as TanStack queries. The Aa sheet
// and Settings both read and change them here, so they always show the same values.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  getLoadImages,
  getTextSize,
  getTheme,
  setLoadImages,
  setTextSize,
  setTheme,
} from '../platform/preferences';
import { applyTheme, type ThemePreference } from './theme/appTheme';

export const THEME_QUERY_KEY = ['theme'];
export const TEXT_SIZE_QUERY_KEY = ['textSize'];
export const LOAD_IMAGES_QUERY_KEY = ['loadImages'];

// Read from Preferences once per session and never again: the query data is the session's value,
// which a failed write must not lose to a refetch or to garbage collection. A local read, so it runs
// offline too.
const SESSION_VALUE = {
  staleTime: Number.POSITIVE_INFINITY,
  gcTime: Number.POSITIVE_INFINITY,
  networkMode: 'always',
} as const;

export function useTheme() {
  return useQuery({ queryKey: THEME_QUERY_KEY, queryFn: getTheme, ...SESSION_VALUE });
}

// Applies the theme at once, then remembers it. A failed write leaves it for this session only,
// with no error shown (E10/error).
export function useSetTheme() {
  const queryClient = useQueryClient();
  return useCallback(
    async (next: ThemePreference) => {
      queryClient.setQueryData(THEME_QUERY_KEY, next);
      applyTheme(next);
      try {
        await setTheme(next);
      } catch {
        // Nothing to show.
      }
    },
    [queryClient],
  );
}

export function useTextSize() {
  return useQuery({ queryKey: TEXT_SIZE_QUERY_KEY, queryFn: getTextSize, ...SESSION_VALUE });
}

// Shows the text-size step at once, then remembers it, like the theme.
export function useSetTextSize() {
  const queryClient = useQueryClient();
  return useCallback(
    async (step: number) => {
      queryClient.setQueryData(TEXT_SIZE_QUERY_KEY, step);
      try {
        await setTextSize(step);
      } catch {
        // Nothing to show.
      }
    },
    [queryClient],
  );
}

export function useLoadImages() {
  return useQuery({ queryKey: LOAD_IMAGES_QUERY_KEY, queryFn: getLoadImages, ...SESSION_VALUE });
}

// Switches Load images automatically at once, then remembers it, like the theme.
export function useSetLoadImages() {
  const queryClient = useQueryClient();
  return useCallback(
    async (on: boolean) => {
      queryClient.setQueryData(LOAD_IMAGES_QUERY_KEY, on);
      try {
        await setLoadImages(on);
      } catch {
        // Nothing to show.
      }
    },
    [queryClient],
  );
}
