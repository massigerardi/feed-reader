// The key test (SET-03): two fixed sample articles through a connection's provider, one request per
// attempt, each booked under the daily cap and settled like any other request. It passes only when
// the reply holds both samples' refs. A compatible server is tried in json_schema, then json_object,
// then text mode, moving on only after a rejected request or an unusable reply; a pass gives the
// mode that worked.
import {
  type AnalysisProvider,
  type FailureKind,
  type JsonMode,
  type ProviderKind,
  requestEstimate,
} from '../../core';
import { localDay, type UsageRepo } from '../../data/repos/usage';
import { settlementOf } from './runAnalysis';

// Hand-written, with no user data. The dev fake puts the first in sport and the second in politics.
export const SAMPLE_ARTICLES = [
  { title: 'Local team wins the cup final', link: 'https://example.com/sport/cup-final' },
  {
    title: 'Voters choose a new mayor in the city election',
    link: 'https://example.com/news/city-election',
  },
] as const;

export const JSON_MODE_LADDER: readonly JsonMode[] = ['json_schema', 'json_object', 'text'];

// Why a test failed: a provider failure (an unusable reply, truncated or not, as unusable), no room
// under the daily cap, or no connection to the internet.
export type TestFailure =
  | Exclude<FailureKind, 'invalid-output' | 'truncated'>
  | 'unusable'
  | 'cap'
  | 'offline';

// jsonMode is given for a compatible server only. A null kind: nothing could be tested.
export type TestResult =
  | { ok: true; jsonMode?: JsonMode }
  | { ok: false; kind: TestFailure | null };

export type TestDeps = {
  // The connection's provider asking for structured output in the given mode, or null for none.
  providerFor: (jsonMode: JsonMode) => Promise<AnalysisProvider | null>;
  usage: UsageRepo;
  dailyCap: () => Promise<number>;
  newRef: () => string;
  now: () => number;
};

// How one attempt ended: passed, refused by the cap, a reply missing a sample, or a provider failure.
type Attempt = 'passed' | 'cap' | 'missing' | FailureKind;

// The failures after which a compatible server is tried in the next mode.
const NEXT_MODE_AFTER: readonly Attempt[] = ['bad-request', 'invalid-output', 'missing'];

async function attempt(provider: AnalysisProvider, deps: TestDeps): Promise<Attempt> {
  const prompts = SAMPLE_ARTICLES.map(({ title, link }) => ({ ref: deps.newRef(), title, link }));
  const booking = {
    day: localDay(deps.now()),
    providerId: provider.id,
    reserved: requestEstimate(prompts, provider.outputHeadroom),
  };
  const reserved = await deps.usage.reserve({
    day: booking.day,
    providerId: booking.providerId,
    tokens: booking.reserved,
    dailyCap: await deps.dailyCap(),
  });
  if (!reserved) {
    return 'cap';
  }
  const outcome = await provider.analyze(prompts);
  await deps.usage.settle({ ...booking, articles: 0 }, settlementOf(outcome));
  if (!outcome.ok) {
    return outcome.kind;
  }
  const answered = new Set(outcome.results.map((result) => result.ref));
  return prompts.every((prompt) => answered.has(prompt.ref)) ? 'passed' : 'missing';
}

function failureOf(ended: Exclude<Attempt, 'passed'>): TestFailure {
  return ended === 'missing' || ended === 'invalid-output' || ended === 'truncated'
    ? 'unusable'
    : ended;
}

// Named providers get one attempt; a compatible server walks the ladder. The last attempt's result
// is returned.
export async function testConnection(kind: ProviderKind, deps: TestDeps): Promise<TestResult> {
  const modes = kind === 'compatible' ? JSON_MODE_LADDER : JSON_MODE_LADDER.slice(0, 1);
  let result: TestResult = { ok: false, kind: null };
  for (const jsonMode of modes) {
    const provider = await deps.providerFor(jsonMode);
    if (provider === null) {
      return { ok: false, kind: null };
    }
    const ended = await attempt(provider, deps);
    if (ended === 'passed') {
      return kind === 'compatible' ? { ok: true, jsonMode } : { ok: true };
    }
    result = { ok: false, kind: failureOf(ended) };
    if (!NEXT_MODE_AFTER.includes(ended)) {
      return result;
    }
  }
  return result;
}
