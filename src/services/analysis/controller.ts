// The one owner of analysis runs. A request starts a run, or, during one, asks for exactly one more
// after it, so no article is sent twice by overlapping runs. Each run first checks the gates in a
// fixed order and stops at the first that fails, before anything later is read or sent (D-32). The
// pause or hold a run ends with is kept in Preferences, so every instance and every restart sees
// it; only a newly saved connection or a passing key test clears it (D-30). The daily cap is no
// pause: it is derived from the usage ledger and the stored cap, so a raised cap or a new day ends it
// with nothing to clear. Timers arm only in the foreground.
import {
  type AnalysisPauseState,
  type AnalysisProvider,
  type Connection,
  EMPTY_ANALYSIS_PAUSE,
} from '../../core';
import type { AnalysisRepo } from '../../data/repos/analysis';
import { localDay, type UsageRepo } from '../../data/repos/usage';
import type { AiBackend } from '../../platform/preferences';
import { needsKey } from './connection';
import type { RunDeps, RunResult, SavedCategory } from './runAnalysis';
import { type AnalysisStatus, deriveStatus, type StatusInputs } from './status';

export type AnalysisEvent =
  | { kind: 'status'; status: AnalysisStatus }
  | { kind: 'saved'; rows: SavedCategory[] };

export type ControllerDeps = {
  now: () => number;
  newRef: () => string;
  readBackend: () => Promise<AiBackend>;
  // Whether this phone's consent record is for the current disclosure.
  readConsent: () => Promise<boolean>;
  readConnection: () => Promise<Connection | null>;
  // Whether secure storage keeps a key for the connection's origin; read only for a connection that
  // needs one.
  readKeyPresent: (connection: Connection) => Promise<boolean>;
  isValidConnection: (connection: Connection) => boolean;
  isForeground: () => boolean;
  readOnline: () => Promise<boolean>;
  readPause: () => Promise<AnalysisPauseState>;
  savePause: (pause: AnalysisPauseState) => Promise<void>;
  // Whether today's tokens plus `needed` fit under the daily cap.
  readRoomUnderCap: (needed: number) => Promise<boolean>;
  // The daily token cap, which a run reads before every booking.
  readDailyCap: () => Promise<number>;
  createProvider: (connection: Connection) => Promise<AnalysisProvider | null>;
  // Runs once a run passed its gates, before the first batch.
  beforeRun: () => Promise<void>;
  getRepo: () => Promise<AnalysisRepo>;
  // The usage ledger every request of a run books in and settles in.
  getUsageRepo: () => Promise<UsageRepo>;
  run: (deps: RunDeps) => Promise<RunResult>;
  emit: (event: AnalysisEvent) => void;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
};

// The next local midnight, when the daily cap starts over.
function nextMidnight(now: number): number {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
}

export function createAnalysisController(deps: ControllerDeps) {
  let loop: Promise<void> | null = null;
  let again = false;
  // Raised by every settings change, so a run started before it ends before its next batch.
  let generation = 0;
  // Raised when waits and pauses are cleared, so a run started before never stores its pause.
  let clears = 0;
  let timer: unknown = null;
  let failed = 0;
  // The booking the last run could not fit under the cap, and its day. Kept in memory only: after a
  // restart the next run is refused again, sending nothing.
  let refused: { day: string; needed: number } | null = null;

  // The room the cap gate asks for: the refused booking on its own day, else 1 (any room left).
  const neededToday = () =>
    refused !== null && refused.day === localDay(deps.now()) ? refused.needed : 1;

  const publish = (inputs: StatusInputs) => {
    const status: AnalysisStatus = {
      condition: deriveStatus(inputs),
      pending: inputs.pending,
      failed,
    };
    deps.emit({ kind: 'status', status });
  };

  const disarm = () => {
    if (timer !== null) {
      deps.clearTimer(timer);
      timer = null;
    }
  };

  // Asks for a run at `at`, unless the app is hidden: on resume a run starts anyway.
  const arm = (at: number) => {
    disarm();
    if (deps.isForeground()) {
      timer = deps.setTimer(
        () => {
          timer = null;
          void request();
        },
        Math.max(0, at - deps.now()),
      );
    }
  };

  async function count(inputs: StatusInputs): Promise<AnalysisRepo> {
    const repo = await deps.getRepo();
    inputs.pending = await repo.countPending(deps.now());
    failed = await repo.countFailed();
    return repo;
  }

  async function runOnce(): Promise<void> {
    disarm();
    const started = generation;
    const clearsAtStart = clears;
    const inputs: StatusInputs = {
      backend: await deps.readBackend(),
      consent: true,
      hasConnection: true,
      keyMissing: false,
      addressValid: true,
      pause: EMPTY_ANALYSIS_PAUSE,
      online: true,
      overCap: false,
      running: false,
      pending: 0,
      now: deps.now(),
    };
    if (inputs.backend !== 'own-key') {
      failed = 0;
      return publish(inputs);
    }
    inputs.consent = await deps.readConsent();
    if (!inputs.consent) {
      return publish(inputs);
    }
    const connection = await deps.readConnection();
    inputs.hasConnection = connection !== null;
    if (connection === null) {
      failed = 0;
      return publish(inputs);
    }
    inputs.keyMissing = needsKey(connection) && !(await deps.readKeyPresent(connection));
    if (inputs.keyMissing) {
      return publish(inputs);
    }
    inputs.addressValid = deps.isValidConnection(connection);
    if (!inputs.addressValid) {
      return publish(inputs);
    }
    if (!deps.isForeground()) {
      return;
    }
    inputs.online = await deps.readOnline();
    if (!inputs.online) {
      await count(inputs);
      return publish(inputs);
    }
    inputs.pause = await deps.readPause();
    if (inputs.pause.reason === 'hold' && (inputs.pause.until ?? 0) > deps.now()) {
      await count(inputs);
      arm(inputs.pause.until ?? 0);
      return publish(inputs);
    }
    if (inputs.pause.reason !== null && inputs.pause.reason !== 'hold') {
      await count(inputs);
      return publish(inputs);
    }
    inputs.overCap = !(await deps.readRoomUnderCap(neededToday()));
    if (inputs.overCap) {
      await count(inputs);
      arm(nextMidnight(deps.now()));
      return publish(inputs);
    }

    const provider = await deps.createProvider(connection);
    if (provider === null) {
      return publish(inputs);
    }
    await deps.beforeRun();
    const repo = await count(inputs);
    const usage = await deps.getUsageRepo();
    inputs.running = true;
    publish(inputs);
    const { strikes, barren, barrenIds, rejectedInRow } = inputs.pause;
    const result = await deps
      .run({
        provider,
        repo,
        usage,
        dailyCap: deps.readDailyCap,
        now: deps.now,
        newRef: deps.newRef,
        streaks: { strikes, barren, barrenIds, rejectedInRow },
        onSaved: (rows) => deps.emit({ kind: 'saved', rows }),
        onBatch: () => {
          void count(inputs).then(
            () => publish({ ...inputs, now: deps.now() }),
            () => {},
          );
        },
        shouldContinue: () => generation === started && deps.isForeground(),
      })
      .catch((error: unknown) => {
        // A failed read or write ends the run: the slot stops showing it as running.
        inputs.running = false;
        publish({ ...inputs, now: deps.now() });
        throw error;
      });

    inputs.running = false;
    refused = result.kind === 'cap' ? { day: localDay(deps.now()), needed: result.needed } : null;
    inputs.overCap = result.kind === 'cap';
    if (clears === clearsAtStart) {
      const pause: AnalysisPauseState = {
        ...result.streaks,
        reason: result.kind === 'paused' ? result.reason : result.kind === 'hold' ? 'hold' : null,
        until: result.kind === 'hold' ? result.until : null,
      };
      await deps.savePause(pause);
      inputs.pause = pause;
    } else {
      inputs.pause = EMPTY_ANALYSIS_PAUSE;
    }
    await count(inputs);
    inputs.now = deps.now();
    publish(inputs);
    if (result.kind === 'hold' && clears === clearsAtStart) {
      arm(result.until);
    } else if (result.kind === 'done') {
      const due = await repo.nextDueAt(deps.now());
      if (due !== null) {
        arm(due);
      }
    } else if (result.kind === 'cap') {
      arm(nextMidnight(deps.now()));
    }
  }

  // Starts a run, or asks for one more after the current one. Never rejects: a failed read or
  // write ends that run, and the next trigger starts over.
  function request(): Promise<void> {
    if (loop !== null) {
      again = true;
      return loop;
    }
    loop = (async () => {
      try {
        do {
          again = false;
          try {
            await runOnce();
          } catch {
            // Left for the next trigger.
          }
        } while (again);
      } finally {
        loop = null;
      }
    })();
    return loop;
  }

  // A change that clears waits and pauses but keeps attempt counts (D-30).
  async function clearAndRequest(): Promise<void> {
    generation += 1;
    clears += 1;
    disarm();
    try {
      await deps.savePause(EMPTY_ANALYSIS_PAUSE);
      await (await deps.getRepo()).clearWaits();
    } catch {
      // The run below reads what was stored.
    }
    await request();
  }

  return {
    request,
    // A newly saved connection (provider, model, base URL or key).
    connectionChanged: clearAndRequest,
    // A key test that passed.
    testPassed: clearAndRequest,
    // A backend, cap or consent change: ends the current run before its next batch and starts a
    // fresh one, keeping any pause.
    settingsChanged(): Promise<void> {
      generation += 1;
      return request();
    },
  };
}

export type AnalysisController = ReturnType<typeof createAnalysisController>;
