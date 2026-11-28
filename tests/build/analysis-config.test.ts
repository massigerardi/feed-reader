import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (path: string) => readFileSync(`${ROOT}${path}`, 'utf8');

const XML_DIR = 'android/app/src/main/res/xml/';
const ALLOWED = [
  '<include domain="database" path="." />',
  '<include domain="sharedpref" path="CapacitorStorage.xml" />',
];

// Every include element in `xml`, comments left out.
function includes(xml: string): string[] {
  return (xml.replace(/<!--[\s\S]*?-->/g, '').match(/<include\b[^>]*>/g) ?? []).map((tag) =>
    tag.replace(/\s+/g, ' '),
  );
}

function section(xml: string, name: string): string {
  const match = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  if (match === null) throw new Error(`<${name}> missing`);
  return match[1];
}

describe('capacitor.config.ts', () => {
  const config = read('capacitor.config.ts');

  it('turns bridge logging off in every build', () => {
    expect(config).toMatch(/^\s*loggingBehavior: 'none',$/m);
  });

  it('keeps global CapacitorHttp fetch patching off', () => {
    expect(config).toMatch(/CapacitorHttp: \{\s*enabled: false,\s*\}/);
  });
});

// The backup and device-transfer allow-lists name only the databases and the Preferences file, so
// the secure-storage file, which holds the API key and the consent record, stays on this phone
// (SET-02, D-32).
describe('Android backup rules', () => {
  it('backup_rules.xml includes exactly the databases and CapacitorStorage.xml', () => {
    const xml = read(`${XML_DIR}backup_rules.xml`);
    expect(includes(section(xml, 'full-backup-content'))).toEqual(ALLOWED);
    expect(includes(xml)).toEqual(ALLOWED);
  });

  it('data_extraction_rules.xml includes exactly those two in cloud backup and device transfer', () => {
    const xml = read(`${XML_DIR}data_extraction_rules.xml`);
    expect(includes(section(xml, 'cloud-backup'))).toEqual(ALLOWED);
    expect(includes(section(xml, 'device-transfer'))).toEqual(ALLOWED);
    expect(includes(xml)).toEqual([...ALLOWED, ...ALLOWED]);
  });
});
