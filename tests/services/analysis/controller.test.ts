import { describe, expect, it } from 'vitest';
import {
  type AnalysisPauseState,
  type AnalysisProvider,
  type BatchOutcome,
  CLOUD_LIMITS,
  type Connection,
  EMPTY_ANALYSIS_PAUSE,
  type FailureKind,
  type PromptArticle,
  validateItems,
} from '../../../src/core';
import { createAnalysisRepo, MAX_ANALYSIS_AGE_MS } from '../../../src/data/repos/analysis';
import { createFeedRepo, type NewArticle } from '../../../src/data/repos/feeds';
import { createUsageRepo, localDay } from '../../../src/data/repos/usage';
import {
  type AnalysisEvent,
  type ControllerDeps,
  createAnalysisController,
} from '../../../src/services/analysis/controller';
import { runAnalysis } from '../../../src/services/analysis/runAnalysis';
import { createMigratedDatabase } from '../../data/testDatabase';

const NOW = new Date(2026, 10, 27, 12, 0).getTime();

const CONNECTION: Connection = {
  kind: 'compatible',
  baseURL: 'http://localhost:1234/v1',
  model: 'local-model',
  hasKey: true,
};

function article(title: string, publishedAt: number): NewArticle {
  return {
    identityKey: `guid:${title}`,
    guid: title,
    link: `https://example.com/${title}`,
    title,
    author: null,
    summary: null,
    content: null,
    publishedAt,
    imageUrl: null,
  };
}

const fails = (kind: FailureKind, billed: boolean): BatchOutcome => ({
  ok: false,
  kind,
  usage: null,
  billed,
});

const answers = (articles: readonly PromptArticle[]): BatchOutcome => ({
  ok: true,
  ...validateItems(
    articles.map(({ ref }) => ({ ref, category: 'sport', lang: 'en' })),
    articles.map((item) => item.ref),
  ),
  usage: { input: 10, output: 10 },
});

const failsWith =
  (title: string, kind: FailureKind, billed: boolean) =>
  (articles: readonly PromptArticle[]): BatchOutcome =>
    articles.some((item) => item.title === title) ? fails(kind, billed) : answers(articles);

type Answer = (articles: readonly PromptArticle[]) => BatchOutcome | Promise<BatchOutcome>;

// What the controller reads, shared by every controller made on the same harness: Preferences,
// secure storage and the database outlive a reload.
type Env = {
  backend: 'none' | 'own-key';
  consent: boolean;
  connection: Connection | null;
  key: boolean;
  validAddress: boolean;
  foreground: boolean;
  online: boolean;
  // false makes the cap gate fail whatever the ledger holds.
  room: boolean;
  // The stored daily cap, which the cap gate and every booking read.
  cap: number;
  pause: AnalysisPauseState;
  answer: Answer;
};

// The articles are dated from an hour before NOW, within the 72-hour age limit, unless `published`
// says otherwise.
async function harness(
  titles: string[],
  env: Partial<Env> = {},
  { maxItems = 20, published = NOW - 3_600_000 } = {},
) {
  const { db, sqlite } = await createMigratedDatabase();
  await createFeedRepo(db).insertWithArticles(
    {
      url: 'https://example.com/feed',
      urlKey: 'example.com/feed',
      title: 'Example',
      siteUrl: null,
      favicon: null,
    },
    titles.map((title, i) => article(title, published + i)),
    500,
  );
  const repo = createAnalysisRepo(db);
  const usage = createUsageRepo(db);
  const state: Env = {
    backend: 'own-key',
    consent: true,
    connection: CONNECTION,
    key: true,
    validAddress: true,
    foreground: true,
    online: true,
    room: true,
    cap: Number.MAX_SAFE_INTEGER,
    pause: EMPTY_ANALYSIS_PAUSE,
    answer: answers,
    ...env,
  };
  const clock = { now: NOW };
  const reads: string[] = [];
  // The connection each key check was asked about.
  const keyChecks: Connection[] = [];
  const calls: string[][] = [];
  const timers: { at: number }[] = [];
  // The room each cap gate asked for.
  const needs: number[] = [];
  const events: AnalysisEvent[] = [];
  const provider: AnalysisProvider = {
    id: 'compatible',
    modelId: 'local-model',
    limits: { ...CLOUD_LIMITS, maxItems },
    outputHeadroom: 0,
    async analyze(articles) {
      reads.push('send');
      calls.push(articles.map((item) => item.title));
      return state.answer(articles);
    },
  };
  let refs = 0;

  const make = () => {
    const deps: ControllerDeps = {
      now: () => clock.now,
      newRef: () => `ref${(refs++).toString(16)}`,
      readBackend: async () => {
        reads.push('backend');
        return state.backend;
      },
      readConsent: async () => {
        reads.push('consent');
        return state.consent;
      },
      readConnection: async () => {
        reads.push('connection');
        return state.connection;
      },
      readKeyPresent: async (connection) => {
        reads.push('key');
        keyChecks.push(connection);
        return state.key;
      },
      isValidConnection: () => {
        reads.push('address');
        return state.validAddress;
      },
      isForeground: () => {
        reads.push('foreground');
        return state.foreground;
      },
      readOnline: async () => {
        reads.push('online');
        return state.online;
      },
      readPause: async () => {
        reads.push('pause');
        return state.pause;
      },
      savePause: async (pause) => {
        state.pause = pause;
      },
      readRoomUnderCap: async (needed) => {
        reads.push('cap');
        needs.push(needed);
        const today = await usage.dayUsage(localDay(clock.now));
        return state.room && today.tokens + needed <= state.cap;
      },
      readDailyCap: async () => state.cap,
      createProvider: async () => {
        reads.push('provider');
        return provider;
      },
      beforeRun: async () => {},
      getRepo: async () => {
        reads.push('repo');
        return repo;
      },
      getUsageRepo: async () => usage,
      run: runAnalysis,
      emit: (event) => events.push(event),
      setTimer: (_fn, ms) => {
        const timer = { at: clock.now + ms };
        timers.push(timer);
        return timer;
      },
      clearTimer: (handle) => {
        timers.splice(timers.indexOf(handle as { at: number }), 1);
      },
    };
    return createAnalysisController(deps);
  };
  const controller = make();

  // Moves the clock to the next timer and does what it does: request a run.
  const fireNext = async () => {
    const [timer] = timers.toSorted((a, b) => a.at - b.at);
    timers.splice(timers.indexOf(timer), 1);
    clock.now = Math.max(clock.now, timer.at);
    await controller.request();
  };
  const status = () => events.findLast((event) => event.kind === 'status')?.status ?? null;
  const attempts = () =>
    sqlite
      .prepare(
        'SELECT a.title, s.attempts, s.last_error FROM analysis_state s JOIN articles a ON a.id = s.article_id ORDER BY a.title',
      )
      .all();
  const categorized = () =>
    (
      sqlite
        .prepare(
          'SELECT a.title FROM article_classification c JOIN articles a ON a.id = c.article_id ORDER BY a.title',
        )
        .all() as { title: string }[]
    ).map((row) => row.title);
  return {
    controller,
    make,
    keyChecks,
    state,
    clock,
    reads,
    calls,
    timers,
    needs,
    events,
    repo,
    fireNext,
    status,
    attempts,
    categorized,
  };
}

const GATES = [
  'backend',
  'consent',
  'connection',
  'key',
  'address',
  'foreground',
  'online',
  'pause',
  'cap',
];

describe('analysis controller: gates', () => {
  const cases: [string, Partial<Env>, string, string | null][] = [
    ['backend off', { backend: 'none' }, 'backend', 'off'],
    ['no consent on this phone', { consent: false }, 'consent', 'consent'],
    ['no connection', { connection: null }, 'connection', 'off'],
    ['missing key', { key: false }, 'key', 'missing-key'],
    ['invalid address', { validAddress: false }, 'address', 'bad-address'],
    ['background', { foreground: false }, 'foreground', null],
    ['offline', { online: false }, 'online', 'offline'],
    ['paused', { pause: { ...EMPTY_ANALYSIS_PAUSE, reason: 'auth' } }, 'pause', 'auth'],
    [
      'held',
      { pause: { ...EMPTY_ANALYSIS_PAUSE, reason: 'hold', until: NOW + 60_000 } },
      'pause',
      'retry-later',
    ],
    ['over the cap', { room: false }, 'cap', 'cap'],
  ];

  for (const [name, env, gate, condition] of cases) {
    it(`stops a send when ${name}, before any later gate is read`, async () => {
      const { controller, reads, calls, status } = await harness(['sport'], env);
      await controller.request();
      expect(calls).toEqual([]);
      expect(reads).not.toContain('provider');
      const read = GATES.filter((step) => reads.includes(step));
      expect(read).toEqual(GATES.slice(0, GATES.indexOf(gate) + 1));
      expect(status()?.condition ?? null).toBe(condition);
    });
  }

  it('reads only the backend with backend none, on a request and on a settings change (DIST-05)', async () => {
    const { controller, reads, calls, status } = await harness(['sport'], { backend: 'none' });
    await controller.request();
    await controller.settingsChanged();
    expect(reads).toEqual(['backend', 'backend']);
    expect(calls).toEqual([]);
    expect(status()?.condition).toBe('off');
  });

  it('checks the key of the saved connection itself, so a key for another origin is missing', async () => {
    const cloud: Connection = { kind: 'anthropic', model: 'claude-haiku-5-5', hasKey: true };
    const { controller, keyChecks, calls, status } = await harness(['sport'], {
      connection: cloud,
      key: false,
    });
    await controller.request();
    expect(keyChecks).toEqual([cloud]);
    expect(calls).toEqual([]);
    expect(status()?.condition).toBe('missing-key');
  });

  it('reads the key only for a connection that needs one', async () => {
    const { controller, reads } = await harness(['sport'], {
      connection: { ...CONNECTION, hasKey: false },
      key: false,
    });
    await controller.request();
    expect(reads).not.toContain('key');
    expect(reads).toContain('send');
  });

  it('sends when every gate passes, and reports the remaining count while running', async () => {
    const { controller, calls, events, status } = await harness(['sport', 'tech']);
    await controller.request();
    expect(calls).toEqual([['tech', 'sport']]);
    const running = events.find(
      (event) => event.kind === 'status' && event.status.condition === 'running',
    );
    expect(running).toMatchObject({ status: { pending: 2 } });
    expect(status()).toEqual({ condition: 'idle', pending: 0, failed: 0 });
  });

  it('stops showing a run as running when it fails to read or write', async () => {
    const env = await harness(['sport']);
    env.state.answer = () => {
      throw new Error('database');
    };
    await env.controller.request();
    expect(env.status()?.condition).toBe('idle');
  });

  it('arms the hold end and the next local midnight as timers', async () => {
    const held = await harness(['sport'], {
      pause: { ...EMPTY_ANALYSIS_PAUSE, reason: 'hold', until: NOW + 60_000 },
    });
    await held.controller.request();
    expect(held.timers).toEqual([{ at: NOW + 60_000 }]);
    const capped = await harness(['sport'], { room: false });
    await capped.controller.request();
    expect(capped.timers).toEqual([{ at: new Date(2026, 10, 28).getTime() }]);
  });

  it('never arms a timer while the app is hidden', async () => {
    const env = await harness(['sport']);
    env.state.answer = () => {
      env.state.foreground = false;
      return fails('rate-limit', false);
    };
    await env.controller.request();
    expect(env.state.pause).toMatchObject({ reason: 'hold', until: NOW + 60_000 });
    expect(env.timers).toEqual([]);
  });
});

describe('analysis controller: pauses', () => {
  it('keeps a pause across instances and reloads until a key test passes or a connection is saved', async () => {
    const env = await harness(['sport'], { answer: () => fails('auth', false) });
    await env.controller.request();
    expect(env.state.pause.reason).toBe('auth');
    expect(env.calls).toHaveLength(1);

    const second = env.make();
    await second.request();
    const reloaded = env.make();
    await reloaded.request();
    expect(env.calls).toHaveLength(1);
    expect(env.status()?.condition).toBe('auth');

    env.state.answer = answers;
    await reloaded.testPassed();
    expect(env.state.pause).toEqual(EMPTY_ANALYSIS_PAUSE);
    expect(env.categorized()).toEqual(['sport']);
  });

  it('a newly saved connection clears waits and pauses and keeps attempt counts (D-30)', async () => {
    const env = await harness(['sport'], { answer: () => fails('timeout', true) });
    await env.controller.request();
    expect(env.state.pause).toMatchObject({ reason: 'hold' });
    expect(env.attempts()).toEqual([{ title: 'sport', attempts: 1, last_error: 'timeout' }]);

    // Provider, model and URL change; the article waits no longer, but its attempt still counts.
    env.state.connection = { kind: 'openai', model: 'other', hasKey: true };
    await env.controller.connectionChanged();
    expect(env.calls).toHaveLength(2);
    expect(env.attempts()).toEqual([{ title: 'sport', attempts: 2, last_error: 'timeout' }]);
  });

  it('a backend change requests a run but keeps the pause', async () => {
    const env = await harness(['sport'], {
      pause: { ...EMPTY_ANALYSIS_PAUSE, reason: 'quota' },
    });
    await env.controller.settingsChanged();
    expect(env.state.pause.reason).toBe('quota');
    expect(env.calls).toEqual([]);
  });
});

describe('analysis controller: one run at a time', () => {
  it('shares concurrent triggers with one run and starts exactly one follow-up', async () => {
    let release: (() => void) | null = null;
    const env = await harness(['sport', 'tech']);
    env.state.answer = (articles) =>
      new Promise((resolve) => {
        release = () => resolve(answers(articles));
      });
    const first = env.controller.request();
    while (release === null) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const joined = [env.controller.request(), env.controller.request(), env.controller.request()];
    (release as () => void)();
    await Promise.all([first, ...joined]);
    expect(env.reads.filter((read) => read === 'backend')).toHaveLength(2);
    expect(env.calls).toEqual([['tech', 'sport']]);
    expect(env.categorized()).toEqual(['sport', 'tech']);
  });

  it('a settings change during a run saves the reply in flight, ends the run before its next batch and starts one fresh run', async () => {
    const env = await harness(['sport', 'tech'], {}, { maxItems: 1 });
    let changed = false;
    env.state.answer = (articles) => {
      if (!changed) {
        changed = true;
        void env.controller.settingsChanged();
      }
      return answers(articles);
    };
    await env.controller.request();
    expect(env.categorized()).toEqual(['sport', 'tech']);
    const order = env.reads.filter((read) => read === 'backend' || read === 'send');
    expect(order).toEqual(['backend', 'send', 'backend', 'send']);
    expect(env.calls).toEqual([['tech'], ['sport']]);
  });
});

describe('analysis controller: retries driven by timers alone', () => {
  const scenarios: [string, string[], string, Answer][] = [
    [
      'a rejected article',
      ['sport', 'tech', 'health'],
      'tech',
      failsWith('tech', 'bad-request', false),
    ],
    ['a lone refused article', ['sport'], 'sport', () => fails('refused', true)],
    ['a refused newest of three', ['a', 'b', 'c'], 'c', failsWith('c', 'refused', true)],
  ];

  for (const [name, titles, failing, answer] of scenarios) {
    it(`fails ${name} after 3 attempts, categorizes the others and persists no pause`, async () => {
      const env = await harness(titles, { answer });
      await env.controller.request();
      for (let i = 0; env.timers.length > 0 && i < 10; i += 1) {
        await env.fireNext();
      }
      expect(env.timers).toEqual([]);
      expect(env.categorized()).toEqual(titles.filter((title) => title !== failing).sort());
      expect(env.attempts()).toEqual([
        { title: failing, attempts: 3, last_error: expect.any(String) },
      ]);
      expect(await env.repo.countFailed()).toBe(1);
      expect(env.state.pause.reason).toBeNull();
      expect(env.status()).toMatchObject({ condition: 'idle', pending: 0, failed: 1 });
      expect(env.clock.now - NOW).toBe(5 * 60_000 + 2 * 60 * 60_000);
    });
  }
});

describe('analysis controller: the 72-hour age limit', () => {
  const tooOld = { published: NOW - MAX_ANALYSIS_AGE_MS - 10_000 };

  it('counts no too-old article as pending, so nothing is sent and the run is idle', async () => {
    const { controller, calls, status, timers } = await harness(['sport', 'tech'], {}, tooOld);
    await controller.request();
    expect(calls).toEqual([]);
    expect(status()).toEqual({ condition: 'idle', pending: 0, failed: 0 });
    expect(timers).toEqual([]);
  });

  it.each([
    ['offline', { online: false }],
    ['over the cap', { room: false }],
    ['held', { pause: { ...EMPTY_ANALYSIS_PAUSE, reason: 'hold' as const, until: NOW + 60_000 } }],
  ])('shows no %s condition for too-old articles alone', async (_, env) => {
    const { controller, calls, status } = await harness(['sport'], env, tooOld);
    await controller.request();
    expect(calls).toEqual([]);
    expect(status()).toEqual({ condition: 'idle', pending: 0, failed: 0 });
  });
});

describe('analysis controller: the daily cap (SET-06)', () => {
  const MIDNIGHT = new Date(2026, 10, 28).getTime();

  it('publishes cap on a refused booking, arms the next local midnight and stores no pause reason', async () => {
    const streaks = { strikes: 1, barren: 1, barrenIds: [7], rejectedInRow: 0 };
    const env = await harness(['sport', 'tech'], {
      cap: 1,
      pause: { ...EMPTY_ANALYSIS_PAUSE, ...streaks, reason: 'hold', until: NOW - 1 },
    });
    await env.controller.request();
    expect(env.calls).toEqual([]);
    expect(env.attempts()).toEqual([]);
    expect(env.status()).toEqual({ condition: 'cap', pending: 2, failed: 0 });
    expect(env.timers).toEqual([{ at: MIDNIGHT }]);
    expect(env.state.pause).toEqual({ ...EMPTY_ANALYSIS_PAUSE, ...streaks });
  });

  it('asks the gate for the refused booking that day, and for 1 otherwise', async () => {
    const env = await harness(['sport'], { cap: 1 });
    await env.controller.request();
    expect(env.needs).toEqual([1]);
    // Room for 1 token is not room for the refused booking: the gate stops the next run.
    env.state.cap = 2;
    await env.controller.request();
    expect(env.needs[1]).toBeGreaterThan(2);
    expect(env.reads.filter((read) => read === 'provider')).toHaveLength(1);
    expect(env.status()?.condition).toBe('cap');
    expect(env.calls).toEqual([]);

    // On the next day the refused booking no longer counts.
    await env.fireNext();
    expect(env.needs[2]).toBe(1);
  });

  it('sends at the next local midnight once the day starts over', async () => {
    const env = await harness(['sport'], { cap: 1 });
    await env.controller.request();
    env.state.cap = Number.MAX_SAFE_INTEGER;
    await env.fireNext();
    expect(env.clock.now).toBe(MIDNIGHT);
    expect(env.calls).toEqual([['sport']]);
    expect(env.status()?.condition).toBe('idle');
  });

  it('a raised cap sends on settingsChanged() with no other trigger', async () => {
    const env = await harness(['sport', 'tech'], { cap: 1 });
    await env.controller.request();
    expect(env.status()?.condition).toBe('cap');
    env.state.cap = Number.MAX_SAFE_INTEGER;
    await env.controller.settingsChanged();
    expect(env.calls).toEqual([['tech', 'sport']]);
    expect(env.categorized()).toEqual(['sport', 'tech']);
    expect(env.status()).toEqual({ condition: 'idle', pending: 0, failed: 0 });
  });

  it('a cap change keeps a stored provider pause', async () => {
    const env = await harness(['sport'], {
      cap: 1,
      pause: { ...EMPTY_ANALYSIS_PAUSE, reason: 'quota' },
    });
    env.state.cap = Number.MAX_SAFE_INTEGER;
    await env.controller.settingsChanged();
    expect(env.state.pause.reason).toBe('quota');
    expect(env.calls).toEqual([]);
    expect(env.status()?.condition).toBe('quota');
  });

  it('stops a run whose cap was lowered between batches, keeping what it saved', async () => {
    const env = await harness(['sport', 'tech', 'health'], {}, { maxItems: 1 });
    env.state.answer = (articles) => {
      env.state.cap = 1;
      return answers(articles);
    };
    await env.controller.request();
    expect(env.calls).toHaveLength(1);
    expect(env.categorized()).toHaveLength(1);
    expect(env.status()).toEqual({ condition: 'cap', pending: 2, failed: 0 });
    expect(env.state.pause.reason).toBeNull();
  });
});
