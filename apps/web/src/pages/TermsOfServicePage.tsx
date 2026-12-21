import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";

export function TermsOfServicePage() {
  const { tenant } = useApp();
  const isPlatform = !tenant || tenant.mode === "platform" || tenant.mode === "auth";
  const brandName = isPlatform ? "TrainEngine" : tenant.brandName;
  const effectiveDate = "December 14, 2026";

  useEffect(() => {
    document.title = `Terms of Service — ${brandName}`;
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
            <Link to="/privacy" className="text-on-surface-secondary hover:text-on-surface">
              Privacy Policy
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
              <Icon name="description" size={14} />
              <span>Terms of Service</span>
            </span>
            <h1 className="text-3xl font-bold tracking-tight mt-1">Terms of Service</h1>
            <p className="text-xs font-mono text-on-surface-muted">
              Effective Date: {effectiveDate} · Applies to trainengine.app and connected white-label trainer portals
            </p>
          </div>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">1. Acceptance of Terms</h2>
            <p>
              By accessing or using TrainEngine (<span className="font-mono text-on-surface">trainengine.app</span>
              ) or any white-label personal training portal powered by TrainEngine (collectively, the
              &ldquo;Service&rdquo;), you agree to be bound by these Terms of Service and our{" "}
              <Link to="/privacy" className="text-primary underline underline-offset-2">
                Privacy Policy
              </Link>
              . If you do not agree to these Terms, please do not use the Service.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">2. Description of the Service</h2>
            <p>
              TrainEngine provides white-label training software enabling independent Personal Trainers
              (&ldquo;Trainers&rdquo;) to manage workout plans, exercise demonstrations, habit and nutrition
              goals, client check-ins, and progress tracking for their clients (&ldquo;Clients&rdquo;) under a
              Trainer&apos;s own brand and domain. TrainEngine provides the software platform only and is not a
              party to the training relationship or service agreement between a Trainer and their Clients.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">
              3. Accounts, Invitations &amp; Google OAuth
            </h2>
            <ul className="list-disc pl-5 flex flex-col gap-1.5">
              <li>
                You must provide accurate account information and keep your login credentials confidential. You
                are responsible for all activity occurring under your account.
              </li>
              <li>
                You may authenticate using email/password or a supported third-party identity provider such as
                Google OAuth. By using Google Sign-In, you authorize TrainEngine to access your basic Google
                account profile (<span className="font-mono text-on-surface">openid</span>,{" "}
                <span className="font-mono text-on-surface">email</span>,{" "}
                <span className="font-mono text-on-surface">profile</span>) as detailed in our Privacy Policy.
              </li>
              <li>
                Client accounts are scoped to the Trainer studio that invited or registered them.
              </li>
            </ul>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">4. Health &amp; Fitness Disclaimer</h2>
            <p>
              All workout plans, exercise instructions, habit targets, nutrition guidelines, and training notes
              delivered through the Service are provided for informational and fitness training purposes only
              and do <strong className="text-on-surface">not</strong> constitute medical advice, diagnosis, or
              treatment. Physical exercise carries inherent risks of injury. You should consult a qualified
              physician before beginning any new exercise or nutrition program and stop immediately if you
              experience pain, dizziness, or discomfort.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">
              5. Trainer Responsibilities &amp; Acceptable Use
            </h2>
            <p>Trainers and Clients agree not to:</p>
            <ul className="list-disc pl-5 flex flex-col gap-1.5">
              <li>
                Upload unlawful, infringing, harmful, or deceptive content, including unauthorized copyrighted
                media or malicious links.
              </li>
              <li>
                Attempt to bypass tenant isolation, probe or disrupt server infrastructure, scrape data, or
                access another Trainer&apos;s or Client&apos;s account.
              </li>
              <li>
                Use custom domains that infringe third-party trademarks or misrepresent affiliation with
                TrainEngine.
              </li>
            </ul>
            <p>
              Trainers are solely responsible for their professional certifications, client training advice,
              linked third-party YouTube technique videos, and compliance with applicable privacy laws regarding
              their Clients.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">6. Intellectual Property &amp; User Content</h2>
            <p>
              TrainEngine retains all rights to the platform software, interface design, and global exercise
              library assets. Trainers retain ownership of their custom brand assets, workout plans, and
              training notes; Clients retain ownership of their logged progress data and uploaded photos. You
              grant TrainEngine a limited license to host, process, and display your content solely to deliver
              the Service to you and your connected Trainer or Clients.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">
              7. Availability, Suspension &amp; Termination
            </h2>
            <p>
              We strive to keep the Service reliable and available, but scheduled maintenance or unforeseen
              outages may occur. We reserve the right to suspend or terminate accounts that violate these Terms
              or jeopardize platform security. You may stop using the Service and request account deletion at
              any time.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">8. Limitation of Liability</h2>
            <p>
              To the maximum extent permitted by law, the Service is provided &ldquo;as is&rdquo; and &ldquo;as
              available&rdquo; without warranties of any kind. TrainEngine shall not be liable for any indirect,
              incidental, special, or consequential damages, or for any physical injury or health outcome
              resulting from workouts or nutrition plans followed through the Service.
            </p>
          </section>

          <section className="flex flex-col gap-2.5 text-sm text-on-surface-secondary leading-relaxed">
            <h2 className="text-lg font-semibold text-on-surface">9. Changes &amp; Contact</h2>
            <p>
              We may update these Terms from time to time and will post the revised effective date on this page.
              Questions regarding these Terms can be sent to{" "}
              <a
                href="mailto:support@trainengine.app"
                className="text-primary underline underline-offset-2 font-mono"
              >
                support@trainengine.app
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
            <Link to="/privacy" className="hover:text-on-surface">
              Privacy Policy
            </Link>
            <Link to="/terms" className="text-primary font-semibold">
              Terms of Service
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
