import {
  deriveBrandTokens,
  TRAINER_LANDING_FEATURE_BLOCKS,
  type TrainerLandingConfig,
  type TrainerLandingFeatureBlockId,
  type TrainerLandingService,
  type WebsiteThemeMode,
} from "@trainengine/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";

interface BrandingResponse {
  trainer: { slug: string; allow_self_signup: boolean };
  branding: {
    brand_name: string;
    primary_color_hex: string;
    logo_url: string | null;
    logo_light_url: string | null;
    icon_url: string | null;
    icon_light_url: string | null;
    hero_banner_url: string | null;
    website_theme: WebsiteThemeMode | null;
    allow_theme_toggle: boolean | null;
    show_powered_by: boolean;
    support_email: string | null;
    landing_enabled: boolean;
    landing_config: TrainerLandingConfig | null;
  };
  domains: Array<{
    id: string;
    hostname: string;
    domain_type: "subdomain" | "custom";
    verification_status: string;
    is_primary: boolean;
  }>;
  cnameTarget: string;
}

const PRESET_SWATCHES = ["#34D399", "#5992ED", "#F97316", "#EC4899", "#A855F7", "#EAB308"];

const DEFAULT_SERVICES: TrainerLandingService[] = [
  {
    badge: "Training",
    title: "Custom Workout Plans",
    description:
      "Structured strength, conditioning, and mobility programming built around your goals and schedule.",
  },
  {
    badge: "Accountability",
    title: "Habits & Check-Ins",
    description:
      "Simple daily habit tracking, nutrition targets, and post-workout check-ins so you stay consistent.",
  },
  {
    badge: "Training",
    title: "Technique & Progress Tracking",
    description:
      "HD exercise demos, direct training cues, and automatic 1RM and volume tracking in your mobile portal.",
  },
];

export function TrainerBrandingPage() {
  const qc = useQueryClient();
  const { applyBrandTokens } = useApp();

  const [brandName, setBrandName] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoLightUrl, setLogoLightUrl] = useState<string | null>(null);
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const [iconLightUrl, setIconLightUrl] = useState<string | null>(null);
  const [heroBannerUrl, setHeroBannerUrl] = useState<string | null>(null);
  const [websiteTheme, setWebsiteTheme] = useState<WebsiteThemeMode>("dark");
  const [allowThemeToggle, setAllowThemeToggle] = useState(true);
  const [primaryHex, setPrimaryHex] = useState("#34D399");
  const [allowSelfSignup, setAllowSelfSignup] = useState(false);
  const [showPoweredBy, setShowPoweredBy] = useState(true);

  // Personalised Landing Page state
  const [landingEnabled, setLandingEnabled] = useState(false);
  const [tagline, setTagline] = useState("");
  const [headline, setHeadline] = useState("");
  const [subheadline, setSubheadline] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [secondaryCtaLabel, setSecondaryCtaLabel] = useState("");
  const [secondaryCtaHref, setSecondaryCtaHref] = useState("");
  const [location, setLocation] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [aboutEyebrow, setAboutEyebrow] = useState("");
  const [aboutTitle, setAboutTitle] = useState("");
  const [aboutBody, setAboutBody] = useState("");
  const [aboutPhotoUrl, setAboutPhotoUrl] = useState<string | null>(null);
  const [aboutSignatureUrl, setAboutSignatureUrl] = useState<string | null>(null);
  const [aboutSignatureLightUrl, setAboutSignatureLightUrl] = useState<string | null>(null);
  const [services, setServices] = useState<TrainerLandingService[]>(DEFAULT_SERVICES);
  const [featureBlocks, setFeatureBlocks] = useState<TrainerLandingFeatureBlockId[]>([]);
  const [showMobileAppBadges, setShowMobileAppBadges] = useState(false);

  const [newDomain, setNewDomain] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<
    | "logo"
    | "logo-light"
    | "icon"
    | "icon-light"
    | "hero"
    | "about-photo"
    | "about-signature"
    | "about-signature-light"
    | null
  >(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["trainer-branding"],
    queryFn: () => apiFetch<BrandingResponse>("/api/trainer/branding"),
  });

  useEffect(() => {
    if (!data) return;
    const b = data.branding;
    setBrandName(b.brand_name);
    setLogoUrl(b.logo_url ?? null);
    setLogoLightUrl(b.logo_light_url ?? null);
    setIconUrl(b.icon_url ?? null);
    setIconLightUrl(b.icon_light_url ?? null);
    setHeroBannerUrl(b.hero_banner_url ?? null);
    setWebsiteTheme(b.website_theme ?? "dark");
    setAllowThemeToggle(b.allow_theme_toggle ?? true);
    setPrimaryHex(b.primary_color_hex);
    setAllowSelfSignup(data.trainer.allow_self_signup);
    setShowPoweredBy(b.show_powered_by);
    setLandingEnabled(Boolean(b.landing_enabled));
    const lc = b.landing_config ?? {};
    setTagline(lc.tagline ?? "");
    setHeadline(lc.headline ?? "");
    setSubheadline(lc.subheadline ?? "");
    setCtaLabel(lc.ctaLabel ?? "");
    setSecondaryCtaLabel(lc.secondaryCtaLabel ?? "");
    setSecondaryCtaHref(lc.secondaryCtaHref ?? "");
    setLocation(lc.location ?? "");
    setContactEmail(lc.contactEmail ?? b.support_email ?? "");
    setInstagramUrl(lc.instagramUrl ?? "");
    setYoutubeUrl(lc.youtubeUrl ?? "");
    setAboutEyebrow(lc.aboutEyebrow ?? "");
    setAboutTitle(lc.aboutTitle ?? "");
    setAboutBody(lc.aboutBody ?? "");
    setAboutPhotoUrl(lc.aboutPhotoUrl ?? null);
    setAboutSignatureUrl(lc.aboutSignatureUrl ?? null);
    setAboutSignatureLightUrl(lc.aboutSignatureLightUrl ?? null);
    setServices(lc.services && lc.services.length > 0 ? lc.services : DEFAULT_SERVICES);
    setFeatureBlocks(lc.featureBlocks ?? []);
    setShowMobileAppBadges(Boolean(lc.showMobileAppBadges));
  }, [data]);

  function toggleFeatureBlock(id: TrainerLandingFeatureBlockId) {
    setFeatureBlocks((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const previewTokens = deriveBrandTokens(primaryHex);

  function buildLandingConfig(): TrainerLandingConfig {
    return {
      tagline: tagline.trim() || undefined,
      headline: headline.trim() || undefined,
      subheadline: subheadline.trim() || undefined,
      ctaLabel: ctaLabel.trim() || undefined,
      secondaryCtaLabel: secondaryCtaLabel.trim() || undefined,
      secondaryCtaHref: secondaryCtaHref.trim() || undefined,
      location: location.trim() || undefined,
      contactEmail: contactEmail.trim() || undefined,
      instagramUrl: instagramUrl.trim() || undefined,
      youtubeUrl: youtubeUrl.trim() || undefined,
      aboutEyebrow: aboutEyebrow.trim() || undefined,
      aboutTitle: aboutTitle.trim() || undefined,
      aboutBody: aboutBody.trim() || undefined,
      aboutPhotoUrl: aboutPhotoUrl?.trim() || undefined,
      aboutSignatureUrl: aboutSignatureUrl?.trim() || undefined,
      aboutSignatureLightUrl: aboutSignatureLightUrl?.trim() || undefined,
      services: services
        .map((s) => ({
          badge: s.badge?.trim() || undefined,
          title: s.title.trim(),
          description: s.description.trim(),
        }))
        .filter((s) => s.title && s.description),
      featureBlocks,
      showMobileAppBadges,
    };
  }

  const saveBrand = useMutation({
    mutationFn: () => {
      const landingConfig = buildLandingConfig();
      return apiFetch<{ derivedTokens: ReturnType<typeof deriveBrandTokens> }>("/api/trainer/branding", {
        method: "PUT",
        body: JSON.stringify({
          brandName,
          logoUrl: logoUrl?.trim() || null,
          logoLightUrl: logoLightUrl?.trim() || null,
          iconUrl: iconUrl?.trim() || null,
          iconLightUrl: iconLightUrl?.trim() || null,
          heroBannerUrl: heroBannerUrl?.trim() || null,
          websiteTheme,
          allowThemeToggle,
          primaryColorHex: primaryHex,
          allowSelfSignup,
          showPoweredBy,
          landingEnabled,
          landingConfig,
        }),
      });
    },
    onSuccess: (res) => {
      applyBrandTokens(res.derivedTokens, brandName, logoUrl?.trim() || null, {
        logoLightUrl: logoLightUrl?.trim() || null,
        iconUrl: iconUrl?.trim() || null,
        iconLightUrl: iconLightUrl?.trim() || null,
        heroBannerUrl: heroBannerUrl?.trim() || null,
        websiteTheme,
        allowThemeToggle,
        landingEnabled,
        landing: buildLandingConfig(),
      });
      qc.invalidateQueries({ queryKey: ["trainer-branding"] });
      setStatusMsg("White-label branding & landing page settings saved and applied live!");
    },
  });

  async function handleAssetUpload(
    slot:
      | "logo"
      | "logo-light"
      | "icon"
      | "icon-light"
      | "hero"
      | "about-photo"
      | "about-signature"
      | "about-signature-light",
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadErr(null);
    setUploadingSlot(slot);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/trainer/branding/logo?slot=${slot}`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      const json = (await res.json()) as {
        logoUrl?: string | null;
        logoLightUrl?: string | null;
        iconUrl?: string | null;
        iconLightUrl?: string | null;
        heroBannerUrl?: string | null;
        aboutPhotoUrl?: string | null;
        aboutSignatureUrl?: string | null;
        aboutSignatureLightUrl?: string | null;
        derivedTokens?: ReturnType<typeof deriveBrandTokens>;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Upload failed");
      setLogoUrl(json.logoUrl ?? null);
      setLogoLightUrl(json.logoLightUrl ?? null);
      setIconUrl(json.iconUrl ?? null);
      setIconLightUrl(json.iconLightUrl ?? null);
      setHeroBannerUrl(json.heroBannerUrl ?? null);
      if (slot === "about-photo" && json.aboutPhotoUrl !== undefined) {
        setAboutPhotoUrl(json.aboutPhotoUrl ?? null);
      }
      if (slot === "about-signature" && json.aboutSignatureUrl !== undefined) {
        setAboutSignatureUrl(json.aboutSignatureUrl ?? null);
      }
      if (slot === "about-signature-light" && json.aboutSignatureLightUrl !== undefined) {
        setAboutSignatureLightUrl(json.aboutSignatureLightUrl ?? null);
      }
      if (json.derivedTokens) {
        applyBrandTokens(json.derivedTokens, brandName, json.logoUrl ?? null, {
          logoLightUrl: json.logoLightUrl ?? null,
          iconUrl: json.iconUrl ?? null,
          iconLightUrl: json.iconLightUrl ?? null,
          heroBannerUrl: json.heroBannerUrl ?? null,
        });
      }
      qc.invalidateQueries({ queryKey: ["trainer-branding"] });
      const labels: Record<typeof slot, string> = {
        logo: "Dark-theme studio logo uploaded!",
        "logo-light": "Light-theme studio logo uploaded!",
        icon: "Dark-theme square icon uploaded!",
        "icon-light": "Light-theme square icon uploaded!",
        hero: "Landing page hero banner uploaded!",
        "about-photo": "Trainer profile picture uploaded!",
        "about-signature": "Dark-theme signature image uploaded!",
        "about-signature-light": "Light-theme signature image uploaded!",
      };
      setStatusMsg(labels[slot]);
    } catch (err) {
      setUploadErr((err as Error).message);
    } finally {
      setUploadingSlot(null);
      e.target.value = "";
    }
  }

  async function handleRemoveAsset(
    slot:
      | "logo"
      | "logo-light"
      | "icon"
      | "icon-light"
      | "hero"
      | "about-photo"
      | "about-signature"
      | "about-signature-light"
  ) {
    setUploadErr(null);
    const res = await apiFetch<{
      branding: {
        logo_url: string | null;
        logo_light_url: string | null;
        icon_url: string | null;
        icon_light_url: string | null;
        hero_banner_url: string | null;
        landing_config?: TrainerLandingConfig | null;
      };
      derivedTokens: ReturnType<typeof deriveBrandTokens>;
    }>(`/api/trainer/branding/logo?slot=${slot}`, { method: "DELETE" });
    setLogoUrl(res.branding.logo_url);
    setLogoLightUrl(res.branding.logo_light_url);
    setIconUrl(res.branding.icon_url);
    setIconLightUrl(res.branding.icon_light_url);
    setHeroBannerUrl(res.branding.hero_banner_url);
    if (slot === "about-photo") setAboutPhotoUrl(null);
    if (slot === "about-signature") setAboutSignatureUrl(null);
    if (slot === "about-signature-light") setAboutSignatureLightUrl(null);
    applyBrandTokens(res.derivedTokens, brandName, res.branding.logo_url, {
      logoLightUrl: res.branding.logo_light_url,
      iconUrl: res.branding.icon_url,
      iconLightUrl: res.branding.icon_light_url,
      heroBannerUrl: res.branding.hero_banner_url,
    });
    qc.invalidateQueries({ queryKey: ["trainer-branding"] });
    setStatusMsg(`Removed ${slot.replace("-", " ")}.`);
  }

  const addDomain = useMutation({
    mutationFn: () =>
      apiFetch("/api/trainer/domains", {
        method: "POST",
        body: JSON.stringify({ hostname: newDomain }),
      }),
    onSuccess: () => {
      setNewDomain("");
      qc.invalidateQueries({ queryKey: ["trainer-branding"] });
      setStatusMsg("Custom domain added. Point your CNAME record and click Verify DNS.");
    },
  });

  const verifyDomain = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ verified: boolean }>(`/api/trainer/domains/${id}/verify`, { method: "POST" }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["trainer-branding"] });
      setStatusMsg(
        res.verified
          ? "DNS CNAME verified! Your custom domain is active."
          : "CNAME not detected yet — DNS propagation can take a few minutes."
      );
    },
  });

  function updateService(idx: number, patch: Partial<TrainerLandingService>) {
    setServices((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">White-Label Brand, Landing Page &amp; Domain</h1>
          <p className="text-sm text-on-surface-secondary">
            Upload wide or square studio logos, customize your accent palette, and optionally publish a personalised landing page.
          </p>
        </div>
        <a
          href="/welcome"
          target="_blank"
          rel="noreferrer"
          className="h-10 px-4 rounded-full bg-surface-card border border-outline-subtle hover:border-primary text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Icon name="open_in_new" size={16} />
          <span>Preview Landing Page</span>
        </a>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-2xl bg-primary-tint border border-primary-border text-primary text-sm flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="cursor-pointer">
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Brand, Landing Page & Domain Controls */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveBrand.mutate();
            }}
            className="flex flex-col gap-5"
          >
            {/* Card 1: Studio Identity & Dual Logos */}
            <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
              <h2 className="text-lg font-semibold">Studio Identity &amp; Logos</h2>

              {uploadErr && (
                <div className="p-3 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs">
                  {uploadErr}
                </div>
              )}

              {/* Full / Wide Logo Uploaders (Dark & Light Themes) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Dark Theme Logo */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-on-surface-secondary">
                      Dark Theme Logo
                    </label>
                    <span className="text-[11px] text-on-surface-muted">SVG / PNG / WebP</span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle flex flex-col gap-3">
                    <div className="h-24 w-full rounded-xl bg-[#111112] border border-outline-subtle flex items-center justify-center overflow-hidden p-3">
                      {logoUrl ? (
                        <img
                          src={logoUrl}
                          alt={brandName || "Dark theme logo"}
                          className="max-h-full max-w-full w-auto h-auto object-contain"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-on-surface-muted">
                          <Icon name="dark_mode" size={22} />
                          <span className="text-[11px]">Logo for dark backgrounds</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="h-9 px-3.5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                        <Icon name="upload" size={15} />
                        <span>{uploadingSlot === "logo" ? "Uploading…" : "Upload Dark Logo"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={(e) => void handleAssetUpload("logo", e)}
                          disabled={uploadingSlot !== null}
                          className="sr-only"
                        />
                      </label>
                      {logoUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveAsset("logo")}
                          className="h-9 px-3 rounded-full bg-surface-card border border-outline-subtle hover:border-destructive hover:text-destructive text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Light Theme Logo */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-on-surface-secondary">
                      Light Theme Logo
                    </label>
                    <span className="text-[11px] text-on-surface-muted">Optional · For light backgrounds</span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle flex flex-col gap-3">
                    <div className="h-24 w-full rounded-xl bg-[#F7F8FA] border border-outline flex items-center justify-center overflow-hidden p-3">
                      {logoLightUrl ? (
                        <img
                          src={logoLightUrl}
                          alt={brandName || "Light theme logo"}
                          className="max-h-full max-w-full w-auto h-auto object-contain"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1 text-[#71717A]">
                          <Icon name="light_mode" size={22} />
                          <span className="text-[11px]">Logo for light backgrounds</span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="h-9 px-3.5 rounded-full bg-surface-card hover:bg-surface-card-header border border-outline text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                        <Icon name="upload" size={15} />
                        <span>{uploadingSlot === "logo-light" ? "Uploading…" : "Upload Light Logo"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={(e) => void handleAssetUpload("logo-light", e)}
                          disabled={uploadingSlot !== null}
                          className="sr-only"
                        />
                      </label>
                      {logoLightUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveAsset("logo-light")}
                          className="h-9 px-3 rounded-full bg-surface-card border border-outline-subtle hover:border-destructive hover:text-destructive text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Website Default Theme & Switcher */}
              <div className="p-4 rounded-2xl bg-surface-card-elevated border border-outline-subtle flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-on-surface">Public Website &amp; Sign-In Theme</div>
                    <div className="text-[11px] text-on-surface-muted">
                      Choose the default theme for your studio landing page and login screen.
                    </div>
                  </div>
                  <div className="inline-flex bg-surface-card p-1 rounded-full border border-outline-subtle">
                    {(
                      [
                        { id: "dark", label: "Dark", icon: "dark_mode" },
                        { id: "light", label: "Light", icon: "light_mode" },
                        { id: "system", label: "Auto", icon: "contrast" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setWebsiteTheme(opt.id)}
                        className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${websiteTheme === opt.id
                          ? "bg-primary text-on-primary"
                          : "text-on-surface-secondary hover:text-on-surface"
                          }`}
                      >
                        <Icon name={opt.icon} size={15} />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center gap-2.5 text-xs text-on-surface-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowThemeToggle}
                    onChange={(e) => setAllowThemeToggle(e.target.checked)}
                    className="w-4 h-4 rounded accent-[var(--brand-primary)]"
                  />
                  <span>Show Light / Dark theme switcher button on my studio website &amp; sign-in page</span>
                </label>
              </div>

              {/* Square App Icon Uploaders (Dark & Light) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-on-surface-secondary">
                      Dark Square Icon (Optional)
                    </label>
                    <span className="text-[11px] text-on-surface-muted">1:1 · Favicon &amp; Dark</span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle flex items-center gap-3">
                    <div
                      className="w-14 h-14 rounded-2xl border flex items-center justify-center overflow-hidden shrink-0"
                      style={{
                        backgroundColor: "#111112",
                        borderColor: previewTokens.primaryBorder,
                        color: previewTokens.primary,
                      }}
                    >
                      {iconUrl || logoUrl ? (
                        <img
                          src={(iconUrl || logoUrl)!}
                          alt={brandName || "Dark icon"}
                          className="w-full h-full object-contain p-1.5"
                        />
                      ) : (
                        <Icon name="bolt" size={24} filled />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="h-8 px-3 rounded-full bg-surface-card hover:bg-surface-card-header border border-outline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
                        <Icon name="upload" size={14} />
                        <span>{uploadingSlot === "icon" ? "…" : "Upload"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={(e) => void handleAssetUpload("icon", e)}
                          disabled={uploadingSlot !== null}
                          className="sr-only"
                        />
                      </label>
                      {iconUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveAsset("icon")}
                          className="h-8 px-2.5 rounded-full bg-surface-card border border-outline-subtle hover:border-destructive hover:text-destructive text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-on-surface-secondary">
                      Light Square Icon (Optional)
                    </label>
                    <span className="text-[11px] text-on-surface-muted">1:1 · Light Theme</span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle flex items-center gap-3">
                    <div className="w-14 h-14 rounded-2xl bg-[#F7F8FA] border border-outline flex items-center justify-center overflow-hidden shrink-0">
                      {iconLightUrl || logoLightUrl ? (
                        <img
                          src={(iconLightUrl || logoLightUrl)!}
                          alt={brandName || "Light icon"}
                          className="w-full h-full object-contain p-1.5"
                        />
                      ) : (
                        <Icon name="light_mode" size={22} className="text-[#71717A]" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="h-8 px-3 rounded-full bg-surface-card hover:bg-surface-card-header border border-outline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
                        <Icon name="upload" size={14} />
                        <span>{uploadingSlot === "icon-light" ? "…" : "Upload"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={(e) => void handleAssetUpload("icon-light", e)}
                          disabled={uploadingSlot !== null}
                          className="sr-only"
                        />
                      </label>
                      {iconLightUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveAsset("icon-light")}
                          className="h-8 px-2.5 rounded-full bg-surface-card border border-outline-subtle hover:border-destructive hover:text-destructive text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-on-surface-secondary">Brand Name</label>
                <input
                  required
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm font-medium"
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-on-surface-secondary">Brand Primary Accent</label>
                  <span className="font-mono text-xs text-on-surface-muted">
                    Auto-Contrast Text: {previewTokens.onPrimary}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <input
                    type="color"
                    value={previewTokens.primary}
                    onChange={(e) => setPrimaryHex(e.target.value)}
                    className="w-11 h-11 rounded-xl bg-transparent border border-outline cursor-pointer"
                  />
                  <input
                    value={primaryHex}
                    onChange={(e) => setPrimaryHex(e.target.value)}
                    className="w-32 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-sm"
                  />
                  <div className="flex gap-1.5">
                    {PRESET_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setPrimaryHex(hex)}
                        aria-label={`Select ${hex}`}
                        className="w-7 h-7 rounded-full border border-white/20 cursor-pointer"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 pt-2">
                <label className="flex items-center gap-3 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowSelfSignup}
                    onChange={(e) => setAllowSelfSignup(e.target.checked)}
                    className="w-4 h-4"
                  />
                  <span>Allow public client self-signup (off = invite-only)</span>
                </label>
                <label className="flex items-center gap-3 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPoweredBy}
                    onChange={(e) => setShowPoweredBy(e.target.checked)}
                    className="w-4 h-4"
                  />
                  <span>Show subtle &ldquo;Powered by TrainEngine&rdquo; footer</span>
                </label>
              </div>
            </section>

            {/* Card 2: Personalised Landing Page Builder */}
            <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold">Personalised Studio Landing Page</h2>
                  <p className="text-xs text-on-surface-secondary mt-0.5">
                    Don&apos;t have your own website? Turn this on to greet visitors at your root URL with a branded landing page instead of going straight to login.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={landingEnabled}
                  onClick={() => setLandingEnabled((v) => !v)}
                  className={`h-8 px-4 rounded-full text-xs font-semibold shrink-0 cursor-pointer transition-colors ${landingEnabled
                    ? "bg-primary text-on-primary"
                    : "bg-surface-card-elevated border border-outline text-on-surface-secondary"
                    }`}
                >
                  {landingEnabled ? "Enabled" : "Disabled"}
                </button>
              </div>

              {landingEnabled && (
                <div className="flex flex-col gap-3.5 pt-2 border-t border-outline-subtle">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">Tagline Pill</span>
                      <input
                        value={tagline}
                        onChange={(e) => setTagline(e.target.value)}
                        placeholder="1-on-1 Strength & Conditioning"
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">Location (optional)</span>
                      <input
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Brisbane, AU · Online Worldwide"
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-on-surface-secondary">Hero Headline</span>
                    <input
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder={`Train Smarter With ${brandName || "Your Studio"}`}
                      className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm font-medium"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-on-surface-secondary">Hero Subheadline</span>
                    <textarea
                      rows={2}
                      value={subheadline}
                      onChange={(e) => setSubheadline(e.target.value)}
                      placeholder="Structured workout plans, habit training, and direct progress feedback..."
                      className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
                    />
                  </label>

                  {/* Optional Hero Banner Photo */}
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-surface-card-elevated border border-outline-subtle">
                    <div className="text-xs">
                      <div className="font-semibold text-on-surface">Hero Background Photo (Optional)</div>
                      <div className="text-on-surface-muted">
                        {heroBannerUrl ? "Custom hero photo uploaded" : "Uses a subtle brand glow if empty"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="h-8 px-3.5 rounded-full bg-surface-card border border-outline text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
                        <Icon name="upload" size={14} />
                        <span>{uploadingSlot === "hero" ? "Uploading…" : "Upload Photo"}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => void handleAssetUpload("hero", e)}
                          disabled={uploadingSlot !== null}
                          className="sr-only"
                        />
                      </label>
                      {heroBannerUrl && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveAsset("hero")}
                          className="h-8 px-3 rounded-full bg-destructive-tint text-destructive text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">Primary Button Text</span>
                      <input
                        value={ctaLabel}
                        onChange={(e) => setCtaLabel(e.target.value)}
                        placeholder="Client Sign In"
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">Secondary Button (optional)</span>
                      <input
                        value={secondaryCtaLabel}
                        onChange={(e) => setSecondaryCtaLabel(e.target.value)}
                        placeholder="Book a Consult"
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">Secondary Button URL</span>
                      <input
                        value={secondaryCtaHref}
                        onChange={(e) => setSecondaryCtaHref(e.target.value)}
                        placeholder="https://calendly.com/... or mailto:..."
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs font-mono"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">About Label (Eyebrow)</span>
                      <input
                        value={aboutEyebrow}
                        onChange={(e) => setAboutEyebrow(e.target.value)}
                        placeholder="About"
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">About Section Heading</span>
                      <input
                        value={aboutTitle}
                        onChange={(e) => setAboutTitle(e.target.value)}
                        placeholder="Meet Your Trainer"
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">Public Contact Email</span>
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="coach@yourdomain.com"
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      />
                    </label>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-on-surface-secondary">About / Training Bio</span>
                    <textarea
                      rows={3}
                      value={aboutBody}
                      onChange={(e) => setAboutBody(e.target.value)}
                      placeholder="Share your training background, specialties, and who you help…"
                      className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
                    />
                  </label>

                  {/* About / Bio Profile Picture & Dual Light/Dark Signature Image Uploads */}
                  <div className="flex flex-col gap-3">
                    <div className="p-3 rounded-xl bg-surface-card-elevated border border-outline-subtle flex items-center gap-3">
                      <div className="w-14 h-16 rounded-2xl bg-surface-card border border-outline-subtle overflow-hidden flex items-center justify-center shrink-0">
                        {aboutPhotoUrl ? (
                          <img
                            src={aboutPhotoUrl}
                            alt="Trainer portrait"
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <Icon name="person" size={24} className="text-on-surface-muted" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                        <div className="text-xs font-semibold text-on-surface truncate">
                          Trainer Profile Picture
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label className="h-7 px-3 rounded-full bg-surface-card border border-outline text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                            <Icon name="upload" size={13} />
                            <span>{uploadingSlot === "about-photo" ? "…" : "Upload Photo"}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={(e) => void handleAssetUpload("about-photo", e)}
                              disabled={uploadingSlot !== null}
                              className="sr-only"
                            />
                          </label>
                          {aboutPhotoUrl && (
                            <button
                              type="button"
                              onClick={() => void handleRemoveAsset("about-photo")}
                              className="h-7 px-2.5 rounded-full bg-destructive-tint text-destructive text-[11px] font-semibold cursor-pointer"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-surface-card-elevated border border-outline-subtle flex items-center gap-3">
                        <div className="w-20 h-14 rounded-xl bg-[#111112] border border-outline-subtle overflow-hidden flex items-center justify-center p-1.5 shrink-0">
                          {aboutSignatureUrl ? (
                            <img
                              src={aboutSignatureUrl}
                              alt="Dark-theme trainer signature"
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <Icon name="draw" size={22} className="text-on-surface-muted" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                          <div className="text-xs font-semibold text-on-surface truncate">
                            Signature (Dark Theme)
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <label className="h-7 px-3 rounded-full bg-surface-card border border-outline text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                              <Icon name="upload" size={13} />
                              <span>{uploadingSlot === "about-signature" ? "…" : "Upload Dark"}</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                onChange={(e) => void handleAssetUpload("about-signature", e)}
                                disabled={uploadingSlot !== null}
                                className="sr-only"
                              />
                            </label>
                            {aboutSignatureUrl && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveAsset("about-signature")}
                                className="h-7 px-2.5 rounded-full bg-destructive-tint text-destructive text-[11px] font-semibold cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-surface-card-elevated border border-outline-subtle flex items-center gap-3">
                        <div className="w-20 h-14 rounded-xl bg-[#F4F4F5] border border-outline-subtle overflow-hidden flex items-center justify-center p-1.5 shrink-0">
                          {aboutSignatureLightUrl ? (
                            <img
                              src={aboutSignatureLightUrl}
                              alt="Light-theme trainer signature"
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <Icon name="draw" size={22} className="text-neutral-500" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                          <div className="text-xs font-semibold text-on-surface truncate">
                            Signature (Light Theme)
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <label className="h-7 px-3 rounded-full bg-surface-card border border-outline text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                              <Icon name="upload" size={13} />
                              <span>{uploadingSlot === "about-signature-light" ? "…" : "Upload Light"}</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                onChange={(e) => void handleAssetUpload("about-signature-light", e)}
                                disabled={uploadingSlot !== null}
                                className="sr-only"
                              />
                            </label>
                            {aboutSignatureLightUrl && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveAsset("about-signature-light")}
                                className="h-7 px-2.5 rounded-full bg-destructive-tint text-destructive text-[11px] font-semibold cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">Instagram URL (optional)</span>
                      <input
                        value={instagramUrl}
                        onChange={(e) => setInstagramUrl(e.target.value)}
                        placeholder="https://instagram.com/..."
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs font-mono"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-on-surface-secondary">YouTube Channel URL (optional)</span>
                      <input
                        value={youtubeUrl}
                        onChange={(e) => setYoutubeUrl(e.target.value)}
                        placeholder="https://youtube.com/@..."
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs font-mono"
                      />
                    </label>
                  </div>

                  {/* Training Service Cards */}
                  <div className="flex flex-col gap-2 pt-2 border-t border-outline-subtle">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-on-surface-secondary">
                        Training Highlights / Programs ({services.length})
                      </span>
                      {services.length < 6 && (
                        <button
                          type="button"
                          onClick={() =>
                            setServices((prev) => [
                              ...prev,
                              { badge: "Program", title: "", description: "" },
                            ])
                          }
                          className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                        >
                          + Add Card
                        </button>
                      )}
                    </div>

                    {services.map((svc, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-surface-card-elevated border border-outline-subtle flex flex-col gap-2"
                      >
                        <div className="flex gap-2">
                          <input
                            value={svc.badge ?? ""}
                            onChange={(e) => updateService(idx, { badge: e.target.value })}
                            placeholder="Tag"
                            className="w-28 h-9 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs"
                          />
                          <input
                            value={svc.title}
                            onChange={(e) => updateService(idx, { title: e.target.value })}
                            placeholder="Program or feature title"
                            className="flex-1 h-9 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs font-semibold"
                          />
                          {services.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setServices((prev) => prev.filter((_, i) => i !== idx))}
                              className="w-9 h-9 rounded-lg bg-destructive-tint text-destructive flex items-center justify-center cursor-pointer shrink-0"
                              aria-label="Remove card"
                            >
                              <Icon name="delete" size={16} />
                            </button>
                          )}
                        </div>
                        <input
                          value={svc.description}
                          onChange={(e) => updateService(idx, { description: e.target.value })}
                          placeholder="Short description of what clients receive…"
                          className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Optional App Feature Blocks */}
                  <div className="flex flex-col gap-2.5 pt-3 border-t border-outline-subtle">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-semibold text-on-surface">
                          Optional App Feature Blocks ({featureBlocks.length}/
                          {TRAINER_LANDING_FEATURE_BLOCKS.length} shown)
                        </span>
                        <p className="text-[11px] text-on-surface-muted">
                          Toggle which client portal capabilities to showcase on your studio website.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFeatureBlocks(
                            featureBlocks.length === TRAINER_LANDING_FEATURE_BLOCKS.length
                              ? []
                              : TRAINER_LANDING_FEATURE_BLOCKS.map((b) => b.id)
                          )
                        }
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        {featureBlocks.length === TRAINER_LANDING_FEATURE_BLOCKS.length
                          ? "Clear All"
                          : "Enable All"}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {TRAINER_LANDING_FEATURE_BLOCKS.map((block) => {
                        const enabled = featureBlocks.includes(block.id);
                        return (
                          <button
                            key={block.id}
                            type="button"
                            onClick={() => toggleFeatureBlock(block.id)}
                            className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-colors cursor-pointer ${enabled
                              ? "bg-primary-tint/50 border-primary text-on-surface"
                              : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                              }`}
                          >
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${enabled
                                ? "bg-primary text-on-primary"
                                : "bg-surface-card border border-outline-subtle text-on-surface-muted"
                                }`}
                            >
                              <Icon name={enabled ? "check" : block.icon} size={16} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">
                                {block.title.includes("↔") ? (
                                  <>
                                    {block.title.split("↔")[0]}
                                    <Icon
                                      name="sync"
                                      size={13}
                                      className="inline-block align-[-2px] text-primary mx-0.5"
                                    />
                                    {block.title.split("↔")[1]}
                                  </>
                                ) : (
                                  block.title
                                )}
                              </div>
                              <div className="text-[11px] text-on-surface-muted line-clamp-2 leading-snug mt-0.5">
                                {block.clientDescription}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <label className="flex items-center gap-2.5 pt-1 text-xs text-on-surface-secondary cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showMobileAppBadges}
                        onChange={(e) => setShowMobileAppBadges(e.target.checked)}
                        className="w-4 h-4 rounded accent-[var(--brand-primary)]"
                      />
                      <span>
                        Show &ldquo;Train on Web, iOS &amp; Android (Apple Health &amp; Samsung Health)&rdquo; strip
                      </span>
                    </label>
                  </div>
                </div>
              )}
            </section>

            <button
              type="submit"
              disabled={saveBrand.isPending}
              className="h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
            >
              {saveBrand.isPending ? "Saving…" : "Save Branding & Landing Page"}
            </button>
          </form>

          {/* Custom Domains & CNAME Verification */}
          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold">Domains &amp; Nginx Routing</h2>
              <p className="text-xs text-on-surface-secondary mt-0.5">
                Point a <span className="font-mono text-on-surface">CNAME</span> record to{" "}
                <span className="font-mono text-primary">{data?.cnameTarget ?? "proxy.trainengine.app"}</span>
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {(data?.domains ?? []).map((d) => (
                <div
                  key={d.id}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-xl px-4 py-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-mono text-sm">{d.hostname}</div>
                    <div className="text-[11px] text-on-surface-muted uppercase">
                      {d.domain_type} · {d.verification_status}
                    </div>
                  </div>
                  {d.domain_type === "custom" && (
                    <button
                      type="button"
                      onClick={() => verifyDomain.mutate(d.id)}
                      className="h-8 px-3 rounded-full bg-primary-tint text-primary text-xs font-semibold cursor-pointer"
                    >
                      Verify DNS
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newDomain.trim()) addDomain.mutate();
              }}
              className="flex gap-2"
            >
              <input
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="app.yourdomain.com"
                className="flex-1 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3.5 font-mono text-sm"
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-full bg-surface-card-header hover:bg-primary hover:text-on-primary text-xs font-semibold cursor-pointer transition-colors"
              >
                Add Domain
              </button>
            </form>
          </section>
        </div>

        {/* Right 5 cols: Live Interactive Mobile Client Preview */}
        <aside className="lg:col-span-5 flex flex-col items-center gap-4 lg:sticky lg:top-6">
          <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
            Live Client App Preview
          </div>
          <div className="w-full max-w-[340px] rounded-[32px] border-4 border-outline bg-surface overflow-hidden shadow-2xl">
            <div
              className="p-5 pb-10"
              style={{
                background: `linear-gradient(180deg, ${previewTokens.headerGradientStart}, ${previewTokens.headerGradientEnd})`,
                color: previewTokens.onPrimary,
              }}
            >
              <div className="flex items-center justify-between mb-5">
                <div
                  className="w-8 h-8 rounded-full bg-black/80 flex items-center justify-center overflow-hidden"
                  style={{ color: previewTokens.primary }}
                >
                  {iconUrl || logoUrl ? (
                    <img src={(iconUrl || logoUrl)!} alt="" className="w-full h-full object-contain p-1" />
                  ) : (
                    <Icon name="bolt" size={16} filled />
                  )}
                </div>
                <span className="font-bold text-sm truncate px-2">{brandName || "Your Brand"}</span>
                <div className="w-14 h-7 rounded-full bg-black/80" />
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-widest opacity-80">
                MONDAY, DEC 14
              </div>
              <div className="text-xl font-bold">Hi Athlete</div>
            </div>

            <div className="-mt-5 bg-surface rounded-t-3xl p-4 flex flex-col gap-3">
              <div className="bg-surface-card border border-outline-subtle rounded-2xl p-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{ background: previewTokens.primaryTint, color: previewTokens.primary }}
                  >
                    <Icon name="task_alt" size={18} />
                  </div>
                  <span className="text-sm font-semibold">Daily Tasks</span>
                </div>
                <span className="text-[11px] text-on-surface-muted">1/3 Done</span>
              </div>

              <div
                className="h-11 rounded-full flex items-center justify-center text-sm font-semibold"
                style={{ background: previewTokens.primary, color: previewTokens.onPrimary }}
              >
                Start Workout
              </div>
            </div>
          </div>

          {logoUrl && (
            <div className="w-full max-w-[340px] rounded-2xl bg-surface-card border border-outline-subtle p-4 flex flex-col items-center gap-2 text-center">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                Login &amp; Landing Header Logo Preview
              </span>
              <img src={logoUrl} alt={brandName} className="max-h-24 max-w-[240px] w-auto object-contain" />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
