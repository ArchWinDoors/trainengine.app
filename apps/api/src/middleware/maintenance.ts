import type { TenantBootstrap } from "@trainengine/shared";
import { withRlsTx } from "../db/pool.js";

export interface MaintenanceState {
  enabled: boolean;
  message: string;
  updatedAt: string | null;
}

const CACHE_TTL_MS = 10_000;
let cachedState: { value: MaintenanceState; expiresAt: number } | null = null;

export function invalidateMaintenanceCache() {
  cachedState = null;
}

export async function getPlatformMaintenanceState(): Promise<MaintenanceState> {
  if (cachedState && cachedState.expiresAt > Date.now()) {
    return cachedState.value;
  }
  const row = await withRlsTx({ role: "public" }, async (db) => {
    const res = await db.query<{
      maintenance_enabled: boolean;
      maintenance_message: string;
      updated_at: string;
    }>(`SELECT maintenance_enabled, maintenance_message, updated_at FROM platform_settings WHERE id = 1`);
    return res.rows[0] ?? null;
  });

  const state: MaintenanceState = row
    ? {
        enabled: row.maintenance_enabled,
        message: row.maintenance_message,
        updatedAt: row.updated_at,
      }
    : {
        enabled: false,
        message: "We are performing scheduled maintenance. Please check back shortly.",
        updatedAt: null,
      };

  cachedState = { value: state, expiresAt: Date.now() + CACHE_TTL_MS };
  return state;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Renders the HTTP 503 Maintenance Mode HTML page styled with TrainEngine's Obsidian system
 * and dynamic tenant branding, including an animated progress bar, rotating status terminal,
 * and a native <dialog closedby="any"> Admin Sign-In modal (with Safari fallback).
 */
export function renderMaintenanceHtml(tenant: TenantBootstrap | null, message: string): string {
  const brandName = tenant?.brandName ?? "TrainEngine";
  const primary = tenant?.tokens.primary ?? "#34D399";
  const onPrimary = tenant?.tokens.onPrimary ?? "#111112";
  const tint = tenant?.tokens.primaryTint ?? "#003825";
  const border = tenant?.tokens.primaryBorder ?? "#005137";
  const hostname = tenant?.hostname ?? "trainengine.app";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="color-scheme" content="dark" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Scheduled Maintenance | ${escapeHtml(brandName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap" rel="stylesheet" />
  <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght@400;500;600&display=block" rel="stylesheet" />
  <style>
    :root {
      color-scheme: dark;
      --brand-primary: ${escapeHtml(primary)};
      --brand-on-primary: ${escapeHtml(onPrimary)};
      --brand-primary-tint: ${escapeHtml(tint)};
      --brand-primary-border: ${escapeHtml(border)};
      --surface: #111112;
      --card: #19191B;
      --elevated: #222225;
      --text: #F5F5F7;
      --muted: #A1A1AA;
      --outline: rgba(255, 255, 255, 0.08);
      --danger: #EE7573;
      --success: #67CE67;
      --warning: #E9A23A;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100dvh;
      background: var(--surface);
      color: var(--text);
      font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif;
      display: flex;
      flex-direction: column;
      -webkit-font-smoothing: antialiased;
    }
    .mono { font-family: 'JetBrains Mono', ui-monospace, monospace; font-variant-numeric: tabular-nums; }
    header, footer {
      border-color: var(--outline);
      padding: 16px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      max-width: 960px;
      width: 100%;
      margin: 0 auto;
    }
    header { border-bottom: 1px solid var(--outline); }
    footer { border-top: 1px solid var(--outline); justify-content: center; color: var(--muted); font-size: 12px; }
    .brand { display: flex; align-items: center; gap: 12px; font-weight: 700; font-size: 17px; }
    .brand-icon {
      width: 36px; height: 36px; border-radius: 10px;
      background: var(--brand-primary-tint); border: 1px solid var(--brand-primary-border);
      color: var(--brand-primary); display: grid; place-items: center;
    }
    .pill {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 5px 12px; border-radius: 9999px; font-size: 11px; font-weight: 600;
      background: rgba(233, 162, 58, 0.14); color: var(--warning);
      border: 1px solid rgba(233, 162, 58, 0.3);
    }
    main {
      flex: 1; display: grid; place-items: center; padding: 24px 16px;
    }
    .card {
      width: 100%; max-width: 560px; background: var(--card);
      border: 1px solid var(--outline); border-radius: 24px;
      padding: 32px 24px; text-align: center;
      display: flex; flex-direction: column; gap: 16px;
    }
    h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
    .msg { margin: 0; color: var(--muted); font-size: 14.5px; line-height: 1.55; }
    .progress-wrap { text-align: left; display: flex; flex-direction: column; gap: 8px; }
    .progress-meta { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); }
    .progress-track { height: 8px; background: var(--elevated); border-radius: 9999px; overflow: hidden; }
    .progress-fill {
      height: 100%; width: 22%; border-radius: 9999px;
      background: var(--brand-primary); transition: width 0.6s ease;
    }
    .terminal {
      background: #141416; border: 1px solid var(--outline); border-radius: 14px;
      padding: 14px 16px; text-align: left; font-size: 12px; line-height: 1.7;
    }
    .cursor { animation: blink 1s step-end infinite; }
    @keyframes blink { 50% { opacity: 0; } }
    .actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 6px; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      height: 46px; padding: 0 22px; border-radius: 9999px; font-size: 14px; font-weight: 600;
      cursor: pointer; text-decoration: none; border: 1px solid var(--outline);
      background: var(--elevated); color: var(--text); font-family: inherit;
    }
    .btn-primary {
      background: var(--brand-primary); color: var(--brand-on-primary); border-color: transparent;
    }
    dialog {
      width: min(420px, calc(100vw - 32px)); background: var(--card); color: var(--text);
      border: 1px solid var(--outline); border-radius: 20px; padding: 0;
    }
    dialog:modal { overscroll-behavior: contain; }
    dialog::backdrop {
      background: rgba(0, 0, 0, 0.65); backdrop-filter: blur(8px);
      overflow: hidden; overscroll-behavior: contain;
    }
    .dialog-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 18px 20px; border-bottom: 1px solid var(--outline);
    }
    .dialog-head h2 { margin: 0; font-size: 17px; }
    .dialog-body { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
    .field { display: flex; flex-direction: column; gap: 6px; text-align: left; }
    .field label { font-size: 12px; color: var(--muted); font-weight: 500; }
    .field input {
      height: 44px; padding: 0 14px; border-radius: 12px;
      background: #262629; border: 1px solid var(--outline); color: var(--text);
      font-size: 14px; font-family: inherit;
    }
    .err {
      padding: 10px 12px; border-radius: 10px; font-size: 13px;
      background: rgba(238, 117, 115, 0.14); color: var(--danger);
      border: 1px solid rgba(238, 117, 115, 0.3); text-align: left;
    }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <div class="brand-icon" aria-hidden="true">
        <span class="material-symbols-outlined">fitness_center</span>
      </div>
      <div>
        <div>${escapeHtml(brandName)}</div>
        <div style="font-size:11px;font-weight:500;color:var(--muted)">Scheduled Maintenance</div>
      </div>
    </div>
    <span class="pill mono">503 • MAINTENANCE</span>
  </header>

  <main>
    <section class="card" aria-labelledby="maint-title">
      <div style="display:flex;justify-content:center">
        <span class="material-symbols-outlined" style="font-size:48px;color:var(--brand-primary)" aria-hidden="true">build_circle</span>
      </div>
      <h1 id="maint-title">Engine Tune-Up in Progress</h1>
      <p class="msg">${escapeHtml(message)}</p>

      <div class="progress-wrap" aria-live="polite">
        <div class="progress-meta mono">
          <span>System calibration</span>
          <span id="maint-pct">24%</span>
        </div>
        <div class="progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="24">
          <div id="maint-fill" class="progress-fill"></div>
        </div>
      </div>

      <div class="terminal mono">
        <div id="ticker-prev" style="color:var(--success)">✓ PostgreSQL backups &amp; PR logs secured</div>
        <div>
          <span style="color:var(--brand-primary)">↻</span>
          <span id="ticker-active">Re-racking weights &amp; optimizing indexes…</span><span class="cursor" aria-hidden="true">_</span>
        </div>
        <div style="color:var(--muted)">Host: ${escapeHtml(hostname)} • HTTP 503 Service Unavailable</div>
      </div>

      <div class="actions">
        <a href="/" class="btn btn-primary">
          <span class="material-symbols-outlined" style="font-size:18px" aria-hidden="true">refresh</span>
          <span>Check Again</span>
        </a>
        <button id="btn-admin-login" type="button" class="btn">
          <span class="material-symbols-outlined" style="font-size:18px" aria-hidden="true">admin_panel_settings</span>
          <span>Admin Sign In</span>
        </button>
      </div>
    </section>
  </main>

  <footer>
    <span>${escapeHtml(brandName)} • Powered by TrainEngine</span>
  </footer>

  <dialog id="maint-admin-dialog" closedby="any" aria-labelledby="maint-admin-title">
    <div class="dialog-head">
      <h2 id="maint-admin-title">Platform Admin Sign In</h2>
      <form method="dialog">
        <button type="submit" class="btn" style="height:34px;padding:0 10px" aria-label="Close admin sign-in">
          <span class="material-symbols-outlined" style="font-size:18px" aria-hidden="true">close</span>
        </button>
      </form>
    </div>
    <div class="dialog-body">
      <div id="admin-err" class="err" hidden></div>
      <form id="admin-form" style="display:flex;flex-direction:column;gap:14px">
        <div class="field">
          <label for="admin-email">Admin Email</label>
          <input id="admin-email" name="email" type="email" autocomplete="username" spellcheck="false" required placeholder="admin@trainengine.app" />
        </div>
        <div class="field">
          <label for="admin-password">Password</label>
          <input id="admin-password" name="password" type="password" autocomplete="current-password" required placeholder="••••••••••••" />
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%">Sign In to Management Console</button>
      </form>
    </div>
  </dialog>

  <script>
    (function () {
      const steps = [
        "Re-racking weights & optimizing indexes…",
        "Verifying tenant Row-Level Security policies…",
        "Warming CloudFront exercise animations…",
        "Checking rest-timer clocks & PR calculators…",
        "Final pre-flight health checks…"
      ];
      let idx = 0, pct = 24;
      const prevEl = document.getElementById("ticker-prev");
      const activeEl = document.getElementById("ticker-active");
      const pctEl = document.getElementById("maint-pct");
      const fillEl = document.getElementById("maint-fill");
      setInterval(() => {
        prevEl.textContent = "✓ " + steps[idx].replace(/…$/, "");
        idx = (idx + 1) % steps.length;
        activeEl.textContent = steps[idx];
        pct = pct >= 92 ? 32 : pct + 14;
        pctEl.textContent = pct + "%";
        fillEl.style.width = pct + "%";
      }, 3200);

      const dlg = document.getElementById("maint-admin-dialog");
      const openBtn = document.getElementById("btn-admin-login");
      openBtn.addEventListener("click", () => dlg.showModal());

      // Safari fallback for closedby="any"
      if (!("closedBy" in HTMLDialogElement.prototype)) {
        dlg.addEventListener("click", (e) => {
          if (e.target !== dlg) return;
          const r = dlg.getBoundingClientRect();
          const inside = r.top <= e.clientY && e.clientY <= r.top + r.height && r.left <= e.clientX && e.clientX <= r.left + r.width;
          if (!inside) dlg.close();
        });
      }

      const form = document.getElementById("admin-form");
      const errBox = document.getElementById("admin-err");
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errBox.hidden = true;
        const email = document.getElementById("admin-email").value.trim();
        const password = document.getElementById("admin-password").value;
        try {
          const res = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password })
          });
          const data = await res.json();
          if (!res.ok) {
            errBox.textContent = data.error || "Sign in failed";
            errBox.hidden = false;
            return;
          }
          window.location.href = "/platform";
        } catch {
          errBox.textContent = "Network error while signing in.";
          errBox.hidden = false;
        }
      });
    })();
  </script>
</body>
</html>`;
}

/**
 * Renders the branded HTTP 404 Not Found HTML page (for unknown domains or server-level 404s).
 */
export function renderNotFoundHtml(tenant: TenantBootstrap | null, rawHost: string): string {
  const brandName = tenant?.brandName ?? "TrainEngine";
  const primary = tenant?.tokens.primary ?? "#34D399";
  const onPrimary = tenant?.tokens.onPrimary ?? "#111112";
  const tint = tenant?.tokens.primaryTint ?? "#003825";
  const border = tenant?.tokens.primaryBorder ?? "#005137";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="color-scheme" content="dark" />
  <meta name="robots" content="noindex, nofollow" />
  <title>404 — Off Program | ${escapeHtml(brandName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap" rel="stylesheet" />
  <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght@400;500;600&display=block" rel="stylesheet" />
  <style>
    :root {
      color-scheme: dark;
      --brand-primary: ${escapeHtml(primary)};
      --brand-on-primary: ${escapeHtml(onPrimary)};
      --brand-primary-tint: ${escapeHtml(tint)};
      --brand-primary-border: ${escapeHtml(border)};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100dvh; background: #111112; color: #F5F5F7;
      font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif;
      display: flex; flex-direction: column;
    }
    .mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }
    header, footer {
      max-width: 960px; width: 100%; margin: 0 auto; padding: 16px 24px;
      display: flex; align-items: center; justify-content: space-between;
    }
    header { border-bottom: 1px solid rgba(255,255,255,0.08); }
    footer { border-top: 1px solid rgba(255,255,255,0.08); justify-content: center; color: #71717A; font-size: 12px; }
    main { flex: 1; display: grid; place-items: center; padding: 24px 16px; }
    .card {
      width: 100%; max-width: 560px; background: #19191B;
      border: 1px solid rgba(255,255,255,0.08); border-radius: 24px;
      padding: 32px 24px; text-align: center; display: flex; flex-direction: column; gap: 16px;
    }
    .pill {
      display: inline-flex; padding: 4px 12px; border-radius: 9999px; font-size: 12px; font-weight: 600;
      background: rgba(238, 117, 115, 0.14); color: #EE7573; border: 1px solid rgba(238, 117, 115, 0.3);
    }
    .terminal {
      background: #141416; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px;
      padding: 14px 16px; text-align: left; font-size: 12px; line-height: 1.7;
    }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      height: 48px; padding: 0 24px; border-radius: 9999px; font-size: 14px; font-weight: 600;
      text-decoration: none; background: var(--brand-primary); color: var(--brand-on-primary);
    }
  </style>
</head>
<body>
  <header>
    <div style="display:flex;align-items:center;gap:10px;font-weight:700">
      <div style="width:34px;height:34px;border-radius:10px;background:var(--brand-primary-tint);border:1px solid var(--brand-primary-border);color:var(--brand-primary);display:grid;place-items:center">
        <span class="material-symbols-outlined" style="font-size:20px" aria-hidden="true">fitness_center</span>
      </div>
      <span>${escapeHtml(brandName)}</span>
    </div>
    <a href="/" class="btn" style="height:38px;padding:0 16px;font-size:13px">Back to Hub</a>
  </header>
  <main>
    <section class="card">
      <div><span class="pill mono">ERR 404 • OFF PROGRAM</span></div>
      <h1 style="margin:0;font-size:28px;letter-spacing:-0.02em">Page Not Found</h1>
      <p style="margin:0;color:#A1A1AA;font-size:14px;line-height:1.55">
        That route or training domain doesn&apos;t exist on our floor. It may have been moved or is not linked to an active coaching studio yet.
      </p>
      <div class="terminal mono">
        <div style="color:#71717A">$ route_check --host ${escapeHtml(rawHost)}</div>
        <div>&gt; STATUS: <span style="color:#EE7573">404_NOT_FOUND</span></div>
        <div>&gt; SUGGESTION: Return to your training dashboard or verify your studio domain.</div>
      </div>
      <div style="margin-top:4px">
        <a href="/" class="btn">
          <span class="material-symbols-outlined" style="font-size:18px" aria-hidden="true">home</span>
          <span>Return to Dashboard</span>
        </a>
      </div>
    </section>
  </main>
  <footer><span>${escapeHtml(brandName)} • Powered by TrainEngine</span></footer>
</body>
</html>`;
}
