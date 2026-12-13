---
name: "Train Engine — White-Label Personal Training Design System"
description: "A dark-first, tactile, white-label design system for Train Engine's React web application, unifying a mobile-first Client coaching experience and a desktop-first Trainer Admin Dashboard."
---

## Overview

**Train Engine** (`trainengine.app`) is a white-label personal training platform delivered as a responsive React web application and hosted behind **Nginx** on each trainer's custom domain (e.g., `app.coachname.com` or `coachname.trainengine.app`).

The visual identity follows an **"Obsidian Coaching Precision"** aesthetic:
- **Dark-first, focused, and distraction-free** so clients can log workouts in a gym under bright overhead lights or dim home rooms without glare, while trainers can monitor dozens of clients with calm, high-legibility clarity.
- **White-label ready by architecture**: Neutral obsidian surfaces (`#111112`–`#2C2F32`) form an invariant structural canvas, while a single semantic **Brand Primary** color (`--brand-primary`, defaulting to Athletic Emerald `#34D399`) drives hero headers, primary pill CTAs, active tabs, chart fills, rest timer progress, and tinted icon badges. Any trainer can swap their logo, wordmark, hero banner, and accent color without breaking visual hierarchy or readability.
- **Two tightly unified surfaces**:
  1. **Client Experience (Mobile-First Web App / PWA)**: Daily tasks & habits, coach notes & resource vault, structured workout routines with real-time set/rep/weight/time/RIR logging, anatomical exercise demo videos, progress charts, post-workout check-ins, nutrition & macro tracking, and activity/profile settings.
  2. **Trainer Admin Dashboard (Desktop-First Responsive Web Console)**: Client roster management, email/OAuth invite onboarding, pre-defined workout schema & section builder, goal & habit assignment, check-in review queue, coach notes/messaging, and white-label brand & custom-domain configuration.

## Colors

Depth is created by stepping up dark charcoal luminance rather than stacking heavy borders or colored backgrounds. Neutral surfaces remain invariant across all white-label tenants, while `--brand-*` tokens adapt to each trainer's brand. Fixed semantic and macro colors never shift with trainer branding so health and status indicators stay universally clear.

- **Brand Primary (`#34D399`)**: Full-pill primary CTAs (`Start Workout`, `Finish Workout`, `Submit`, `Add`), completed set check circles, active tab icons, area/bar chart strokes & bars, active calendar dates, and rest-timer progress bar.
- **Brand Header Gradient (`#34D399` → `#11C28A`)**: Curved top hero banner on the Client Home screen and duotone photographic overlay on Workout Routine preview banners.
- **Brand Tint**: Soft translucent backing (`#003825`) for icon squares (`Tasks`, `Resources`, `Notes`, `Max Weight`, `Max 1RM`, `Best Volume`, `Sessions`) and workout section markers (`Warmup`, `Workout`, `Bike Cooldown`).
- **Neutral Surface Ladder**: `#111112` canvas → `#19191B` card → `#222225` elevated nested card → `#242528` active logging body → `#2C2F32` exercise card header band → `#FFFFFF` media stage exclusively for anatomical exercise illustrations and demo videos.
- **Semantic & Macro Colors**: Success `#67CE67`, Destructive `#EE7573`, Warning `#E9A23A`, Carbs `#62C5D6`, Fat `#946FF0`, Protein `#E9A23A`.

```yaml
colors:
  primary: "#34D399"
  primary-hover: "#45DFA4"
  primary-pressed: "#11C28A"
  primary-tint: "#003825"
  primary-border: "#005137"
  on-primary: "#111112"
  header-gradient-start: "#34D399"
  header-gradient-end: "#11C28A"
  surface: "#111112"
  on-surface: "#F5F5F7"
  on-surface-secondary: "#A1A1AA"
  on-surface-muted: "#71717A"
  on-surface-placeholder: "#63636B"
  on-surface-inverse: "#111112"
  surface-card: "#19191B"
  surface-card-elevated: "#222225"
  surface-card-header: "#2C2F32"
  surface-card-body: "#242528"
  surface-input: "#262629"
  surface-pill-glass: "#303032"
  surface-pill-active: "#18181A"
  surface-modal-glass: "#26262A"
  surface-media-stage: "#FFFFFF"
  outline-subtle: "#242427"
  outline: "#2E2E32"
  outline-strong: "#3F3F45"
  success: "#67CE67"
  success-tint: "#1F2E21"
  on-success: "#111112"
  destructive: "#EE7573"
  destructive-tint: "#342223"
  on-destructive: "#111112"
  warning: "#E9A23A"
  info: "#5992ED"
  macro-carbs: "#62C5D6"
  macro-fat: "#946FF0"
  macro-protein: "#E9A23A"
```

## Typography

**Inter** serves as the primary UI and headline font, paired with **JetBrains Mono** for code/domain snippets and strict `tabular-nums` on all workout timers (`00:16`, `0:29`), set inputs (`10`, `14`, `2.5`), personal records (`51.3 kg`), habit streaks (`88 Days`), calorie/macro readouts, and step counts (`5,323`) so numbers align cleanly in columns and never jitter while ticking.

```yaml
typography:
  display:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 37px
    letterSpacing: -0.8px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.48px
  headline-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 23px
    letterSpacing: -0.27px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 13px
    letterSpacing: 0.88px
  metric-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 31px
    letterSpacing: -0.5px
  metric-input:
    fontFamily: "Inter"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 25px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

- Strict **4px base unit** with primary layout rhythm on `8px`, `12px`, `16px`, and `20px` increments.
- **Client App Layout (Mobile-First)**: Single-column scrollable canvas on mobile (`< 768px`) with `16px` horizontal gutters, `16px` vertical card gaps, and `96px` bottom safe padding so content scrolls cleanly behind the floating glass bottom navigation pill. On tablet and desktop (`>= 768px`), content centers into a focused column (`560px` for workouts/forms, up to `960px` 2-column grid for Home, Habits, Nutrition, History) paired with a slim left navigation rail.
- **Branded Curved Hero (Client Home)**: Full-bleed branded gradient top header (`180px` height on mobile) housing the Trainer logo, brand name, notification/message pill cluster, date overline, and greeting, transitioning into the `#111112` canvas via a `24px` top-rounded dark content sheet.
- **Trainer Admin Dashboard (Desktop-First)**: Fixed left sidebar (`260px`), `64px` top utility bar with breadcrumbs and global client search, and a 12-column fluid workspace (`max-width: 1360px`, `24px`–`32px` padding).

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  3xl: 32px
  4xl: 48px
```

## Elevation & Depth

Train Engine avoids muddy drop shadows on dark backgrounds and uses a **three-tier depth model**:

1. **Tier 0 — Canvas (`#111112`)**: Deep obsidian base.
2. **Tier 1 — Surface Stepping (`#19191B` → `#222225` → `#2C2F32`)**: Standard cards, nested sub-cards, and exercise header bands separate purely via subtle luminance steps and `1px solid rgba(255, 255, 255, 0.07)` hairlines. **No drop shadows on resting cards.**
3. **Tier 2 — Translucent Frosted Glass (`backdrop-filter: blur(20px) saturate(140%)`)**: Reserved exclusively for floating persistent chrome and transient overlays: floating 5-tab bottom navigation capsule, active workout top timer pills, context popover menus, confirmation alerts, and the floating rest timer dock.

## Shapes

The shape language blends **athletic firmness** with **approachable, thumb-friendly softness**:
- **Bottom Sheets & Routine Hero Cards**: `24px` (`2xl`) top/outer radius.
- **Primary Section Cards**: `20px` (`xl`) radius (`Tasks`, `Resources`, `Notes`, `Exercise Logging Card`, `Calendar`, `Stat Tiles`).
- **Nested Cards, Media Stages & Chart Frames**: `16px` (`lg`) radius (`Vault`, `Collections`, white anatomical demo video container).
- **Exercise Thumbnails & Form Inputs**: `12px` (`md`) radius (`44×44px` white anatomical icons, text inputs, numeric quick-log boxes).
- **Inline Schema Badges & Section Tags**: `10px` (`sm`) or `6px` (`xs`) radius (`2 sets`, `10-12 reps`, `Warmup`, set index badges).
- **Primary Actions, Segmented Controls & Navigation Capsules**: `9999px` (`pill`) radius (`Start Workout`, `Finish Workout`, `Submit`, floating bottom nav bar, circular icon buttons).

```yaml
rounded:
  xs: 6px
  sm: 10px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  pill: 9999px
```

## Motion & Micro-interaction

Motion is crisp, tactile, and restrained so gym logging feels immediate without distracting from the workout. Interactive feedback lands within `100ms`, while drawers and modal sheets enter with a smooth `250ms` deceleration curve.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice**: Encouraging, direct, and grounded — like a knowledgeable coach standing beside you. No hype, no buzzwords ("Elevate", "Reimagine", "Seamlessly").
- **Capitalisation**: Sentence case for coach notes, instructions, and check-in questions; Title Case for navigation labels, section headers (`Tasks`, `Resources`, `Notes`), and primary action buttons (`Start Workout`, `Finish Workout`); UPPERCASE tracked overlines for dates (`SUNDAY, DEC 13`) and table column headers (`REPS`, `WEIGHT`, `RIR`).
- **Terminology**: Use consistent domain terms across both Client and Trainer views (`Routine`, `Section`, `Set`, `Habit`, `Check-In`, `Vault`, `Collections`).
- **Button and action labels**: Verb-first outcome labels (`Start Workout`, `Finish Workout`, `Add Set`, `Invite Client`, `Save Schema`).
- **Numbers, dates, and units**: Always use `tabular-nums`, explicit units (`kg`, `min`, `cups`, `kcals`, `g`), and concise date formats (`Dec 13`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **List** → `@components/list.html` — `list-single`, `list-two-line`, `list-leading-icon`, `list-trailing-action`, `list-interactive`, `list-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

## Do's and Don'ts

- **Do** keep all primary surfaces neutral dark charcoal (`#111112`, `#19191B`, `#222225`) so any trainer's custom `--brand-primary` color looks intentional and premium.
- **Do** render anatomical exercise illustrations and demo videos inside crisp `#FFFFFF` rounded containers (`12px` for thumbnails, `16px` for detail players) — never invert or tint anatomical art dark.
- **Do** enforce `tabular-nums` on every timer, weight, rep, RIR, macro, streak, and chart axis value.
- **Do** keep primary action buttons (`Start Workout`, `Finish Workout`, `Submit`, `Save Schema`) full-pill (`9999px`) and limited to one dominant primary CTA per viewport.
- **Don't** apply heavy drop shadows to standard dark cards — use luminance stepping and `1px solid rgba(255,255,255,0.07)` borders instead.
- **Don't** tint the entire app background with the trainer's brand color; confine brand saturation to the Home curved hero banner, primary buttons, active indicators, charts, and subtle tinted icon badges.
- **Don't** hardcode platform names into client-facing headers — always bind to `{tenant.brandName}` and `{tenant.logoUrl}`.
- **Don't** let macro chart colors (`Carbs` `#62C5D6`, `Fat` `#946FF0`, `Protein` `#E9A23A`) or destructive red (`#EE7573`) get overridden by a trainer's brand primary token.
