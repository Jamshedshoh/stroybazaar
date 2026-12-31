"use client";

import { createRefreshLoop, createTranslator, type Locale, type RefreshCheck, type RefreshLoop } from "@stroybazaar/shared";
import { unstable_isUnrecognizedActionError, useRouter } from "next/navigation";
import { createContext, startTransition, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buttonClass, cx } from "./ui";

/** How often an open page checks for new messages while it is in front. */
const INTERVAL_MS = 30_000;

/**
 * The Refresh button and "Updated 14:33" of a help request page or list. It checks every 30 seconds while the tab is
 * in front, at once when the tab comes back, and on a press. It rebuilds the page in place (what is typed stays)
 * only when `check` returns a stamp other than the page's own; a failed check leaves the page alone.
 */
export function LiveRefresh({
  stamp,
  check,
  locale,
  labels,
  intervalMs = INTERVAL_MS,
}: {
  /** The stamp of what the page shows. */
  stamp: string;
  /** A server action that returns the current stamp. */
  check: () => Promise<RefreshCheck>;
  locale: Locale;
  /** `updated` and `failed` are dictionary templates holding `{time}`; `outdated` asks to reload after a deploy. */
  labels: { refresh: string; updated: string; failed: string; outdated: string };
  /** How often to check; 30 seconds when left out. */
  intervalMs?: number;
}) {
  const router = useRouter();
  const stampRef = useRef(stamp);
  const checkRef = useRef(check);
  const loopRef = useRef<RefreshLoop | null>(null);
  // Null on the server and on the first render, so the HTML matches: no time is printed until the piece is mounted.
  const [status, setStatus] = useState<{ at: Date; failed: boolean; outdated?: true } | null>(null);
  const { time } = useMemo(() => createTranslator({}, locale), [locale]);

  useEffect(() => {
    stampRef.current = stamp;
    checkRef.current = check;
  }, [stamp, check]);

  useEffect(() => {
    const loop = createRefreshLoop({
      intervalMs,
      check: () => checkRef.current(),
      currentStamp: () => stampRef.current,
      isVisible: () => document.visibilityState === "visible",
      onChanged: () => startTransition(() => router.refresh()),
      onResult: setStatus,
      // After a deploy the page's server actions no longer exist; only a reload helps, so the checks stop.
      isOutdated: unstable_isUnrecognizedActionError,
    });
    loopRef.current = loop;
    setStatus({ at: new Date(), failed: false });
    const onVisibility = () => loop.visibilityChanged();
    document.addEventListener("visibilitychange", onVisibility);
    loop.start();
    return () => {
      loop.stop();
      document.removeEventListener("visibilitychange", onVisibility);
      loopRef.current = null;
    };
  }, [router, intervalMs]);

  return (
    <span className="inline-flex items-center gap-2">
      {status && (
        <span className={cx("text-xs", status.failed ? "text-amber-700" : "text-stone-500")}>
          {!status.failed && labels.updated.replace("{time}", time(status.at))}
          {/* Only a failure is announced: "Updated 14:35" every minute would interrupt someone using a screen reader. */}
          <span role="status">{status.failed && (status.outdated ? labels.outdated : labels.failed.replace("{time}", time(status.at)))}</span>
        </span>
      )}
      <button
        type="button"
        className={buttonClass("secondary", "sm")}
        onClick={() => (status?.outdated ? window.location.reload() : void loopRef.current?.checkNow())}
      >
        <span aria-hidden="true">↻</span> {labels.refresh}
      </button>
    </span>
  );
}

const FirstIds = createContext<ReadonlySet<string> | null>(null);

/** Remembers which messages were on the page when it was opened, for `ArrivedMark`. Key it by the request. */
export function FirstSeen({ ids, children }: { ids: string[]; children: ReactNode }) {
  const [first] = useState(() => new Set(ids));
  return <FirstIds.Provider value={first}>{children}</FirstIds.Provider>;
}

/** A message's box; one that came in after the page was opened gets an orange edge, when `enabled`. */
export function ArrivedMark({ id, enabled, className, children }: { id: string; enabled: boolean; className?: string; children: ReactNode }) {
  const first = useContext(FirstIds);
  const arrived = enabled && first !== null && !first.has(id);
  return <div className={cx(className, arrived && "shadow-[inset_3px_0_0_var(--color-brand-600)]")}>{children}</div>;
}
