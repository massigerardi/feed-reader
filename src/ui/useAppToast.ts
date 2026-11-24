import { useIonToast } from '@ionic/react';
import { useCallback } from 'react';

export type AppToast = {
  message: string;
  // The id of the element the toast sits above, such as TAB_BAR_ID.
  anchor?: string;
  action?: { text: string; handler: () => void };
};

// One toast at a time: the previous one is dismissed before the next shows. Plain toasts last
// 2500ms, toasts with an action 5000ms.
export function useAppToast(): (toast: AppToast) => Promise<void> {
  const [present, dismiss] = useIonToast();
  return useCallback(
    async ({ message, anchor, action }: AppToast) => {
      await dismiss();
      await present({
        message,
        duration: action === undefined ? 2500 : 5000,
        positionAnchor: anchor,
        buttons: action === undefined ? undefined : [action],
      });
    },
    [present, dismiss],
  );
}
