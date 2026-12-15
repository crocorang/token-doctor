type Entry = { exp: number; value: unknown };

const g = globalThis as unknown as {
  __tokenDoctor?: {
    store: Map<string, Entry>;
    hits: Map<string, number[]>;
    stamps: number[];
    flights: Map<string, Promise<unknown>>;
  };
};

function state() {
  if (!g.__tokenDoctor) {
    g.__tokenDoctor = { store: new Map(), hits: new Map(), stamps: [], flights: new Map() };
  }
  return g.__tokenDoctor;
}

export function singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const flights = state().flights;
  const pending = flights.get(key);
  if (pending) return pending as Promise<T>;
  const run = fn().finally(() => {
    flights.delete(key);
  });
  flights.set(key, run);
  return run;
}

export function cacheGet<T>(key: string): T | undefined {
  const hit = state().store.get(key);
  if (!hit) return undefined;
  if (hit.exp <= Date.now()) {
    state().store.delete(key);
    return undefined;
  }
  return hit.value as T;
}

export function cacheSet(key: string, value: unknown, ttlMs: number): void {
  if (ttlMs <= 0) return;
  const store = state().store;
  store.set(key, { exp: Date.now() + ttlMs, value });
  if (store.size > 400) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
}

const CG_LIMIT = 36;
const CG_WINDOW_MS = 60_000;

export function takeCoinGeckoBudget(): boolean {
  const now = Date.now();
  const stamps = state().stamps;
  while (stamps.length > 0 && stamps[0] < now - CG_WINDOW_MS) stamps.shift();
  if (stamps.length >= CG_LIMIT) return false;
  stamps.push(now);
  return true;
}

const REPORT_LIMIT = 8;
const REPORT_WINDOW_MS = 60_000;

export function takeReportSlot(ip: string): boolean {
  const now = Date.now();
  const hits = state().hits;
  const prev = (hits.get(ip) ?? []).filter((t) => t > now - REPORT_WINDOW_MS);
  if (prev.length >= REPORT_LIMIT) {
    hits.set(ip, prev);
    return false;
  }
  prev.push(now);
  hits.set(ip, prev);
  if (hits.size > 2000) {
    const oldest = hits.keys().next().value;
    if (oldest) hits.delete(oldest);
  }
  return true;
}

export async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Math.max(1, Math.min(limit, items.length));
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return out;
}
