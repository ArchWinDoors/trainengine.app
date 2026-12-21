import { TRAINER_LANDING_FEATURE_BLOCKS } from "@trainengine/shared";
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
              src="/brand/trainengine-dark.svg"
              alt="TrainEngine"
              className="h-9 sm:h-10 w-auto object-contain shrink-0"
            />
          </a>

          <nav aria-label="Site navigation" className="hidden md:flex items-center gap-6">
            <a
              href="#features"
              className="text-[15px] font-semibold text-on-surface-secondary hover:text-on-surface transition-colors"
            >
              Features
            </a>
            <a
              href="#apps"
              className="text-[15px] font-semibold text-on-surface-secondary hover:text-on-surface transition-colors"
            >
              Mobile Apps
            </a>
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
              White-Label Coaching SaaS · Web, iOS &amp; Android
            </span>

            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-on-surface leading-[1.1] text-balance">
              Your coaching brand. Our training engine.
            </h1>

            <p className="text-[15px] lg:text-base text-on-surface-secondary max-w-prose leading-relaxed text-pretty">
              Give every client a custom-branded workout, nutrition, habit, and health-sync app on
              your own domain—complete with touch-signed onboarding waivers, AI-assisted workout
              plans, barcode &amp; photo nutrition logging, and real-time trainer feedback.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={consoleLink}
                className="inline-flex items-center justify-center gap-2 h-[52px] px-7 rounded-full bg-primary hover:bg-primary-hover active:bg-primary-pressed text-on-primary text-[15px] font-semibold transition-colors"
              >
                <span>Get Started</span>
                <Icon name="arrow_forward" size={18} />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center justify-center gap-2 h-[52px] px-6 rounded-full bg-surface-card hover:bg-surface-card-elevated text-on-surface border border-outline-subtle text-[15px] font-semibold transition-colors"
              >
                <span>Explore Features</span>
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-outline-subtle max-w-2xl">
              <div className="flex flex-col gap-1">
                <span className="text-lg font-semibold text-on-surface tabular-nums">250+</span>
                <span className="text-xs text-on-surface-secondary">Exercises &amp; Demos</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-lg font-semibold text-on-surface tabular-nums">1,000+</span>
                <span className="text-xs text-on-surface-secondary">Curated Foods + AI</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-lg font-semibold text-primary">iOS &amp; Android</span>
                <span className="text-xs text-on-surface-secondary">Native Health Sync</span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-lg font-semibold text-on-surface">Custom SSL</span>
                <span className="text-xs text-on-surface-secondary">Your own domain</span>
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
                    <span className="text-base font-semibold leading-tight">Ascend Training</span>
                    <span className="font-mono text-xs text-on-surface-secondary">
                      ascend.trainengine.app
                    </span>
                  </div>
                </div>
                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-success-tint text-success text-xs font-medium">
                  SSL Active
                </span>
              </header>

              {/* Crisp White Anatomical Media Stage Preview */}
              <div className="bg-surface-media-stage rounded-2xl aspect-[16/10] flex items-center justify-center relative overflow-hidden">
                <video
                  src="https://cdn.trainengine.app/exercises/benchpress-bar/v1797304204/demo.mp4"
                  autoPlay
                  loop
                  muted
                  playsInline
                  aria-label="Barbell Bench Press exercise demonstration"
                  className="w-full h-full object-contain"
                />
                <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-pill-active/90 backdrop-blur text-on-surface text-xs font-medium">
                  <Icon name="play_circle" size={16} className="text-primary" />
                  Barbell Bench Press · 4 × 8 · RIR 2
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-medium text-on-surface-secondary">AI Plan</span>
                  <span className="text-sm font-semibold text-primary">Ready</span>
                </div>
                <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-medium text-on-surface-secondary">Health Sync</span>
                  <span className="text-sm font-semibold tabular-nums">9,420 steps</span>
                </div>
                <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3 flex flex-col gap-0.5">
                  <span className="text-[11px] font-medium text-on-surface-secondary">Macros</span>
                  <span className="text-sm font-semibold tabular-nums">152g P</span>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Core Coaching & Client Features Grid */}
        <section
          id="features"
          aria-labelledby="features-heading"
          className="border-t border-outline-subtle bg-surface-card"
        >
          <div className="max-w-[1280px] mx-auto px-4 lg:px-6 py-14 lg:py-20 flex flex-col gap-8">
            <div className="flex flex-col gap-2 max-w-2xl">
              <span className="text-xs font-semibold uppercase tracking-widest text-primary">
                Everything Modern Coaches Need
              </span>
              <h2 id="features-heading" className="text-2xl sm:text-3xl font-bold tracking-tight">
                From first inquiry to daily progress — automated
              </h2>
              <p className="text-[15px] text-on-surface-secondary leading-relaxed">
                Every workflow is built to save coaches hours each week while making logging
                effortless for clients.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {TRAINER_LANDING_FEATURE_BLOCKS.map((feat) => (
                <article
                  key={feat.id}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-[20px] p-6 flex flex-col gap-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border flex items-center justify-center text-primary">
                      <Icon name={feat.icon} size={20} />
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-card border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary">
                      {feat.statusTag ?? feat.badge}
                    </span>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-base font-bold tracking-tight">{feat.title}</h3>
                    <p className="text-sm text-on-surface-secondary leading-relaxed">
                      {feat.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Native iOS & Android App Builds + Reciprocal Health Sync */}
        <section
          id="apps"
          aria-labelledby="apps-heading"
          className="border-t border-outline-subtle"
        >
          <div className="max-w-[1280px] mx-auto px-4 lg:px-6 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 flex flex-col gap-4">
              <span className="inline-flex items-center self-start gap-1.5 px-3 py-1 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold">
                <Icon name="smartphone" size={15} />
                Native Mobile Apps · Rolling Out Now
              </span>
              <h2 id="apps-heading" className="text-2xl sm:text-3xl font-bold tracking-tight">
                Native iOS &amp; Android apps with two-way Health Sync
              </h2>
              <p className="text-[15px] text-on-surface-secondary leading-relaxed">
                Clients can train instantly in their browser or install the native TrainEngine
                mobile companion app—automatically discovering your branded studio by email and
                syncing natively with Apple Health and Samsung Health / Health Connect.
              </p>
              <ul className="space-y-2 text-sm text-on-surface-secondary pt-1">
                <li className="flex items-start gap-2">
                  <Icon name="check_circle" size={18} className="text-primary shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-on-surface">Apple Health &amp; Samsung Health Sync:</strong>{" "}
                    Pull daily steps, body weight, body fat, and workouts automatically.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="check_circle" size={18} className="text-primary shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-on-surface">Reciprocal Watch Sync (Upcoming):</strong>{" "}
                    Sync strength &amp; cardio sessions logged on Apple Watch or Galaxy Watch back
                    into TrainEngine and vice versa.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="check_circle" size={18} className="text-primary shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-on-surface">Camera Barcode &amp; AI Meal Scan:</strong>{" "}
                    Native camera access for instant barcode lookup and meal photo macro estimation.
                  </span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-surface-card border border-outline-subtle rounded-[22px] p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-11 h-11 rounded-2xl bg-primary-tint text-primary flex items-center justify-center">
                    <Icon name="phone_iphone" size={24} />
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-warning/15 border border-warning/35 text-warning text-[11px] font-semibold">
                    App Store Review
                  </span>
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold">iOS App + Apple Health</h3>
                  <p className="text-xs text-on-surface-secondary leading-relaxed">
                    Native HealthKit permissions, Face ID / Apple Sign-In, haptics, and Studio
                    Discovery for iPhone.
                  </p>
                </div>
                <span className="text-[11px] font-mono text-on-surface-muted">
                  iOS 16+ · HealthKit · PWA Ready Today
                </span>
              </div>

              <div className="bg-surface-card border border-outline-subtle rounded-[22px] p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-11 h-11 rounded-2xl bg-primary-tint text-primary flex items-center justify-center">
                    <Icon name="android" size={24} />
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-primary-tint border border-primary-border text-primary text-[11px] font-semibold">
                    Google Play Testing
                  </span>
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold">Android + Health Connect</h3>
                  <p className="text-xs text-on-surface-secondary leading-relaxed">
                    Seamless Samsung Health &amp; Google Health Connect sync, Google Sign-In, and
                    native barcode camera scanning.
                  </p>
                </div>
                <span className="text-[11px] font-mono text-on-surface-muted">
                  Android 10+ · Health Connect · PWA Ready Today
                </span>
              </div>
            </div>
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
                    Dark-first gym set logger with rest timers, RIR tracking, muscle heat maps,
                    barcode &amp; AI nutrition logging, daily habits, and Health Sync—branded with
                    your logo and accent color.
                  </p>
                </div>
                <span className="font-mono text-xs text-primary">
                  Mobile App · Workouts · Nutrition · Habits · Health Sync
                </span>
              </article>

              <article className="bg-surface-card-elevated border border-outline-subtle rounded-[20px] p-6 flex flex-col justify-between gap-5">
                <div className="flex flex-col gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-primary-tint flex items-center justify-center text-primary">
                    <Icon name="dashboard_customize" size={20} />
                  </div>
                  <h3 className="text-lg font-semibold">Trainer Console &amp; AI Plan Builder</h3>
                  <p className="text-sm text-on-surface-secondary leading-relaxed">
                    Onboard clients with digital waivers, generate AI Plans from their intake, pair
                    male &amp; female anatomical demos with your own technique videos, and manage
                    everyone from Client 360°.
                  </p>
                </div>
                <span className="font-mono text-xs text-primary">
                  Desktop Console · Onboarding · AI Plan · Client 360°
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
                Your custom domain &amp; studio website, live in minutes
              </h2>
              <p className="text-[15px] text-on-surface-secondary leading-relaxed">
                Point a single CNAME record to TrainEngine. We host your branded light/dark studio
                landing page, provision SSL automatically, and let clients sign in at your URL, not
                ours.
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
                <span className="font-mono text-xs text-on-surface">Hosted Landing Page</span>
                <span className="font-mono text-xs text-on-surface-secondary">
                  Dual Light/Dark Logos + Feature Blocks
                </span>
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
              src="/brand/trainengine-sq-dark.svg"
              alt="TrainEngine"
              className="w-7 h-7 rounded-md object-contain"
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
              href="#features"
              className="text-xs font-medium text-on-surface-secondary hover:text-on-surface"
            >
              Features
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
