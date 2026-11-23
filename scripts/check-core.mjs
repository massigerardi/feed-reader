// Runs the check:core bundle in a bare Node vm context: no window, document or other DOM globals.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const bundlePath = 'dist-core/core.js';

runInNewContext(readFileSync(bundlePath, 'utf8'), {}, { filename: bundlePath });
console.log(`${bundlePath} ran without DOM globals.`);
