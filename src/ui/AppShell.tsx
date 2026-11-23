import { type BackButtonEvent, useIonRouter } from '@ionic/react';
import { useEffect } from 'react';
import { minimizeApp } from '../platform/backButton';
import { hideSplash } from '../platform/splash';
import { MainTabs } from './MainTabs';

export function AppShell() {
  const router = useIonRouter();

  // Overlays (100), the menu (99) and the router outlet (0) handle back first. This runs last
  // and sends the app to the background when there is no page left to pop.
  useEffect(() => {
    const onBackButton = (event: Event) => {
      (event as BackButtonEvent).detail.register(-1, () => {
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
