import React from 'react';
import type { IndexState } from '@/lib/indexcheck';
import { cleanUrl } from '@/lib/url';
import { checkIndex } from './analyze';

export type IndexCheck = { state: 'none' | 'busy' } | { state: IndexState; at: Date };

// Kept outside React so an answer survives moving between tabs and pages.
const checks = new Map<string, IndexCheck>();
const listeners = new Set<() => void>();
const NONE: IndexCheck = { state: 'none' };

function put(key: string, value: IndexCheck | null) {
  if (value) checks.set(key, value);
  else checks.delete(key);
  listeners.forEach((l) => l());
}

export function clearIndexChecks(): void {
  for (const [k, v] of checks) if (v.state !== 'busy') checks.delete(k);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function useIndexCheck(tabId: number, url: string) {
  const key = cleanUrl(url);
  const check = React.useSyncExternalStore(subscribe, () => checks.get(key) ?? NONE);
  const run = async () => {
    put(key, { state: 'busy' });
    put(key, { state: await checkIndex(tabId, key), at: new Date() });
  };
  return { check, run, reset: () => put(key, null) };
}
