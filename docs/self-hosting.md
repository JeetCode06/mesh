# Self-hosting Mesh

One Mesh deployment serves one college. Everything runs in Docker Compose on a
single machine: PostgreSQL, Redis, S3-compatible file storage (SeaweedFS), the
API, the web app and Caddy in front.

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
| `DB_PASSWORD`, `STORAGE_SECRET_KEY`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `QR_SECRET`, `ENCRYPTION_KEY` | each from `openssl rand -hex 32` |
| `MAIL_*` | your SMTP account |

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

Back up the `postgres_data` and `storage_data` volumes. For the database:

```bash
docker compose -f deploy/docker-compose.yml exec postgres \
  pg_dump -U mesh mesh > mesh-$(date +%F).sql
```

## Licence obligations

Mesh is AGPL-3.0. If you change it and run it for others, you must offer them
your modified source; set `SOURCE_CODE_URL` and the app links to it from every
page.

## Running locally without Compose

For development, run only the services in Docker and the apps on your machine;
see the root README.
