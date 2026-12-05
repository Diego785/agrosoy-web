# Deployment

How the app runs on the server SolutionTech uses (docs/decisions.md, D14). The server is borrowed
and hosts other projects, so everything here stays inside our own folder, our own port and,
later, our own nginx file.

Two environments, same image: **staging** for the weekly demos and, later, **production** for
real use. "staging" is only the environment's internal name (folder and containers); people never
see it in the address.

Staging is live at **`https://agrosoil.marketia.store`** (since 12 November 2026; before that at
`agrosoil.market-ia.shop`, whose domain expired). It went through two phases, kept here because
production and any move to another domain repeat them:

- **Phase A, done:** reached by IP and port, `http://38.242.145.246:3100`, with nginx prepared for
  the domain (step A6).
- **Phase B, done on 2–3 November 2026:** DNS, certificate and HTTPS; the public port is closed.
  Only the renewal is left (B5).

## Files

| File                               | What it is                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| `compose.yaml`                     | App + Postgres. Publishes no ports; joins the shared `server-network` for nginx |
| `compose.ip.yaml`                  | Phase A only: publishes the app on the public port. Turned on from `.env`       |
| `.env.example`                     | Every setting, with phase A and phase B values                                  |
| `backup.sh`                        | Daily database dump, 30 days kept, optional off-server copy                     |
| `nginx/agrosoy-staging.http.conf`  | Step A6: HTTP only, serves the certificate challenge                            |
| `nginx/agrosoy-staging.https.conf` | Step B3: HTTPS, HTTP redirects to it                                            |
| `server-log.md`                    | Every change made on the server: removed, added, pending, how to undo           |

## How it fits together

```
GitHub (push to main) ──CI──▶ check + build ──▶ image ghcr.io/diego785/agrosoy-web:<sha> and :main
                                                     │
Server  /home/apps/www/solution/agrosoy/staging      │
        ├─ compose.yaml + compose.ip.yaml            │
        ├─ .env          docker compose pull ◀───────┘
        ├─ backup.sh     agrosoy-staging (app) ──internal network──▶ agrosoy-staging-db (Postgres 16, volume)
        └─ backups/          ▲                ▲
                             │ phase A        │ phase B: server-network
                    http://IP:3100            │
        /home/apps/nginx-certbot-docker   shared nginx, ports 80/443
        └─ conf/agrosoy-staging.conf      https://agrosoil.marketia.store ──▶ http://agrosoy-staging:3000
```

- The container applies pending migrations, then starts the server (`Dockerfile`, last line).
- `GET /api/health` answers 200 when the database responds and 503 when it doesn't; Docker
  uses it to mark the container healthy.
- The database is only on the project's internal network: never reachable from outside.
- Each environment has its own folder, containers (`agrosoy-<environment>`), database volume,
  password and backups.

## Server rules

- Commands run in our SSH session, one step at a time, checking the output before the next.
- Ours: `/home/apps/www/solution/agrosoy/`, port 3100 and, in phase B,
  `conf/agrosoy-*.conf` in the nginx folder. Nothing else.
- nginx: `docker exec nginx nginx -t`, and only if it passes, `docker exec nginx nginx -s reload`.
  **Never restart it**: a broken config would take down every site on the server.
- No `prune`, no `docker compose down -v`, nothing in other projects' folders.

## Phase A · Staging by IP and port

Each step says how to check it and how to undo it.

### A1 · Registry access (once per server)

The image is private and lives under the repository's owner, `Diego785` (it moved there from the
SOLUTI0N-TECH organization on 20 November 2026). Create a GitHub **classic** token on that account
with only the `read:packages` scope and an expiry date (GitHub → Settings → Developer settings →
Personal access tokens). On the server:

```bash
docker login ghcr.io -u <github-user>      # password: paste the token
```

- **Check:** `Login Succeeded`.
- **Undo:** `docker logout ghcr.io`.
- When the token expires, `pull` fails with `denied`: create a new one and log in again.

### A2 · Folder and files

```bash
mkdir -p /home/apps/www/solution/agrosoy/staging/backups
```

From the repository on your computer:

```bash
scp deploy/compose.yaml deploy/compose.ip.yaml deploy/backup.sh root@38.242.145.246:/home/apps/www/solution/agrosoy/staging/
```

On the server, create `.env` from `.env.example`:

```bash
cd /home/apps/www/solution/agrosoy/staging
openssl rand -hex 24          # → POSTGRES_PASSWORD
openssl rand -base64 32       # → BETTER_AUTH_SECRET
nano .env                     # paste .env.example, fill in both values
chmod 600 .env && chmod +x backup.sh
docker compose config -q && echo ok
ss -tln | grep ':3100 ' || echo "3100 free"
```

- **Check:** `ok` and `3100 free`. If 3100 is taken, pick another free port and change it in both
  `PUBLIC_PORT` and `BETTER_AUTH_URL`.
- **Undo:** `rm -r /home/apps/www/solution/agrosoy`.

### A3 · Start

```bash
docker compose pull
docker compose up -d
docker compose ps                  # db "healthy", app "Up … (healthy)" after ~30 s; app shows 0.0.0.0:3100->3000
docker compose logs --tail 30 app
curl -s http://127.0.0.1:3100/api/health
```

- **Check:** the health answer from the server itself, then open `http://38.242.145.246:3100`
  in a browser. If the server answers locally but not from outside, the provider's firewall blocks
  the port.
- **Undo:** `docker compose down` (keeps the database volume).

### A4 · First administrator

```bash
docker compose exec app node create-first-admin.mjs --name "…" --username …
```

It prints a temporary password, to be changed at the first sign-in.

### A5 · Backups

```bash
./backup.sh && ls -lh backups/
crontab -e
# 15 3 * * * cd /home/apps/www/solution/agrosoy/staging && ./backup.sh >> backups/backup.log 2>&1
```

For the off-server copy, configure `rclone config` and set `RCLONE_REMOTE`.

### A6 · Prepare nginx for the domain

Sites with their own name aren't affected. If no file on the server declares `default_server`,
though, the first file alphabetically also answers unknown names and the bare IP, and this one
sorts early (see [server-log.md](server-log.md), 2026-11-02/03).

Copy `nginx/agrosoy-staging.http.conf` to the server as
`/home/apps/nginx-certbot-docker/conf/agrosoy-staging.conf` (from your computer:
`scp deploy/nginx/agrosoy-staging.http.conf root@38.242.145.246:/home/apps/nginx-certbot-docker/conf/agrosoy-staging.conf`),
then on the server:

```bash
docker exec nginx curl -s http://agrosoy-staging:3000/api/health     # nginx reaches the app
docker exec nginx nginx -t                                           # must pass…
docker exec nginx nginx -s reload                                    # …before this
curl -sI -H "Host: agrosoil.marketia.store" http://127.0.0.1/
```

- **Check:** the last `curl` answers from our app (a redirect to `/login` or a 200), not another
  site.
- **Undo:** `rm /home/apps/nginx-certbot-docker/conf/agrosoy-staging.conf`, `nginx -t`, reload.

### While in phase A

- The public port stays open the whole phase; no need to open and close it per demo.
- It's plain HTTP: passwords travel unencrypted. Demo data and temporary passwords only; nothing
  real until phase B.
- Sign-in only works from the address in `BETTER_AUTH_URL`; opening the app by another address
  (e.g. without the port) fails at sign-in.
- Deploy the latest image before each demo (`docker compose pull && docker compose up -d`): it
  carries the framework's security fixes.

## Phase B · Domain and HTTPS

Starts when the DNS record exists. Domain: `agrosoil.marketia.store`, given by the developer on
12 November 2026 (the first one, `agrosoil.market-ia.shop`, went down when `market-ia.shop` expired on
9 November). If production later takes this name, staging moves to another one (e.g.
`demo-agrosoil.marketia.store`) by replacing the name in both `nginx/` files and repeating A6 and
phase B.

The domain is renewed yearly by whoever holds its registrar account, not on this server: an expired
domain takes the site down even though the server is fine.

### B1 · DNS

`agrosoil.marketia.store` is an A record pointing to `38.242.145.246`. The HTTP file loaded in A6
named the domain planned before, so load it again with the new name: from your computer
`scp deploy/nginx/agrosoy-staging.http.conf root@38.242.145.246:/home/apps/nginx-certbot-docker/conf/agrosoy-staging.conf`,
then on the server `docker exec nginx nginx -t && docker exec nginx nginx -s reload`.

- **Check:** `nslookup agrosoil.marketia.store 1.1.1.1` returns `38.242.145.246`, and
  `curl -sI http://agrosoil.marketia.store/` answers from our app (a redirect to `/login` or a
  200), not another site on the server.
- **Undo:** copy the previous file back, `nginx -t`, reload.

### B2 · Certificate

From `/home/apps/nginx-certbot-docker`, rehearsal first:

```bash
docker compose run --rm certbot certonly --webroot --webroot-path /var/www/certbot/ -d agrosoil.marketia.store --dry-run
docker compose run --rm certbot certonly --webroot --webroot-path /var/www/certbot/ -d agrosoil.marketia.store
```

- **Check:** `Successfully received certificate`.
- **Undo:** `docker compose run --rm certbot delete --cert-name agrosoil.marketia.store` (after removing the
  HTTPS file that uses it).

### B3 · nginx, HTTPS

```bash
cp conf/agrosoy-staging.conf ~/agrosoy-staging.http.conf.bak     # outside conf/
# replace conf/agrosoy-staging.conf with nginx/agrosoy-staging.https.conf
docker exec nginx nginx -t && docker exec nginx nginx -s reload
```

- **Check:** `https://agrosoil.marketia.store` opens with the padlock; `http://` redirects to it.
- **Undo:** copy the backup back, test, reload.

### B4 · Switch the app to the domain and close the port

In `.env`: remove the `COMPOSE_FILE` and `PUBLIC_PORT` lines, and set
`BETTER_AUTH_URL=https://agrosoil.marketia.store`. Then:

```bash
docker compose up -d                    # recreates the app without the public port
docker compose ps                       # no 0.0.0.0:3100 anymore
```

- **Check:** sign-in works at `https://agrosoil.marketia.store`; `http://38.242.145.246:3100` no longer answers.
- **Undo:** put the lines back, `docker compose up -d`.

### B5 · Renewal

Let's Encrypt certificates last 90 days. This one **expires on 10 February 2027** and can be renewed
from about 11 January. The inventory of 29 October found no scheduled renewal on the server.

To renew only ours, from `/home/apps/nginx-certbot-docker`:

```bash
docker compose run --rm certbot renew --cert-name agrosoil.marketia.store --dry-run
docker compose run --rm certbot renew --cert-name agrosoil.marketia.store
docker exec nginx nginx -t && docker exec nginx nginx -s reload
```

- **Check:** the expiry date moves forward:
  `echo | openssl s_client -connect agrosoil.marketia.store:443 -servername agrosoil.marketia.store 2>/dev/null | openssl x509 -noout -enddate`.
- Without `--cert-name`, `renew` also renews every other site's certificate that is due, so a
  server-wide schedule is for the server's admin to agree on.

## Production (later)

Same steps in `/home/apps/www/solution/agrosoy/production` with `ENVIRONMENT=production`, its own
secrets, its own domain and nginx files named `agrosoy-production.*`, pointing to
`agrosoy-production:3000`. It goes straight to phase B: real data never travels over plain HTTP.

## Email (optional)

Once a day, from 7:00 Bolivia time, the app emails each person what waits for them (D66). It needs
an SMTP account in the environment's `.env` (variables in `.env.example`), then `docker compose up -d`
to recreate the app with them. On start the log says `Correos diarios activos`. In the app,
Administración → Correos shows the account, sends you a test and lists what went out.

Set it only where emails should go: a staging with a copy of the real users would write to them too.

## Everyday operations

All commands run in the environment's folder: `cd /home/apps/www/solution/agrosoy/staging`.

| Task                         | Command                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Deploy the latest `main`     | `./backup.sh && docker compose pull && docker compose up -d`                                                       |
| Pin or roll back to a commit | set `IMAGE_TAG=<sha>` in `.env`, then `docker compose up -d`                                                       |
| Is it up?                    | `docker compose ps` and `docker exec nginx curl -s http://agrosoy-staging:3000/api/health`                         |
| Logs                         | `docker compose logs -f app`                                                                                       |
| Backup now                   | `./backup.sh`                                                                                                      |
| Restore a backup             | `docker compose exec -T db pg_restore -U agrosoy -d agrosoy --clean --if-exists < backups/agrosoy-YYYY-MM-DD.dump` |

A rollback only changes the code: migrations are never undone automatically. If a release
included a migration, restore the backup taken before it.

## Local smoke test of the image

```bash
corepack pnpm db:up
docker build -t agrosoy-web:local .
docker run --rm --network agrosoy_default -p 3008:3000 \
  -e DATABASE_URL=postgres://agrosoy:agrosoy@db:5432/agrosoy agrosoy-web:local
curl -s http://localhost:3008/api/health
```
