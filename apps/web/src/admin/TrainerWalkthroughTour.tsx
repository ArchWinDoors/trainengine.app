import React, { useEffect, useLayoutEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";

export interface WalkthroughStep {
  id: string;
  route?: string;
  targetSelector?: string;
  icon: string;
  badge: string;
  title: string;
  body: string;
  tip: string;
}

export const STUDIO_WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: "overview",
    route: "/admin",
    targetSelector: '[data-tour="nav-overview"]',
    icon: "dashboard",
    badge: "Step 1 · Command Center",
    title: "Welcome to Your Training Overview",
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
    tip: "Click 'Builder Tutorial' inside Workout Plans anytime for a dedicated step-by-step walkthrough of the Plan Builder.",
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
    title: "Brand, Website & Hosted Landing Page",
    body: "Upload dark & light logos, pick your accent color, connect your domain, and enable your hosted studio landing page with optional feature blocks.",
    tip: "You can replay this walkthrough anytime from the 'Studio Walkthrough' button in your menu.",
  },
];

export const WORKOUT_BUILDER_TOUR_STEPS: WalkthroughStep[] = [
  {
    id: "builder-saved",
    targetSelector: '[data-tour="builder-saved-plans"]',
    icon: "folder_open",
    badge: "Builder 1 · Saved Library",
    title: "Manage, Filter & Duplicate Saved Plans",
    body: "Every workout you create lives here alphabetically. Click a plan to edit it in-place (preserving client assignments), duplicate it for a new phase, or filter by client.",
    tip: "Hit 'Minimize' while building to give yourself maximum room for the Exercise Library below.",
  },
  {
    id: "builder-library",
    targetSelector: '[data-tour="builder-library"]',
    icon: "fitness_center",
    badge: "Builder 2 · Exercises & Blocks",
    title: "Pick Exercises or Drop In Saved Blocks",
    body: "Filter the Exercise Library by muscle group or equipment (Weights, Chest, Back, Legs, Core, Mobility…) and tap any exercise to add it directly into your active section.",
    tip: "Switch to the 'Saved Blocks' tab to insert reusable Warmup, Mobility, or Finisher blocks in one click.",
  },
  {
    id: "builder-meta",
    targetSelector: '[data-tour="builder-meta"]',
    icon: "edit_note",
    badge: "Builder 3 · Title & Starter Plan",
    title: "Name Your Plan & Optional Starter Toggle",
    body: "Give your session a clear name (e.g. 'Day 1 — Push Strength') and add workout-level notes your client sees before starting.",
    tip: "Tick 'Starter Plan' to automatically assign this workout to every newly registered client in your studio.",
  },
  {
    id: "builder-sections",
    targetSelector: '[data-tour="builder-sections"]',
    icon: "view_agenda",
    badge: "Builder 4 · Sections & Drag-and-Drop",
    title: "Structure Regular, Superset & Circuit Sections",
    body: "Group exercises into Regular, Superset, or Circuit sections. Drag the grip handles to reorder exercises or move them across sections, and click 'Save as Block' to reuse any section later.",
    tip: "Use the 'Bulk Edit' toggle inside a section to apply sets, rep ranges, RIR, or rest timers across all exercises at once.",
  },
  {
    id: "builder-cues",
    targetSelector: '[data-tour="builder-sections"]',
    icon: "video_call",
    badge: "Builder 5 · Sets, RIR & Technique Video",
    title: "Customize Sets, Reps, Cues & Videos",
    body: "On every exercise row, set prescribed sets, rep range or time target, target weight, RIR, rest timer, and a personalized coach cue shown right inside the client's logger.",
    tip: "Attach a routine-specific YouTube clip or upload your own technique video for bespoke form guidance.",
  },
  {
    id: "builder-save",
    targetSelector: '[data-tour="builder-save"]',
    icon: "person_add",
    badge: "Builder 6 · Save & Schedule",
    title: "Save & Assign Directly to Clients",
    body: "Click 'Save Workout Plan' to store it. Right after saving (or from any Saved Plan row), click 'Assign to Clients' to schedule it on specific weekdays and program weeks.",
    tip: "Clients immediately see the new workout in their mobile app with HD demos and live rest timers.",
  },
];

export const CLIENT_WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: "client-home",
    route: "/app",
    targetSelector: '[data-tour="client-nav-home"]',
    icon: "home",
    badge: "Step 1 · Home Hub",
    title: "Welcome to Your Training Hub",
    body: "See your daily workout schedule, habit progress, Trainer Notes, and quick check-in prompts all on one clean screen.",
    tip: "Tap Today's Workout anytime to jump straight into your session.",
  },
  {
    id: "client-workouts",
    route: "/app/workouts",
    targetSelector: '[data-tour="client-nav-workouts"]',
    icon: "fitness_center",
    badge: "Step 2 · Workouts & Logger",
    title: "Log Sets, Demos & Muscle Heat Map",
    body: "Open any assigned workout to preview HD exercise demos, follow your trainer's cues, and log reps & weights with built-in rest timers.",
    tip: "Enter your weight on Set 1 and it automatically copies down to remaining sets — and saves for your next session!",
  },
  {
    id: "client-habits",
    route: "/app/habits",
    targetSelector: '[data-tour="client-nav-habits"]',
    icon: "spa",
    badge: "Step 3 · Habits & Activities",
    title: "Daily Habits, Streaks & Extra Activities",
    body: "Tap your daily habit rings to stay on streak, add personal habits from Goal Templates, or log walks, swims, cycling, and recovery.",
    tip: "Tap any habit card to inspect your monthly completion calendar and best streak.",
  },
  {
    id: "client-nutrition",
    route: "/app/nutrition",
    targetSelector: '[data-tour="client-nav-nutrition"]',
    icon: "nutrition",
    badge: "Step 4 · Nutrition Logger",
    title: "Fast Food, Barcode & AI Meal Logging",
    body: "Track calories and macros with 1,000+ curated foods, a live barcode scanner, AI photo or text meal estimation, and 1-tap saved favorite meals.",
    tip: "Tap 'AI Meal' to snap a photo or type what you ate for instant macro estimates.",
  },
  {
    id: "client-profile",
    route: "/app/profile",
    targetSelector: '[data-tour="client-nav-profile"]',
    icon: "person",
    badge: "Step 5 · Health Sync & Settings",
    title: "Health Sync, Theme & Preferences",
    body: "Connect Apple Health or Samsung Health / Health Connect to sync steps and body weight automatically, pick your app accent color, and manage your profile.",
    tip: "You can replay this App Tour anytime from your Profile or sidebar menu.",
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function SpotlightTour({
  open,
  subtitle,
  steps,
  onClose,
}: {
  open: boolean;
  subtitle: string;
  steps: WalkthroughStep[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ w: 1200, h: 800 });

  const step = steps[stepIdx] ?? steps[0];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === steps.length - 1;

  useEffect(() => {
    if (open) {
      setStepIdx(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !step?.route) return;
    if (location.pathname !== step.route) {
      navigate(step.route);
    }
  }, [open, step?.route, location.pathname, navigate]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight") {
        setStepIdx((i) => (i < steps.length - 1 ? i + 1 : i));
      } else if (e.key === "ArrowLeft") {
        setStepIdx((i) => (i > 0 ? i - 1 : i));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, steps.length]);

  function findVisibleTarget(selector?: string): HTMLElement | null {
    if (!selector) return null;
    const nodes = Array.from(document.querySelectorAll(selector)) as HTMLElement[];
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      if (r.width >= 12 && r.height >= 12 && r.right >= 0 && r.left <= window.innerWidth) {
        return el;
      }
    }
    return null;
  }

  // Auto-scroll target element gently into view when stepping through in-page tutorials
  useEffect(() => {
    if (!open || !step?.targetSelector) return;
    const el = findVisibleTarget(step.targetSelector);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const isOffscreen = r.top < 24 || r.bottom > window.innerHeight - 24;
    if (isOffscreen) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [open, stepIdx, step?.targetSelector]);

  useLayoutEffect(() => {
    if (!open) {
      setRect(null);
      return;
    }

    function measure() {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const el = findVisibleTarget(step?.targetSelector);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const clampedTop = Math.max(8, r.top);
      const clampedHeight = Math.min(r.height, window.innerHeight - clampedTop - 16, 420);
      if (clampedHeight < 20) {
        setRect(null);
        return;
      }
      setRect({
        top: clampedTop,
        left: Math.max(8, r.left),
        width: Math.min(r.width, window.innerWidth - 16),
        height: clampedHeight,
      });
    }

    measure();
    const t1 = window.setTimeout(measure, 140);
    const t2 = window.setTimeout(measure, 420);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, stepIdx, step?.targetSelector, location.pathname]);

  if (!open || !step) return null;

  const cardWidth = Math.min(395, viewport.w - 24);
  let cardStyle: React.CSSProperties;

  if (rect && viewport.w >= 1024 && rect.width < 460 && rect.left + rect.width + cardWidth + 32 < viewport.w) {
    // Float cleanly to the right of left-column / sidebar targets
    const left = rect.left + rect.width + 20;
    const top = Math.max(16, Math.min(rect.top, viewport.h - 340));
    cardStyle = { top, left, width: cardWidth };
  } else if (rect && viewport.w >= 1024 && rect.left > cardWidth + 32 && rect.width < viewport.w * 0.72) {
    // Float cleanly to the left of right-column targets (like the Plan Composer)
    const left = Math.max(16, rect.left - cardWidth - 20);
    const top = Math.max(16, Math.min(rect.top, viewport.h - 340));
    cardStyle = { top, left, width: cardWidth };
  } else if (rect && rect.top > viewport.h * 0.55) {
    // Target is near bottom (e.g. floating nav / Save button) -> float cleanly below status bar
    cardStyle = {
      top: "calc(var(--safe-top, 0px) + 16px)",
      left: "50%",
      transform: "translateX(-50%)",
      width: cardWidth,
      maxHeight: "calc(100dvh - var(--safe-top, 0px) - var(--safe-bottom, 0px) - 110px)",
    };
  } else {
    // Default centered bottom floating card above system navigation bar
    cardStyle = {
      bottom: "calc(var(--safe-bottom, 0px) + 20px)",
      left: "50%",
      transform: "translateX(-50%)",
      width: cardWidth,
      maxHeight: "calc(100dvh - var(--safe-top, 0px) - var(--safe-bottom, 0px) - 36px)",
    };
  }

  return (
    <div
      className="fixed inset-0 z-[80]"
      role="dialog"
      aria-modal="true"
      aria-label={`${subtitle} — ${step.title}`}
    >
      {!rect && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-[2px] transition-opacity"
          onClick={onClose}
        />
      )}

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

      <div
        className="fixed z-[81] rounded-3xl bg-surface-card border border-primary/50 shadow-[0_24px_70px_rgba(0,0,0,0.65)] p-5 flex flex-col gap-3.5 overflow-y-auto transition-all duration-200"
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
              <div className="text-[11px] text-on-surface-muted truncate">{subtitle}</div>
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

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            {steps.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Go to step ${idx + 1}: ${s.title}`}
                onClick={() => setStepIdx(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${idx === stepIdx
                    ? "w-5 bg-primary"
                    : idx < stepIdx
                      ? "w-2 bg-primary/50"
                      : "w-2 bg-outline-strong"
                  }`}
              />
            ))}
          </div>
          <span className="text-[11px] font-mono text-on-surface-muted tabular-nums">
            {stepIdx + 1} / {steps.length}
          </span>
        </div>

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
                  setStepIdx((i) => Math.min(steps.length - 1, i + 1));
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

export function TrainerWalkthroughTour({
  open,
  brandName,
  onClose,
}: {
  open: boolean;
  brandName: string;
  onClose: () => void;
}) {
  return (
    <SpotlightTour
      open={open}
      subtitle={`${brandName} Studio Walkthrough`}
      steps={STUDIO_WALKTHROUGH_STEPS}
      onClose={onClose}
    />
  );
}
