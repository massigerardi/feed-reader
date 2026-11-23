import { IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/react';
import { logoRss, newspaperOutline } from 'ionicons/icons';
import { Navigate, Route } from 'react-router-dom';
import { Feeds } from './pages/Feeds';
import { Home } from './pages/Home';
import { strings } from './strings';
import { TAB_BAR_ID } from './tabBar';

// Bottom tabs. Phase 1 shows only List and Feeds; later tabs appear when their feature exists.
export function MainTabs() {
  return (
    <IonTabs>
      <IonRouterOutlet>
        <Route path="/list" element={<Home />} />
        <Route path="/feeds" element={<Feeds />} />
        <Route path="/" element={<Navigate to="/list" replace />} />
      </IonRouterOutlet>
      <IonTabBar slot="bottom" id={TAB_BAR_ID}>
        <IonTabButton tab="list" href="/list">
          <IonIcon icon={newspaperOutline} aria-hidden="true" />
          <IonLabel>{strings.tabs.list}</IonLabel>
        </IonTabButton>
        <IonTabButton tab="feeds" href="/feeds">
          <IonIcon icon={logoRss} aria-hidden="true" />
          <IonLabel>{strings.tabs.feeds}</IonLabel>
        </IonTabButton>
      </IonTabBar>
    </IonTabs>
  );
}
