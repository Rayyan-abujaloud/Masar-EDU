import type { DatabaseStatus } from './config.js';
export interface DatabaseHealth {
  start(): void;
  status(): DatabaseStatus;
  close(): Promise<void>;
}
// Background, single-flight probe: HTTP health endpoints never wait for a remote DB.
export function createDatabaseHealth(probe: () => Promise<boolean>, dispose: () => Promise<void>, intervalMs = 15000, now = Date.now): DatabaseHealth {
  let state: DatabaseStatus = 'checking';
  let active = false;
  let closed = false;
  let lastSuccess = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closing: Promise<void> | undefined;
  async function check() {
    try {
      const ok = await probe();
      if (active) { state = ok ? 'ready' : 'unavailable'; if (ok) lastSuccess = now(); }
    } catch { if (active) state = 'unavailable'; }
    finally { if (active) { timer = setTimeout(() => { void check(); }, intervalMs); timer.unref(); } }
  }
  return {
    start() { if (active || closed) return; active = true; void check(); },
    status() { return state === 'ready' && now() - lastSuccess > Math.max(35000, intervalMs * 2) ? 'unavailable' : state; },
    close() {
      if (closing) return closing;
      closed = true; active = false; clearTimeout(timer); state = 'unavailable';
      closing = dispose(); return closing;
    },
  };
}
