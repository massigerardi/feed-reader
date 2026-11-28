import { IonIcon, IonLabel, IonRouterOutlet, IonTabBar, IonTabButton, IonTabs } from '@ionic/react';
import { bookmarkOutline, logoRss, newspaperOutline } from 'ionicons/icons';
import { Navigate, Route, useLocation } from 'react-router-dom';
import type { ArticleView } from '../services/articles';
import { AiAnalysis } from './pages/AiAnalysis';
import { AiConnect } from './pages/AiConnect';
import { FeedArticles } from './pages/FeedArticles';
import { FeedSettings } from './pages/FeedSettings';
import { Feeds } from './pages/Feeds';
import { Home } from './pages/Home';
import { FeedReader, Reader } from './pages/Reader';
import { Saved } from './pages/Saved';
import { Settings } from './pages/Settings';
import { strings } from './strings';
import {
  AI_CONNECT_PATH,
  AI_SETTINGS_PATH,
  isFullScreenRoute,
  SETTINGS_PATH,
  TAB_BAR_ID,
  TAB_PATHS,
} from './tabBar';
import './MainTabs.css';

// The views the List and Saved tabs' readers walk.
const ALL_VIEW: ArticleView = { kind: 'all' };
const SAVED_VIEW: ArticleView = { kind: 'saved' };

// Bottom tabs: List, Saved and Feeds; later tabs appear when their feature exists. The Feeds tab
// pushes a feed's article list and a feed's settings. Full-screen pages, the reader pushed inside a
// tab and Settings opened from any tab root, hide the tab bar.
export function MainTabs() {
  const { pathname } = useLocation();
  return (
    <IonTabs>
      <IonRouterOutlet>
        <Route path={TAB_PATHS.list} element={<Home />} />
        <Route path={`${TAB_PATHS.list}/article/:articleId`} element={<Reader view={ALL_VIEW} />} />
        <Route path={TAB_PATHS.saved} element={<Saved />} />
        <Route
          path={`${TAB_PATHS.saved}/article/:articleId`}
          element={<Reader view={SAVED_VIEW} />}
        />
        <Route path={TAB_PATHS.feeds} element={<Feeds />} />
        <Route path={`${TAB_PATHS.feeds}/:feedId`} element={<FeedArticles />} />
        <Route path={`${TAB_PATHS.feeds}/:feedId/settings`} element={<FeedSettings />} />
        <Route path={`${TAB_PATHS.feeds}/:feedId/article/:articleId`} element={<FeedReader />} />
        <Route path={SETTINGS_PATH} element={<Settings />} />
        <Route path={AI_SETTINGS_PATH} element={<AiAnalysis />} />
        <Route path={AI_CONNECT_PATH} element={<AiConnect />} />
        <Route path="/" element={<Navigate to={TAB_PATHS.list} replace />} />
      </IonRouterOutlet>
      <IonTabBar
        slot="bottom"
        id={TAB_BAR_ID}
        className={isFullScreenRoute(pathname) ? 'tab-bar-hidden' : undefined}
      >
        <IonTabButton tab="list" href={TAB_PATHS.list}>
          <IonIcon icon={newspaperOutline} aria-hidden="true" />
          <IonLabel>{strings.tabs.list}</IonLabel>
        </IonTabButton>
        <IonTabButton tab="saved" href={TAB_PATHS.saved}>
          <IonIcon icon={bookmarkOutline} aria-hidden="true" />
          <IonLabel>{strings.tabs.saved}</IonLabel>
        </IonTabButton>
        <IonTabButton tab="feeds" href={TAB_PATHS.feeds}>
          <IonIcon icon={logoRss} aria-hidden="true" />
          <IonLabel>{strings.tabs.feeds}</IonLabel>
        </IonTabButton>
      </IonTabBar>
    </IonTabs>
  );
}
