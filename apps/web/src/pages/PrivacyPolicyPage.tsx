import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";

export function PrivacyPolicyPage() {
  const { tenant } = useApp();
  const isPlatform = !tenant || tenant.mode === "platform" || tenant.mode === "auth";
  const brandName = isPlatform ? "TrainEngine" : tenant.brandName;
  const effectiveDate = "December 14, 2026";

  useEffect(() => {
    document.title = `Privacy Policy — ${brandName}`;
  }, [brandName]);

  return (
    <div className="min-h-dvh bg-surface text-on-surface flex flex-col">
      <header className="border-b border-outline-subtle bg-surface">
        <div className="max-w-[920px] mx-auto h-[72px] px-5 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 shrink-0">
            {isPlatform ? (
              <img
                src="/brand/trainengine-dark.svg"
                alt="TrainEngine"
                className="h-8 w-auto object-contain"
              />
            ) : tenant?.logoUrl ? (
              <img src={tenant.logoUrl} alt={brandName} className="h-10 max-w-[180px] object-contain" />
            ) : tenant?.iconUrl ? (
              <>
                <img src={tenant.iconUrl} alt={brandName} className="w-9 h-9 rounded-lg object-contain" />
                <span className="text-base font-bold tracking-tight">{brandName}</span>
              </>
            ) : (
              <span className="text-base font-bold tracking-tight">{brandName}</span>
            )}
          </Link>

          <div className="flex items-center gap-4 text-xs font-medium">
            <Link to="/terms" className="text-on-surface-secondary hover:text-on-surface">
              Terms of Service
            </Link>
            <Link
              to="/login"
              className="h-9 px-4 rounded-full bg-surface-card border border-outline-subtle hover:border-outline-strong text-on-surface inline-flex items-center gap-1.5"
            >
              <Icon name="arrow_back" size={15} />
              <span>Sign In</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[920px] w-full mx-auto px-5 py-10 lg:py-14">
        <article className="bg-surface-card border border-outline-subtle rounded-[24px] p-6 sm:p-10 flex flex-col gap-8">
          <div className="border-b border-outline-subtle pb-6 flex flex-col gap-2">
            <span className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold">
              <Icon name="shield" size={14} />
              <span>Privacy Policy</span>
            </span>
            <h1 className="text-3xl font-bold tracking-tight mt-1">Privacy Policy</h1>
            <p className="text-xs font-mono text-on-surface-muted">
              Effective Date: {effectiveDate} · Applies to trainengine.app and connected white-label trainer portals
            </p>
          </div>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">1. Overview</h2>
            <p>
              TrainEngine (<span className="font-mono text-on-surface">trainengine.app</span>) operates a
              multi-tenant white-label personal training platform used by independent Personal Trainers
              (&ldquo;Trainers&rdquo;) and their registered training clients (&ldquo;Clients&rdquo;). When you
              access a Trainer&apos;s branded portal (for example,{" "}
              <span className="font-mono text-on-surface">*.trainengine.app</span> or a Trainer&apos;s custom
              domain), TrainEngine acts as the technical service provider hosting the application on behalf of
              your Trainer.
            </p>
            <p>
              This Privacy Policy explains what information we collect—including data received when you sign in
              using Google OAuth—how we use and protect it, and the rights you have over your personal data.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">
              2. Google OAuth &amp; Google User Data Disclosure
            </h2>
            <p>
              TrainEngine offers &ldquo;Continue with Google&rdquo; authentication via{" "}
              <span className="font-mono text-on-surface">auth.trainengine.app</span> so Trainers and Clients
              can securely sign in without managing a separate password.
            </p>
            <ul className="list-disc pl-5 flex flex-col gap-1.5">
              <li>
                <strong className="text-on-surface">Scopes Requested:</strong> We request only basic sign-in
                identity scopes (<span className="font-mono text-on-surface">openid</span>,{" "}
                <span className="font-mono text-on-surface">email</span>, and{" "}
                <span className="font-mono text-on-surface">profile</span>). We do not request access to Gmail,
                Google Drive, Google Calendar, Google Fit, Contacts, or any other sensitive or restricted Google
                API scopes.
              </li>
              <li>
                <strong className="text-on-surface">Data Accessed:</strong> Your Google account ID (subject
                identifier), email address, display name, and profile picture URL.
              </li>
              <li>
                <strong className="text-on-surface">How We Use Google Data:</strong> Exclusively to verify your
                identity, link your Google account to your invited or registered TrainEngine profile, display
                your name and avatar inside your training workspace, and maintain an authenticated session.
              </li>
              <li>
                <strong className="text-on-surface">Limited Use &amp; No Sharing for Advertising:</strong>{" "}
                TrainEngine&apos;s use and transfer of information received from Google APIs strictly adheres to
                the{" "}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline underline-offset-2"
                >
                  Google API Services User Data Policy
                </a>
                , including the Limited Use requirements. We never sell Google user data, never use it for
                targeted advertising, and never use it to train generalized AI or machine-learning models.
              </li>
              <li>
                <strong className="text-on-surface">Revoking Access:</strong> You may revoke TrainEngine&apos;s
                Google OAuth access at any time from your{" "}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary underline underline-offset-2"
                >
                  Google Account Permissions
                </a>{" "}
                page.
              </li>
            </ul>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">3. Information We Collect</h2>
            <ul className="list-disc pl-5 flex flex-col gap-1.5">
              <li>
                <strong className="text-on-surface">Account &amp; Profile Details:</strong> Name, email address,
                encrypted password hash (if using email/password login), profile avatar, timezone, and optional
                fitness profile metadata (such as height, date of birth, or goal summary).
              </li>
              <li>
                <strong className="text-on-surface">Training &amp; Fitness Logs:</strong> Assigned workout plans,
                logged sets/reps/weights/RIR, habit completions, daily step logs, nutrition and macro logs,
                weekly check-in responses, progress photos you choose to upload, and messages or training notes
                exchanged with your Trainer.
              </li>
              <li>
                <strong className="text-on-surface">Technical &amp; Security Data:</strong> Session tokens
                stored in <span className="font-mono text-on-surface">HttpOnly</span> cookies, login timestamps,
                and standard server access logs (IP address, browser user agent, requested hostname) used solely
                for security, tenant routing, and troubleshooting.
              </li>
            </ul>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">
              4. Multi-Tenant Isolation &amp; How Data Is Shared
            </h2>
            <p>
              Every Trainer operates in an isolated tenant workspace enforced at the database layer using
              PostgreSQL Row-Level Security (RLS). Your training data is visible only to you and the Personal
              Trainer whose studio you belong to—never to other Trainers or unrelated Clients.
            </p>
            <p>We share data only with essential infrastructure providers required to operate the service:</p>
            <ul className="list-disc pl-5 flex flex-col gap-1.5">
              <li>
                <strong className="text-on-surface">Google LLC:</strong> OAuth 2.0 authentication (if you choose
                Sign in with Google) and privacy-enhanced YouTube video embeds (
                <span className="font-mono text-on-surface">youtube-nocookie.com</span>) when you click to play
                a Trainer&apos;s technique video.
              </li>
              <li>
                <strong className="text-on-surface">Cloudflare:</strong> DNS routing, DDoS protection, TLS edge
                delivery, and media asset CDN hosting for exercise demonstrations.
              </li>
            </ul>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">5. Data Security &amp; Retention</h2>
            <p>
              All traffic is encrypted in transit via HTTPS/TLS. Passwords are salted and hashed with{" "}
              <span className="font-mono text-on-surface">scrypt</span>, authentication cookies use{" "}
              <span className="font-mono text-on-surface">HttpOnly</span>,{" "}
              <span className="font-mono text-on-surface">Secure</span>, and{" "}
              <span className="font-mono text-on-surface">SameSite=Lax</span> flags, and tenant boundaries are
              enforced via database Row-Level Security.
            </p>
            <p>
              We retain your account and training history for as long as your account remains active with your
              Trainer, or as needed to comply with legal obligations. When you or your Trainer request account
              deletion, your personal profile, OAuth tokens, and training logs are permanently removed from our
              active database and purged from encrypted backups on their normal rotation schedule (within 30
              days).
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">6. Your Privacy Rights &amp; Data Deletion</h2>
            <p>
              Depending on your jurisdiction, you have the right to access, correct, export, or delete your
              personal data, and to withdraw consent for optional processing. Clients can update their profile
              in-app or ask their Personal Trainer or TrainEngine Support to export or permanently delete their
              account.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">7. Children&apos;s Privacy</h2>
            <p>
              TrainEngine is not directed to individuals under 16 years of age (or the applicable age of digital
              consent in your region), and we do not knowingly collect personal data from children without
              verifiable parental consent.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">8. Contact Us</h2>
            <p>
              For privacy inquiries, Google OAuth data requests, or account deletion requests, please contact
              TrainEngine Privacy Support at{" "}
              <a
                href="mailto:privacy@trainengine.app"
                className="text-primary underline underline-offset-2 font-mono"
              >
                privacy@trainengine.app
              </a>
              .
            </p>
          </section>
        </article>
      </main>

      <footer className="border-t border-outline-subtle bg-surface-card">
        <div className="max-w-[920px] mx-auto px-5 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-on-surface-secondary">
          <span>© {new Date().getFullYear()} TrainEngine · trainengine.app</span>
          <div className="flex items-center gap-5">
            <Link to="/privacy" className="text-primary font-semibold">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-on-surface">
              Terms of Service
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
