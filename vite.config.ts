/// <reference types="vitest/config" />
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const FIXTURES_DIR = fileURLToPath(new URL('./fixtures/feeds/', import.meta.url));
// A plain file name: no slashes and no leading dot, so nothing outside fixtures/feeds/.
const FIXTURE_NAME = /^[\w-][\w.-]*$/;

// Serves fixtures/feeds/<file> at /__fixtures/<file> for the browser HTTP stand-in
// (src/platform/httpWeb.ts). Dev server only, so the fixtures never reach dist/.
function fixtureFeeds(): Plugin {
  return {
    name: 'fixture-feeds',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__fixtures/', (req, res) => {
        const name = decodeURIComponent((req.url ?? '').slice(1).split('?')[0]);
        const path = `${FIXTURES_DIR}${name}`;
        if (!FIXTURE_NAME.test(name) || !existsSync(path)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', 'application/octet-stream');
        res.end(readFileSync(path));
      });
    },
  };
}

const CONTENT_SECURITY_POLICY =
  "script-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; " +
  "img-src 'self' data:; style-src 'self' 'unsafe-inline'; media-src 'none'; " +
  "form-action 'none'; font-src 'self'";
// head-prepend lands right after <head>, so index.html's charset meta moves up with it to
// stay the first element.
const CHARSET_META = /\s*<meta charset="UTF-8" \/>\n/;

// Puts the CSP meta tag first in <head> of the production index.html, after the charset and
// before Vite's scripts and links. Build only: the dev server's inline preamble and wasm need none.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml(html) {
      return {
        html: html.replace(CHARSET_META, ''),
        tags: [
          { tag: 'meta', attrs: { charset: 'UTF-8' }, injectTo: 'head-prepend' },
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
            injectTo: 'head-prepend',
          },
        ],
      };
    },
  };
}

export default defineConfig({
  plugins: [react(), fixtureFeeds(), contentSecurityPolicy()],
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**'],
  },
});
