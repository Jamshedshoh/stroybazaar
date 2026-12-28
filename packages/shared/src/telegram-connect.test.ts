import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TELEGRAM_CHECK_MS, TELEGRAM_WAIT_MS, waitForConnection } from "./telegram-connect";

// shared is typechecked without DOM or Node types.
declare function setTimeout(handler: () => void, ms: number): unknown;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** Waits with the sections' timings; `answers` are the checks' results in order (an Error is thrown), then false. */
function setUp(...answers: (boolean | Error)[]) {
  const spies = {
    check: vi.fn(async () => {
      const answer = answers.shift() ?? false;
      if (answer instanceof Error) throw answer;
      return answer;
    }),
    onConnected: vi.fn(),
    onTimeout: vi.fn(),
  };
  const wait = waitForConnection({ intervalMs: TELEGRAM_CHECK_MS, timeoutMs: TELEGRAM_WAIT_MS, ...spies });
  return { wait, ...spies };
}

describe("waitForConnection", () => {
  it("checks every 3 seconds until connected", async () => {
    const { check, onConnected, onTimeout } = setUp(false, false, true);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(check).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(check).toHaveBeenCalledTimes(3);
    expect(onConnected).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(3);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("gives up after 10 minutes", async () => {
    const { check, onConnected, onTimeout } = setUp();
    await vi.advanceTimersByTimeAsync(599_999);
    expect(onTimeout).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledTimes(200);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(200);
    expect(onConnected).not.toHaveBeenCalled();
  });

  it("a failed check keeps waiting", async () => {
    const { check, onConnected } = setUp(new Error("offline"), true);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(check).toHaveBeenCalledTimes(2);
    expect(onConnected).toHaveBeenCalledTimes(1);
  });

  it("never runs two checks at once", async () => {
    // Each check takes 5 seconds, longer than the 3 between them.
    const check = vi.fn(() => new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5_000)));
    waitForConnection({ intervalMs: 3_000, timeoutMs: 600_000, check, onConnected: vi.fn(), onTimeout: vi.fn() });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("stop ends the checks", async () => {
    const { wait, check, onConnected, onTimeout } = setUp(false, true);
    await vi.advanceTimersByTimeAsync(3_000);
    wait.stop();
    await vi.advanceTimersByTimeAsync(700_000);
    expect(check).toHaveBeenCalledTimes(1);
    expect(onConnected).not.toHaveBeenCalled();
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it("a check that answers after stop changes nothing", async () => {
    let answer: (connected: boolean) => void = () => undefined;
    const onConnected = vi.fn();
    const wait = waitForConnection({
      intervalMs: 3_000,
      timeoutMs: 600_000,
      check: () => new Promise<boolean>((resolve) => (answer = resolve)),
      onConnected,
      onTimeout: vi.fn(),
    });
    await vi.advanceTimersByTimeAsync(3_000);
    wait.stop();
    answer(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(onConnected).not.toHaveBeenCalled();
  });
});
