# Help requests: Refresh and a 30-second check — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Request pages and request lists on the admin site and both websites get a Refresh button and check for new messages every 30 seconds; the two apps' request screens fetch every 30 seconds.

**Architecture:**
- Each page renders a stamp of what it shows (a pure function in `@stroybazaar/shared`).
- A client piece in `@stroybazaar/ui` runs a timer loop, also in shared and unit-tested. The loop calls a server action that returns the current stamp, and calls `router.refresh()` only when the stamp differs. A failed check leaves the page untouched.
- The apps use react-query's `refetchInterval`, gated by screen focus and AppState.

**Tech Stack:** Next.js 16 App Router, React 19 server actions, @tanstack/react-query 5, Expo / React Native, vitest.

**Spec:** `docs/superpowers/specs/2026-12-28-help-refresh-design.md`

## Global Constraints

- The interval is 30 seconds: `30_000` ms.
- Checks run only while the tab is in front (`document.visibilityState === "visible"`). When the tab comes back to the front, check at once. A press checks at once and restarts the 30 seconds. Never run two checks at the same time.
- Rebuild the page (`router.refresh()`) only when the stamp differs. A failed or thrown check never rebuilds and never shows the error page. The time line then reads "Couldn't update at {time}".
- No check action calls `revalidatePath`, `redirect` or anything that writes.
- Texts use the shared `{name}` placeholder syntax, in en, ru and tj:
  - `requests.refresh` — en "Refresh" · ru "Обновить" · tj "Навсозӣ"
  - `requests.updated` — en "Updated {time}" · ru "Обновлено в {time}" · tj "Навсозӣ: {time}"
  - `requests.updateFailed` — en "Couldn't update at {time}" · ru "Не удалось обновить в {time}" · tj "Навсозӣ нашуд: {time}"
- supplier-mobile's dictionaries must hold every supplier-app key word for word (`src/i18n/dictionaries.test.ts`).
- help-api, the database and the Telegram bot do not change.
- Edit existing files with `.superpowers/sdd/2026-12-28-help-refresh/edit.py` (keeps CRLF). Commit files by path.

## Review Focus

1. A reply half-typed in the admin reply box or a website reply box must still be there after a check rebuilds the page. A choice made in the admin status or assignee form and not yet saved must survive too, unless the request itself changed. Checked by hand in Task 3 and Task 4.
2. With help-api stopped, or the session expired, a check must leave the page in place and show "Couldn't update at …", never the error page. Each app's check action must catch errors and return `{ failed: true }`. Checked by hand in Task 3 and Task 4.
3. A tab in the background must make no calls. The loop logic is tested in Task 1. The wiring is checked by hand: help-api's request log stays quiet while the tab is hidden.
4. The first render must not print a time, so the server and browser HTML match and React logs no hydration warning. Checked by hand: the browser console stays clean.
5. A supplier-site tab whose person switched supplier in another tab must not rebuild into the other supplier's data. `helpApi(supplierId)` throws `SupplierSwitchedError`, and the check returns `{ failed: true }`. Checked by hand in Task 4.

---

### Task 1: Stamps, a time formatter and the refresh loop (packages/shared)

**Files:**
- Modify: `packages/shared/src/help-requests.ts`, `packages/shared/src/help-requests.test.ts`
- Modify: `packages/shared/src/i18n.ts`, `packages/shared/src/i18n.test.ts`
- Create: `packages/shared/src/live-refresh.ts`, `packages/shared/src/live-refresh.test.ts`
- Modify: `packages/shared/src/index.ts` to add `export * from "./live-refresh";`

**Interfaces:**
- Produces, in `help-requests.ts`:
  - `requestStamp(request: { status: string; assignee?: { id: string } | null; messages: { id: string; deliveryError?: string | null }[] }): string`
  - `requestListStamp(items: { id: string; status: string; lastMessageAt: string; unread?: boolean; assignee?: { id: string } | null }[], counts?: Record<string, number>): string`
  - Each is an 8-character hex FNV-1a 32-bit hash of the JSON of only those fields, in input order, with missing fields as `null`.
- Produces, in `i18n.ts`: `createTranslator(...).time(value: string | Date): string`, with `{ timeStyle: "short" }` and the same Intl tag as `dateTime`.
- Produces, in `live-refresh.ts`:
  - `type RefreshCheck = { stamp: string } | { failed: true }`
  - `interface RefreshLoopOptions { intervalMs: number; check: () => Promise<RefreshCheck>; currentStamp: () => string; isVisible: () => boolean; onChanged: () => void; onResult: (result: { at: Date; failed: boolean }) => void; now?: () => Date }`
  - `interface RefreshLoop { start(): void; checkNow(): Promise<void>; visibilityChanged(): void; stop(): void }`
  - `createRefreshLoop(options: RefreshLoopOptions): RefreshLoop`

- [ ] **Step 1: Write the failing tests**

`help-requests.test.ts`, in `describe("help requests")`:
```ts
const base = { status: "open", assignee: null, messages: [{ id: "m1", deliveryError: null }] };
it("a request's stamp changes with its messages, status, assignee and delivery errors", () => {
  const stamp = requestStamp(base);
  expect(stamp).toMatch(/^[0-9a-f]{8}$/);
  expect(requestStamp({ ...base })).toBe(stamp);
  expect(requestStamp({ ...base, messages: [...base.messages, { id: "m2" }] })).not.toBe(stamp);
  expect(requestStamp({ ...base, status: "waiting" })).not.toBe(stamp);
  expect(requestStamp({ ...base, assignee: { id: "a1" } })).not.toBe(stamp);
  expect(requestStamp({ ...base, messages: [{ id: "m1", deliveryError: "Forbidden" }] })).not.toBe(stamp);
});
it("a request's stamp ignores what changes just because it was read", () => {
  expect(requestStamp({ ...base, unread: true, lastMessageAt: "2026-12-28T10:00:00Z" } as typeof base)).toBe(requestStamp(base));
});
it("a list's stamp changes with a request's status, last message, unread mark, assignee and the counts", () => {
  const item = { id: "r1", status: "open", lastMessageAt: "2026-12-28T10:00:00Z", unread: false };
  const stamp = requestListStamp([item]);
  expect(requestListStamp([{ ...item }])).toBe(stamp);
  expect(requestListStamp([{ ...item, lastMessageAt: "2026-12-28T10:01:00Z" }])).not.toBe(stamp);
  expect(requestListStamp([{ ...item, unread: true }])).not.toBe(stamp);
  expect(requestListStamp([{ ...item, status: "closed" }])).not.toBe(stamp);
  expect(requestListStamp([{ ...item, assignee: { id: "a1" } }])).not.toBe(stamp);
  expect(requestListStamp([item, { ...item, id: "r2" }])).not.toBe(stamp);
  expect(requestListStamp([item], { new: 1 })).not.toBe(requestListStamp([item], { new: 2 }));
});
```

`i18n.test.ts`:
```ts
it("formats a time of day alone", () => {
  expect(createTranslator({}, "en").time(new Date(2026, 11, 28, 14, 33))).toMatch(/^2:33\sPM$/); // ICU may use U+202F
  expect(createTranslator({}, "ru").time(new Date(2026, 11, 28, 14, 33))).toBe("14:33");
});
```

`live-refresh.test.ts`, with `vi.useFakeTimers()` and a helper `setUp(overrides)`:
- The helper builds a loop with `intervalMs: 30_000`, `currentStamp: () => "s1"`, `isVisible: () => visible` (a `let`), and spies `check` (default resolves `{ stamp: "s1" }`), `onChanged` and `onResult`.
- Tests that await a check use `await vi.advanceTimersByTimeAsync(...)`.

Tests:
- `it("checks every 30 seconds while the page is in front")`: `start()`; advance 29_999 → `check` 0 calls; advance 1 → 1; advance 30_000 → 2.
- `it("a page in the background doesn't check, and checks at once when it comes back")`: `visible = false`; `start()`; advance 90_000 → 0 calls. Then `visible = true`; `visibilityChanged()`; flush → 1 call. Advance 30_000 → 2.
- `it("rebuilds the page only when the stamp differs")`:
  - `check` resolves `{ stamp: "s1" }` → after `checkNow()`, `onChanged` 0 calls.
  - Resolves `{ stamp: "s2" }` → 1 call.
  - `onResult` is called with `{ at: expect.any(Date), failed: false }`.
- `it("a failed or thrown check keeps the page and reports the failure")`:
  - `check` resolves `{ failed: true }` → `onChanged` 0 calls and `onResult` gets `failed: true`.
  - Then `check` rejects `new Error("down")` → the same, and `checkNow()` itself resolves without throwing.
- `it("never runs two checks at once")`: `check` returns a promise kept pending; `checkNow()` twice → `check` 1 call. Resolve it; `checkNow()` → 2 calls.
- `it("a press checks at once and restarts the 30 seconds")`: `start()`; advance 20_000; `await checkNow()` → 1 call. Advance 20_000 → 1. Advance 10_000 → 2.
- `it("stop ends the checks")`: `start()`; `stop()`; advance 120_000 → 0 calls.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `pnpm --filter @stroybazaar/shared test`
Expected: FAIL. `requestStamp`, `requestListStamp`, `createRefreshLoop` and `.time` don't exist yet. The other shared tests pass.

- [ ] **Step 3: Implement**

- The stamps use FNV-1a 32-bit: offset `0x811c9dc5`, prime `0x01000193`, applied with `Math.imul`, then `>>> 0`, as hex padded to 8 characters.
- The loop:
  - It keeps one `setTimeout`.
  - `start()` and every finished check schedule the next timed check `intervalMs` later.
  - A timed check while `!isVisible()` does nothing and schedules nothing.
  - `visibilityChanged()` clears the timer, then calls `checkNow()` when visible.
  - `checkNow()` returns at once if a check is running. Otherwise it clears the timer and awaits `check()` inside try/catch, where a throw counts as failed. It calls `onResult`, then `onChanged` if the stamp differs from `currentStamp()`, then schedules the next check unless stopped.
  - `stop()` clears the timer and sets a stopped flag.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `pnpm --filter @stroybazaar/shared test && pnpm --filter @stroybazaar/shared typecheck`
Expected: all pass; no type errors.

- [ ] **Step 5: Commit**

```bash
git add packages/shared/src/help-requests.ts packages/shared/src/help-requests.test.ts packages/shared/src/i18n.ts packages/shared/src/i18n.test.ts packages/shared/src/live-refresh.ts packages/shared/src/live-refresh.test.ts packages/shared/src/index.ts
git commit -m "Help requests refresh: stamps, a time formatter and the refresh loop"
```

### Task 2: The Refresh piece and the new-message mark (packages/ui)

**Files:**
- Create: `packages/ui/src/live-refresh.tsx` (`"use client"`)
- Modify: `packages/ui/src/index.ts` to add `export * from "./live-refresh";`
- Modify: `packages/ui/src/help-requests.tsx` (`RequestThread`)

**Interfaces:**
- Consumes: `createRefreshLoop`, `RefreshCheck`, `createTranslator(...).time` and `Locale`, all from Task 1.
- Produces:
  - `LiveRefresh(props: { stamp: string; check: () => Promise<RefreshCheck>; locale: Locale; labels: { refresh: string; updated: string; failed: string } })`.
    - `labels.updated` and `labels.failed` are raw dictionary templates holding `{time}`.
    - It renders inline: a `text-xs text-stone-500` time line, then a `buttonClass("secondary", "sm")` button with "↻ {labels.refresh}".
  - `FirstSeen(props: { ids: string[]; children: ReactNode })`: remembers the ids it first mounted with (a `useState` initializer).
  - `ArrivedMark(props: { id: string; enabled: boolean; className?: string; children: ReactNode })`: renders a `div` with `className`. When `enabled` and the id was not among `FirstSeen`'s first ids, it adds `shadow-[inset_3px_0_0_var(--color-brand-600)]`.
  - `RequestThread` wraps its list in `FirstSeen` and each StroyBazaar message (`author === "admin"`) in `ArrivedMark`.

- [ ] **Step 1: Implement `LiveRefresh`, `FirstSeen` and `ArrivedMark`**

`LiveRefresh` is built in a `useEffect` with an empty dependency list:
- It creates the loop with `isVisible: () => document.visibilityState === "visible"`, `currentStamp: () => stampRef.current` (the ref is updated on every render) and `onChanged: () => startTransition(() => router.refresh())`.
- `onResult` sets state `{ at, failed }`.
- The `check` prop is also read through a ref.
- It listens for `visibilitychange` to call `visibilityChanged()`, and calls `start()`.
- Cleanup calls `stop()` and removes the listener.

The time state starts `null`, so the server render shows only the button (Review Focus 4). Until the first check, the line shows `updated` with the time the piece mounted, set in the same effect.

- [ ] **Step 2: Use the marks in `RequestThread`**

`<FirstSeen ids={request.messages.map((m) => m.id)}>`. Each message's bubble `div` becomes `<ArrivedMark id={m.id} enabled={m.author === "admin"} className={…the existing classes…}>`.

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @stroybazaar/ui typecheck && pnpm --filter app typecheck && pnpm --filter supplier-app typecheck`
Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add packages/ui/src/live-refresh.tsx packages/ui/src/index.ts packages/ui/src/help-requests.tsx
git commit -m "Help requests refresh: the Refresh piece and the new-message mark"
```

### Task 3: Admin site

**Files:**
- Modify: `apps/admin-app/src/lib/actions.ts`
- Modify: `apps/admin-app/src/app/admin/requests/page.tsx`
- Modify: `apps/admin-app/src/app/admin/requests/[requestId]/page.tsx`
- Modify: `apps/admin-app/src/lib/dictionaries.ts` (the three keys, en/ru/tj)

**Interfaces:**
- Consumes: `LiveRefresh`, `FirstSeen` and `ArrivedMark` (Task 2), plus `requestStamp`, `requestListStamp` and `RefreshCheck` (Task 1).
- Produces the server actions, in `actions.ts`:
  - `checkRequest(requestId: string): Promise<RefreshCheck>`
  - `checkRequests(query: { group: string; audience?: string; source?: string; page: number }): Promise<RefreshCheck>`
  - Each makes exactly the page's help-api call, with `pageSize: 25` on the list, and returns `{ stamp }`.
  - The list stamp is `requestListStamp(list.items, { ...list.counts, total: list.total })`.
  - Any error returns `{ failed: true }`.

- [ ] **Step 1: Add the keys and the two actions**

- [ ] **Step 2: Wire the pages**
- List: `PageHeader action={<LiveRefresh stamp={requestListStamp(…)} check={checkRequests.bind(null, { group, audience, source, page })} locale={i18n.locale} labels={…} />}`.
- Request: `action` holds `LiveRefresh` (with `checkRequest.bind(null, request.id)` and `requestStamp(request)`) before the Back link, in a `flex items-center gap-2` wrapper.
- In `Thread`: `FirstSeen` around the messages, and each message `div` becomes `ArrivedMark` with `enabled={m.author === "person"}`.
- `labels` = `{ refresh: t("requests.refresh"), updated: t("requests.updated"), failed: t("requests.updateFailed") }`. Calling `t` without vars returns the raw template.

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter admin-app typecheck`
Expected: no errors.

- [ ] **Step 4: Check in the browser**

Use my own help-api on 4006 against the `test` schema with test-schema copies of a staff member, as in help-requests Task 5, plus the user's admin dev server.
- A message added through help-api shows within 30 seconds with the orange edge.
- Text typed in the reply box survives that.
- The list's tab count updates.
- Stopping my help-api makes the next check show "Couldn't update at …", and the page stays.
- A hidden tab makes no calls in help-api's log.
- The console shows no hydration warning.

- [ ] **Step 5: Commit**

```bash
git add apps/admin-app/src/lib/actions.ts apps/admin-app/src/lib/dictionaries.ts "apps/admin-app/src/app/admin/requests/page.tsx" "apps/admin-app/src/app/admin/requests/[requestId]/page.tsx"
git commit -m "admin-app: Refresh and a 30-second check on Requests"
```

### Task 4: Buyer website and supplier website

**Files:**
- Modify: `apps/app/src/app/help/requests/actions.ts`, `apps/app/src/app/help/requests/page.tsx`, `apps/app/src/app/help/requests/[requestId]/page.tsx`, `apps/app/src/lib/dictionaries.ts`
- Modify: `apps/supplier-app/src/app/(dashboard)/help/requests/actions.ts`, `…/page.tsx`, `…/[requestId]/page.tsx`, `apps/supplier-app/src/lib/dictionaries.ts`
- Modify: `apps/supplier-mobile/src/i18n/dictionaries.ts` (the same three keys)

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces the buyer site's actions:
  - `checkMyRequests(): Promise<RefreshCheck>` makes `GET /requests` and uses `requestListStamp(requests)`.
  - `checkMyRequest(requestId: string): Promise<RefreshCheck>` makes `GET /requests/{requestId}` and uses `requestStamp`.
- Produces the supplier site's actions:
  - `checkMyRequests(supplierId: string)` and `checkMyRequest(supplierId: string, requestId: string)`, through `helpApi(supplierId)` on the `/supplier/requests…` routes.
  - The pages bind `supplier.id` from `requireSupplier`.
- All of them return `{ failed: true }` on any error, `SupplierSwitchedError` included.

- [ ] **Step 1: Add the keys to all three dictionaries, en/ru/tj**

- [ ] **Step 2: Run supplier-mobile's tests**

Run: `pnpm --filter supplier-mobile test`
Expected: all pass, the dictionaries parity test included.

- [ ] **Step 3: Add the actions and wire the pages**
- List pages: `action` holds `LiveRefresh` before the New request button, in a `flex items-center gap-2` wrapper.
- Request pages: `action` holds `LiveRefresh` before `RequestStatus`, in the same wrapper.

- [ ] **Step 4: Typecheck**

Run: `pnpm --filter app typecheck && pnpm --filter supplier-app typecheck`
Expected: no errors.

- [ ] **Step 5: Check in the browser**

Same setup as Task 3, on the user's dev servers 3000 and 3002.
- An admin reply shows within 30 seconds with the orange edge.
- Typed text survives.
- "My requests" updates its unread mark.
- Stopping help-api shows "Couldn't update at …" with the page in place.
- On the supplier site, switching supplier in another tab makes the check fail, and the page doesn't rebuild into the other supplier's data.

- [ ] **Step 6: Commit**

```bash
git add apps/app/src/app/help/requests apps/app/src/lib/dictionaries.ts "apps/supplier-app/src/app/(dashboard)/help/requests" apps/supplier-app/src/lib/dictionaries.ts apps/supplier-mobile/src/i18n/dictionaries.ts
git commit -m "Websites: Refresh and a 30-second check on My requests"
```

### Task 5: The two apps

**Files:**
- Create: `apps/mobile-app/src/hooks/useLiveInterval.ts`, `apps/supplier-mobile/src/hooks/useLiveInterval.ts`
- Modify: `apps/mobile-app/src/screens/HelpRequestsScreen.tsx`, `HelpRequestScreen.tsx`
- Modify: `apps/supplier-mobile/src/screens/HelpRequestsScreen.tsx`, `HelpRequestScreen.tsx`

**Interfaces:**
- Produces: `useLiveInterval(ms = 30_000): number | false`. It returns `ms` while `useIsFocused()` (from @react-navigation/native) is true and `AppState.currentState === "active"`, tracked with an `AppState` change listener. Otherwise it returns `false`.
- The four `useQuery` calls get `refetchInterval: useLiveInterval()`. Pull to refresh and `useFocusEffect` stay.

- [ ] **Step 1: Add the hooks and use them**

- [ ] **Step 2: Typecheck and test**

Run: `pnpm --filter mobile-app typecheck && pnpm --filter supplier-mobile typecheck && pnpm --filter supplier-mobile test`
Expected: no errors; tests pass. Not run on a device.

- [ ] **Step 3: Commit**

```bash
git add apps/mobile-app/src/hooks/useLiveInterval.ts apps/mobile-app/src/screens/HelpRequestsScreen.tsx apps/mobile-app/src/screens/HelpRequestScreen.tsx apps/supplier-mobile/src/hooks/useLiveInterval.ts apps/supplier-mobile/src/screens/HelpRequestsScreen.tsx apps/supplier-mobile/src/screens/HelpRequestScreen.tsx
git commit -m "Apps: request screens fetch every 30 seconds while open"
```

### Finish

- Run the full checks:
  - `pnpm -r --no-bail --workspace-concurrency=1 typecheck` → exit 0;
  - `pnpm -r --workspace-concurrency=1 test` → exit 0.
- A fresh reviewer then reads the whole branch.
- Push and deploy only when the owner asks.
