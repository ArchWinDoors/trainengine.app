# Train Engine (`trainengine.app`) — Server Setup Guide

Step-by-step provisioning for a fresh Linux server (Ubuntu 24.04 LTS / Debian 12) running **PostgreSQL 15+**, **Node.js 22 LTS**, **Nginx**, and **AWS S3 + CloudFront** for the Exercise Animation Library.

---

## 1. Install Base Packages

```bash
sudo apt update && sudo apt install -y curl git nginx postgresql postgresql-contrib certbot python3-certbot-dns-cloudflare

# Install Node.js 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

Create the dedicated non-root system user and directories:

```bash
sudo useradd --system --shell /usr/sbin/nologin --create-home --home-dir /var/www/trainengine.app trainengine
sudo mkdir -p /var/www/trainengine.app /var/www/certbot /etc/nginx/conf.d/trainengine-custom-domains /var/data/trainengine/uploads/public /var/data/trainengine/uploads/private /var/backups/trainengine
sudo chown -R trainengine:trainengine /var/www/trainengine.app /var/data/trainengine
```

---

## 2. Initialize Local PostgreSQL (Multi-Tenant + RLS)

Generate two strong passwords (one for `trainengine_migrator`, one for `trainengine_app`) and run the role initialization script:

```bash
sudo -u postgres psql \
  -v ON_ERROR_STOP=1 \
  -v migrator_pw=REPLACE_WITH_STRONG_MIGRATOR_PW \
  -v app_pw=REPLACE_WITH_STRONG_APP_PW \
  -f /var/www/trainengine.app/infra/postgres/init-roles.sql
```

Verify `trainengine_app` is strictly non-superuser and cannot bypass Row-Level Security:

```bash
sudo -u postgres psql -c "\du trainengine_*"
# trainengine_app should NOT list Superuser or Bypass RLS.
```

---

## 3. Configure `.env`, Build, Migrate & Seed

```bash
cd /var/www/trainengine.app
cp .env.example .env
# Edit .env with your Postgres passwords, generated 64-char secrets (openssl rand -hex 32),
# Google/Apple OAuth keys, and AWS S3/CloudFront values.
chmod 600 .env
chown trainengine:trainengine .env

# Install dependencies & compile TypeScript
npm ci
npm run build

# Apply schema + Row-Level Security migrations (uses DATABASE_MIGRATOR_URL)
npm run db:migrate

# Optional: seed initial platform admin, demo trainer (Apex Coaching), and starter exercises
npm run db:seed
```

---

## 4. Enable the Systemd API Service

```bash
sudo cp /var/www/trainengine.app/infra/systemd/trainengine-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now trainengine-api
sudo systemctl status trainengine-api

# Confirm health check on localhost:4000
curl -s http://127.0.0.1:4000/api/health
```

---

## 5. Configure DNS & Nginx

### DNS Records for `trainengine.app`
| Type | Name | Value | Purpose |
| :--- | :--- | :--- | :--- |
| `A` | `@` | `<SERVER_IP>` | Platform root (`trainengine.app`) |
| `A` | `*` | `<SERVER_IP>` | All trainer subdomains (`*.trainengine.app`) |
| `A` | `auth` | `<SERVER_IP>` | Central OAuth broker (`auth.trainengine.app`) |
| `A` | `proxy` | `<SERVER_IP>` | CNAME target for trainer custom domains |
| `CNAME` | `cdn` | `<CLOUDFRONT_DOMAIN>` | CloudFront Exercise Library (`cdn.trainengine.app`) |

### Issue Wildcard SSL Certificate via Certbot (`trainengine.app` + `*.trainengine.app`)
This single certificate covers `trainengine.app`, `www.trainengine.app`, `auth.trainengine.app`, and **all** trainer subdomains (`*.trainengine.app`):

```bash
# Using Cloudflare DNS plugin (or swap for your DNS provider's certbot plugin / --manual --preferred-challenges dns)
sudo certbot certonly \
  --dns-cloudflare \
  --dns-cloudflare-credentials /root/.secrets/cloudflare.ini \
  --email ops@trainengine.app \
  --agree-tos \
  -d trainengine.app \
  -d '*.trainengine.app'
```

### Enable Automatic Nginx Reload on Certbot Renewal
```bash
sudo tee /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh > /dev/null <<'EOF'
#!/usr/bin/env bash
nginx -t && systemctl reload nginx
EOF
sudo chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh
sudo certbot renew --dry-run
```

### Install Nginx Config
```bash
sudo cp /var/www/trainengine.app/infra/nginx/snippets/trainengine-common.conf /etc/nginx/snippets/
sudo cp /var/www/trainengine.app/infra/nginx/trainengine.conf /etc/nginx/sites-available/
sudo ln -sf /etc/nginx/sites-available/trainengine.conf /etc/nginx/sites-enabled/trainengine.conf
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
```

### Provisioning Certbot SSL for a Trainer's Custom Domain (`app.coachsarah.com`)
Once the trainer adds their custom domain in **Brand & Domain** and points their DNS `CNAME` to `proxy.trainengine.app` (or `A` record to your server IP), run one zero-downtime command:

```bash
sudo chmod +x /var/www/trainengine.app/infra/scripts/provision-custom-domain-ssl.sh
sudo /var/www/trainengine.app/infra/scripts/provision-custom-domain-ssl.sh app.coachsarah.com ops@trainengine.app
```

This issues a Let's Encrypt certificate via `/var/www/certbot`, writes a minimal TLS server block in `/etc/nginx/conf.d/trainengine-custom-domains/app.coachsarah.com.conf` (sharing the same single React build & Fastify backend), validates `nginx -t`, reloads Nginx, and auto-renews via `certbot.timer`.

---

## 6. Configure AWS S3 + CloudFront CDN (Exercise Library Animations)

1. Create a private S3 bucket (`trainengine-media-prod`) with **Block All Public Access = ON**.
2. Create a CloudFront Distribution with **Origin Access Control (OAC)** pointing to the bucket and alternate domain `cdn.trainengine.app` (ACM cert in `us-east-1`).
3. Create an IAM user for the API with `s3:PutObject` scoped strictly to `arn:aws:s3:::trainengine-media-prod/exercises/*` and place its keys in `.env`.
4. Transcode exercise animations (like `Crunches.mp4`) before upload for instant mobile playback:
   ```bash
   ffmpeg -i Crunches.mp4 -vf "scale=-2:720" -c:v libx264 -profile:v main -pix_fmt yuv420p -crf 24 -movflags +faststart -an demo.mp4
   ```

---

## 7. Daily Backups

```bash
chmod +x /var/www/trainengine.app/infra/scripts/backup-postgres.sh
sudo crontab -e
# Add:
# 0 3 * * * /var/www/trainengine.app/infra/scripts/backup-postgres.sh >> /var/log/trainengine-backup.log 2>&1
```

---

## 8. Deploying Future Updates (One Command)

After pushing updates to `main`, run on the server:

```bash
sudo /var/www/trainengine.app/infra/scripts/deploy.sh
```

Useful flags:
- `--no-pull`: Deploy already-pulled local changes without running `git pull`.
- `--with-maintenance`: Temporarily turns on the Nginx `MAINTENANCE_ON` 503 page during build/migrations and automatically turns it off once `/api/health` responds healthy.
