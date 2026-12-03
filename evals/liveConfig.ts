// Which providers the live evaluation runs, read only from EVAL_-prefixed variables, so a key set for
// another tool (ANTHROPIC_API_KEY, OPENAI_API_KEY) is never spent by accident. Pure. Kept apart from
// categorization.eval.ts so a test can import it without registering the live suite.
import { checkBaseUrl } from '../src/services/analysis/baseUrl';
import { DEFAULT_MODELS } from '../src/services/analysis/connection';
import type { ProviderConfig } from '../src/services/analysis/models';

export type Env = Record<string, string | undefined>;

export const DEFAULT_MAX_TOKENS = 1_500_000;

const nonEmpty = (value: string | undefined) =>
  value !== undefined && value.trim() !== '' ? value.trim() : null;

export function configsFromEnv(env: Env): ProviderConfig[] {
  const configs: ProviderConfig[] = [];
  const anthropic = nonEmpty(env.EVAL_ANTHROPIC_KEY);
  if (anthropic !== null) {
    configs.push({ kind: 'anthropic', apiKey: anthropic, model: DEFAULT_MODELS.anthropic });
  }
  const openai = nonEmpty(env.EVAL_OPENAI_KEY);
  if (openai !== null) {
    configs.push({ kind: 'openai', apiKey: openai, model: DEFAULT_MODELS.openai });
  }
  const baseUrl = nonEmpty(env.EVAL_COMPAT_BASE_URL);
  const model = nonEmpty(env.EVAL_COMPAT_MODEL);
  if (baseUrl !== null && model !== null) {
    // The same base URL policy as the app (D-18): a refused address is skipped.
    const checked = checkBaseUrl(baseUrl);
    if (checked.ok) {
      configs.push({
        kind: 'compatible',
        apiKey: nonEmpty(env.EVAL_COMPAT_KEY),
        model,
        baseURL: checked.baseURL,
      });
    }
  }
  return configs;
}

// EVAL_MAX_TOKENS as plain digits, else the default.
export function maxTokensFromEnv(env: Env): number {
  const value = env.EVAL_MAX_TOKENS?.trim() ?? '';
  return /^\d+$/.test(value) ? Number(value) : DEFAULT_MAX_TOKENS;
}
