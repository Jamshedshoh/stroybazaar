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
