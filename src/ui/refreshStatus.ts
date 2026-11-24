// Whether an automatic refresh is running, for the header progress bar on the tab pages.
import { useSyncExternalStore } from 'react';

let autoRefreshing = false;
const listeners = new Set<() => void>();

export function setAutoRefreshing(value: boolean): void {
  autoRefreshing = value;
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAutoRefreshing(): boolean {
  return useSyncExternalStore(subscribe, () => autoRefreshing);
}
