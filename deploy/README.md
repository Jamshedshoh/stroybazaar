# Production deploy (Hostinger VPS)

The stack runs on the KVM 2 VPS `srv1349257` (187.77.6.137) in `/opt/stroybazaar`, beside the n8n project.
n8n's Traefik (`/docker/n8n`) terminates HTTPS with Let's Encrypt and routes by host name to these containers
over the `n8n_default` network. Postgres and MongoDB are reachable only on the stack's internal network.

| Host | Service |
|---|---|
| `app.<BASE_DOMAIN>` | buyer website |
| `admin.<BASE_DOMAIN>` | admin website |
| `supplier.<BASE_DOMAIN>` | supplier website |
| `api.` / `admin-api.` / `supplier-api.` / `media-api.` / `auth-api.<BASE_DOMAIN>` | APIs (`/health`, `/docs`) |

`BASE_DOMAIN` is `187-77-6-137.sslip.io` until a real domain is pointed at the server.

## Secrets

`/opt/stroybazaar/deploy/.env` (mode 600, only on the server) holds `BASE_DOMAIN`, `POSTGRES_PASSWORD`,
`JWT_SECRET` and `DEMO_ENDPOINTS`. It is never copied into the image or the repository.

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

## SMS and email

auth-api still uses the console senders, so codes are only written to its log:

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy && docker compose -f compose.prod.yaml logs auth-api | grep -E "\[(sms|email)\]"'
```

Plug in a real SMS and email provider before real users sign up. Until then, admins can turn the SMS
code steps off in admin-app (**Sign-in settings**), and set `SMS_PROVIDER` for admin-api once codes are
really sent so the page stops warning that SMS only goes to the log.
