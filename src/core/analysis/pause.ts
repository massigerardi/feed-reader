// Why analysis stopped for every article, kept across runs and app restarts (D-15, D-21, D-31). A
// pause lasts until the saved connection changes or a key test passes (D-30); a hold ends by itself
// at `until`. The counters carry the failure streaks from one run to the next.
export type PauseReason = 'auth' | 'quota' | 'bad-request' | 'redirect' | 'unusable' | 'hold';

export type AnalysisPauseState = {
  reason: PauseReason | null;
  // When a hold ends (ms epoch); null for any other state.
  until: number | null;
  // Holds in a row since the last stored result.
  strikes: number;
  // Barren replies from different batches since the last stored result, and the articles they held.
  barren: number;
  barrenIds: number[];
  // Previously unmarked articles rejected alone since the last stored result.
  rejectedInRow: number;
};

export const EMPTY_ANALYSIS_PAUSE: AnalysisPauseState = {
  reason: null,
  until: null,
  strikes: 0,
  barren: 0,
  barrenIds: [],
  rejectedInRow: 0,
};
