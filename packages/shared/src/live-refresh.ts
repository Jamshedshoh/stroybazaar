// The check behind a page's Refresh button and its check every 30 seconds (help requests on the admin site and the
// websites). The page shows a stamp of its data; a check asks the server for the current stamp, and the page is
// rebuilt only when it differs. A failed check leaves the page alone.

// shared is built without DOM or Node types; browsers and Node both have these timers.
declare function setTimeout(handler: () => void, ms: number): unknown;
declare function clearTimeout(id: unknown): void;

/** What a check returns: the current stamp, or that the server couldn't be asked. */
export type RefreshCheck = { stamp: string } | { failed: true };

export interface RefreshLoopOptions {
  intervalMs: number;
  check: () => Promise<RefreshCheck>;
  /** The stamp of what the page shows now. */
  currentStamp: () => string;
  /** Whether the page is in front; a page in the background is not checked. */
  isVisible: () => boolean;
  /** The data changed: rebuild the page. */
  onChanged: () => void;
  /** `outdated`: the check can never work again (the page is from an older build); the loop has stopped. */
  onResult: (result: { at: Date; failed: boolean; outdated?: true }) => void;
  /** Whether an error thrown by `check` means it can never work again, so the page must be reloaded. */
  isOutdated?: (error: unknown) => boolean;
  now?: () => Date;
}

export interface RefreshLoop {
  /** Schedules the first timed check. */
  start(): void;
  /** Checks at once, unless a check is running, and starts the interval again. */
  checkNow(): Promise<void>;
  /** Call when the page comes to the front or goes to the background. */
  visibilityChanged(): void;
  stop(): void;
}

export function createRefreshLoop(options: RefreshLoopOptions): RefreshLoop {
  const now = options.now ?? (() => new Date());
  let timer: unknown;
  let running = false;
  let stopped = false;

  const clear = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const schedule = () => {
    clear();
    if (stopped) return;
    timer = setTimeout(() => {
      timer = undefined;
      // In the background: wait for visibilityChanged() instead of checking.
      if (options.isVisible()) void checkNow();
    }, options.intervalMs);
  };

  async function checkNow() {
    if (running || stopped) return;
    running = true;
    clear();
    let result: RefreshCheck;
    try {
      result = await options.check();
    } catch (error) {
      if (options.isOutdated?.(error)) {
        running = false;
        if (stopped) return;
        stopped = true;
        options.onResult({ at: now(), failed: true, outdated: true });
        return;
      }
      result = { failed: true };
    }
    running = false;
    if (stopped) return;
    const failed = "failed" in result;
    options.onResult({ at: now(), failed });
    if (!("failed" in result) && result.stamp !== options.currentStamp()) options.onChanged();
    schedule();
  }

  return {
    start: schedule,
    checkNow,
    visibilityChanged() {
      clear();
      if (options.isVisible()) void checkNow();
    },
    stop() {
      stopped = true;
      clear();
    },
  };
}

/**
 * For the apps' request screens, which fetch again every 30 seconds: the error screen replaces the screen only when
 * there is nothing to show yet. A fetch that fails later (a weak signal) keeps the conversation and what is typed.
 */
export function failedWithoutData(query: { isError: boolean; data: unknown }): boolean {
  return query.isError && query.data === undefined;
}
