// The status slot's one message for an analysis status: fixed catalog text only, never provider
// text, an address or a key (T-03-40). Null when the slot shows nothing (off, idle).
import type { AnalysisStatus } from '../services/analysis';
import { plural, strings } from './strings';
import { AI_CONNECT_PATH, AI_LIMIT_PATH } from './tabBar';

export type AnalysisTone = 'danger' | 'cap' | 'offline' | 'retry' | 'running';

// Where the action leads. Every pause opens the consent step, where the user agrees again or tests
// the key; a passing test clears the pause (D-30). The daily cap's Change limit opens the AI analysis
// page at its Daily token limit, since a raised limit ends it. A disallowed address has none: a key
// test cannot clear it.
export type AnalysisAction = { label: string; path: string };

export type AnalysisMessage = { text: string; tone: AnalysisTone; action: AnalysisAction | null };

export function analysisMessage({ condition, pending }: AnalysisStatus): AnalysisMessage | null {
  const copy = strings.aiStatus;
  const danger = (text: string, label?: string): AnalysisMessage => ({
    text,
    tone: 'danger',
    action: label === undefined ? null : { label, path: AI_CONNECT_PATH },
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
      return {
        text: copy.cap,
        tone: 'cap',
        action: { label: copy.changeLimit, path: AI_LIMIT_PATH },
      };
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
