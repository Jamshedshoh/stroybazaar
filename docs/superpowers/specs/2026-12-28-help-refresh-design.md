# Help requests: Refresh and a check every 30 seconds — design

Date: 2026-12-28. Size: a small change. Owner-approved choices are marked **(owner)**; the rest are my calls.

## Why

On the admin site and the buyer and supplier websites, a help request's page and the request lists load once.
A new message only shows after a reload of the whole tab, which also throws away a half-typed reply. Admins
answering requests and people waiting for an answer should see new messages without that.

## What

- **(owner)** Each request page and each request list on the three websites gets a **Refresh** button with an
  "Updated 14:33" time beside it, as in the first mockup: in the page header, next to Back on the admin request
  page and next to the status on the website request page.
  - Admin site: Requests (`/admin/requests`) and a request (`/admin/requests/[requestId]`).
  - Buyer website and supplier website: My requests (`/help/requests`) and a request (`/help/requests/[requestId]`).
- **(owner)** Besides the button, the page checks by itself every 30 seconds while it is open.
  - It checks only while the tab is in front. When the tab comes back to the front, it checks at once.
  - Pressing Refresh checks at once and starts the 30 seconds again.
- **(owner)** The apps' request list and request screens, in both apps, also fetch every 30 seconds while the
  screen is in front and the app is open. They keep their pull-to-refresh and the fetch on opening a screen. The
  apps get no button and no "Updated" time: pulling down is the app's way.
- On a request page, a message from the other side that came in after the page was opened gets the orange edge
  from the mockup until the page is left. On the admin site that is the person's messages; on the websites it is
  StroyBazaar's. Lists get no mark: the websites' lists already show unread replies, and the admin list has its
  tabs and counts.

## How

**(owner) Approach 1:** the page reloads its own content. A small client piece on each page runs the button and
the timer, and asks Next.js to rebuild the page with fresh data (`router.refresh()`). What is typed in a form
stays; nothing reloads the tab.

My call, **check first, then rebuild**:
- The page is rendered with a short stamp of what it shows.
- Each check runs a server action that fetches the same data from help-api and returns its current stamp.
- Only when the stamp differs does the page rebuild.
- If help-api can't be reached, or the action fails, the page stays exactly as it is. The time line then says
  "Couldn't update at 14:34", and the next check tries again.

Why: all three sites have an error page (`error.tsx`), and a rebuild while help-api is briefly down, for example
during a deploy, would replace the page with it and lose a half-typed reply. It also skips the rebuild when
nothing changed, which is nearly every check.

**The stamp:**
- It covers only what the page shows: messages, status, assignee, delivery errors, and for lists each request's
  status, its last message and its unread mark.
- It never covers anything that changes merely because the page was read.
- It is a pure function, with tests, next to the other help-request helpers.

**Apps:** the data library's own repeat timer (`refetchInterval` in @tanstack/react-query 5), on only while the
screen is focused and the app is in the foreground.

## Must not happen (anti-goals)

- A check loses text typed in the reply box, or a choice made in a form and not yet saved.
- A check shows the error page.
- A tab in the background keeps calling the server.
- A website request is marked read by a check while nobody is looking. Opening a request page marks
  StroyBazaar's replies read, and checks run only while the tab is in front, so that holds.

## Not part of this

- Instant delivery pushed from help-api (approach 3), sounds or browser notifications.
- Marks on the lists, or an automatic update of the Help page's "New replies" count.
- Anything in the Telegram bot.

## Approaches considered

1. **The page reloads its own content (chosen).** It reuses the pages as they are, so it is the least code.
   Each rebuild re-renders the page on the server, and the check-first rule makes that rare.
2. **Only the message list fetches.** The thread becomes a client part with its own address on each site. It is
   lighter on the server but about three times the code, and the thread is drawn twice.
3. **help-api pushes new messages.** Instant, but it needs a connection that stays open, sign-in checks on it and
   proxy setup: a project of its own, beyond the 30-second check chosen.

## Texts

- The new words, in en, ru and tj, go in each site's dictionary: "Refresh", "Updated {time}" and
  "Couldn't update at {time}".
- supplier-mobile's dictionaries get the supplier website's new keys too, because its test requires every
  supplier-website key.

## Left to the builder

- Where the shared client piece lives. packages/ui is the natural home: both websites already share the request
  forms there.
- How each page passes its stamp, and the exact fields in each stamp.
- How the app screens know they are focused and the app is in the foreground.
- How the orange edge knows which messages were on the page when it opened.
- Tests: the stamp function, and in supplier-mobile the dictionaries test. The workspace has no browser test
  runner, so check the pages by hand in the browser: a reply typed during a check survives, and a check while
  help-api is stopped leaves the page in place.
