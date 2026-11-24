// Refresh state shared with the tab pages: whether an automatic refresh is running, for the header
// progress bar, and how many refreshes have completed, so a page can reload its list after one.
import { useSyncExternalStore } from 'react';

let autoRefreshing = false;
let refreshesDone = 0;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function setAutoRefreshing(value: boolean): void {
  autoRefreshing = value;
  notify();
}

// Records a refresh run, pull or automatic, that completed with a `done` result.
export function markRefreshDone(): void {
  refreshesDone += 1;
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAutoRefreshing(): boolean {
  return useSyncExternalStore(subscribe, () => autoRefreshing);
}

// A count that goes up each time a refresh completes with a `done` result.
export function useRefreshesDone(): number {
  return useSyncExternalStore(subscribe, () => refreshesDone);
}
