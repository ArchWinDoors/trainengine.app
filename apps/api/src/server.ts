import { buildApp } from "./app.js";
import { config } from "./config.js";
import { pool, withRlsTx } from "./db/pool.js";
import { sendCheckInReminderEmail } from "./lib/email.js";

async function processDailyCheckInReminders(log: { info: (msg: string) => void; warn: (msg: string) => void }) {
  if (!config.RESEND_API_KEY.trim()) return;
  try {
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    const dueRows = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query<{
        assignment_id: string;
        template_id: string;
        title: string;
        reminder_time: string | null;
        client_email: string;
        client_name: string;
        brand_name: string;
        primary_color_hex: string;
        hostname: string | null;
      }>(
        `SELECT a.id AS assignment_id,
                ct.id AS template_id,
                ct.title,
                ct.reminder_time,
                u.email AS client_email,
                u.full_name AS client_name,
                COALESCE(tb.brand_name, t.business_name) AS brand_name,
                COALESCE(tb.primary_color_hex, '#34D399') AS primary_color_hex,
                (SELECT td.hostname
                 FROM trainer_domains td
                 WHERE td.trainer_id = a.trainer_id AND td.verification_status = 'verified'
                 ORDER BY td.is_primary DESC, td.created_at ASC
                 LIMIT 1) AS hostname
         FROM client_checkin_assignments a
         JOIN checkin_templates ct ON ct.id = a.template_id
         JOIN users u ON u.id = a.client_id AND u.is_active = TRUE
         JOIN trainers t ON t.id = a.trainer_id
         LEFT JOIN trainer_branding tb ON tb.trainer_id = a.trainer_id
         WHERE a.is_active = TRUE
           AND a.cadence = 'daily'
           AND ct.reminder_enabled = TRUE
           AND (a.last_reminded_date IS NULL OR a.last_reminded_date < CURRENT_DATE)
           AND NOT EXISTS (
             SELECT 1 FROM checkin_submissions cs
             WHERE cs.template_id = ct.id
               AND cs.client_id = a.client_id
               AND cs.submitted_date = CURRENT_DATE
           )`
      );
      return res.rows;
    });

    for (const row of dueRows) {
      const targetStr = row.reminder_time || "18:00";
      const [hh, mm] = targetStr.split(":").map((n) => Number(n));
      const targetMinutes = Number.isFinite(hh) && Number.isFinite(mm) ? hh * 60 + mm : 18 * 60;
      if (nowMinutes < targetMinutes) continue;

      const host = row.hostname || config.PLATFORM_DOMAIN;
      const proto = config.NODE_ENV === "production" ? "https" : "http";
      const checkInUrl = `${proto}://${host}/app/check-in?templateId=${encodeURIComponent(row.template_id)}`;
      const res = await sendCheckInReminderEmail({
        to: row.client_email,
        recipientName: row.client_name,
        brandName: row.brand_name,
        primaryColorHex: row.primary_color_hex,
        checkInTitle: row.title,
        checkInUrl,
      });

      if (res.sent) {
        await withRlsTx({ role: "platform_admin" }, async (db) => {
          await db.query(
            `UPDATE client_checkin_assignments SET last_reminded_date = CURRENT_DATE WHERE id = $1`,
            [row.assignment_id]
          );
        });
        log.info(`[checkin-reminder] Sent daily check-in reminder to ${row.client_email} (${row.title})`);
      }
    }
  } catch (err) {
    log.warn(`[checkin-reminder] Scheduler tick failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function start() {
  const app = await buildApp();

  const reminderInterval =
    config.NODE_ENV !== "test"
      ? setInterval(() => void processDailyCheckInReminders(app.log), 15 * 60 * 1000)
      : null;

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    if (reminderInterval) clearInterval(reminderInterval);
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info(`TrainEngine API listening on http://${config.HOST}:${config.PORT}`);
}

start().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
