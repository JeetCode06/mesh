# Self-hosting Mesh

A Mesh deployment can serve one college or many. The college in your config
file is set up on every start; students from other colleges can join too, and
the first one from each adds their college (operators then verify it). To keep
a deployment to one college, use Google sign-in restricted to that college's
domain. Everything runs in Docker Compose on a single machine: PostgreSQL,
Redis, S3-compatible file storage (SeaweedFS), the API, the web app and Caddy
in front.

## Requirements

- A Linux server with Docker and the Compose plugin (2 GB RAM is enough to
  start).
- Two DNS names pointing at it: one for the app (`mesh.example.edu`) and one
  for uploaded files (`files.mesh.example.edu`).
- An SMTP account for sending email. Sign-up codes and reminders go by email.

## 1. Describe your college

Copy the template and fill it in:

```bash
cp config/college.example.yaml config/college.yourcollege.yaml
```

The file holds your email domains, departments, programmes and activity-point
rules. The API validates it on start and refuses to boot with a message naming
every problem, so mistakes surface immediately.

## 2. Configure the deployment

```bash
cp deploy/.env.example deploy/.env
```

Set at least:

| Variable | Value |
|---|---|
| `MESH_SITE_ADDRESS` | `mesh.example.edu` (a bare domain gets HTTPS automatically) |
| `STORAGE_SITE_ADDRESS` | `files.mesh.example.edu` |
| `PUBLIC_URL` | `https://mesh.example.edu` |
| `STORAGE_PUBLIC_URL` | `https://files.mesh.example.edu` |
| `COLLEGE_CONFIG_FILE` | `college.yourcollege.yaml` |
| `TZ` | the `timezone` from your college file |
| `SOURCE_CODE_URL` | where your users can get the source you run |
| `MESH_OPERATORS` | your email: you verify colleges and clubs and act on reports |
| `MESH_OPERATOR_NAME`, `MESH_CONTACT_EMAIL` | who runs this Mesh and where privacy requests and complaints go; the privacy policy and terms show them |
| `DB_PASSWORD`, `STORAGE_SECRET_KEY`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `QR_SECRET`, `ENCRYPTION_KEY` | each from `openssl rand -hex 32` |
| `MAIL_*` | your SMTP account |

Optional: browser notifications. Run `npx web-push generate-vapid-keys` once
and set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_EMAIL` (a contact
address push services can reach). People then turn notifications on from
their inbox. Keep the same keys afterwards; new keys make every browser
subscribe again.

Optional: online payments through Razorpay. Most clubs take money straight
to their own UPI ID (set in club settings) and need nothing here. For clubs
without one, a Razorpay account lets them take cards, UPI and netbanking: set
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`, and in
the Razorpay dashboard add a webhook to
`https://<your domain>/api/v1/payments/razorpay/webhook` for
`payment.captured`. Razorpay needs a registered business to go live.

## 3. Start

```bash
docker compose -f deploy/docker-compose.yml up -d --build
```

On first start the API applies database migrations, creates the storage
bucket, and writes your college and its activity-point rules to the database.
Check it is healthy:

```bash
curl https://mesh.example.edu/api/v1/health
```

## Updating

```bash
git pull
docker compose -f deploy/docker-compose.yml up -d --build
```

Migrations run automatically. Edits to the college file take effect on the
next restart of the `backend` service.

## Backups

Two things hold data: the database and the file storage (uploaded images,
signed paperwork, certificates). Back up both, keep copies off the server, and
try a restore once before you rely on them.

Database, as a compressed dump (safe to run while Mesh is up):

```bash
docker compose -f deploy/docker-compose.yml exec -T postgres \
  pg_dump -U mesh -Fc mesh > mesh-$(date +%F).dump
```

File storage, by archiving its volume (`docker volume ls` lists the names):

```bash
docker run --rm -v mesh_storage_data:/data -v "$PWD":/backup alpine \
  tar czf /backup/storage-$(date +%F).tar.gz -C /data .
```

A nightly cron job running both, then copying the files elsewhere (another
machine, or any S3 bucket with `rclone`), is enough for a college instance.

To restore the database into a fresh deployment, start only Postgres, then:

```bash
docker compose -f deploy/docker-compose.yml exec -T postgres \
  pg_restore -U mesh -d mesh --clean --if-exists < mesh-2026-01-31.dump
```

Restore storage by extracting the archive into the empty volume the same way
it was created, then start the rest of the stack.

## What isn't in the repository

The hosted Mesh runs this same code. A few things are deliberately kept out,
as with any open-source service: production settings and secrets, anti-spam
and abuse rules (publishing them would help spammers), and of course people's
data. Nothing else is held back.

## Licence obligations

Mesh is AGPL-3.0. If you change it and run it for others, you must offer them
your modified source; set `SOURCE_CODE_URL` and the app links to it from every
page.

## Running locally without Compose

For development, run only the services in Docker and the apps on your machine;
see the root README.
