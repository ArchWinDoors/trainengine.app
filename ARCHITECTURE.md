# Train Engine (`trainengine.app`) — System Architecture

> Companion technical blueprint to [DESIGN.md](./DESIGN.md). Designed for a single-server or VPS deployment running **Nginx**, **Node.js (TypeScript)**, and a **local PostgreSQL 16+** installation serving unlimited white-label trainer subdomains and custom domains from one React codebase.

---

## 1. High-Level Topology

Instead of duplicating React folders, Nginx virtualhosts, or Postgres tables per trainer, **Train Engine** uses **application-level + database-level multi-tenancy**:

- **One React SPA build** serves `trainengine.app`, every trainer subdomain (`*.trainengine.app`), and every trainer custom domain (`app.coachname.com`).
- **One PostgreSQL database** with shared tables, a `trainer_id` foreign key on every tenant-scoped table, and **PostgreSQL Row-Level Security (RLS)** enforcing strict isolation at the database engine level.
- **One central OAuth broker** (`auth.trainengine.app`) handles Google & Apple sign-in for all trainer domains without hitting OAuth redirect URI limits.

```mermaid
flowchart TB
    subgraph Clients["Browsers & Mobile PWAs"]
        U1["Platform Admin<br/>trainengine.app"]
        U2["Trainer / Client (Subdomain)<br/>sarah.trainengine.app"]
        U3["Trainer / Client (Custom Domain)<br/>app.sarahfitness.com"]
    end

    subgraph Edge["TLS & Edge Layer"]
        CF["Cloudflare for SaaS / Caddy<br/>(Auto TLS for Custom Domains)"]
        NGX["Nginx Reverse Proxy<br/>• Wildcard TLS (*.trainengine.app)<br/>• Static React Assets & Media<br/>• X-Accel-Redirect Private Files"]
    end

    subgraph App["Application Server (Localhost)"]
        API["Train Engine API<br/>(Node.js + Fastify + TypeScript)<br/>• Host-based Tenant Resolver<br/>• Zero-Flash HTML Brand Injector<br/>• OAuth Broker (auth.trainengine.app)<br/>• REST API (/api/*)"]
    end

    subgraph Data["Local Persistence & Cloud Media CDN"]
        PG[("Local PostgreSQL 16+<br/>Shared Schema + RLS<br/>(app.trainer_id)")]
        FS["Local File Storage<br/>/var/data/trainengine/uploads/<br/>• /public/{trainer_id}/ (logos, banners)<br/>• /private/{trainer_id}/ (progress photos, vault)"]
        CDN["AWS CloudFront CDN + Private S3<br/>cdn.trainengine.app<br/>• Global Exercise Library (MP4/WebM loops, thumbs)<br/>• Optional Trainer Custom Exercise Clips"]
    end

    U1 --> NGX
    U2 --> NGX
    U3 --> CF --> NGX
    U2 -.->|"Exercise videos & thumbs"| CDN
    U3 -.->|"Exercise videos & thumbs"| CDN
    NGX -->|"/assets/* & /media/public/*"| FS
    NGX -->|"HTML Entry & /api/* (Host header preserved)"| API
    API -->|"SET LOCAL app.trainer_id"| PG
    API -->|"Signed X-Accel-Redirect"| NGX
    API --> FS
    API -.->|"Presigned S3 Uploads (Admin/Trainer)"| CDN
```

---

## 2. Recommended Tech Stack

| Layer | Choice | Why |
| :--- | :--- | :--- |
| **Frontend** | **React 19 + TypeScript + Vite** | Fast builds, easy drop-in for Stitch-generated components, great mobile PWA support. |
| **Styling & Theming** | **Tailwind CSS v4 + CSS Custom Properties** | Maps directly to `DESIGN.md` tokens (`--brand-primary`, `--surface-card`, etc.) for zero-rebuild white-label theming. |
| **Client Data & State** | **TanStack Query + React Router** | Optimistic updates for gym set logging (tapping checkmarks feels instant even on spotty gym Wi-Fi). |
| **Charts** | **Recharts** (or lightweight custom SVG) | Smooth area charts (Exercise History), rounded bar charts (Steps), and segmented Macro Donut. |
| **Backend API** | **Node.js 22 LTS + Fastify + TypeScript + Zod** | Shared TypeScript types with React, low memory footprint, strict runtime validation. |
| **Database** | **Local PostgreSQL 16+** + **Drizzle ORM** (SQL migrations) | Native RLS support, JSONB for flexible Check-In forms, rock-solid relational analytics. |
| **Auth** | **Argon2id + Postgres Sessions + Google/Apple OIDC** | No Redis required at launch; `HttpOnly` secure cookies scoped to each trainer's domain. |
| **Web Server** | **Nginx** (+ Wildcard Let's Encrypt / Cloudflare for SaaS or Caddy) | Fast static serving, `X-Accel-Redirect` for private progress photos, clean reverse proxy. |
| **Exercise Media CDN** | **AWS S3 (Private + OAC) + CloudFront** (`cdn.trainengine.app`) | Offloads looping exercise animation videos (`206 Partial Content` streaming) & anatomical thumbnails from the VPS with global edge caching. |

---

## 3. White-Label Domain Resolution & Zero-Flash Branding

Every trainer can be reached via:
1. **Default platform subdomain** (active immediately upon registration): `<slug>.trainengine.app`
2. **Optional custom domain** (linked via DNS `CNAME` to `proxy.trainengine.app`): e.g. `app.coachsarah.com`

### Zero-Flash HTML Injection Flow
If the React app had to boot first and *then* fetch branding via JavaScript, clients would briefly see default Train Engine colors/logos before their trainer's branding appeared. To eliminate that flash completely:

1. Nginx serves compiled JS/CSS chunks (`/assets/*`) directly from disk with immutable caching.
2. Navigation requests (`/` and SPA routes like `/workouts`, `/admin`) are proxied to the Fastify API's lightweight HTML handler (`GET /*`).
3. Fastify reads the `Host` header, fetches the cached tenant branding record (in-memory LRU cache with 60s TTL, invalidated immediately on trainer branding save), and injects four tiny items into the compiled `dist/index.html` template:
   - `<title>{brandName}</title>`
   - `<link rel="icon" href="{faviconUrl}">`
   - `<link rel="manifest" href="/api/public/manifest.webmanifest">` *(dynamic per-domain PWA manifest so "Add to Home Screen" uses the trainer's icon & name!)*
   - Inline `<style>:root { --brand-primary: #5992ED; --brand-on-primary: #FFFFFF; --brand-primary-tint: rgba(...); ... }</style>` and `window.__TENANT__ = { ... }`
4. React hydrates instantaneously with the trainer's exact colors, logo, and title on frame 1.

### Host Mode Routing
- `trainengine.app` (root domain) → Platform Landing / Platform Admin Portal (where you register new Trainers, manage global exercises/foods, and view platform health).
- `auth.trainengine.app` → Central OAuth callback handler (no UI, pure redirect broker).
- `<slug>.trainengine.app` or `<custom-domain>` → Trainer White-Label App:
  - `/`, `/workouts`, `/habits`, `/nutrition`, `/profile` → **Client App**
  - `/admin/*` → **Trainer Admin Dashboard** (requires `role = 'trainer'` for that tenant)

---

## 4. Nginx Configuration & Custom Domain SSL

### 4.1 Handling SSL for Custom Domains
- **For `trainengine.app`, `auth.trainengine.app`, and `*.trainengine.app`**: Issue **one Wildcard Let's Encrypt certificate** (DNS-01 via Cloudflare/Route53 API). Unlimited trainer subdomains work immediately with **zero Nginx reloads**.
- **For custom trainer domains (`app.coachsarah.com`)**, pick one of these three clean options:
  1. **Cloudflare for SaaS (Custom Hostnames) → Nginx (Recommended):** Trainers add a single `CNAME` (`app.coachsarah.com → proxy.trainengine.app`). Cloudflare automatically verifies DNS, issues/renews edge TLS certificates, and proxies to your Nginx server over an authenticated origin certificate. Zero server-side cert scripts.
  2. **Caddy On-Demand TLS in front of Nginx (100% self-hosted):** Caddy terminates TLS on ports `80/443`, queries your local API (`GET http://127.0.0.1:4000/api/internal/verify-domain?domain=app.coachsarah.com`) to confirm the domain belongs to a registered trainer, automatically mints a Let's Encrypt cert in ~2s, and proxies HTTP to Nginx on `127.0.0.1:8080`.
  3. **Pure Nginx + Isolated Certbot Worker:** A separate systemd worker polls `trainer_domains WHERE status = 'pending_ssl'`, verifies DNS, runs `certbot certonly --webroot`, writes a minimal TLS include file, and runs `nginx -t && systemctl reload nginx`. (Never let the web API process run as root or edit Nginx configs directly.)

### 4.2 Reference Nginx Configuration (`/etc/nginx/sites-available/trainengine.conf`)

```nginx
upstream trainengine_api {
    server 127.0.0.1:4000;
    keepalive 32;
}

# 1. Platform root, wildcard trainer subdomains, and auth broker
server {
    listen 443 ssl;
    http2 on;
    server_name trainengine.app auth.trainengine.app *.trainengine.app;

    ssl_certificate     /etc/letsencrypt/live/trainengine.app/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/trainengine.app/privkey.pem;

    include /etc/nginx/snippets/trainengine-common.conf;
}

# 2. Catch-all for custom trainer domains (behind Cloudflare for SaaS Origin Cert or Caddy)
server {
    listen 443 ssl default_server;
    http2 on;
    server_name _;

    ssl_certificate     /etc/nginx/ssl/cloudflare-origin.pem;
    ssl_certificate_key /etc/nginx/ssl/cloudflare-origin.key;

    include /etc/nginx/snippets/trainengine-common.conf;
}

server {
    listen 80 default_server;
    server_name _;
    return 301 https://$host$request_uri;
}
```

### 4.3 Shared Location Snippet (`/etc/nginx/snippets/trainengine-common.conf`)

```nginx
client_max_body_size 25M; # Progress photos, trainer PDFs, exercise clips

# Security headers
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "SAMEORIGIN" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;

# Compiled React hashed assets (served directly from disk, immutable)
location /assets/ {
    alias /var/www/trainengine/dist/assets/;
    expires 1y;
    add_header Cache-Control "public, immutable";
    access_log off;
}

# Public tenant branding media (logos, hero banners)
location /media/public/ {
    alias /var/data/trainengine/uploads/public/;
    expires 7d;
    add_header Cache-Control "public";
}

# Private files (client progress gallery photos & trainer Vault PDFs)
# Only accessible via Fastify returning `X-Accel-Redirect: /internal-private/...`
location /internal-private/ {
    internal;
    alias /var/data/trainengine/uploads/private/;
}

# Backend REST API
location /api/ {
    proxy_pass http://trainengine_api;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Connection "";
}

# SPA HTML entry (proxied to API for zero-flash tenant brand & manifest injection)
location / {
    proxy_pass http://trainengine_api;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

---

## 5. Authentication & Central OAuth Broker

### Roles & Scope
- **`platform_admin`**: You on `trainengine.app`. Registers trainers, manages domains, and maintains the global exercise library & verified food catalog.
- **`trainer`**: Scoped to their own `trainer_id`. Manages clients, workout schemas, goals, check-in templates, notes, resources, and branding.
- **`client`**: Scoped to their own `trainer_id` and `user_id`. Accesses only their assigned workouts, habits, check-ins, nutrition logs, gallery, and coach notes.

### Central OAuth Broker Flow (`auth.trainengine.app`)
Google and Apple require pre-registered exact Redirect URIs, so you register **one** callback (`https://auth.trainengine.app/api/auth/oauth/:provider/callback`) and use a short-lived one-time code exchange to set the session cookie on the trainer's custom domain:

```mermaid
sequenceDiagram
    participant Browser as Client Browser (app.coachsarah.com)
    participant TenantAPI as API via app.coachsarah.com
    participant AuthBroker as API via auth.trainengine.app
    participant Provider as Google / Apple OAuth

    Browser->>TenantAPI: Click "Continue with Google" (optional ?invite=TOKEN)
    TenantAPI->>AuthBroker: Redirect with HMAC-signed state (trainer_id, return_host, invite_token)
    AuthBroker->>Provider: Standard OAuth 2.0 / OIDC redirect (redirect_uri = auth.trainengine.app)
    Provider-->>AuthBroker: Callback with provider auth code
    AuthBroker->>Provider: Exchange code → verified email + sub
    AuthBroker->>AuthBroker: Verify user/invite belongs to trainer_id, mint 60s one-time code
    AuthBroker-->>Browser: Redirect → https://app.coachsarah.com/api/auth/exchange?code=XYZ
    Browser->>TenantAPI: GET /api/auth/exchange?code=XYZ
    TenantAPI->>TenantAPI: Consume one-time code, create Postgres session
    TenantAPI-->>Browser: Set-Cookie (HttpOnly, Secure, SameSite=Lax on app.coachsarah.com) → Redirect /
```

---

## 6. Local PostgreSQL Schema & Row-Level Security (RLS)

### 6.1 Database Roles & Isolation Pattern
Create two Postgres roles:
1. **`trainengine_migrator`** (schema owner): Used only when running migrations.
2. **`trainengine_app`** (`NOSUPERUSER NOBYPASSRLS`): Used by the Fastify API at runtime.

For every authenticated/tenant request, Fastify wraps database queries in a transaction helper:

```sql
-- Executed automatically by Fastify tenant middleware per transaction:
SELECT set_config('app.trainer_id', $1, true); -- UUID of resolved trainer
SELECT set_config('app.user_id',    $2, true); -- UUID of logged-in user (or '')
SELECT set_config('app.role',       $3, true); -- 'platform_admin' | 'trainer' | 'client' | 'public'
```

Every tenant-scoped table enforces an RLS policy:

```sql
ALTER TABLE workout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_sessions FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_workout_sessions ON workout_sessions
  USING (
    current_setting('app.role', true) = 'platform_admin'
    OR (
      trainer_id = NULLIF(current_setting('app.trainer_id', true), '')::uuid
      AND (
        current_setting('app.role', true) = 'trainer'
        OR client_id = NULLIF(current_setting('app.user_id', true), '')::uuid
      )
    )
  )
  WITH CHECK (
    current_setting('app.role', true) = 'platform_admin'
    OR trainer_id = NULLIF(current_setting('app.trainer_id', true), '')::uuid
  );
```

Even if a developer forgets a `WHERE trainer_id = ...` clause, PostgreSQL itself prevents cross-trainer data leaks and prevents Client A from reading Client B's workouts.

### 6.2 Core SQL Schema (PostgreSQL 16+)

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- 1. PLATFORM TENANCY, DOMAINS & WHITE-LABEL BRANDING
-- ============================================================

CREATE TABLE trainers (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug              TEXT NOT NULL UNIQUE,           -- e.g. 'sarah' -> sarah.trainengine.app
    business_name     TEXT NOT NULL,
    owner_email       TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'onboarding')),
    allow_self_signup BOOLEAN NOT NULL DEFAULT FALSE, -- false = invite-only clients
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE trainer_domains (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id          UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    hostname            TEXT NOT NULL UNIQUE,         -- lowercase, e.g. 'app.sarahfitness.com' or 'sarah.trainengine.app'
    is_primary          BOOLEAN NOT NULL DEFAULT FALSE,
    domain_type         TEXT NOT NULL CHECK (domain_type IN ('subdomain', 'custom')),
    verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'ssl_active', 'failed')),
    verified_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_trainer_domains_trainer ON trainer_domains(trainer_id);

CREATE TABLE trainer_branding (
    trainer_id              UUID PRIMARY KEY REFERENCES trainers(id) ON DELETE CASCADE,
    brand_name              TEXT NOT NULL,
    logo_url                TEXT,
    favicon_url             TEXT,
    hero_banner_url         TEXT,
    primary_color_hex       TEXT NOT NULL DEFAULT '#5992ED',
    on_primary_hex          TEXT NOT NULL DEFAULT '#FFFFFF', -- auto-computed for WCAG AA contrast
    header_gradient_end_hex TEXT NOT NULL DEFAULT '#4D82D8',
    show_powered_by         BOOLEAN NOT NULL DEFAULT TRUE,
    support_email           TEXT,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 2. USERS, AUTHENTICATION, INVITES & CLIENT PROFILES
-- ============================================================

CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id    UUID REFERENCES trainers(id) ON DELETE CASCADE, -- NULL only for platform_admin
    role          TEXT NOT NULL CHECK (role IN ('platform_admin', 'trainer', 'client')),
    email         TEXT NOT NULL,
    password_hash TEXT,                                           -- Argon2id (NULL if OAuth-only)
    full_name     TEXT NOT NULL,
    avatar_url    TEXT,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (trainer_id, email)
);
CREATE INDEX idx_users_trainer_role ON users(trainer_id, role);

CREATE TABLE oauth_accounts (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider         TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
    provider_user_id TEXT NOT NULL,
    email            TEXT NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_user_id)
);

CREATE TABLE sessions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trainer_id  UUID REFERENCES trainers(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,
    user_agent  TEXT,
    ip_address  INET,
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE oauth_exchange_codes (
    code        TEXT PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trainer_id  UUID REFERENCES trainers(id) ON DELETE CASCADE,
    return_host TEXT NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL
);

CREATE TABLE client_invites (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    email       TEXT NOT NULL,
    full_name   TEXT,
    token_hash  TEXT NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE client_profiles (
    user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    trainer_id     UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    sex            TEXT,
    height_cm      NUMERIC(5,1),
    date_of_birth  DATE,
    timezone       TEXT NOT NULL DEFAULT 'UTC',
    language       TEXT NOT NULL DEFAULT 'en',
    appearance     TEXT NOT NULL DEFAULT 'dark' CHECK (appearance IN ('system', 'dark', 'light')),
    goal_summary   TEXT,
    integrations   JSONB NOT NULL DEFAULT '{}'::jsonb, -- e.g. {"apple_health": true, "cronometer": false}
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 3. EXERCISE LIBRARY (GLOBAL CDN LIBRARY + TRAINER CUSTOM)
-- ============================================================
-- RLS policy on exercises allows ALL authenticated trainers/clients to SELECT
-- rows where `trainer_id IS NULL` (global Train Engine library), while restricting
-- custom trainer exercises (`trainer_id IS NOT NULL`) strictly to that trainer.
-- Media paths store relative S3 keys (e.g. 'exercises/crunch-floor/v1/demo.mp4')
-- resolved against `MEDIA_CDN_BASE_URL` (https://cdn.trainengine.app) at runtime.

CREATE TABLE exercises (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id          UUID REFERENCES trainers(id) ON DELETE CASCADE, -- NULL = global Train Engine library
    slug                TEXT NOT NULL,
    name                TEXT NOT NULL,
    category            TEXT NOT NULL DEFAULT 'strength' CHECK (category IN ('strength', 'mobility', 'cardio', 'rehab', 'core')),
    primary_muscles     TEXT[] NOT NULL DEFAULT '{}',
    secondary_muscles   TEXT[] NOT NULL DEFAULT '{}',
    equipment           TEXT,
    thumbnail_key       TEXT, -- S3 key: white-bg anatomical WebP/PNG (e.g. exercises/crunch-floor/v1/thumb.webp)
    poster_key          TEXT, -- S3 key: video poster frame shown before playback
    demo_video_key      TEXT, -- S3 key: H.264 MP4 loop with +faststart (e.g. exercises/crunch-floor/v1/demo.mp4)
    demo_video_webm_key TEXT, -- Optional S3 key: VP9/AV1 WebM loop for smaller payloads
    youtube_video_id    TEXT, -- Optional validated 11-char YouTube ID for trainer custom exercises
    youtube_start_sec   INT,  -- Optional timestamp offset (?t=...)
    instructions        TEXT,
    default_metrics     TEXT[] NOT NULL DEFAULT ARRAY['reps', 'weight'], -- subset of: reps, weight, time, rir, distance
    is_published        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (trainer_id, slug)
);
CREATE INDEX idx_exercises_trainer ON exercises(trainer_id);
CREATE INDEX idx_exercises_muscles ON exercises USING GIN (primary_muscles);

-- Allows any trainer to attach their own YouTube technique video & default cue
-- onto a global Train Engine library exercise without duplicating the exercise row:
CREATE TABLE trainer_exercise_overrides (
    trainer_id          UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    exercise_id         UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    youtube_video_id    TEXT, -- Validated 11-char ID (supports watch, youtu.be, shorts, embed)
    youtube_start_sec   INT,
    default_coach_cue   TEXT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (trainer_id, exercise_id)
);

-- ============================================================
-- 4. WORKOUT SCHEMAS, SECTIONS & CLIENT ASSIGNMENTS
-- ============================================================

CREATE TABLE workout_schemas (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id      UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,         -- e.g. 'Foundation Stability Routine', 'At Home, PUSH'
    hero_image_url  TEXT,
    workout_notes   TEXT,                  -- Coach note shown at top of active workout (e.g. RIR explanation)
    is_template     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_workout_schemas_trainer ON workout_schemas(trainer_id);

CREATE TABLE workout_schema_sections (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    schema_id    UUID NOT NULL REFERENCES workout_schemas(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,            -- e.g. 'Warmup', 'Workout', 'Bike Cooldown'
    section_type TEXT NOT NULL DEFAULT 'regular' CHECK (section_type IN ('regular', 'superset', 'circuit')),
    section_notes TEXT,
    sort_order   INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_schema_sections_schema ON workout_schema_sections(schema_id, sort_order);

CREATE TABLE workout_schema_exercises (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id          UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    section_id          UUID NOT NULL REFERENCES workout_schema_sections(id) ON DELETE CASCADE,
    exercise_id         UUID NOT NULL REFERENCES exercises(id),
    sort_order          INT NOT NULL DEFAULT 0,
    prescribed_sets     INT NOT NULL DEFAULT 3,
    rep_range_label     TEXT,                -- e.g. '10-12 reps', '4-5 reps'
    time_target_label   TEXT,                -- e.g. '8-10sec time'
    rir_target          TEXT,                -- e.g. '2-3'
    rest_seconds        INT DEFAULT 60,
    tracking_columns    TEXT[] NOT NULL DEFAULT ARRAY['reps', 'weight'], -- e.g. ['reps','weight','rir'] or ['reps','time']
    coach_cue           TEXT,                -- e.g. 'Make sure to keep your elbow still!'
    technique_yt_id     TEXT,                -- Optional routine-specific YouTube technique video override (11-char ID)
    technique_yt_start  INT                  -- Optional start timestamp in seconds
);
CREATE INDEX idx_schema_exercises_section ON workout_schema_exercises(section_id, sort_order);

CREATE TABLE client_workout_assignments (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id       UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schema_id        UUID NOT NULL REFERENCES workout_schemas(id) ON DELETE CASCADE,
    schedule_days    SMALLINT[],           -- 1=Mon .. 7=Sun (optional)
    sort_order       INT NOT NULL DEFAULT 0,
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_assignments_client ON client_workout_assignments(trainer_id, client_id, is_active);

-- ============================================================
-- 5. WORKOUT SESSIONS & SET LOGS (PROGRESS & 1RM ANALYTICS)
-- ============================================================

CREATE TABLE workout_sessions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id       UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schema_id        UUID REFERENCES workout_schemas(id) ON DELETE SET NULL,
    routine_title    TEXT NOT NULL,        -- snapshot in case schema is renamed
    status           TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'discarded')),
    started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at     TIMESTAMPTZ,
    duration_seconds INT,
    client_notes     TEXT
);
CREATE INDEX idx_workout_sessions_client ON workout_sessions(trainer_id, client_id, started_at DESC);

CREATE TABLE workout_set_logs (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id     UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    session_id     UUID NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
    client_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id    UUID NOT NULL REFERENCES exercises(id),
    set_number     INT NOT NULL,
    reps           INT,
    weight_kg      NUMERIC(6,2),
    time_seconds   INT,
    rir            NUMERIC(3,1),
    is_completed   BOOLEAN NOT NULL DEFAULT FALSE,
    -- Precomputed metrics for instant History charts (Epley formula for 1RM):
    est_one_rm_kg  NUMERIC(7,2) GENERATED ALWAYS AS (
        CASE
            WHEN weight_kg > 0 AND reps > 0 THEN ROUND(weight_kg * (1 + reps / 30.0), 2)
            ELSE NULL
        END
    ) STORED,
    volume_kg      NUMERIC(9,2) GENERATED ALWAYS AS (
        CASE
            WHEN weight_kg > 0 AND reps > 0 THEN ROUND(weight_kg * reps, 2)
            ELSE NULL
        END
    ) STORED,
    logged_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_set_logs_history ON workout_set_logs(trainer_id, client_id, exercise_id, logged_at DESC);

-- ============================================================
-- 6. HABITS, CHECK-INS, NUTRITION, NOTES & RESOURCES
-- ============================================================

CREATE TABLE client_habits (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,            -- e.g. 'Drink Water', '15 Minutes Cardio'
    icon_key     TEXT NOT NULL DEFAULT 'target',
    target_value NUMERIC(8,2) NOT NULL,    -- e.g. 8, 15
    unit         TEXT NOT NULL,            -- e.g. 'cups', 'min'
    frequency    TEXT NOT NULL DEFAULT 'daily',
    coach_note   TEXT,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE habit_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    habit_id    UUID NOT NULL REFERENCES client_habits(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_date DATE NOT NULL,
    value       NUMERIC(8,2) NOT NULL DEFAULT 0,
    completed   BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (habit_id, logged_date)
);

CREATE TABLE checkin_templates (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id       UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    title            TEXT NOT NULL,        -- e.g. 'Post Workout Check In'
    banner_image_url TEXT,
    questions        JSONB NOT NULL,       -- [{id, order, label, type: 'slider'|'boolean'|'radio'|'text', required, options}]
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE client_checkin_assignments (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id      UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template_id     UUID NOT NULL REFERENCES checkin_templates(id) ON DELETE CASCADE,
    cadence         TEXT NOT NULL DEFAULT 'post_workout', -- 'post_workout' | 'daily' | 'weekly'
    next_due_date   DATE,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE checkin_submissions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id       UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template_id      UUID NOT NULL REFERENCES checkin_templates(id),
    session_id       UUID REFERENCES workout_sessions(id) ON DELETE SET NULL,
    submitted_date   DATE NOT NULL DEFAULT CURRENT_DATE,
    answers          JSONB NOT NULL,       -- {question_id: value}
    needs_attention  BOOLEAN NOT NULL DEFAULT FALSE, -- flagged if pain/low energy reported
    reviewed_at      TIMESTAMPTZ,
    trainer_feedback TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_checkins_review_queue ON checkin_submissions(trainer_id, reviewed_at) WHERE reviewed_at IS NULL;

CREATE TABLE foods (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID REFERENCES trainers(id) ON DELETE CASCADE, -- NULL = verified global catalog
    client_id    UUID REFERENCES users(id) ON DELETE CASCADE,    -- set for "My Foods"
    name         TEXT NOT NULL,
    serving_desc TEXT NOT NULL,            -- e.g. '1 large', '100 g'
    calories     INT NOT NULL,
    protein_g    NUMERIC(6,1) NOT NULL DEFAULT 0,
    carbs_g      NUMERIC(6,1) NOT NULL DEFAULT 0,
    fat_g        NUMERIC(6,1) NOT NULL DEFAULT 0,
    is_verified  BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE client_nutrition_targets (
    client_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    trainer_id   UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    calories     INT,
    protein_g    INT,
    carbs_g      INT,
    fat_g        INT,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE nutrition_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_date DATE NOT NULL,
    meal_slot   TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner', 'snacks')),
    food_id     UUID REFERENCES foods(id) ON DELETE SET NULL,
    item_name   TEXT NOT NULL,
    calories    INT NOT NULL,
    protein_g   NUMERIC(6,1) NOT NULL DEFAULT 0,
    carbs_g     NUMERIC(6,1) NOT NULL DEFAULT 0,
    fat_g       NUMERIC(6,1) NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_nutrition_logs_day ON nutrition_logs(trainer_id, client_id, logged_date);

CREATE TABLE coach_notes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id   UUID NOT NULL REFERENCES users(id),
    title       TEXT,
    body        TEXT NOT NULL,
    is_pinned   BOOLEAN NOT NULL DEFAULT FALSE,
    read_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_coach_notes_client ON coach_notes(trainer_id, client_id, created_at DESC);

CREATE TABLE resources (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    bucket      TEXT NOT NULL CHECK (bucket IN ('vault', 'collection')),
    title       TEXT NOT NULL,
    description TEXT,
    file_path   TEXT,                      -- private path served via X-Accel-Redirect
    external_url TEXT,
    client_id   UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = shared with all clients
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE progress_photos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    file_path   TEXT NOT NULL,             -- private path served via X-Accel-Redirect
    taken_date  DATE NOT NULL DEFAULT CURRENT_DATE,
    caption     TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE step_logs (
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_date DATE NOT NULL,
    steps       INT NOT NULL DEFAULT 0,
    source      TEXT DEFAULT 'manual',     -- 'manual' | 'apple_health' | 'google_fit'
    PRIMARY KEY (client_id, logged_date)
);
```

---

## 7. Exercise Media Library & CloudFront / S3 Architecture

Hosting the shared Exercise Library (anatomical thumbnails + looping animation videos like `Crunches.mp4`) on **AWS S3 + CloudFront** keeps heavy video streaming bandwidth and HTTP byte-range requests (`206 Partial Content`) completely off your Nginx server.

### 7.1 S3 Bucket Layout & Security
- **Bucket**: Private S3 bucket (`trainengine-media-prod`, **Block All Public Access = ON**).
- **CloudFront Distribution**: Custom domain `cdn.trainengine.app` backed by **Origin Access Control (OAC)** so objects are served exclusively through CloudFront edge locations.
- **Versioned Object Keys** (stored as relative keys in Postgres `exercises`, never hardcoded full URLs):
  ```text
  s3://trainengine-media-prod/
  ├── exercises/
  │   └── crunch-floor/
  │       └── v1/
  │           ├── thumb.webp       # 160x160 white-bg square for workout cards (~8 KB)
  │           ├── poster.webp      # 960x540 first frame for instant <video> paint (~25 KB)
  │           ├── demo.mp4         # 720p H.264 +faststart muted loop (~300-600 KB)
  │           └── demo.webm        # Optional 720p VP9 loop (~200-400 KB)
  └── custom-exercises/
      └── {trainer_id}/
          └── {exercise_id}/
              ├── thumb.webp
              └── demo.mp4
  ```
- **Caching**: Set `Cache-Control: public, max-age=31536000, immutable` on upload. When updating an exercise video, bump `v1/` → `v2/` so CloudFront serves the new clip immediately without cache invalidation fees.
- **Access & Hotlink Protection**:
  - Enable CloudFront `Range` header support (required for smooth iOS Safari `<video>` looping).
  - If you want to prevent external sites from embedding your exercise library, either attach **CloudFront Signed Cookies** (issued on client login/session refresh for `*.trainengine.app`, or signed URLs with a 6-hour TTL returned by `/api/client/workouts` & `/api/trainer/exercises` — **Signed URLs** are best here because trainer custom domains like `app.coachsarah.com` cannot share cookies with `cdn.trainengine.app`!).

### 7.2 Video Encoding & Mobile Playback Guidelines
Reference clips like `Crunches.mp4` (~3.8 MB) should be transcoded once before uploading to S3 so gym workouts on cellular connections open instantly:
- **Container & Codec**: H.264 (`libx264`, `-profile:v main`, `-pix_fmt yuv420p`) with `-movflags +faststart` (moves `moov` atom to start of file for instant playback).
- **Audio**: Strip audio (`-an`) if animations are purely visual form guides (also guarantees reliable silent autoplay on iOS/Android with `<video autoPlay loop muted playsInline poster={posterUrl}>`).
- **Lazy Loading**: Workout list cards render only `thumb.webp` inside the white `44×44px` rounded container; `demo.mp4` is fetched only when the user opens the `How To` drawer or previews the exercise in the Trainer Schema Builder.

### 7.3 Upload Flow (Platform Admin & Custom Trainer Exercises)
1. Platform Admin uploads global exercise animations directly to S3 via a **Presigned S3 PUT URL** (`POST /api/platform/library/exercises/upload-url`), never buffering video files through Nginx/Fastify.
2. Fastify saves the resulting S3 keys into `exercises` and returns full CDN URLs (`${MEDIA_CDN_BASE_URL}/${key}`, or CloudFront Signed URLs if gated).

### 7.4 Trainer Technique Videos (YouTube Links — Zero Storage Cost)
Trainers can pair their own training/technique videos alongside the built-in anatomical animations simply by pasting a YouTube link (including **Unlisted** videos and vertical **YouTube Shorts**):

- **Three-Level Resolution Priority** (in the client `How To` drawer):
  1. **Routine-specific override** (`workout_schema_exercises.technique_yt_id`) — e.g. a custom form cue for a specific client's routine.
  2. **Trainer library default** (`trainer_exercise_overrides.youtube_video_id`) — trainer's standing technique video for any global library exercise.
  3. **Custom exercise video** (`exercises.youtube_video_id`) — for exercises created by the trainer.
- **Safe URL Parsing**: Fastify parses `youtube.com/watch?v=...`, `youtu.be/...`, `youtube.com/shorts/...`, and `youtube.com/embed/...` on save, storing **only** the validated 11-character `youtube_video_id` (`^[A-Za-z0-9_-]{11}$`) and optional `start_sec` integer—never rendering raw user-supplied URLs inside an `<iframe>`.
- **Lightweight Privacy-Enhanced Embed**:
  - Render a click-to-load facade first using `https://i.ytimg.com/vi/{id}/hqdefault.jpg` with a branded play button so workout drawers open instantly without loading YouTube's player JS until tapped.
  - On tap, mount `https://www.youtube-nocookie.com/embed/{id}?rel=0&modestbranding=1&playsinline=1&autoplay=1&start={sec}` (`rel=0` restricts end-screen suggestions to the trainer's own channel).
  - Detect vertical Shorts aspect ratio (or allow `16:9` / `9:16` responsive container) so phone-filmed gym clips look clean on mobile.
  - Ensure CSP headers allow `frame-src https://www.youtube-nocookie.com;` and `img-src https://i.ytimg.com https://cdn.trainengine.app;`.

---

## 8. REST API Surface Overview

| Namespace | Audience | Key Endpoints |
| :--- | :--- | :--- |
| `/api/public/*` | Unauthenticated | `GET /brand` (branding for current `Host`), `GET /manifest.webmanifest` (dynamic PWA manifest) |
| `/api/internal/*` | Localhost only | `GET /verify-domain?domain=...` (used by Caddy On-Demand TLS if enabled) |
| `/api/auth/*` | All | `POST /login`, `POST /register`, `POST /logout`, `GET /me`, `GET /invite/:token`, `POST /invite/:token/accept`, `GET /oauth/:provider/start`, `GET /oauth/:provider/callback`, `GET /exchange` |
| `/api/client/*` | Client | `GET /home` (tasks, resources counts, coach notes), `GET /workouts`, `POST /workouts/sessions`, `PATCH /workouts/sessions/:id/sets`, `POST /workouts/sessions/:id/finish`, `GET /exercises/:id/history`, `GET/POST /habits`, `GET/POST /checkins`, `GET/POST /nutrition`, `GET/POST /steps`, `GET/POST /gallery`, `PATCH /profile` |
| `/api/trainer/*` | Trainer Admin | `GET /overview`, `GET/POST /clients`, `POST /clients/invite`, `GET /clients/:id/360`, `POST /clients/:id/notes`, `PUT /clients/:id/assignments`, `CRUD /schemas`, `CRUD /exercises`, `CRUD /checkin-templates`, `CRUD /resources`, `GET/PUT /branding`, `GET/POST /domains` (with DNS `CNAME` verification check) |
| `/api/platform/*` | Platform Admin (`trainengine.app`) | `GET/POST /trainers` (register new trainer + slug + initial domain + branding), `PATCH /trainers/:id`, `CRUD /library/exercises`, `CRUD /library/foods` |

---

## 9. Monorepo Layout & Local Operations

```text
trainengine.app/
├── DESIGN.md                     # Stitch design system & screen blueprints
├── ARCHITECTURE.md               # This technical specification
├── package.json                  # pnpm / npm workspaces root
├── apps/
│   ├── web/                      # Single React + Vite + Tailwind SPA
│   │   ├── src/
│   │   │   ├── theme/            # BrandProvider (reads window.__TENANT__)
│   │   │   ├── client/           # Client Mobile-First App (Home, Workouts, Habits, Nutrition, Profile)
│   │   │   ├── admin/            # Trainer Admin Dashboard (Overview, Clients, Schema Builder, Branding)
│   │   │   ├── platform/         # Train Engine Super-Admin (Register Trainers, Global Library)
│   │   │   └── components/       # Shared Obsidian UI primitives from DESIGN.md
│   └── api/                      # Fastify + TypeScript + Drizzle backend
│       ├── src/
│       │   ├── middleware/       # tenantResolver (Host -> trainer_id), authGuard, rlsTransaction
│       │   ├── routes/           # public, auth, client, trainer, platform, htmlEntry
│       │   └── db/               # schema.ts, migrations/, seed.ts
├── packages/
│   └── shared/                   # Shared Zod schemas & TypeScript DTOs (Web <-> API)
└── infra/
    ├── nginx/                    # trainengine.conf & trainengine-common.conf
    ├── systemd/                  # trainengine-api.service
    └── scripts/                  # backup-postgres.sh (daily pg_dump + retention)
```

### Operational Essentials on Your Server
- **Process Management**: Run the Fastify API via `systemd` (`Restart=always`, non-root `trainengine` user, listening only on `127.0.0.1:4000`).
- **Backups**: Daily `pg_dump -Fc trainengine` compressed backup + rsync of `/var/data/trainengine/uploads/` to off-server storage.
- **Zero-Downtime Deploys**: Build `apps/web` (`vite build`) into a timestamped release directory and atomically flip the `/var/www/trainengine/dist` symlink; restart `trainengine-api` after running idempotent Drizzle SQL migrations.

---

## 10. Phased Build Plan (Once Stitch Designs Are Ready)

1. **Phase 1 — Foundation & Multi-Tenancy**: Initialize monorepo, local Postgres schema + RLS policies, Nginx config, `trainengine.app` trainer registration, zero-flash branding injection, and Email + OAuth broker login.
2. **Phase 2 — Trainer Admin Core**: Client roster & invite flow, Exercise Library (seeding anatomical assets), Workout Schema Builder (sections + sets/reps/time/RIR targets), Goal/Habit assignment, and Branding/Domain customizer.
3. **Phase 3 — Client App Core (Stitch UI Integration)**: Plug in Stitch-generated dark-mode screens for Home Dashboard, Routine Preview, Active Workout Logger + Rest Timer, Exercise `How To` & `History` charts, and Coach Notes.
4. **Phase 4 — Engagement & Tracking**: Post-Workout Check-Ins (client forms + trainer review queue), Habits calendar & streaks, Nutrition macro logging, Progress Gallery (`X-Accel-Redirect`), and Steps activity.
