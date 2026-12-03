import { readdirSync, readFileSync } from 'node:fs';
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

// Every source file under src/, as [path from the repo root, text].
function sources(dir = 'src'): [string, string][] {
  return readdirSync(`${ROOT}${dir}`, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [[path, read(path)] as [string, string]] : [];
  });
}

// The module specifiers a file imports, statically or with import().
function imports(text: string): string[] {
  const specifiers = text.matchAll(
    /(?:\bimport\s*(?:type\s+)?(?:[\w*{}\s,]+?\s*from\s*)?|\bexport\s+[\w*{}\s,]+?\s+from\s*|\bimport\s*\(\s*)['"]([^'"]+)['"]/g,
  );
  return [...specifiers].map((match) => match[1]);
}

const SDK_FILES = ['src/services/analysis/models.ts', 'src/services/analysis/classifyBatch.ts'];
const isSdk = (specifier: string) =>
  specifier === 'ai' || specifier.startsWith('ai/') || specifier.startsWith('@ai-sdk/');

// The AI SDK reaches only the provider the user chose (AI-03, D-26).
describe('AI SDK use', () => {
  it('package.json lists no Google provider', () => {
    const pkg = JSON.parse(read('package.json'));
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(names).not.toContain('@ai-sdk/google');
  });

  it('pins the SDK and its three providers to exact versions', () => {
    const { dependencies } = JSON.parse(read('package.json'));
    expect(dependencies.ai).toMatch(/^7\.0\.\d+$/);
    expect(dependencies['@ai-sdk/anthropic']).toMatch(/^4\.0\.\d+$/);
    expect(dependencies['@ai-sdk/openai']).toMatch(/^4\.0\.\d+$/);
    expect(dependencies['@ai-sdk/openai-compatible']).toMatch(/^3\.0\.\d+$/);
  });

  it('nothing under src/ imports gateway, the Google provider or calls registerTelemetry', () => {
    for (const [path, text] of sources()) {
      expect(text, path).not.toMatch(
        /\bimport\s*(?:type\s+)?\{[^}]*\b(?:gateway|createGateway)\b[^}]*\}\s*from/,
      );
      expect(text, path).not.toMatch(/\bregisterTelemetry\s*\(/);
      expect(imports(text), path).not.toContain('@ai-sdk/google');
      expect(imports(text), path).not.toContain('@ai-sdk/gateway');
    }
  });

  it('only models.ts and classifyBatch.ts import the SDK', () => {
    const importers = sources()
      .filter(([, text]) => imports(text).some(isSdk))
      .map(([path]) => path);
    expect(importers.sort()).toEqual([...SDK_FILES].sort());
  });

  it('only providerFactory.ts loads classifyBatch, and only with a dynamic import', () => {
    const text = read('src/services/analysis/providerFactory.ts');
    expect(text).toMatch(/await import\('\.\/classifyBatch'\)/);
    expect(text).not.toMatch(/\bfrom\s*['"]\.\/classifyBatch['"]/);
    expect(text).not.toMatch(/\bimport\s*['"]\.\/classifyBatch['"]/);
    const importers = sources()
      .filter(([, source]) =>
        imports(source).some((specifier) => /\/classifyBatch$/.test(specifier)),
      )
      .map(([path]) => path);
    expect(importers).toEqual(['src/services/analysis/providerFactory.ts']);
  });
});
