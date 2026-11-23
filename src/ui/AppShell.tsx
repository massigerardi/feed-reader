import { type BackButtonEvent, useIonRouter } from '@ionic/react';
import { useEffect } from 'react';
import { minimizeApp } from '../platform/backButton';
import { hideSplash } from '../platform/splash';
import { MainTabs } from './MainTabs';
import { isTabRoot } from './tabBar';

export function AppShell() {
  const router = useIonRouter();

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

  return <MainTabs />;
}
