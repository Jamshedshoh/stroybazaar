# StroyBor: the delivery service

A Docker application of its own (compose project `stroybor`, image `stroybor:latest`) beside StroyBazaar's on the
same server. It starts, stops and updates without touching the `stroybazaar` containers.

| Host | Service |
|---|---|
| `delivery.<BASE_DOMAIN>` | the drivers' website |
| `delivery-api.<BASE_DOMAIN>` | delivery-api (`/health`, `/docs`), also used by the supplier and buyer phone apps |

It joins StroyBazaar's private network (`stroybazaar_internal`) for Postgres, auth-api and message-api. The database is
shared: a driver's "Picked up" and "Delivered" change the load and the order in one step. **StroyBazaar's `migrate`
service applies every database change**, so there are no migrations here.

## First deploy

1. Deploy StroyBazaar first (`../README.md`): it adds the delivery tables and its websites' links to delivery-api.
   In its `deploy/.env` add a new key: `MESSAGE_API_KEY_DELIVERY=<key>`, made with
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`, then `up -d`.
2. In `/opt/stroybazaar/deploy/stroybor`, copy `.env.example` to `.env`, `chmod 600 .env`, and fill it in.
   `BASE_DOMAIN`, `POSTGRES_PASSWORD`, `JWT_SECRET` and the key are the same as in `deploy/.env`.
3. Build and start:

   ```sh
   ssh root@187.77.6.137 'cd /opt/stroybazaar && docker build -f deploy/stroybor/Dockerfile -t stroybor:latest . \
     && cd deploy/stroybor && docker compose -f compose.prod.yaml up -d'
   ```

4. In admin-app, **Delivery** → **Vehicles and prices**: add the vehicle sizes and their prices in each city.
5. Drivers sign up at `delivery.<BASE_DOMAIN>`; approve them under **Delivery** → **Drivers**.
6. Turn **Delivery** on for suppliers in **Settings**, first for a few chosen ones. Until then suppliers see nothing new.

SMS to drivers ("you were chosen", "the load was cancelled") really go out only once message-api has an SMS provider.
Until then they are written to message-api's log, and drivers see the news on their website.

## Later updates

Upload the repository as in `../README.md` (it keeps both `.env` files), then run step 3. When the update changes the
database, deploy StroyBazaar first.

## Stopping it

`docker compose -f compose.prod.yaml stop` in `deploy/stroybor`. StroyBazaar keeps working: suppliers' order pages say
that delivery can't be shown right now, and the buyer's page leaves the driver out. Loads being carried wait until it
is back, so turn the switch off in Settings first and let them finish. To take the whole of StroyBazaar down
(`docker compose down`), take this down first: Docker can't remove a network still in use.
