import { fileURLToPath } from 'node:url';
import { decodeHTML } from 'entities';
import { build, type Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const EXPECTED_POLICY: Record<string, string[]> = {
  'script-src': ["'self'"],
  'object-src': ["'none'"],
  'frame-src': ["'none'"],
  'base-uri': ["'none'"],
  'img-src': ["'self'", 'data:'],
  'style-src': ["'self'", "'unsafe-inline'"],
  'media-src': ["'none'"],
  'form-action': ["'none'"],
  'font-src': ["'self'"],
};

// Runs the real production build in memory, so it neither needs nor touches dist/.
async function buildIndexHtml(): Promise<string> {
  const result = await build({
    root: ROOT,
    configFile: `${ROOT}vite.config.ts`,
    mode: 'production',
    logLevel: 'silent',
    build: { write: false },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as Rolldown.RolldownOutput[];
  const html = outputs
    .flatMap((output) => output.output)
    .find((file) => file.fileName === 'index.html');
  if (html?.type !== 'asset') throw new Error('index.html missing from the build output');
  return String(html.source);
}

function parsePolicy(policy: string): Record<string, string[]> {
  const directives: Record<string, string[]> = {};
  for (const directive of policy.split(';')) {
    const [name, ...sources] = directive.trim().split(/\s+/);
    if (name) directives[name] = sources;
  }
  return directives;
}

describe('production index.html CSP', () => {
  it('carries exactly the strict policy, after the charset and before any script or link', async () => {
    const html = await buildIndexHtml();

    const metas = [...html.matchAll(/<meta http-equiv="Content-Security-Policy"[^>]*>/g)];
    expect(metas).toHaveLength(1);

    const content = /content="([^"]*)"/.exec(metas[0][0])?.[1];
    expect(content).toBeDefined();
    expect(parsePolicy(decodeHTML(content ?? ''))).toEqual(EXPECTED_POLICY);

    const csp = metas[0].index;
    expect(csp).toBeLessThan(html.indexOf('<script'));
    expect(csp).toBeLessThan(html.indexOf('<link'));

    const charsets = [...html.matchAll(/<meta charset=[^>]*>/g)];
    expect(charsets).toHaveLength(1);
    expect(html.slice(charsets[0].index + charsets[0][0].length, csp).trim()).toBe('');
  }, 60_000);
});
