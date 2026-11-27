import { type BackButtonEvent, useIonRouter } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';
import { onResume } from '../platform/appLifecycle';
import { minimizeApp } from '../platform/backButton';
import { hideSplash } from '../platform/splash';
import { requestAnalysis, subscribeAnalysis } from '../services/analysis';
import { isAutoRefreshDue } from '../services/feeds';
import { useTheme } from './appearanceQuery';
import { MainTabs } from './MainTabs';
import { patchArticleInLists } from './readingListCache';
import { isTabRoot } from './tabBar';
import { applyTheme } from './theme/appTheme';
import { useRefreshAll } from './useRefreshAll';

export function AppShell() {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const refresh = useRefreshAll();
  const autoRefresh = useEffectEvent(() => refresh('auto'));
  const { data: theme } = useTheme();
  // Before it is read, the theme main.tsx applied at startup still stands.
  const reapplyTheme = useEffectEvent(() => {
    if (theme !== undefined) {
      applyTheme(theme);
    }
  });

  // Overlays (100) and the menu (99) handle back first. On a tab root, back sends the app to the
  // background instead of letting the router outlet (0) step back through earlier tab switches.
  // Below the outlet, the last handler (-1) does the same on any other page with nothing to pop.
  useEffect(() => {
    const onBackButton = (event: Event) => {
      const { register } = (event as BackButtonEvent).detail;
      register(1, (processNextHandler) => {
        if (isTabRoot(router.routeInfo.pathname)) {
          void minimizeApp();
          return;
        }
        processNextHandler();
      });
      register(-1, () => {
        if (!router.canGoBack()) {
          void minimizeApp();
        }
      });
    };
    document.addEventListener('ionBackButton', onBackButton);
    return () => document.removeEventListener('ionBackButton', onBackButton);
  }, [router]);

  useEffect(() => {
    void hideSplash();
  }, []);

  // MainActivity resets the bar icons from the system night mode on every resume, before the
  // resume event reaches the app, so the app theme sets them again.
  useEffect(() => onResume(() => reapplyTheme()), []);

  // On cold start and on every resume, refreshes every feed when the last refresh is more than 15
  // minutes old. A check that finishes after cleanup is ignored, so StrictMode's double mount
  // starts one run.
  useEffect(() => {
    let active = true;
    const check = async () => {
      if ((await isAutoRefreshDue()) && active) {
        await autoRefresh();
      }
    };
    void check();
    const stop = onResume(() => void check());
    return () => {
      active = false;
      stop();
    };
  }, []);

  // On cold start and on every resume, analyzes the pending articles when analysis is on. A run
  // already going is joined, so StrictMode's double mount starts one.
  useEffect(() => {
    void requestAnalysis();
    return onResume(() => void requestAnalysis());
  }, []);

  // Each saved category is patched into the cached rows, never by refetching a list, so no row
  // moves while results arrive.
  useEffect(
    () =>
      subscribeAnalysis((event) => {
        for (const { id, categoryKey } of event.rows) {
          patchArticleInLists(queryClient, id, { categoryKey });
        }
      }),
    [queryClient],
  );

  return <MainTabs />;
}
