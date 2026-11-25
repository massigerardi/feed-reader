import { type BackButtonEvent, useIonRouter } from '@ionic/react';
import { useEffect, useEffectEvent } from 'react';
import { onResume } from '../platform/appLifecycle';
import { minimizeApp } from '../platform/backButton';
import { hideSplash } from '../platform/splash';
import { isAutoRefreshDue } from '../services/feeds';
import { useTheme } from './appearanceQuery';
import { MainTabs } from './MainTabs';
import { isTabRoot } from './tabBar';
import { applyTheme } from './theme/appTheme';
import { useRefreshAll } from './useRefreshAll';

export function AppShell() {
  const router = useIonRouter();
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

  return <MainTabs />;
}
