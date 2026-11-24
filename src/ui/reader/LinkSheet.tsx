import { useIonActionSheet } from '@ionic/react';
import { copyOutline, shareSocialOutline } from 'ionicons/icons';
import { useCallback } from 'react';
import { shareLink } from '../../platform/share';
import { strings } from '../strings';
import { useAppToast } from '../useAppToast';
import './LinkSheet.css';

// The sheet a link or embedded-media tap opens (D-11): share or copy the URL. The reader never
// navigates to it. Dismissed by the backdrop or back, so there is no cancel row.
export function useLinkSheet(): (url: string) => void {
  const [present] = useIonActionSheet();
  const toast = useAppToast();
  return useCallback(
    (url: string) => {
      const copy = async () => {
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          await toast({ message: strings.linkSheet.copyFailed });
          return;
        }
        await toast({ message: strings.linkSheet.copied });
      };
      void present({
        header: url,
        cssClass: 'link-sheet',
        buttons: [
          {
            text: strings.linkSheet.share,
            icon: shareSocialOutline,
            handler: () => {
              void shareLink({ title: url, url, dialogTitle: strings.reader.shareTitle });
            },
          },
          {
            text: strings.linkSheet.copy,
            icon: copyOutline,
            handler: () => {
              void copy();
            },
          },
        ],
      });
    },
    [present, toast],
  );
}
