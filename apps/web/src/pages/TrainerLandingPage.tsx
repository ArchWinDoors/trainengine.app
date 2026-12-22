import {
  TRAINER_LANDING_FEATURE_BLOCKS,
  type TrainerLandingService,
} from "@trainengine/shared";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";

const DEFAULT_SERVICES: TrainerLandingService[] = [
  {
    badge: "Training",
    title: "Custom Workout Plans",
    description:
      "Structured strength, conditioning, and mobility programming built around your goals, schedule, and equipment.",
  },
  {
    badge: "Accountability",
    title: "Habits & Check-Ins",
    description:
      "Simple daily habit tracking, nutrition targets, and post-workout check-ins so you never guess what to adjust.",
  },
  {
    badge: "Training",
    title: "Technique & Progress Tracking",
    description:
      "HD exercise demos, direct training cues, and automatic 1RM and volume tracking in your own mobile portal.",
  },
];

function safeHref(url?: string): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function TrainerLandingPage() {
  const { tenant, user } = useApp();

  const brandName = tenant?.brandName ?? "Training Studio";
  const landing = tenant?.landing ?? {};
  const allowToggle = tenant?.allowThemeToggle !== false;
  const storageKey = `te_site_theme_${tenant?.slug ?? "studio"}`;

  const resolveDefaultTheme = (): "dark" | "light" => {
    const mode = tenant?.websiteTheme ?? "dark";
    if (mode === "light") return "light";
    if (mode === "system" && typeof window !== "undefined") {
      return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    return "dark";
  };

  const [siteTheme, setSiteTheme] = useState<"dark" | "light">(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (allowToggle && (saved === "light" || saved === "dark")) return saved;
    } catch {
      // Ignore storage errors
    }
    return resolveDefaultTheme();
  });

  useEffect(() => {
    if (!allowToggle) {
      setSiteTheme(resolveDefaultTheme());
      return;
    }
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === "light" || saved === "dark") {
        setSiteTheme(saved);
        return;
      }
    } catch {
      // Ignore
    }
    setSiteTheme(resolveDefaultTheme());
  }, [tenant?.websiteTheme, allowToggle, storageKey]);

  function toggleSiteTheme() {
    setSiteTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        // Ignore
      }
      return next;
    });
  }

  const isLight = siteTheme === "light";
  const activeLogoUrl = isLight
    ? (tenant?.logoLightUrl || tenant?.logoUrl || null)
    : (tenant?.logoUrl || tenant?.logoLightUrl || null);
  const activeIconUrl = isLight
    ? (tenant?.iconLightUrl || tenant?.iconUrl || null)
    : (tenant?.iconUrl || tenant?.iconLightUrl || null);
  const tagline = landing.tagline || "Personal Training & Online Training";
  const headline = landing.headline || `Train Smarter With ${brandName}`;
  const subheadline =
    landing.subheadline ||
    "Structured workout plans, habit training, and direct progress feedback — all inside your private client training portal.";
  const ctaLabel = landing.ctaLabel || (user ? "Open My Portal" : "Client Sign In");
  const primaryHref = user
    ? user.role === "trainer"
      ? "/admin"
      : user.role === "platform_admin"
        ? "/platform"
        : "/app"
    : "/login";
  const secondaryHref = safeHref(landing.secondaryCtaHref);
  const secondaryLabel = landing.secondaryCtaLabel || "Book a Consult";
  const services =
    landing.services && landing.services.length > 0 ? landing.services : DEFAULT_SERVICES;
  const activeFeatureBlocks = TRAINER_LANDING_FEATURE_BLOCKS.filter((b) =>
    (landing.featureBlocks ?? []).includes(b.id)
  );
  const instagramHref = safeHref(landing.instagramUrl);
  const youtubeHref = safeHref(landing.youtubeUrl);
  const activeSignatureUrl = isLight
    ? landing.aboutSignatureLightUrl || landing.aboutSignatureUrl
    : landing.aboutSignatureUrl || landing.aboutSignatureLightUrl;

  useEffect(() => {
    document.title = brandName;
  }, [brandName]);

  return (
    <div className={`${isLight ? "theme-light" : ""} min-h-dvh flex flex-col bg-surface text-on-surface transition-colors duration-200`}>
      {/* Top Studio Navbar */}
      <header className="border-b border-outline-subtle bg-surface/90 backdrop-blur-md sticky top-0 z-20 pt-safe">
        <div className="max-w-[1180px] mx-auto min-h-[72px] py-2 px-5 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 shrink-0 min-w-0">
            {activeLogoUrl ? (
              <img
                src={activeLogoUrl}
                alt={brandName}
                className="h-11 sm:h-12 w-auto max-w-[210px] object-contain"
              />
            ) : activeIconUrl ? (
              <>
                <img
                  src={activeIconUrl}
                  alt={brandName}
                  className="w-10 h-10 rounded-xl object-contain"
                />
                <span className="text-lg font-bold tracking-tight truncate">{brandName}</span>
              </>
            ) : (
              <>
                <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center shrink-0">
                  <Icon name="bolt" size={20} filled />
                </div>
                <span className="text-lg font-bold tracking-tight truncate">{brandName}</span>
              </>
            )}
          </Link>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {(landing.aboutBody || landing.aboutPhotoUrl) && (
              <a
                href="#about"
                className="hidden sm:inline text-sm font-medium text-on-surface-secondary hover:text-on-surface"
              >
                {landing.aboutEyebrow || "About"}
              </a>
            )}
            <a
              href="#training"
              className="hidden sm:inline text-sm font-medium text-on-surface-secondary hover:text-on-surface"
            >
              Training
            </a>
            {allowToggle && (
              <button
                type="button"
                onClick={toggleSiteTheme}
                aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
                title={isLight ? "Switch to dark theme" : "Switch to light theme"}
                className="w-10 h-10 rounded-full bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface cursor-pointer transition-colors"
              >
                <Icon name={isLight ? "dark_mode" : "light_mode"} size={19} />
              </button>
            )}
            <Link
              to={primaryHref}
              className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <span>{ctaLabel}</span>
              <Icon name="arrow_forward" size={16} />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section className="relative overflow-hidden border-b border-outline-subtle">
          {tenant?.heroBannerUrl ? (
            <div
              className="absolute inset-0 bg-cover bg-center opacity-25"
              style={{ backgroundImage: `url(${tenant.heroBannerUrl})` }}
              aria-hidden="true"
            />
          ) : (
            <div
              className="absolute inset-0 opacity-20 pointer-events-none"
              style={{
                background:
                  "radial-gradient(ellipse 70% 55% at 50% 0%, var(--brand-primary), transparent 72%)",
              }}
              aria-hidden="true"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-surface/40 via-surface/75 to-surface pointer-events-none" />

          <div className="relative max-w-[1180px] mx-auto px-5 py-16 lg:py-24 flex flex-col items-center text-center gap-6">
            {activeLogoUrl && (
              <img
                src={activeLogoUrl}
                alt={brandName}
                className="max-h-32 sm:max-h-40 w-auto max-w-[320px] object-contain"
              />
            )}

            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold tracking-wide">
              <Icon name="verified" size={14} />
              <span>{tagline}</span>
            </span>

            <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight leading-[1.08] max-w-3xl">
              {headline}
            </h1>

            <p className="text-base sm:text-lg text-on-surface-secondary max-w-2xl leading-relaxed">
              {subheadline}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to={primaryHref}
                className="h-12 px-7 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-[15px] font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <span>{ctaLabel}</span>
                <Icon name="arrow_forward" size={18} />
              </Link>

              {secondaryHref && (
                <a
                  href={secondaryHref}
                  target={secondaryHref.startsWith("http") ? "_blank" : undefined}
                  rel={secondaryHref.startsWith("http") ? "noreferrer" : undefined}
                  className="h-12 px-7 rounded-full bg-surface-card hover:bg-surface-card-elevated border border-outline text-on-surface text-[15px] font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <span>{secondaryLabel}</span>
                </a>
              )}
            </div>

            {landing.location && (
              <div className="inline-flex items-center gap-1.5 text-xs text-on-surface-muted pt-1">
                <Icon name="location_on" size={15} className="text-primary" />
                <span>{landing.location}</span>
              </div>
            )}
          </div>
        </section>

        {/* Training Pillars / Programs */}
        <section id="training" className="max-w-[1180px] mx-auto px-5 py-14 lg:py-20 flex flex-col gap-8">
          <div className="flex flex-col gap-2 max-w-2xl">
            <span className="text-xs font-semibold uppercase tracking-widest text-primary">
              Training Experience
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Everything you need in one place
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {services.map((svc, idx) => (
              <div
                key={`${svc.title}-${idx}`}
                className="bg-surface-card border border-outline-subtle rounded-[24px] p-6 flex flex-col gap-3"
              >
                {svc.badge && (
                  <span className="self-start px-2.5 py-1 rounded-full bg-primary-tint border border-primary-border text-primary text-[11px] font-semibold uppercase tracking-wider">
                    {svc.badge}
                  </span>
                )}
                <h3 className="text-lg font-bold tracking-tight">{svc.title}</h3>
                <p className="text-sm text-on-surface-secondary leading-relaxed">{svc.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Optional App Feature Showcase Blocks */}
        {(activeFeatureBlocks.length > 0 || landing.showMobileAppBadges) && (
          <section
            id="app-features"
            className="border-t border-outline-subtle bg-surface-card/45"
          >
            <div className="max-w-[1180px] mx-auto px-5 py-14 lg:py-20 flex flex-col gap-8">
              {activeFeatureBlocks.length > 0 && (
                <>
                  <div className="flex flex-col gap-2 max-w-2xl">
                    <span className="text-xs font-semibold uppercase tracking-widest text-primary">
                      Inside Your Client Portal
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                      Tools built to keep you progressing
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {activeFeatureBlocks.map((feat) => (
                      <div
                        key={feat.id}
                        className="bg-surface-card border border-outline-subtle rounded-[22px] p-6 flex flex-col gap-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center">
                            <Icon name={feat.icon} size={20} />
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary">
                            {feat.statusTag ?? feat.badge}
                          </span>
                        </div>
                        <h3 className="text-base font-bold tracking-tight">
                          {feat.title.includes("↔") ? (
                            <>
                              {feat.title.split("↔")[0]}
                              <Icon
                                name="sync"
                                size={17}
                                className="inline-block align-[-3px] text-primary mx-1"
                              />
                              {feat.title.split("↔")[1]}
                            </>
                          ) : (
                            feat.title
                          )}
                        </h3>
                        <p className="text-sm text-on-surface-secondary leading-relaxed">
                          {feat.clientDescription}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {landing.showMobileAppBadges && (
                <div className="bg-surface-card border border-outline-subtle rounded-[24px] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
                  <div className="flex items-start gap-3.5 max-w-xl">
                    <div className="w-11 h-11 rounded-2xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center shrink-0">
                      <Icon name="smartphone" size={22} />
                    </div>
                    <div>
                      <h3 className="text-base font-bold">Train Anywhere — Web, iOS &amp; Android</h3>
                      <p className="text-sm text-on-surface-secondary mt-1 leading-relaxed">
                        Access your workouts, nutrition logger, and training check-ins straight in
                        your browser or through the TrainEngine mobile app with Apple Health &amp;
                        Samsung Health sync.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="h-9 px-3.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold inline-flex items-center gap-1.5">
                      <Icon name="phone_iphone" size={16} className="text-primary" />
                      <span>iOS · Apple Health</span>
                    </span>
                    <span className="h-9 px-3.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold inline-flex items-center gap-1.5">
                      <Icon name="android" size={16} className="text-primary" />
                      <span>Android · Health Connect</span>
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* About & Contact Section */}
        {(landing.aboutBody ||
          landing.aboutPhotoUrl ||
          activeSignatureUrl ||
          landing.contactEmail ||
          instagramHref ||
          youtubeHref) && (
          <section id="about" className="border-t border-outline-subtle bg-surface-card/60">
            <div className="max-w-[1180px] mx-auto px-5 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-7 flex flex-col gap-5">
                <div className="flow-root text-center sm:text-left">
                  {/* Mobile eyebrow sits centered above the profile picture */}
                  <span className="block sm:hidden text-xs font-semibold uppercase tracking-widest text-primary mb-3">
                    {landing.aboutEyebrow || "About"}
                  </span>
                  {landing.aboutPhotoUrl && (
                    <img
                      src={landing.aboutPhotoUrl}
                      alt={landing.aboutTitle || brandName}
                      className="w-40 h-48 mx-auto sm:mx-0 sm:w-44 sm:h-52 sm:float-left sm:mr-6 mb-4 sm:mb-3 rounded-2xl object-cover object-top border border-outline-subtle shadow-lg"
                    />
                  )}
                  {/* Desktop eyebrow sits beside the floated portrait */}
                  <span className="hidden sm:block text-xs font-semibold uppercase tracking-widest text-primary">
                    {landing.aboutEyebrow || "About"}
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1 mb-3">
                    {landing.aboutTitle || `Train with ${brandName}`}
                  </h2>
                  {landing.aboutBody && (
                    <p className="text-[15px] text-on-surface-secondary leading-relaxed whitespace-pre-line">
                      {landing.aboutBody}
                    </p>
                  )}
                </div>

                {activeSignatureUrl && (
                  <div className="pt-3 border-t border-outline-subtle/70 flex justify-center sm:justify-start">
                    <img
                      src={activeSignatureUrl}
                      alt={`${brandName} signature`}
                      className="max-h-20 w-auto max-w-[260px] object-contain object-center sm:object-left"
                    />
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-surface-card border border-outline-subtle rounded-[24px] p-6 sm:p-7 shadow-lg flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-primary">
                    Start Training
                  </span>
                  <h3 className="text-lg font-bold tracking-tight">Get in Touch</h3>
                  <p className="text-sm text-on-surface-secondary leading-relaxed">
                    Already a client? Sign in to access your workouts, habits, and check-ins. Looking to
                    start training? Reach out below.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5">
                  {landing.location && (
                    <div className="h-11 px-4 rounded-xl bg-surface-card-elevated/70 border border-outline-subtle text-sm text-on-surface-secondary flex items-center gap-2.5">
                      <Icon name="location_on" size={18} className="text-primary shrink-0" />
                      <span className="truncate">{landing.location}</span>
                    </div>
                  )}
                  {landing.contactEmail && (
                    <a
                      href={`mailto:${landing.contactEmail}`}
                      className="h-11 px-4 rounded-xl bg-surface-card-elevated border border-outline-subtle hover:border-primary text-sm flex items-center gap-2.5 transition-colors"
                    >
                      <Icon name="mail" size={18} className="text-primary shrink-0" />
                      <span className="truncate">{landing.contactEmail}</span>
                    </a>
                  )}
                  {instagramHref && (
                    <a
                      href={instagramHref}
                      target="_blank"
                      rel="noreferrer"
                      className="h-11 px-4 rounded-xl bg-surface-card-elevated border border-outline-subtle hover:border-primary text-sm flex items-center gap-2.5 transition-colors"
                    >
                      <Icon name="photo_camera" size={18} className="text-primary shrink-0" />
                      <span>Instagram</span>
                    </a>
                  )}
                  {youtubeHref && (
                    <a
                      href={youtubeHref}
                      target="_blank"
                      rel="noreferrer"
                      className="h-11 px-4 rounded-xl bg-surface-card-elevated border border-outline-subtle hover:border-primary text-sm flex items-center gap-2.5 transition-colors"
                    >
                      <Icon name="smart_display" size={18} className="text-primary shrink-0" />
                      <span>YouTube</span>
                    </a>
                  )}
                </div>

                <Link
                  to={primaryHref}
                  className="h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold flex items-center justify-center gap-1.5 mt-1 transition-colors"
                >
                  <span>{ctaLabel}</span>
                  <Icon name="arrow_forward" size={16} />
                </Link>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Studio Footer */}
      <footer className="border-t border-outline-subtle bg-surface-card">
        <div className="max-w-[1180px] mx-auto px-5 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-on-surface-secondary">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-on-surface">{brandName}</span>
            {tenant?.showPoweredBy !== false && (
              <span className="inline-flex items-center gap-1.5 text-on-surface-muted">
                <span>· Powered by</span>
                <img
                  src="/brand/trainengine-sq-dark.svg"
                  alt="TrainEngine"
                  className="w-4 h-4 object-contain"
                />
                <span className="text-on-surface-secondary font-medium">TrainEngine</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-5">
            <Link to="/privacy" className="hover:text-on-surface">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-on-surface">
              Terms of Service
            </Link>
            <Link to="/login" className="text-primary font-semibold hover:underline">
              Client Login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
