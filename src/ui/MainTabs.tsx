import { IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/react';
import { logoRss, newspaperOutline } from 'ionicons/icons';
import { Navigate, Route } from 'react-router-dom';
import { Feeds } from './pages/Feeds';
import { Home } from './pages/Home';
import { strings } from './strings';
import { TAB_BAR_ID, TAB_PATHS } from './tabBar';

// Bottom tabs. Phase 1 shows only List and Feeds; later tabs appear when their feature exists.
export function MainTabs() {
  return (
    <IonTabs>
      <IonRouterOutlet>
        <Route path={TAB_PATHS.list} element={<Home />} />
        <Route path={TAB_PATHS.feeds} element={<Feeds />} />
        <Route path="/" element={<Navigate to={TAB_PATHS.list} replace />} />
      </IonRouterOutlet>
      <IonTabBar slot="bottom" id={TAB_BAR_ID}>
        <IonTabButton tab="list" href={TAB_PATHS.list}>
          <IonIcon icon={newspaperOutline} aria-hidden="true" />
          <IonLabel>{strings.tabs.list}</IonLabel>
        </IonTabButton>
        <IonTabButton tab="feeds" href={TAB_PATHS.feeds}>
          <IonIcon icon={logoRss} aria-hidden="true" />
          <IonLabel>{strings.tabs.feeds}</IonLabel>
        </IonTabButton>
      </IonTabBar>
    </IonTabs>
  );
}
