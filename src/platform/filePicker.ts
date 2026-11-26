import { FilePicker } from '@capawesome/capacitor-file-picker';

// The message every platform rejects with when the user closes the picker.
const PICK_CANCELED = 'pickFiles canceled.';

// Android maps no MIME type to .opml, so such files come as application/octet-stream and would be
// greyed out without it. The parser rejects anything that is not OPML.
const OPML_TYPES = ['text/x-opml', 'application/xml', 'text/xml', 'application/octet-stream'];

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

// Lets the user pick one OPML file and reads it: the system document picker on a device, a file
// input in the browser. Null when the user cancels or picks nothing.
export async function pickOpmlFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  let picked: Awaited<ReturnType<typeof FilePicker.pickFiles>>;
  try {
    picked = await FilePicker.pickFiles({ types: OPML_TYPES, limit: 1, readData: true });
  } catch (error) {
    if (error instanceof Error && error.message === PICK_CANCELED) {
      return null;
    }
    throw error;
  }
  const [file] = picked.files;
  if (file?.data === undefined) {
    return null;
  }
  return { name: file.name, bytes: base64ToBytes(file.data) };
}
