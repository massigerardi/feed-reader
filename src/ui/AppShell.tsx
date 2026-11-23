import { type BackButtonEvent, IonRouterOutlet, useIonRouter } from '@ionic/react';
import { useEffect } from 'react';
import { Route } from 'react-router-dom';
import { minimizeApp } from '../platform/backButton';
import { hideSplash } from '../platform/splash';
import { Home } from './pages/Home';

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

  return (
    <IonRouterOutlet>
      <Route path="/" element={<Home />} />
    </IonRouterOutlet>
  );
}
