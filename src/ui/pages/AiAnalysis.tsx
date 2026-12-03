import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonProgressBar,
  IonRadio,
  IonRadioGroup,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonRouter,
  useIonViewDidEnter,
  useIonViewWillLeave,
} from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { trashOutline } from 'ionicons/icons';
import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MIN_DAILY_CAP } from '../../core';
import {
  type AiBackend,
  needsKey,
  removeAnalysisKey,
  setDailyTokenCap,
  type UsageFigures,
} from '../../services/analysis';
import {
  AI_BACKEND_QUERY_KEY,
  AI_CONNECTION_QUERY_KEY,
  AI_DAILY_CAP_QUERY_KEY,
  AI_KEY_SAVED_QUERY_KEY,
  useAnalysisUsage,
  useDailyCap,
  useEffectiveBackend,
  useSetAiBackend,
} from '../aiQuery';
import { DisclosureSection } from '../components/Disclosure';
import { parseDailyLimit } from '../dailyLimit';
import { format, formatNumber, strings } from '../strings';
import { AI_CONNECT_PATH, AI_FOCUS_LIMIT, AI_FOCUS_PARAM, SETTINGS_PATH } from '../tabBar';
import { useAppToast } from '../useAppToast';
import './AiAnalysis.css';

// One group of the Usage section: its articles and tokens, with the estimates the tokens include,
// then anything the group adds under them.
function UsageGroup({
  title,
  figures,
  children,
}: {
  title: string;
  figures: UsageFigures;
  children?: ReactNode;
}) {
  const copy = strings.ai.usage;
  const titleId = useId();
  return (
    <section className="ai-usage-group" aria-labelledby={titleId}>
      <p className="ai-usage-group-title" id={titleId}>
        {title}
      </p>
      <IonItem>
        <IonLabel>{copy.articles}</IonLabel>
        <div className="ai-usage-value" slot="end">
          <IonNote>{formatNumber(figures.articles)}</IonNote>
        </div>
      </IonItem>
      <IonItem>
        <IonLabel>{copy.tokens}</IonLabel>
        <div className="ai-usage-value" slot="end">
          <IonNote>{formatNumber(figures.tokens)}</IonNote>
          {figures.estimated > 0 && (
            <span className="ai-usage-estimated">
              {format(copy.estimated, { count: figures.estimated })}
            </span>
          )}
        </div>
      </IonItem>
      {children}
    </section>
  );
}

// Today's tokens against the daily limit: a bar full at the limit, and the two numbers.
function LimitProgress({ used, limit }: { used: number; limit: number }) {
  return (
    <div className="ai-usage-limit">
      <IonProgressBar value={Math.min(1, used / limit)} aria-hidden="true" />
      <p className="ai-usage-limit-text">{format(strings.ai.usage.ofLimit, { used, limit })}</p>
    </div>
  );
}

// The Usage section (UI-SPEC section 4, SET-05): today's and this month's figures from the usage
// ledger, shown with a saved connection or once the ledger has rows. Nothing shows until both are
// read, and a failed read shows nothing.
function UsageSection({ hasConnection }: { hasConnection: boolean | undefined }) {
  const { data, status } = useAnalysisUsage();
  const { data: cap } = useDailyCap();
  const copy = strings.ai.usage;
  if (status !== 'success' || !(hasConnection === true || data.hasRows)) {
    return null;
  }
  return (
    <IonList className="ai-analysis-list ai-usage" lines="none">
      <IonListHeader>
        <IonLabel>{copy.header}</IonLabel>
      </IonListHeader>
      <UsageGroup title={copy.today} figures={data.today}>
        {cap !== undefined && <LimitProgress used={data.today.tokens} limit={cap} />}
      </UsageGroup>
      <UsageGroup title={copy.month} figures={data.month} />
      <p className="ai-usage-help">{copy.help}</p>
    </IonList>
  );
}

type LimitFormProps = {
  stored: number;
  // The page was entered with the limit focus marker and is shown: bring the field into view and
  // focus it.
  focus: boolean;
};

// The daily token limit as plain digits, saved with Save limit or the keyboard's action key. Save
// limit stays disabled while the value is the stored one, is not a whole number of at least
// MIN_DAILY_CAP, or a save runs.
function LimitForm({ stored, focus }: LimitFormProps) {
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const [text, setText] = useState(String(stored));
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLIonInputElement>(null);
  const copy = strings.ai.limit;
  const limit = parseDailyLimit(text);
  const canSave = limit !== null && limit !== stored && !saving;

  // A field that mounts with the page shown, as on a direct load, renders its native input in the
  // next frame: it is focused then.
  useEffect(() => {
    if (!focus) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      form.current?.scrollIntoView({ block: 'center' });
      void input.current?.setFocus();
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave || limit === null) {
      return;
    }
    setSaving(true);
    try {
      await setDailyTokenCap(limit);
      queryClient.setQueryData(AI_DAILY_CAP_QUERY_KEY, limit);
      await toast({ message: copy.saved });
    } catch {
      await toast({ message: copy.saveFailed });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form ref={form} className="ai-limit-form" noValidate onSubmit={(event) => void save(event)}>
      <IonInput
        ref={input}
        className={limit === null ? 'ai-limit-input ion-invalid ion-touched' : 'ai-limit-input'}
        label={copy.label}
        labelPlacement="stacked"
        fill="outline"
        inputmode="numeric"
        autocomplete="off"
        helperText={copy.help}
        errorText={format(copy.invalid, { min: MIN_DAILY_CAP })}
        value={text}
        disabled={saving}
        onIonInput={(event) => setText(event.detail.value ?? '')}
      />
      <IonButton type="submit" expand="block" disabled={!canSave}>
        {copy.save}
      </IonButton>
    </form>
  );
}

// The Daily token limit section (UI-SPEC section 5, SET-06), only with a saved connection: the
// field's label names it. Nothing shows until the stored cap is read.
function LimitSection({ focus }: { focus: boolean }) {
  const { data: cap } = useDailyCap();
  if (cap === undefined) {
    return null;
  }
  return (
    <div className="ai-limit">
      <LimitForm stored={cap} focus={focus} />
    </div>
  );
}

// The AI analysis page (UI-SPEC "AI analysis page", E7, E8): the backend picker, No AI first and the
// default. Own API key shows only with a saved connection; without one, choosing it opens the
// connect page and stores nothing. With one, a switch applies at once both ways, keeping the
// connection, the key and every stored category. Then Usage, with a saved connection or once
// anything was spent. Then the Daily token limit, with a saved connection: entered with the limit
// focus marker (AI_LIMIT_PATH, the cap message's Change limit), the page brings it into view and
// focuses its input. Then What is sent, always shown. Remove API key, last and only with a saved
// connection, deletes the key and the connection and turns analysis off.
export function AiAnalysis() {
  const router = useIonRouter();
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const [presentAlert] = useIonAlert();
  const { backend, connection } = useEffectiveBackend();
  const setBackend = useSetAiBackend();
  const { search } = useLocation();
  const [shown, setShown] = useState(false);
  const copy = strings.ai.backend;
  const focusLimit = shown && new URLSearchParams(search).get(AI_FOCUS_PARAM) === AI_FOCUS_LIMIT;

  useIonViewDidEnter(() => setShown(true));
  useIonViewWillLeave(() => setShown(false));
  // A keyless connection has no key to remove, so its removal speaks of the connection.
  const removeCopy =
    connection && !needsKey(connection) ? strings.ai.removeConnection : strings.ai.remove;

  const choose = async (group: HTMLIonRadioGroupElement, next: AiBackend) => {
    if (backend === undefined || next === backend) {
      return;
    }
    if (next === 'own-key' && connection === null) {
      // The group has already moved to the tapped radio: put it back on No AI. A failed write
      // below does the same.
      group.value = backend;
      router.push(AI_CONNECT_PATH);
      return;
    }
    if (!(await setBackend(next))) {
      group.value = backend;
      await toast({ message: strings.ai.saveFailed });
    }
  };

  // The service deletes the key first, so a later failure never leaves it behind. On any failure
  // the page keeps showing what it showed.
  const remove = async () => {
    try {
      await removeAnalysisKey();
    } catch {
      await toast({ message: removeCopy.failed });
      return;
    }
    queryClient.setQueryData(AI_BACKEND_QUERY_KEY, 'none');
    queryClient.setQueryData(AI_CONNECTION_QUERY_KEY, null);
    void queryClient.invalidateQueries({ queryKey: AI_KEY_SAVED_QUERY_KEY });
    await toast({ message: removeCopy.done });
  };

  const confirmRemove = () =>
    void presentAlert({
      header: removeCopy.header,
      message: removeCopy.message,
      buttons: [
        { text: removeCopy.keep, role: 'cancel' },
        {
          text: removeCopy.confirm,
          role: 'destructive',
          cssClass: 'alert-button-danger',
          handler: () => void remove(),
        },
      ],
    });

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton text={strings.common.back} defaultHref={SETTINGS_PATH} />
          </IonButtons>
          <IonTitle>{strings.ai.title}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonList className="ai-analysis-list" lines="none">
          {/* The header sits inside the group, so Ionic names the group after it on every render. */}
          <IonRadioGroup
            name="ai-backend"
            value={backend}
            onIonChange={(event) => void choose(event.target, event.detail.value as AiBackend)}
          >
            <IonListHeader>
              <IonLabel>{copy.header}</IonLabel>
            </IonListHeader>
            <IonItem>
              <IonRadio className="ai-backend-option" value="none" justify="space-between">
                <span className="ai-backend-name">{copy.none}</span>
                <span className="ai-backend-help">{copy.noneHelp}</span>
              </IonRadio>
            </IonItem>
            <IonItem>
              <IonRadio className="ai-backend-option" value="own-key" justify="space-between">
                <span className="ai-backend-name">{copy.ownKey}</span>
                <span className="ai-backend-help">{copy.ownKeyHelp}</span>
              </IonRadio>
            </IonItem>
          </IonRadioGroup>
        </IonList>
        <UsageSection hasConnection={connection === undefined ? undefined : connection !== null} />
        {connection && <LimitSection focus={focusLimit} />}
        <DisclosureSection />
        {connection && (
          <div className="ai-analysis-remove">
            <IonButton expand="block" fill="outline" color="danger" onClick={confirmRemove}>
              <IonIcon slot="start" icon={trashOutline} aria-hidden="true" />
              {removeCopy.button}
            </IonButton>
          </div>
        )}
      </IonContent>
    </IonPage>
  );
}
