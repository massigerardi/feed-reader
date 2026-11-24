import { type BackButtonEvent, useIonRouter } from '@ionic/react';
import { useEffect, useEffectEvent } from 'react';
import { onResume } from '../platform/appLifecycle';
import { minimizeApp } from '../platform/backButton';
import { hideSplash } from '../platform/splash';
import { isAutoRefreshDue } from '../services/feeds';
import { MainTabs } from './MainTabs';
import { isTabRoot } from './tabBar';
import { useRefreshAll } from './useRefreshAll';

export function AppShell() {
  const router = useIonRouter();
  const refresh = useRefreshAll();
  const autoRefresh = useEffectEvent(() => refresh('auto'));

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
