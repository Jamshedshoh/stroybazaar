# StroyBazaar Driver (mobile)

Expo 58 app for suppliers' own drivers: the orders they were given, the steps, about when they arrive, and, if they agree, where they are
for the buyer of the order they deliver next. The design is in `docs/superpowers/specs/2027-01-02-driver-app-design.md`, and what the
shops need in `docs/store/driver-app.md`.

## Run

Sharing needs Android's location service, which Expo Go doesn't have, so the app is built once and then loads its code from Metro:

```bash
cp .env.example .env
pnpm --filter @stroybazaar/driver-mobile android   # JDK 17 or 21, Android SDK with platform 36
pnpm --filter @stroybazaar/driver-mobile dev       # Metro on 8083, afterwards
```

It needs `auth-api` (4004) and `delivery-api` (4009), for tracking `tracker-api` (4011), and for deleting an account `help-api` (4006).

On Windows the native build fails with "manifest 'build.ninja' still dirty after 100 tries" when paths get longer than 260 characters.
Build in a folder with a short path, installed with `pnpm install --config.node-linker=hoisted --filter "@stroybazaar/driver-mobile..."`.
If it still fails, add `externalNativeBuild { cmake { arguments "-DCMAKE_OBJECT_PATH_MAX=230" } }` to `defaultConfig` in the generated `android/app/build.gradle`.

## Where things are

- `src/sharing/rules.ts`: when to share and how often to send. `sender.ts`: sends and decides whether to go on. `share.ts`: Android's and iOS's side of it.
- `src/store/session.ts`: the login, in the phone's secure storage, readable while the phone is locked.
- `src/i18n/dictionaries.ts`: the drivers' website's texts (`driverTexts` in `packages/shared`) and the app's own.

## Checks

```bash
pnpm --filter @stroybazaar/driver-mobile test
pnpm --filter @stroybazaar/driver-mobile typecheck
```
