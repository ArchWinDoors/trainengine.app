import React, { useEffect, useLayoutEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";

export interface WalkthroughStep {
  id: string;
  route: string;
  targetSelector?: string;
  icon: string;
  badge: string;
  title: string;
  body: string;
  tip: string;
}

const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: "overview",
    route: "/admin",
    targetSelector: '[data-tour="nav-overview"]',
    icon: "dashboard",
    badge: "Step 1 · Command Center",
    title: "Welcome to Your Coaching Overview",
    body: "Start each day here. See active clients, 7-day completed workouts, recent sessions, and your Check-In Review Queue with automatic Needs-Attention flags.",
    tip: "Click Review on any pending check-in to leave feedback that posts directly to the client's Home hub.",
  },
  {
    id: "clients",
    route: "/admin/clients",
    targetSelector: '[data-tour="nav-clients"]',
    icon: "group",
    badge: "Step 2 · Roster & Onboarding",
    title: "Invite, Onboard & Build AI Plans",
    body: "Manage your full client roster from one screen. Click Onboard Client to email a branded questionnaire & touch-signed liability waiver to any prospect or enrolled client.",
    tip: "Once submitted, open the intake to view injuries, download the signed waiver PDF, and click AI Plan to generate tailored workouts grounded in your Exercise Library.",
  },
  {
    id: "client360",
    route: "/admin/clients",
    targetSelector: '[data-tour="main-workspace"]',
    icon: "person_search",
    badge: "Step 3 · Client 360°",
    title: "Deep-Dive Inside Client 360°",
    body: "Open any client's 360° Workspace to assign weekly/multi-week workout schedules, quick-assign Starter Goal & Habit Templates, track weigh-ins & Health Sync steps, and post coach notes.",
    tip: "You can also set each client's figure preference (Female/Male) for anatomical demos & muscle heat maps.",
  },
  {
    id: "schemas",
    route: "/admin/schemas",
    targetSelector: '[data-tour="nav-schemas"]',
    icon: "assignment",
    badge: "Step 4 · Programming",
    title: "Workout Plan Builder & Starter Plans",
    body: "Build structured workout routines with regular sets, supersets, circuits, rep ranges, RIR targets, rest timers, and custom coach cues.",
    tip: "Tick 'Starter Plan' on any workout so newly registered clients automatically receive it on day one.",
  },
  {
    id: "checkins",
    route: "/admin/checkins",
    targetSelector: '[data-tour="nav-checkins"]',
    icon: "fact_check",
    badge: "Step 5 · Client ↔ Trainer Feedback",
    title: "Automated Check-In Forms",
    body: "Customize the Post-Workout Check-In shown when clients finish a session, or build weekly check-ins with sliders, radio choices, and attention triggers.",
    tip: "Any answer matching an attention rule automatically surfaces at the top of your Overview queue.",
  },
  {
    id: "exercises",
    route: "/admin/exercises",
    targetSelector: '[data-tour="nav-exercises"]',
    icon: "fitness_center",
    badge: "Step 6 · Exercise Database",
    title: "Exercise Library & Technique Videos",
    body: "Explore 250+ exercises with male & female anatomical demo loops. Add custom studio exercises and attach your own uploaded technique videos or YouTube links.",
    tip: "Your custom cues and technique videos automatically override the default library for all your clients.",
  },
  {
    id: "branding",
    route: "/admin/branding",
    targetSelector: '[data-tour="nav-branding"]',
    icon: "palette",
    badge: "Step 7 · White-Label Studio",
    title: "Brand, Custom Domain & Hosted Site",
    body: "Upload dark & light logos, pick your accent color, connect your custom domain, and enable your hosted studio landing page with optional feature blocks.",
    tip: "You can replay this walkthrough anytime from the 'Walkthrough' button in your menu.",
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function TrainerWalkthroughTour({
  open,
  brandName,
  onClose,
}: {
  open: boolean;
  brandName: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ w: 1200, h: 800 });

  const step = WALKTHROUGH_STEPS[stepIdx] ?? WALKTHROUGH_STEPS[0];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === WALKTHROUGH_STEPS.length - 1;

  // Reset to step 0 each time the tour opens
  useEffect(() => {
    if (open) {
      setStepIdx(0);
    }
  }, [open]);

  // Navigate to the route for the active step
  useEffect(() => {
    if (!open) return;
    if (location.pathname !== step.route) {
      navigate(step.route);
    }
  }, [open, step.route, location.pathname, navigate]);

  // Keyboard support (Esc to skip, ArrowRight/Left to navigate)
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight") {
        setStepIdx((i) => (i < WALKTHROUGH_STEPS.length - 1 ? i + 1 : i));
      } else if (e.key === "ArrowLeft") {
        setStepIdx((i) => (i > 0 ? i - 1 : i));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Measure target element spotlight rectangle
  useLayoutEffect(() => {
    if (!open) {
      setRect(null);
      return;
    }

    function measure() {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      if (!step.targetSelector) {
        setRect(null);
        return;
      }
      const el = document.querySelector(step.targetSelector) as HTMLElement | null;
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      // Ignore hidden elements (e.g. desktop sidebar when on mobile)
      if (r.width < 12 || r.height < 12 || r.right < 0 || r.left > window.innerWidth) {
        setRect(null);
        return;
      }
      // For large workspace containers, cap spotlight height cleanly inside viewport
      const clampedTop = Math.max(8, r.top);
      const clampedHeight = Math.min(r.height, window.innerHeight - clampedTop - 16, 420);
      setRect({
        top: clampedTop,
        left: Math.max(8, r.left),
        width: Math.min(r.width, window.innerWidth - 16),
        height: Math.max(36, clampedHeight),
      });
    }

    measure();
    const timer = window.setTimeout(measure, 120);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, stepIdx, step.targetSelector, location.pathname]);

  if (!open) return null;

  // Compute smart card placement (to the right of sidebar items on desktop, centered bottom on mobile/large targets)
  const cardWidth = Math.min(390, viewport.w - 24);
  let cardStyle: React.CSSProperties;

  if (rect && viewport.w >= 1024 && rect.width < 320) {
    // Sidebar item spotlight -> float nicely to the right of the sidebar
    const left = Math.min(rect.left + rect.width + 20, viewport.w - cardWidth - 16);
    const top = Math.max(16, Math.min(rect.top - 12, viewport.h - 330));
    cardStyle = { top, left, width: cardWidth };
  } else {
    // Centered bottom floating card (works great on mobile and for full-workspace steps)
    cardStyle = {
      bottom: 24,
      left: "50%",
      transform: "translateX(-50%)",
      width: cardWidth,
    };
  }

  return (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-label={`Trainer Walkthrough — ${step.title}`}
    >
      {/* Dimmed backdrop when no element spotlight rect is active */}
      {!rect && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-[2px] transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Spotlight Cutout Ring (box-shadow dims everything outside the target rect) */}
      {rect && (
        <>
          <div className="fixed inset-0" onClick={onClose} />
          <div
            className="fixed rounded-2xl border-2 border-primary pointer-events-none transition-all duration-200 ease-out"
            style={{
              top: rect.top - 5,
              left: rect.left - 5,
              width: rect.width + 10,
              height: rect.height + 10,
              boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.72), 0 0 28px rgba(52, 211, 153, 0.35)",
            }}
          />
        </>
      )}

      {/* Floating Tour Card */}
      <div
        className="fixed z-[81] rounded-3xl bg-surface-card border border-primary/50 shadow-[0_24px_70px_rgba(0,0,0,0.65)] p-5 flex flex-col gap-3.5 transition-all duration-200"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center shrink-0">
              <Icon name={step.icon} size={20} filled />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-primary">
                {step.badge}
              </div>
              <div className="text-[11px] text-on-surface-muted truncate">
                {brandName} Studio Walkthrough
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close walkthrough"
            className="w-8 h-8 rounded-full bg-surface-card-elevated hover:bg-surface-card-header text-on-surface-secondary hover:text-on-surface flex items-center justify-center cursor-pointer shrink-0"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-base font-bold tracking-tight text-on-surface">{step.title}</h3>
          <p className="text-xs sm:text-[13px] text-on-surface-secondary leading-relaxed">
            {step.body}
          </p>
        </div>

        <div className="p-3 rounded-2xl bg-primary-tint/45 border border-primary-border/70 text-xs text-on-surface leading-snug flex items-start gap-2">
          <Icon name="tips_and_updates" size={16} className="text-primary shrink-0 mt-0.5" />
          <span>{step.tip}</span>
        </div>

        {/* Progress Dots */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            {WALKTHROUGH_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to step ${idx + 1}: ${s.title}`}
                onClick={() => setStepIdx(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === stepIdx
                    ? "w-5 bg-primary"
                    : idx < stepIdx
                      ? "w-2 bg-primary/50"
                      : "w-2 bg-outline-strong"
                }`}
              />
            ))}
          </div>
          <span className="text-[11px] font-mono text-on-surface-muted tabular-nums">
            {stepIdx + 1} / {WALKTHROUGH_STEPS.length}
          </span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-outline-subtle">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3 rounded-full text-xs font-semibold text-on-surface-muted hover:text-on-surface cursor-pointer"
          >
            Skip Tour
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="h-9 px-3.5 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-outline text-xs font-semibold cursor-pointer"
              >
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  onClose();
                } else {
                  setStepIdx((i) => Math.min(WALKTHROUGH_STEPS.length - 1, i + 1));
                }
              }}
              className="h-9 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{isLast ? "Finish Tour" : "Next"}</span>
              <Icon name={isLast ? "check" : "arrow_forward"} size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
