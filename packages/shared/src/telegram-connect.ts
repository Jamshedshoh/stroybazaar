// Waiting for Telegram to be connected: after "Connect Telegram" opens the bot, the profile's Telegram section
// asks every 3 seconds whether the person pressed Start, and gives up when the link expires (10 minutes).

// shared is built without DOM or Node types; browsers and Node both have these timers.
declare function setTimeout(handler: () => void, ms: number): unknown;
declare function clearTimeout(id: unknown): void;

/** How often the Telegram sections ask whether the connection is made. */
export const TELEGRAM_CHECK_MS = 3_000;
/** How long they wait: as long as the link works. */
export const TELEGRAM_WAIT_MS = 10 * 60 * 1000;

export interface WaitForConnectionOptions {
  intervalMs: number;
  timeoutMs: number;
  /** Whether the account is connected now. A check that throws counts as "not yet". */
  check: () => Promise<boolean>;
  onConnected: () => void;
  onTimeout: () => void;
}

/**
 * Checks `intervalMs` after starting and after each answer, so never two at once, until a check says connected
 * (`onConnected`) or `timeoutMs` has passed (`onTimeout`). `stop()` ends it without calling either.
 */
export function waitForConnection(options: WaitForConnectionOptions): { stop(): void } {
  const deadline = Date.now() + options.timeoutMs;
  let timer: unknown;
  let stopped = false;

  const tick = async () => {
    timer = undefined;
    let connected = false;
    try {
      connected = await options.check();
    } catch {
      connected = false;
    }
    if (stopped) return;
    if (connected) {
      stopped = true;
      options.onConnected();
    } else if (Date.now() >= deadline) {
      stopped = true;
      options.onTimeout();
    } else {
      timer = setTimeout(() => void tick(), options.intervalMs);
    }
  };

  timer = setTimeout(() => void tick(), options.intervalMs);
  return {
    stop() {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
