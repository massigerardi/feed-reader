// The live evaluation: every committed fixture through the shipped provider code, against the real
// providers, with the developer's own keys. Developer only (npm run eval:live with EVAL_LIVE=1);
// never run by factory agents or unattended jobs. Writes everything under evals/.runs/, which git
// ignores, and never a header or key.
import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cloudProvider } from '../src/services/analysis/classifyBatch';
import { loadDataset } from './dataset';
import { runEval } from './harness';
import { configsFromEnv, maxTokensFromEnv } from './liveConfig';
import { nodeHttpPost, type PostRecord, recordingPost } from './nodeHttpPost';
import { type BatchRecord, baselineSummary } from './scoring';

export { configsFromEnv, maxTokensFromEnv } from './liveConfig';

const RUNS_DIR = new URL('./.runs/', import.meta.url);
// A fixed seed, so baselines compare the same orders.
const SEED = 42;

const jsonl = (entries: readonly unknown[]) =>
  entries
    .map((entry) => JSON.stringify(entry))
    .join('\n')
    .concat('\n');

describe.skipIf(process.env.EVAL_LIVE !== '1')('live categorization', () => {
  const configs = configsFromEnv(process.env);
  const maxTokens = maxTokensFromEnv(process.env);

  it('has at least one provider configured through EVAL_ variables', () => {
    expect(configs.length).toBeGreaterThan(0);
  });

  for (const config of configs) {
    it(`${config.kind} ${config.model}`, async () => {
      const dataset = loadDataset();
      const requests: PostRecord[] = [];
      const batches: BatchRecord[] = [];
      const provider = cloudProvider(
        config,
        recordingPost(nodeHttpPost, (entry) => requests.push(entry)),
      );
      const report = await runEval({
        items: dataset.items,
        provider,
        record: (batch) => batches.push(batch),
        maxTokens,
        seed: SEED,
      });
      const baseline = baselineSummary(report, {
        provider: config.kind,
        model: config.model,
        datasetHash: dataset.hash,
      });

      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const name = `${stamp}-${config.kind}-${config.model}`.replace(/[^\w.-]/g, '_');
      const dir = new URL(`${name}/`, RUNS_DIR);
      mkdirSync(dir, { recursive: true });
      writeFileSync(new URL('requests.jsonl', dir), jsonl(requests));
      writeFileSync(new URL('batches.jsonl', dir), jsonl(batches));
      writeFileSync(new URL('report.json', dir), `${JSON.stringify(report, null, 2)}\n`);
      writeFileSync(new URL('baseline.json', dir), `${JSON.stringify(baseline, null, 2)}\n`);
      console.log(`${name}\n${JSON.stringify(baseline, null, 2)}`);
    });
  }
});
