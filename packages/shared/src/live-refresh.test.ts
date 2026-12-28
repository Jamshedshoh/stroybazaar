import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRefreshLoop, failedWithoutData, type RefreshCheck } from "./live-refresh";

let visible = true;

function setUp(check: () => Promise<RefreshCheck> = async () => ({ stamp: "s1" })) {
  const spies = { check: vi.fn(check), onChanged: vi.fn(), onResult: vi.fn() };
  const loop = createRefreshLoop({
    intervalMs: 30_000,
    check: spies.check,
    currentStamp: () => "s1",
    isVisible: () => visible,
    onChanged: spies.onChanged,
    onResult: spies.onResult,
  });
  return { loop, ...spies };
}

beforeEach(() => {
  vi.useFakeTimers();
  visible = true;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("createRefreshLoop", () => {
  it("checks every 30 seconds while the page is in front", async () => {
    const { loop, check } = setUp();
    loop.start();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(check).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(check).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it("a page in the background doesn't check, and checks at once when it comes back", async () => {
    const { loop, check } = setUp();
    visible = false;
    loop.start();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(check).toHaveBeenCalledTimes(0);
    visible = true;
    loop.visibilityChanged();
    await vi.advanceTimersByTimeAsync(0);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(check).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it("rebuilds the page only when the stamp differs", async () => {
    let stamp = "s1";
    const { loop, onChanged, onResult } = setUp(async () => ({ stamp }));
    await loop.checkNow();
    expect(onChanged).toHaveBeenCalledTimes(0);
    expect(onResult).toHaveBeenLastCalledWith({ at: expect.any(Date), failed: false });
    stamp = "s2";
    await loop.checkNow();
    expect(onChanged).toHaveBeenCalledTimes(1);
    loop.stop();
  });

  it("a failed or thrown check keeps the page and reports the failure", async () => {
    let outcome: () => Promise<RefreshCheck> = async () => ({ failed: true });
    const { loop, onChanged, onResult } = setUp(() => outcome());
    await loop.checkNow();
    expect(onChanged).toHaveBeenCalledTimes(0);
    expect(onResult).toHaveBeenLastCalledWith({ at: expect.any(Date), failed: true });
    outcome = async () => {
      throw new Error("down");
    };
    await expect(loop.checkNow()).resolves.toBeUndefined();
    expect(onChanged).toHaveBeenCalledTimes(0);
    expect(onResult).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenLastCalledWith({ at: expect.any(Date), failed: true });
    loop.stop();
  });

  it("never runs two checks at once", async () => {
    let finish: (result: RefreshCheck) => void = () => {};
    const { loop, check } = setUp(() => new Promise<RefreshCheck>((resolve) => (finish = resolve)));
    const first = loop.checkNow();
    void loop.checkNow();
    expect(check).toHaveBeenCalledTimes(1);
    finish({ stamp: "s1" });
    await first;
    void loop.checkNow();
    expect(check).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it("a press checks at once and restarts the 30 seconds", async () => {
    const { loop, check } = setUp();
    loop.start();
    await vi.advanceTimersByTimeAsync(20_000);
    await loop.checkNow();
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(check).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it("stop ends the checks", async () => {
    const { loop, check } = setUp();
    loop.start();
    loop.stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(check).toHaveBeenCalledTimes(0);
  });
});

describe("createRefreshLoop after a deploy", () => {
  it("stops checking and says the page is out of date when the check can never work again", async () => {
    const stale = new Error('Server Action "abc" was not found on the server.');
    const check = vi.fn(async (): Promise<RefreshCheck> => {
      throw stale;
    });
    const onResult = vi.fn();
    const loop = createRefreshLoop({
      intervalMs: 30_000,
      check,
      currentStamp: () => "s1",
      isVisible: () => true,
      onChanged: vi.fn(),
      onResult,
      isOutdated: (error) => error === stale,
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onResult).toHaveBeenLastCalledWith({ at: expect.any(Date), failed: true, outdated: true });
    await vi.advanceTimersByTimeAsync(120_000);
    await loop.checkNow();
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("other errors still count as an ordinary failed check that is tried again", async () => {
    const check = vi.fn(async (): Promise<RefreshCheck> => {
      throw new Error("fetch failed");
    });
    const onResult = vi.fn();
    const loop = createRefreshLoop({
      intervalMs: 30_000,
      check,
      currentStamp: () => "s1",
      isVisible: () => true,
      onChanged: vi.fn(),
      onResult,
      isOutdated: () => false,
    });
    loop.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenLastCalledWith({ at: expect.any(Date), failed: true });
    loop.stop();
  });
});

describe("failedWithoutData", () => {
  it("a failed fetch replaces the app screen only when there is nothing to show yet", () => {
    expect(failedWithoutData({ isError: true, data: undefined })).toBe(true);
    // A failed 30-second fetch keeps the conversation that is already on screen.
    expect(failedWithoutData({ isError: true, data: { id: "r1" } })).toBe(false);
    expect(failedWithoutData({ isError: false, data: undefined })).toBe(false);
  });
});
