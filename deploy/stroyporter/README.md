# StroyPorter: the delivery service

A Docker application of its own (compose project `stroyporter`, image `stroyporter:latest`) beside StroyBazaar's on the
same server. It starts, stops and updates without touching the `stroybazaar` containers.

| Host | Service |
|---|---|
| `delivery.<BASE_DOMAIN>` | the drivers' website |
| `delivery-api.<BASE_DOMAIN>` | delivery-api (`/health`, `/docs`), also used by the supplier and buyer phone apps |

It has a database of its own, `stroyporter`, in its own container (`stroyporter-postgres`, volume `stroyporter_pgdata`): drivers and
their photos, prices, loads and ratings. Its `migrate` service applies that database's changes at every start.

It also joins StroyBazaar's private network (`stroybazaar_internal`) for StroyBazaar's Postgres (accounts, suppliers and
orders), auth-api and message-api. A driver's "Picked up" and "Delivered" change the load here and the order there; if the
server goes down between the two, delivery-api finishes the step when it is back.

## First deploy

1. Deploy StroyBazaar first (`../stroybazaar/README.md`): it adds the orders' delivery row and its websites' links to delivery-api.
   In its `deploy/stroybazaar/.env` add a new key: `MESSAGE_API_KEY_DELIVERY=<key>`, made with
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, then `up -d`.
2. In `/opt/stroybazaar/deploy/stroyporter`, copy `.env.example` to `.env`, `chmod 600 .env`, and fill it in.
   `BASE_DOMAIN`, `POSTGRES_PASSWORD`, `JWT_SECRET` and the message key are the same as in `deploy/stroybazaar/.env`.
   `STROYPORTER_POSTGRES_PASSWORD` is new: make it with the same `node -e` line.
3. Build and start:

   ```sh
   ssh root@187.77.6.137 'cd /opt/stroybazaar && docker build -f deploy/stroyporter/Dockerfile -t stroyporter:latest . \
     && cd deploy/stroyporter && docker compose -f compose.prod.yaml up -d'
   ```

4. In admin-app, **Delivery** → **Vehicles and prices**: add the vehicle sizes and their prices in each city.
5. Drivers sign up at `delivery.<BASE_DOMAIN>`; approve them under **Delivery** → **Drivers**.
6. Turn **Delivery** on for suppliers in **Settings**, first for a few chosen ones. Until then suppliers see nothing new.

SMS to drivers ("you were chosen", "the load was cancelled") really go out only once message-api has an SMS provider.
Until then they are written to message-api's log, and drivers see the news on their website.

## Later updates

Upload the repository as in `../stroybazaar/README.md` (it keeps both `.env` files), then run step 3. When an update changes
StroyBazaar's database too, deploy StroyBazaar first.

## Backups

The two databases belong together: back them up at the same time.

```sh
ssh root@187.77.6.137 'cd /opt/stroybazaar/deploy/stroyporter && docker compose -f compose.prod.yaml exec -T stroyporter-postgres \
  pg_dump -U stroyporter stroyporter | gzip' > stroyporter.sql.gz
```

## Stopping it

`docker compose -f compose.prod.yaml stop` in `deploy/stroyporter`. StroyBazaar keeps working: suppliers' order pages say
that delivery can't be shown right now, and the buyer's page leaves the driver out. Loads being carried wait until it
is back, so turn the switch off in Settings first and let them finish. To take the whole of StroyBazaar down
(`docker compose down`), take this down first: Docker can't remove a network still in use.
