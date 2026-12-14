import React from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";

export function LandingPage() {
  const { user } = useApp();

  const consoleLink =
    user?.role === "platform_admin"
      ? "/platform"
      : user?.role === "trainer"
      ? "/admin"
      : user?.role === "client"
      ? "/app"
      : "/login";

  return (
    <div className="min-h-dvh flex flex-col bg-surface text-on-surface">
      {/* Top Navigation Bar */}
      <header className="border-b border-outline-subtle bg-surface/95 backdrop-blur sticky top-0 z-20">
        <div className="max-w-[1280px] mx-auto h-[72px] px-4 lg:px-6 flex items-center justify-between gap-4">
          <a href="#top" className="flex items-center gap-3 shrink-0">
            <img
              src="/brand/trainengine-dark.jpeg"
              alt="TrainEngine logo"
              className="w-10 h-10 rounded-xl object-cover border border-outline-subtle shrink-0"
            />
            <div className="flex flex-col">
              <span className="text-lg font-semibold tracking-tight leading-tight">TrainEngine</span>
              <span className="font-mono text-xs text-on-surface-secondary">trainengine.app</span>
            </div>
          </a>

          <nav aria-label="Site navigation" className="hidden md:flex items-center gap-6">
            <a
              href="#platform"
              className="text-[15px] font-semibold text-on-surface-secondary hover:text-on-surface transition-colors"
            >
              Platform
            </a>
            <a
              href="#whitelabel"
              className="text-[15px] font-semibold text-on-surface-secondary hover:text-on-surface transition-colors"
            >
              White-Label
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={consoleLink}
              className="inline-flex items-center justify-center h-10 px-4 rounded-full bg-surface-card-header hover:bg-surface-pill-glass text-on-surface border border-outline-subtle text-sm font-semibold transition-colors"
            >
              {user ? "Open Console" : "Sign In"}
            </Link>
            <Link
              to={consoleLink}
              className="inline-flex items-center justify-center h-10 px-4 rounded-full bg-primary hover:bg-primary-hover active:bg-primary-pressed text-on-primary text-sm font-semibold transition-colors"
            >
              Launch Your Hub
            </Link>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1 flex flex-col">
        {/* Hero Section */}
        <section
          aria-label="Hero"
          className="max-w-[1280px] w-full mx-auto px-4 lg:px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center"
        >
          <div className="lg:col-span-7 flex flex-col gap-5">
            <span className="inline-flex items-center self-start gap-1.5 px-3 py-1 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-medium">
              <Icon name="bolt" size={16} filled />
              White-Label Coaching SaaS
            </span>

            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-on-surface leading-[1.1] text-balance">
              Your coaching brand. Our training engine.
            </h1>

            <p className="text-[15px] lg:text-base text-on-surface-secondary max-w-prose leading-relaxed text-pretty">
              Give every client a custom-branded workout, habit, and nutrition app on your own
              domain—while you build workout plans, attach YouTube technique cues, and review check-ins
              from one calm console.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={consoleLink}
                className="inline-flex items-center justify-center gap-2 h-[52px] px-7 rounded-full bg-primary hover:bg-primary-hover active:bg-primary-pressed text-on-primary text-[15px] font-semibold transition-colors"
              >
                <span>Get Started</span>
                <Icon name="arrow_forward" size={18} />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 h-[52px] px-6 rounded-full bg-surface-card hover:bg-surface-card-elevated text-on-surface border border-outline-subtle text-[15px] font-semibold transition-colors"
              >
                <span>Admin Sign In</span>
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-5 border-t border-outline-subtle max-w-lg">
              <div className="flex flex-col gap-1">
                <span className="text-lg font-semibold text-on-surface tabular-nums">48+</span>
                <span className="text-sm text-on-surface-secondary">Anatomical loops</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-lg font-semibold text-on-surface">Custom SSL</span>
                <span className="text-sm text-on-surface-secondary">Your domain</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-lg font-semibold text-primary tabular-nums">92%</span>
                <span className="text-sm text-on-surface-secondary">Avg adherence</span>
              </div>
            </div>
          </div>

          {/* Hero Right: Live White-Label Preview Card */}
          <div className="lg:col-span-5">
            <article className="bg-surface-card border border-outline-subtle rounded-3xl p-5 flex flex-col gap-4">
              <header className="flex items-center justify-between gap-3 pb-3.5 border-b border-outline-subtle">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-primary-tint border border-primary-border flex items-center justify-center text-primary shrink-0">
                    <Icon name="bolt" size={18} filled />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-base font-semibold leading-tight">Apex Coaching</span>
                    <span className="font-mono text-xs text-on-surface-secondary">
                      apex.trainengine.app
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-tint text-success text-xs font-medium">
                  SSL Active
                </span>
              </header>

              {/* Crisp White Anatomical Media Stage Preview */}
              <div className="bg-surface-media-stage rounded-2xl h-44 flex flex-col items-center justify-center p-4 relative overflow-hidden">
                <div className="flex items-center gap-3 text-surface">
                  <div className="w-14 h-14 rounded-2xl bg-[#111112]/5 flex items-center justify-center">
                    <Icon name="fitness_center" size={34} className="text-[#111112]" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#71717A]">
                      Anatomical Demo + Coach Video
                    </div>
                    <div className="text-lg font-bold text-[#111112]">Goblet Squat</div>
                    <div className="text-xs text-[#52525B]">Quads · Glutes · Core</div>
                  </div>
                </div>
                <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-pill-active/90 text-on-surface text-xs font-medium">
                  <Icon name="play_circle" size={16} className="text-primary" />
                  Goblet Squat · 4 × 10 · RIR 2
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5 flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Client Streak</span>
                  <span className="text-lg font-semibold tabular-nums">88 Days</span>
                </div>
                <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5 flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Last Check-In</span>
                  <span className="text-lg font-semibold text-primary tabular-nums">Energy 4/5</span>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Platform Architecture Section */}
        <section
          id="platform"
          aria-labelledby="platform-heading"
          className="border-t border-outline-subtle bg-surface-card"
        >
          <div className="max-w-[1280px] mx-auto px-4 lg:px-6 py-12 lg:py-16 flex flex-col gap-6">
            <div className="flex flex-col gap-1.5 max-w-2xl">
              <h2 id="platform-heading" className="text-2xl font-bold tracking-tight">
                Built for both sides of coaching
              </h2>
              <p className="text-[15px] text-on-surface-secondary">
                One unified system connecting your desktop programming console to your clients&apos;
                mobile gym experience.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
              <article className="bg-surface-card-elevated border border-outline-subtle rounded-[20px] p-6 flex flex-col justify-between gap-5">
                <div className="flex flex-col gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-primary-tint flex items-center justify-center text-primary">
                    <Icon name="smartphone" size={20} />
                  </div>
                  <h3 className="text-lg font-semibold">Distraction-Free Client App</h3>
                  <p className="text-sm text-on-surface-secondary leading-relaxed">
                    Dark-first gym set logger with rest timers, RIR tracking, daily habits, macro
                    donuts, and Vault coaching guides—branded with your logo and accent color.
                  </p>
                </div>
                <span className="font-mono text-xs text-primary">
                  Mobile PWA · Offline-ready set logging
                </span>
              </article>

              <article className="bg-surface-card-elevated border border-outline-subtle rounded-[20px] p-6 flex flex-col justify-between gap-5">
                <div className="flex flex-col gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-primary-tint flex items-center justify-center text-primary">
                    <Icon name="dashboard_customize" size={20} />
                  </div>
                  <h3 className="text-lg font-semibold">Trainer Console &amp; Plan Builder</h3>
                  <p className="text-sm text-on-surface-secondary leading-relaxed">
                    Program multi-section workouts, pair anatomical animations with your own YouTube
                    technique videos, and triage post-workout check-ins in seconds.
                  </p>
                </div>
                <span className="font-mono text-xs text-primary">
                  Desktop Console · Client 360° &amp; Invite Links
                </span>
              </article>
            </div>
          </div>
        </section>

        {/* White-Label Domain Section */}
        <section
          id="whitelabel"
          aria-labelledby="whitelabel-heading"
          className="border-t border-outline-subtle"
        >
          <div className="max-w-[1280px] mx-auto px-4 lg:px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-6 flex flex-col gap-3">
              <h2 id="whitelabel-heading" className="text-2xl font-bold tracking-tight">
                Your custom domain, live in minutes
              </h2>
              <p className="text-[15px] text-on-surface-secondary leading-relaxed">
                Point a single CNAME record to TrainEngine. We automatically provision Nginx routing
                and Let&apos;s Encrypt SSL so clients log in at your URL, not ours.
              </p>
            </div>

            <div className="lg:col-span-6 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-outline-subtle pb-3">
                <span className="text-xs font-medium text-on-surface-secondary">
                  Tenant Domain Routing
                </span>
                <span className="text-xs font-semibold text-success">Verified</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-1">
                <span className="font-mono text-xs text-on-surface">CNAME app.apexcoaching.io</span>
                <span className="font-mono text-xs text-primary">→ proxy.trainengine.app</span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="font-mono text-xs text-on-surface">Brand Primary Token</span>
                <span className="font-mono text-xs text-on-surface-secondary">Athletic Emerald</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-outline-subtle bg-surface-card">
        <div className="max-w-[1280px] mx-auto px-4 lg:px-6 py-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/brand/trainengine-dark.jpeg"
              alt="TrainEngine"
              className="w-7 h-7 rounded-md object-cover border border-outline-subtle"
            />
            <span className="text-xs font-medium text-on-surface-secondary">
              TrainEngine · trainengine.app
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link
              to="/privacy"
              className="text-xs font-medium text-on-surface-secondary hover:text-on-surface"
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms"
              className="text-xs font-medium text-on-surface-secondary hover:text-on-surface"
            >
              Terms of Service
            </Link>
            <Link
              to="/login"
              className="text-xs font-medium text-on-surface-secondary hover:text-on-surface"
            >
              Admin Login
            </Link>
            <a
              href="#platform"
              className="text-xs font-medium text-on-surface-secondary hover:text-on-surface"
            >
              Platform
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
