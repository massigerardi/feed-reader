// The status slot's one message for an analysis status: fixed catalog text only, never provider
// text, an address or a key (T-03-40). Null when the slot shows nothing (off, idle).
import type { AnalysisStatus } from '../services/analysis';
import { plural, strings } from './strings';

export type AnalysisTone = 'danger' | 'cap' | 'offline' | 'retry' | 'running';

// Opens the consent step, where the user agrees again or tests the key; a passing test clears the
// pause (D-30). A disallowed address and the daily cap have none: a key test cannot clear them.
export type AnalysisAction = { label: string };

export type AnalysisMessage = { text: string; tone: AnalysisTone; action: AnalysisAction | null };

export function analysisMessage({ condition, pending }: AnalysisStatus): AnalysisMessage | null {
  const copy = strings.aiStatus;
  const danger = (text: string, label?: string): AnalysisMessage => ({
    text,
    tone: 'danger',
    action: label === undefined ? null : { label },
  });
  switch (condition) {
    case 'consent':
      return danger(copy.consent, copy.review);
    case 'missing-key':
      return danger(copy.missingKey, copy.enterKey);
    case 'auth':
      return danger(copy.auth, copy.checkKey);
    case 'quota':
      return danger(copy.quota, copy.testKey);
    case 'bad-request':
      return danger(copy.badRequest, copy.testKey);
    case 'redirect':
      return danger(copy.redirect, copy.testKey);
    case 'bad-address':
      return danger(copy.badAddress);
    case 'unusable':
      return danger(copy.unusable, copy.testKey);
    case 'cap':
      return { text: copy.cap, tone: 'cap', action: null };
    case 'offline':
      return { text: copy.offline, tone: 'offline', action: null };
    case 'retry-later':
      return { text: copy.retryLater, tone: 'retry', action: null };
    case 'running':
      return { text: plural(copy.analyzing, pending), tone: 'running', action: null };
    case 'off':
    case 'idle':
      return null;
  }
}
