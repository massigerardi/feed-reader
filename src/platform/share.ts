import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

// The message both platforms reject with when the user closes the share sheet.
const SHARE_CANCELED = 'Share canceled';

// Opens the system share sheet. A no-op in the browser dev mode; closing the sheet is not an error.
export async function shareLink({
  title,
  url,
  dialogTitle,
}: {
  title: string;
  url: string;
  dialogTitle: string;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }
  try {
    await Share.share({ title, url, dialogTitle });
  } catch (error) {
    if (error instanceof Error && error.message === SHARE_CANCELED) {
      return;
    }
    throw error;
  }
}

// Opens the system share sheet with one file. In the browser dev mode it downloads the file through
// an anchor instead; closing the sheet is not an error.
export async function shareFile({
  uri,
  fileName,
  dialogTitle,
}: {
  uri: string;
  fileName: string;
  dialogTitle: string;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    const anchor = document.createElement('a');
    anchor.href = uri;
    anchor.download = fileName;
    anchor.click();
    return;
  }
  try {
    await Share.share({ files: [uri], dialogTitle });
  } catch (error) {
    if (error instanceof Error && error.message === SHARE_CANCELED) {
      return;
    }
    throw error;
  }
}
