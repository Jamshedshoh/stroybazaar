# Production deploy (Hostinger VPS)

The stack runs on the KVM 2 VPS `srv1349257` (187.77.6.137) in `/opt/stroybazaar`, beside the n8n project.
n8n's Traefik (`/docker/n8n`) terminates HTTPS with Let's Encrypt and routes by host name to these containers
over the `n8n_default` network. Postgres and MongoDB are reachable only on the stack's internal network.

| Host | Service |
|---|---|
| `app.<BASE_DOMAIN>` | buyer website |
| `admin.<BASE_DOMAIN>` | admin website |
| `supplier.<BASE_DOMAIN>` | supplier website |
| `api.` / `admin-api.` / `supplier-api.` / `media-api.` / `auth-api.` / `message-api.<BASE_DOMAIN>` | APIs (`/health`, `/docs`) |

`BASE_DOMAIN` is `187-77-6-137.sslip.io` until a real domain is pointed at the server.

## Secrets

`/opt/stroybazaar/deploy/.env` (mode 600, only on the server) holds `BASE_DOMAIN`, `POSTGRES_PASSWORD`,
`JWT_SECRET`, `DEMO_ENDPOINTS`, and the message settings below (`MESSAGE_API_KEY_AUTH` and each provider's).
It is never copied into the image or the repository.

## Redeploy

From the repository root on your machine:

```sh
git ls-files -co --exclude-standard -z | tar --null -T - -czf - | ssh root@187.77.6.137 \
  'cd /opt/stroybazaar && find . -mindepth 1 -maxdepth 1 ! -name deploy -exec rm -rf {} + && tar xzf -'
ssh root@187.77.6.137 'cd /opt/stroybazaar && docker build -t stroybazaar:latest . \
  && cd deploy && docker compose -f compose.prod.yaml up -d'
```

The upload keeps `deploy/.env`, because the `find` skips the `deploy` folder. The `migrate` service applies
Prisma migrations and then imports the product catalog, before the apps start. The import is add-only: it
adds the nodes, labels, values and units of the batches approved in `packages/db/catalog/manifest.yaml` that
the database lacks, never changes what admins edited, and gives products from before the catalog a type and
a selling unit. Its result is in the service's log:

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy && docker compose -f compose.prod.yaml logs migrate | tail -5'
```

To approve a new content batch, add its number to `manifest.yaml` and redeploy.

After the first deploy with the catalog, an admin picks the home screen's cards in admin-app (**Catalog**,
tick **On the home page** on a node): the catalog files can't mark them, and until then the home screen shows the
departments.

## Seed (once)

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy && docker compose -f compose.prod.yaml run --rm \
  -e ADMIN_PHONE=+992900000000 -e SUPPLIER_PHONE=+992900000001 migrate npx prisma db seed'
```

## Messages: SMS, email and push

auth-api sends every code through message-api, which sends it by SMS (OsonSMS), email (SMTP) or push (Expo)
and keeps a log of each message with its cost and delivery: admin-app's **Messages** page. A channel stays
`console` until its provider is set: its messages are then only written to message-api's log, and the
Messages page marks it **log only**. After changing `deploy/.env`, run `docker compose -f compose.prod.yaml up -d`
in `/opt/stroybazaar/deploy`: it recreates the services whose settings changed.

**Key for auth-api.** Generate one and add it to `deploy/.env` as `MESSAGE_API_KEY_AUTH=<key>`:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Compose gives it to both services. Without it no code can be sent: sign-up and every other code request answer
"We couldn't send the code", and auth-api warns `MESSAGE_API_KEY is not set` at start.

**SMS (OsonSMS).** In `deploy/.env`: `SMS_PROVIDER=osonsms`, `OSONSMS_LOGIN`, `OSONSMS_TOKEN` (the API token
from the OsonSMS account) and `OSONSMS_SENDER` (the sender name OsonSMS registered for us). Add the server's
IP, 187.77.6.137, to the allow list in the OsonSMS account: without it every SMS fails with error 114 in the
Messages log. The page also shows the OsonSMS balance. Only Tajik numbers (+992) can sign up for now.

**Backup SMS (Twilio or Telnyx).** When OsonSMS can't send (it is down, the balance is used up, the IP left
its allow list), an admin switches SMS to a backup on the Messages page. Nothing switches by itself. Put the
backup's settings in `deploy/.env` ahead of time; they do nothing until an admin switches to it.

- **Twilio:** `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM` (a Twilio number of the account, or
  a sender name of at most 11 letters and digits). In the Twilio account: a paid account (trial accounts can't
  send from a sender name), Tajikistan turned on in Messaging Geo Permissions (else error 21408 in the
  Messages log), and a sender name Twilio accepts for Tajikistan (else 21212 or 21606).
- **Telnyx:** `TELNYX_API_KEY`, `TELNYX_FROM` (a number of the account, or a sender name) and, for a sender
  name, `TELNYX_MESSAGING_PROFILE_ID`. In the Telnyx account: Level 2 verification (needed for a sender name),
  the sender name on the messaging profile, and Tajikistan in the profile's allowed destinations (else error
  40309).

After adding or changing a provider's settings, run `docker compose -f compose.prod.yaml up -d` once. Then
the SMS provider card on the Messages page shows it as ready, with its balance in the account's currency
(usually US dollars for a backup), or names the settings it still lacks (never their values). A half set-up
backup doesn't stop message-api.

To switch, pick the provider on the card and press Switch: the next SMS goes through it, with no restart.
Switch back the same way. The card says who switched last, and when. Codes go to the same Tajik numbers; new
accounts still take only those. Set the backup's price per SMS part on the Messages page before switching,
so the log's costs stay right (it is 0 until set).

`SMS_PROVIDER` is the starting choice, before anyone switches, and the fallback when the chosen provider's
settings are later removed from `deploy/.env`. It must name a provider whose settings are complete: a missing
setting there stops message-api at start, naming the setting. Check after changing it:
`docker compose -f compose.prod.yaml ps message-api` and `docker compose -f compose.prod.yaml logs --tail 20 message-api`.
While message-api is down, no code, email or push goes out.

Try each backup once before it is needed: switch to it on the card, send a test SMS to your own phone from the
Messages page, check that it arrived and that the log shows it sent, then switch back.

**Email (SMTP).** In `deploy/.env`: `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT` (465 with
`SMTP_SECURE=true`, or 587), `SMTP_USER`, `SMTP_PASSWORD` and `EMAIL_FROM` (for example
`StroyBazaar <no-reply@example.tj>`).

**Push (Expo).** The mobile apps record the phone with message-api after every sign-in, once they have an EAS
project:

1. With an Expo account, run `npx eas init` in `apps/mobile-app` and in `apps/supplier-mobile`. Each app gets its
   own project id.
2. Build each app with `EXPO_PUBLIC_EAS_PROJECT_ID=<its project id>` and
   `EXPO_PUBLIC_MESSAGE_API_URL=https://message-api.<BASE_DOMAIN>/v1` (in its `eas.json` build profile, or
   `apps/<app>/.env`). Without a project id the app records no device. Android pushes also need the app's
   Firebase (FCM) key, and iOS an APNs key: add them with `npx eas credentials`.
3. To really send pushes, set `PUSH_PROVIDER=expo` in `deploy/.env`, plus `EXPO_ACCESS_TOKEN` if the Expo
   project has enhanced push security turned on.

**Reading codes while a channel is console:**

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy && docker compose -f compose.prod.yaml logs message-api | grep -E "\[(sms|email)\]"'
```

Until SMS is really sent, admins can also turn the SMS code steps off in admin-app (**Sign-in settings**); the
page warns while SMS only goes to the log.
