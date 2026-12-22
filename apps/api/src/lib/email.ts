import { config } from "../config.js";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface SendPasswordResetEmailInput {
  to: string;
  recipientName: string;
  brandName: string;
  primaryColorHex: string;
  resetUrl: string;
}

/**
 * Sends a white-label password reset email via Resend HTTP API.
 * Gracefully returns `{ sent: false }` if RESEND_API_KEY is not configured yet
 * so local dev and self-hosted setups never fail unexpectedly.
 */
export async function sendPasswordResetEmail(
  input: SendPasswordResetEmailInput
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = config.RESEND_API_KEY.trim();
  if (!apiKey) {
    return { sent: false, error: "RESEND_API_KEY not configured" };
  }

  const safeBrand = escapeHtml(input.brandName);
  const safeName = escapeHtml(input.recipientName || "there");
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(input.primaryColorHex) ? input.primaryColorHex : "#34D399";
  const safeUrl = escapeHtml(input.resetUrl);

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#111112;color:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#111112;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:480px;background:#19191B;border:1px solid #2E2E32;border-radius:20px;padding:28px;">
            <tr>
              <td style="font-size:18px;font-weight:700;color:#F5F5F7;padding-bottom:12px;">
                ${safeBrand}
              </td>
            </tr>
            <tr>
              <td style="font-size:15px;line-height:1.55;color:#D4D4D8;padding-bottom:20px;">
                Hi ${safeName},<br/><br/>
                We received a request to reset (or set) your password for <strong>${safeBrand}</strong>. Tap the button below to choose a new password. This link expires in 60 minutes.
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:22px;">
                <a href="${safeUrl}" style="display:inline-block;background:${safeColor};color:#111112;text-decoration:none;font-weight:700;font-size:15px;padding:13px 28px;border-radius:999px;">
                  Reset Password
                </a>
              </td>
            </tr>
            <tr>
              <td style="font-size:12px;line-height:1.5;color:#71717A;border-top:1px solid #242427;padding-top:16px;">
                If the button doesn&rsquo;t open, copy and paste this link into your browser:<br/>
                <span style="word-break:break-all;color:#A1A1AA;">${safeUrl}</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `${input.brandName} — Reset Your Password`,
    "",
    `Hi ${input.recipientName || "there"},`,
    "",
    `Use this link to reset (or set) your password for ${input.brandName} (expires in 60 minutes):`,
    input.resetUrl,
    "",
    "If you did not request this, you can safely ignore this email.",
  ].join("\n");

  // Preserve the sender email address from EMAIL_FROM while customizing display name to the studio
  const fromEmailMatch = config.EMAIL_FROM.match(/<([^>]+)>/);
  const fromAddress = fromEmailMatch ? fromEmailMatch[1] : config.EMAIL_FROM;
  const cleanDisplayName = input.brandName.replace(/["<>]/g, "").trim() || "TrainEngine";

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${cleanDisplayName} <${fromAddress}>`,
        to: [input.to],
        subject: `Reset your ${input.brandName} password`,
        html,
        text,
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { sent: false, error: `Resend HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : "Email request failed" };
  }
}

export interface SendClientInviteEmailInput {
  to: string;
  recipientName: string | null;
  brandName: string;
  primaryColorHex: string;
  inviteUrl: string;
}

/**
 * Sends a white-label client onboarding invite email via Resend HTTP API.
 */
export async function sendClientInviteEmail(
  input: SendClientInviteEmailInput
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = config.RESEND_API_KEY.trim();
  if (!apiKey) {
    return { sent: false, error: "RESEND_API_KEY not configured" };
  }

  const safeBrand = escapeHtml(input.brandName);
  const safeName = escapeHtml(input.recipientName || "there");
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(input.primaryColorHex) ? input.primaryColorHex : "#34D399";
  const safeUrl = escapeHtml(input.inviteUrl);

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#111112;color:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#111112;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:480px;background:#19191B;border:1px solid #2E2E32;border-radius:20px;padding:28px;">
            <tr>
              <td style="font-size:18px;font-weight:700;color:#F5F5F7;padding-bottom:12px;">
                ${safeBrand}
              </td>
            </tr>
            <tr>
              <td style="font-size:15px;line-height:1.55;color:#D4D4D8;padding-bottom:20px;">
                Hi ${safeName},<br/><br/>
                You&rsquo;ve been invited to join <strong>${safeBrand}</strong> on TrainEngine. Tap the button below to activate your account with a password or Google / Apple Sign-In. This invite link is valid for 7 days.
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:22px;">
                <a href="${safeUrl}" style="display:inline-block;background:${safeColor};color:#111112;text-decoration:none;font-weight:700;font-size:15px;padding:13px 28px;border-radius:999px;">
                  Accept Invitation
                </a>
              </td>
            </tr>
            <tr>
              <td style="font-size:12px;line-height:1.5;color:#71717A;border-top:1px solid #242427;padding-top:16px;">
                If the button doesn&rsquo;t open, copy and paste this full link into your browser:<br/>
                <span style="word-break:break-all;color:#A1A1AA;">${safeUrl}</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `You're invited to ${input.brandName}`,
    "",
    `Hi ${input.recipientName || "there"},`,
    "",
    `Activate your client account for ${input.brandName} using this link (valid for 7 days):`,
    input.inviteUrl,
  ].join("\n");

  const fromEmailMatch = config.EMAIL_FROM.match(/<([^>]+)>/);
  const fromAddress = fromEmailMatch ? fromEmailMatch[1] : config.EMAIL_FROM;
  const cleanDisplayName = input.brandName.replace(/["<>]/g, "").trim() || "TrainEngine";

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${cleanDisplayName} <${fromAddress}>`,
        to: [input.to],
        subject: `You're invited to ${input.brandName}`,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { sent: false, error: `Resend HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : "Email request failed" };
  }
}

export interface SendClientOnboardingEmailInput {
  to: string;
  recipientName?: string | null;
  brandName: string;
  primaryColorHex: string;
  onboardingUrl: string;
}

/**
 * Sends a branded Client Onboarding Questionnaire & Waiver email via Resend HTTP API.
 */
export async function sendClientOnboardingEmail(
  input: SendClientOnboardingEmailInput
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = config.RESEND_API_KEY.trim();
  if (!apiKey) {
    return { sent: false, error: "RESEND_API_KEY not configured" };
  }

  const safeBrand = escapeHtml(input.brandName);
  const safeName = escapeHtml(input.recipientName || "there");
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(input.primaryColorHex) ? input.primaryColorHex : "#34D399";
  const safeUrl = escapeHtml(input.onboardingUrl);

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#111112;color:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#111112;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:500px;background:#19191B;border:1px solid #2E2E32;border-radius:20px;padding:28px;">
            <tr>
              <td style="font-size:18px;font-weight:700;color:#F5F5F7;padding-bottom:12px;">
                ${safeBrand}
              </td>
            </tr>
            <tr>
              <td style="font-size:15px;line-height:1.55;color:#D4D4D8;padding-bottom:20px;">
                Hi ${safeName},<br/><br/>
                Your coach at <strong>${safeBrand}</strong> has sent you a quick onboarding questionnaire &amp; training waiver. Filling this in takes about 3 minutes and helps build a tailored workout plan around your goals, equipment, and any injuries.
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:22px;">
                <a href="${safeUrl}" style="display:inline-block;background:${safeColor};color:#111112;text-decoration:none;font-weight:700;font-size:15px;padding:13px 28px;border-radius:999px;">
                  Complete Onboarding Form
                </a>
              </td>
            </tr>
            <tr>
              <td style="font-size:12px;line-height:1.5;color:#71717A;border-top:1px solid #242427;padding-top:16px;">
                If the button doesn&rsquo;t open, copy and paste this link into your browser:<br/>
                <span style="word-break:break-all;color:#A1A1AA;">${safeUrl}</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `${input.brandName} — Client Onboarding Questionnaire`,
    "",
    `Hi ${input.recipientName || "there"},`,
    "",
    `Complete your onboarding form & training waiver for ${input.brandName} using this link:`,
    input.onboardingUrl,
  ].join("\n");

  const fromEmailMatch = config.EMAIL_FROM.match(/<([^>]+)>/);
  const fromAddress = fromEmailMatch ? fromEmailMatch[1] : config.EMAIL_FROM;
  const cleanDisplayName = input.brandName.replace(/["<>]/g, "").trim() || "TrainEngine";

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${cleanDisplayName} <${fromAddress}>`,
        to: [input.to],
        subject: `Complete your ${input.brandName} onboarding questionnaire`,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { sent: false, error: `Resend HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : "Email request failed" };
  }
}

export interface SendCheckInReminderEmailInput {
  to: string;
  recipientName: string;
  brandName: string;
  primaryColorHex: string;
  checkInTitle: string;
  checkInUrl: string;
}

/**
 * Sends a branded Daily / Scheduled Check-In reminder email via Resend HTTP API.
 */
export async function sendCheckInReminderEmail(
  input: SendCheckInReminderEmailInput
): Promise<{ sent: boolean; error?: string }> {
  const apiKey = config.RESEND_API_KEY.trim();
  if (!apiKey) {
    return { sent: false, error: "RESEND_API_KEY not configured" };
  }

  const safeBrand = escapeHtml(input.brandName);
  const safeName = escapeHtml(input.recipientName || "there");
  const safeTitle = escapeHtml(input.checkInTitle);
  const safeColor = /^#[0-9a-fA-F]{6}$/.test(input.primaryColorHex) ? input.primaryColorHex : "#34D399";
  const safeUrl = escapeHtml(input.checkInUrl);

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#111112;color:#F5F5F7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#111112;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:500px;background:#19191B;border:1px solid #2E2E32;border-radius:20px;padding:28px;">
            <tr>
              <td style="font-size:18px;font-weight:700;color:#F5F5F7;padding-bottom:12px;">
                ${safeBrand}
              </td>
            </tr>
            <tr>
              <td style="font-size:15px;line-height:1.55;color:#D4D4D8;padding-bottom:20px;">
                Hi ${safeName},<br/><br/>
                Friendly reminder to complete your <strong>${safeTitle}</strong> in your ${safeBrand} portal today. It takes less than a minute and helps your trainer tailor your sessions.
              </td>
            </tr>
            <tr>
              <td align="center" style="padding-bottom:22px;">
                <a href="${safeUrl}" style="display:inline-block;background:${safeColor};color:#111112;text-decoration:none;font-weight:700;font-size:15px;padding:13px 28px;border-radius:999px;">
                  Open ${safeTitle}
                </a>
              </td>
            </tr>
            <tr>
              <td style="font-size:12px;line-height:1.5;color:#71717A;border-top:1px solid #242427;padding-top:16px;">
                If the button doesn&rsquo;t open, copy and paste this link into your browser:<br/>
                <span style="word-break:break-all;color:#A1A1AA;">${safeUrl}</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `${input.brandName} — ${input.checkInTitle} Reminder`,
    "",
    `Hi ${input.recipientName || "there"},`,
    "",
    `Friendly reminder to complete your ${input.checkInTitle} today:`,
    input.checkInUrl,
  ].join("\n");

  const fromEmailMatch = config.EMAIL_FROM.match(/<([^>]+)>/);
  const fromAddress = fromEmailMatch ? fromEmailMatch[1] : config.EMAIL_FROM;
  const cleanDisplayName = input.brandName.replace(/["<>]/g, "").trim() || "TrainEngine";

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${cleanDisplayName} <${fromAddress}>`,
        to: [input.to],
        subject: `Reminder: ${input.checkInTitle} — ${input.brandName}`,
        html,
        text,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { sent: false, error: `Resend HTTP ${res.status}: ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : "Email request failed" };
  }
}
