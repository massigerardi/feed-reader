import { IonApp, setupIonicReact } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { enableHardwareBackButton } from './platform/backButton';
import { AppShell } from './ui/AppShell';
import { applyInitialTheme } from './ui/theme/appTheme';
import { applyDynamicColor } from './ui/theme/dynamicColor';

import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import '@ionic/react/css/padding.css';
import '@ionic/react/css/float-elements.css';
import '@ionic/react/css/text-alignment.css';
import '@ionic/react/css/text-transformation.css';
import '@ionic/react/css/flex-utils.css';
import '@ionic/react/css/display.css';
import '@ionic/react/css/palettes/dark.class.css';
import './ui/theme/theme.css';

setupIonicReact({ mode: 'md' });

// Every query reads the device's own database or preferences, so none waits for a connection:
// TanStack Query would otherwise pause them while offline, and a list would not show what was just
// saved (an import, say) until the connection came back.
const queryClient = new QueryClient({ defaultOptions: { queries: { networkMode: 'always' } } });

const root = document.getElementById('root');
if (!root) {
  throw new Error('Missing #root element');
}

void enableHardwareBackButton();

// The primary colour and the stored theme are in place before the first render, while the splash
// still covers the app, so it never shows in the wrong palette.
await Promise.all([applyDynamicColor(), applyInitialTheme()]);

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <IonApp>
        <IonReactRouter>
          <AppShell />
        </IonReactRouter>
      </IonApp>
    </QueryClientProvider>
  </StrictMode>,
);
