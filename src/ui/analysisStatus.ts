// The current analysis status as React state, from the service's status events.
import { useSyncExternalStore } from 'react';
import {
  type AnalysisStatus,
  currentAnalysisStatus,
  subscribeAnalysis,
} from '../services/analysis';

export function useAnalysisStatus(): AnalysisStatus {
  return useSyncExternalStore(subscribeAnalysis, currentAnalysisStatus);
}
