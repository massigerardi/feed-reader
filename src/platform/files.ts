import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

// The cache folder the FileProvider grants (res/xml/file_paths.xml), and the only one files to
// share are written to.
const EXPORTS_DIR = 'exports/';

// Writes a text file to share and returns its URI: a file in the cache's exports folder on a
// device, a data: URI in the browser dev mode.
export async function writeCacheFile(fileName: string, text: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    return `data:text/x-opml;charset=utf-8,${encodeURIComponent(text)}`;
  }
  const { uri } = await Filesystem.writeFile({
    path: EXPORTS_DIR + fileName,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  return uri;
}
