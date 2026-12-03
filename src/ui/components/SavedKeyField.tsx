import { IonButton, IonInput, useIonViewWillLeave } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import type { Connection } from '../../core';
import { saveAnalysisKey } from '../../services/analysis';
import { AI_KEY_SAVED_QUERY_KEY, useKeySaved } from '../aiQuery';
import { strings } from '../strings';
import { useAppToast } from '../useAppToast';

type SavedKeyFieldProps = {
  connection: Connection;
  // A key test is running: no save starts until it ends, so its result is never shown for a key
  // saved meanwhile.
  testRunning: boolean;
  onSavingChange: (saving: boolean) => void;
  // A new key is saved, so any earlier test result no longer applies.
  onSaved: () => void;
};

// The API key of the saved connection (SET-02): masked, with no reveal, and held in this field only
// until it is saved or the page is left. The saved key is never read back; the page only asks
// whether one exists. The keyboard's action key saves too, as in the add-feed sheet.
export function SavedKeyField({
  connection,
  testRunning,
  onSavingChange,
  onSaved,
}: SavedKeyFieldProps) {
  const queryClient = useQueryClient();
  const toast = useAppToast();
  const keySaved = useKeySaved(connection);
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const copy = strings.ai.connect;
  const trimmed = key.trim();
  const canSave = trimmed !== '' && !saving && !testRunning;

  useIonViewWillLeave(() => setKey(''));

  const changeSaving = (next: boolean) => {
    setSaving(next);
    onSavingChange(next);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) {
      return;
    }
    changeSaving(true);
    try {
      await saveAnalysisKey(trimmed);
      setKey('');
      queryClient.setQueryData([...AI_KEY_SAVED_QUERY_KEY, connection], true);
      onSaved();
      await toast({ message: copy.keySaved });
    } catch {
      await toast({ message: copy.keySaveFailed });
    } finally {
      changeSaving(false);
    }
  };

  return (
    <form className="ai-connect-key" noValidate onSubmit={(event) => void save(event)}>
      <IonInput
        label={copy.keyLabel}
        labelPlacement="stacked"
        fill="outline"
        type="password"
        autocomplete="off"
        autocorrect={false}
        spellcheck={false}
        helperText={keySaved.data === true ? copy.keepKey : undefined}
        value={key}
        disabled={saving || testRunning}
        onIonInput={(event) => setKey(event.detail.value ?? '')}
      />
      <IonButton type="submit" expand="block" disabled={!canSave}>
        {copy.saveKey}
      </IonButton>
    </form>
  );
}
