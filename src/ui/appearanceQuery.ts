// The theme and the reader text size as TanStack queries. The Aa sheet and Settings both read and
// change them here, so they always show the same values.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { getTextSize, getTheme, setTextSize, setTheme } from '../platform/preferences';
import { applyTheme, type ThemePreference } from './theme/appTheme';

export const THEME_QUERY_KEY = ['theme'];
export const TEXT_SIZE_QUERY_KEY = ['textSize'];

export function useTheme() {
  return useQuery({ queryKey: THEME_QUERY_KEY, queryFn: getTheme });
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
  return useQuery({ queryKey: TEXT_SIZE_QUERY_KEY, queryFn: getTextSize });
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
