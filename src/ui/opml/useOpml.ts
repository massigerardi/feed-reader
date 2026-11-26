import { useIonAlert, useIonLoading } from '@ionic/react';
import { useQueryClient } from '@tanstack/react-query';
import { pickOpmlFile } from '../../platform/filePicker';
import { writeCacheFile } from '../../platform/files';
import { shareFile } from '../../platform/share';
import { exportOpmlFile, type ImportOpmlResult, importOpmlFile } from '../../services/opml';
import { FEEDS_QUERY_KEY } from '../feedsQuery';
import { plural, strings } from '../strings';
import { TAB_BAR_ID } from '../tabBar';
import { useAppToast } from '../useAppToast';
import { useRefreshAll } from '../useRefreshAll';
import './useOpml.css';

// The summary's lines: always the feeds added, then the duplicates and the invalid addresses when
// there are any. Counts only, never feed names or URLs.
function summaryLines({
  added,
  duplicates,
  invalid,
}: Extract<ImportOpmlResult, { kind: 'imported' }>) {
  const { opml } = strings;
  return [
    plural(opml.imported, added),
    ...(duplicates > 0 ? [plural(opml.duplicates, duplicates)] : []),
    ...(invalid > 0 ? [plural(opml.invalid, invalid)] : []),
  ];
}

// Import OPML (D-21, UI-SPEC I-10), shared by the Feeds ⋮ menu and the first-run state: picks a
// file, imports it under a loading overlay and shows the summary, whose dismissal shows the new
// feeds and refreshes every feed once. A cancelled picker does nothing; a file that cannot be
// imported, or a failure, shows an error alert and refreshes nothing.
export function useOpmlImport(): () => Promise<void> {
  const queryClient = useQueryClient();
  const refresh = useRefreshAll();
  const [presentAlert] = useIonAlert();
  const [presentLoading, dismissLoading] = useIonLoading();

  return async () => {
    const { opml } = strings;
    let result: ImportOpmlResult | null;
    try {
      const file = await pickOpmlFile();
      if (file === null) {
        return;
      }
      await presentLoading({ message: opml.importing, htmlAttributes: { role: 'status' } });
      try {
        result = await importOpmlFile(file.bytes);
      } finally {
        await dismissLoading();
      }
    } catch {
      result = null;
    }

    if (result?.kind === 'imported') {
      await presentAlert({
        header: opml.summaryHeader,
        // One catalog sentence per line, shown on separate lines by the alert's class.
        message: summaryLines(result).join('\n'),
        cssClass: 'opml-summary-alert',
        buttons: [opml.done],
        onDidDismiss: () => {
          void queryClient.invalidateQueries({ queryKey: FEEDS_QUERY_KEY });
          void refresh('import');
        },
      });
      return;
    }
    await presentAlert({
      header: opml.errorHeader,
      message: result?.kind === 'empty' ? opml.errorEmpty : opml.errorUnreadable,
      buttons: [opml.done],
    });
  };
}

// Export OPML (D-22, UI-SPEC I-11): generates the whole file, writes it to the cache and only then
// opens the share sheet. A closed sheet shows nothing; any failure shows a toast above the tab bar.
// No loading overlay and no alert.
export function useOpmlExport(): () => Promise<void> {
  const showToast = useAppToast();

  return async () => {
    const { opml } = strings;
    try {
      const { fileName, text } = await exportOpmlFile();
      const uri = await writeCacheFile(fileName, text);
      await shareFile({ uri, fileName, dialogTitle: opml.exportTitle });
    } catch {
      await showToast({ message: opml.exportFailed, anchor: TAB_BAR_ID });
    }
  };
}
