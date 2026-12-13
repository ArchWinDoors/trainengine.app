---
name: "Train Engine — White-Label Personal Training Design System"
platform: "Train Engine"
domain: "trainengine.app"
version: "1.0.0"
description: "A dark-first, tactile, white-label design system for Train Engine's React web application (served on trainer custom domains via Nginx), unifying a mobile-first Client coaching experience and a desktop-first Trainer Admin Dashboard."
theme:
  mode: "dark-default"
  supportsLightMode: true
  whiteLabelOverridable:
    - "colors.brand.primary"
    - "colors.brand.primaryHover"
    - "colors.brand.primaryTint"
    - "colors.brand.headerGradientStart"
    - "colors.brand.headerGradientEnd"
    - "brand.name"
    - "brand.logoUrl"
    - "brand.faviconUrl"
    - "brand.heroBannerUrl"
colors:
  brand:
    primary: "#5992ED"
    primaryHover: "#6CA0F2"
    primaryPressed: "#467EDB"
    primaryTint: "rgba(89, 146, 237, 0.14)"
    primaryBorder: "rgba(89, 146, 237, 0.35)"
    onPrimary: "#FFFFFF"
    headerGradientStart: "#5992ED"
    headerGradientEnd: "#4D82D8"
  surface:
    canvas: "#111112"
    card: "#19191B"
    cardElevated: "#222225"
    cardHeader: "#2C2F32"
    cardBody: "#242528"
    input: "#262629"
    pillGlass: "rgba(48, 48, 50, 0.78)"
    pillActive: "#18181A"
    modalGlass: "rgba(38, 38, 42, 0.88)"
    mediaStage: "#FFFFFF"
  text:
    primary: "#F5F5F7"
    secondary: "#A1A1AA"
    muted: "#71717A"
    placeholder: "#63636B"
    inverse: "#111112"
  border:
    subtle: "rgba(255, 255, 255, 0.07)"
    default: "rgba(255, 255, 255, 0.11)"
    strong: "rgba(255, 255, 255, 0.18)"
  semantic:
    success: "#67CE67"
    successTint: "rgba(103, 206, 103, 0.14)"
    destructive: "#EE7573"
    destructiveTint: "rgba(238, 117, 115, 0.14)"
    warning: "#E9A23A"
    info: "#5992ED"
  macros:
    carbs: "#62C5D6"
    fat: "#946FF0"
    protein: "#E9A23A"
typography:
  fontFamily:
    sans: "Inter, -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif"
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace"
  numericVariant: "tabular-nums"
  scale:
    display:
      fontSize: "2rem"
      lineHeight: "1.15"
      fontWeight: 700
      letterSpacing: "-0.025em"
    h1:
      fontSize: "1.5rem"
      lineHeight: "1.25"
      fontWeight: 700
      letterSpacing: "-0.02em"
    h2:
      fontSize: "1.125rem"
      lineHeight: "1.3"
      fontWeight: 600
      letterSpacing: "-0.015em"
    h3:
      fontSize: "1rem"
      lineHeight: "1.35"
      fontWeight: 600
    body:
      fontSize: "0.9375rem"
      lineHeight: "1.5"
      fontWeight: 400
    bodySm:
      fontSize: "0.875rem"
      lineHeight: "1.45"
      fontWeight: 400
    caption:
      fontSize: "0.75rem"
      lineHeight: "1.35"
      fontWeight: 500
    overline:
      fontSize: "0.6875rem"
      lineHeight: "1.2"
      fontWeight: 600
      letterSpacing: "0.08em"
      textTransform: "uppercase"
    metricLg:
      fontSize: "1.75rem"
      lineHeight: "1.1"
      fontWeight: 700
      fontVariantNumeric: "tabular-nums"
    metricInput:
      fontSize: "1.375rem"
      lineHeight: "1.15"
      fontWeight: 600
      fontVariantNumeric: "tabular-nums"
spacing:
  unit: "4px"
  scale:
    xs: "4px"
    sm: "8px"
    md: "12px"
    lg: "16px"
    xl: "20px"
    2xl: "24px"
    3xl: "32px"
    4xl: "48px"
rounded:
  xs: "6px"
  sm: "10px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  pill: "9999px"
elevation:
  strategy: "surface-stepping-and-glass"
  glassBlur: "20px"
  shadows:
    none: "none"
    floatingPill: "0 12px 32px rgba(0, 0, 0, 0.45)"
    modal: "0 20px 60px rgba(0, 0, 0, 0.6)"
components:
  primaryButton:
    background: "{colors.brand.primary}"
    color: "{colors.brand.onPrimary}"
    radius: "{rounded.pill}"
    height: "52px"
  secondaryButton:
    background: "{colors.surface.cardHeader}"
    color: "{colors.text.primary}"
    radius: "{rounded.pill}"
    height: "48px"
  card:
    background: "{colors.surface.card}"
    border: "1px solid {colors.border.subtle}"
    radius: "{rounded.xl}"
    padding: "{spacing.scale.lg}"
  nestedCard:
    background: "{colors.surface.cardElevated}"
    border: "1px solid {colors.border.subtle}"
    radius: "{rounded.lg}"
    padding: "{spacing.scale.md}"
  exerciseThumbnail:
    background: "{colors.surface.mediaStage}"
    radius: "{rounded.md}"
    size: "44px"
  floatingNavBar:
    background: "{colors.surface.pillGlass}"
    border: "1px solid {colors.border.default}"
    radius: "{rounded.pill}"
    height: "64px"
---

# Train Engine (`trainengine.app`) — Design System & Stitch Specification

## 1. Overview

**Train Engine** (`trainengine.app`) is a white-label personal training platform delivered as a responsive React web application and hosted behind **Nginx** on each trainer's custom domain (e.g., `app.coachname.com` or `coachname.trainengine.app`).

The visual identity follows an **"Obsidian Coaching Precision"** aesthetic:
- **Dark-first, focused, and distraction-free** so clients can log workouts in a gym under bright overhead lights or dim home rooms without glare, while trainers can monitor dozens of clients with calm, high-legibility clarity.
- **White-label ready by architecture**: Neutral obsidian surfaces (`#111112`–`#2C2F32`) form an invariant structural canvas, while a single semantic **Brand Primary** color (`--brand-primary`, defaulting to Electric Sky Blue `#5992ED`) drives hero headers, primary pill CTAs, active tabs, chart fills, rest timer progress, and tinted icon badges. Any trainer can swap their logo, wordmark, hero banner, and accent color without breaking visual hierarchy or readability.
- **Two tightly unified surfaces**:
  1. **Client Experience (Mobile-First Web App / PWA)**: Daily tasks & habits, coach notes & resource vault, structured workout routines with real-time set/rep/weight/time/RIR logging, anatomical exercise demo videos, progress charts, post-workout check-ins, nutrition & macro tracking, and activity/profile settings.
  2. **Trainer Admin Dashboard (Desktop-First Responsive Web Console)**: Client roster management, email/OAuth invite onboarding, pre-defined workout schema & section builder, goal & habit assignment, check-in review queue, coach notes/messaging, and white-label brand & custom-domain configuration.

---

## 2. Colors

### Neutral Surface Ladder (Invariant Across All Tenants)
Depth is created by stepping up dark charcoal luminance rather than stacking heavy borders or colored backgrounds:

| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `surface.canvas` | `#111112` | App root background and page backdrop |
| `surface.card` | `#19191B` | Primary content cards (Tasks, Resources, Notes, Charts, Stat Tiles, Settings Groups) |
| `surface.cardElevated` | `#222225` | Nested cards inside containers (Vault/Collections sub-cards, Goal rows, Calendar cells) |
| `surface.cardBody` | `#242528` | Active exercise logging table body |
| `surface.cardHeader` | `#2C2F32` | Active exercise card header band, secondary pill buttons, chip backgrounds |
| `surface.input` | `#262629` | Text fields, search bars, quick-log numeric inputs |
| `surface.pillGlass` | `rgba(48, 48, 50, 0.78)` | Floating bottom nav capsule, top workout timer & action pills, overlay menus |
| `surface.mediaStage` | `#FFFFFF` | Crisp white container exclusively for anatomical exercise illustrations and demo videos |

### Dynamic White-Label Brand Palette (`--brand-*`)
On initial page load (resolved by Nginx `Host` header → `/api/tenant/brand`), the React app injects the trainer's brand variables into `:root`. Default Train Engine reference values:

- **Brand Primary (`#5992ED` — Electric Sky Blue)**: Full-pill primary CTAs (`Start Workout`, `Finish Workout`, `Submit`, `Add`), completed set check circles, active tab icons, area/bar chart strokes & bars, active calendar dates, rest-timer progress bar.
- **Brand Header Gradient (`#5992ED` → `#4D82D8`)**: Curved top hero banner on the Client Home screen and duotone photographic overlay on Workout Routine preview banners.
- **Brand Tint (`rgba(89, 146, 237, 0.14)`)**: Soft translucent backing for icon squares (`Tasks`, `Resources`, `Notes`, `Max Weight`, `Max 1RM`, `Best Volume`, `Sessions`) and workout section markers (`Warmup`, `Workout`, `Bike Cooldown`).
- **Auto-Contrast Rule**: If a trainer selects a very light brand primary (e.g., lime `#C8F550` or yellow `#FACC15`), `--brand-on-primary` automatically switches from `#FFFFFF` to `#111112` to maintain WCAG AA (`>= 4.5:1`) contrast.

### Fixed Semantic & Data Visualization Colors
These colors never shift with trainer branding so health and status indicators stay universally clear:
- **Verified / Connected / Success (`#67CE67`)**: Verified food checkmarks, connected integration status (`Apple Health: Connected`), goal completion indicators.
- **Destructive / Required (`#EE7573`)**: `Discard Workout`, `Logout`, required form field asterisks (`*`), overdue alerts in Trainer Admin.
- **Macro Data Trio**:
  - **Carbs**: `#62C5D6` (Cyan Teal)
  - **Fat**: `#946FF0` (Soft Violet)
  - **Protein**: `#E9A23A` (Warm Amber)

### Text & Hairline Borders
- **Primary Text (`#F5F5F7`)**: High-contrast soft white (avoids harsh pure `#FFFFFF` halation on OLED screens).
- **Secondary Text (`#A1A1AA`)**: Subtitles, coaching instructions, date labels, axis ticks, table headers.
- **Muted / Placeholder (`#71717A` / `#63636B`)**: Empty states, inactive calendar days, unstarted set placeholders (`-`).
- **Hairline Borders**: `rgba(255, 255, 255, 0.07)` on cards and list dividers; `rgba(255, 255, 255, 0.11)` on glass pills and menus.

---

## 3. Typography

- **Primary Font Family**: `Inter` (loaded via Google Fonts / self-hosted on Nginx) with native system fallback (`-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', Roboto, sans-serif`).
- **Tabular Numerals Everywhere**: Apply `font-variant-numeric: tabular-nums` to all workout timers (`00:16`, `0:29`), set inputs (`10`, `14`, `2.5`), personal records (`51.3 kg`), habit streaks (`88 Days`), calorie/macro readouts, and step counts (`5,323`) so numbers align cleanly in columns and never jitter while ticking.

### Hierarchy & Usage
| Style | Size / Line-Height | Weight | Usage |
| :--- | :--- | :--- | :--- |
| **Display** | `32px / 1.15` | `700` | Routine hero titles (*Foundation Stability Routine*), Trainer Admin KPI callouts |
| **H1 (Screen Title)** | `24px / 1.25` | `700` | Greeting (*Hi Ivy*), Drawer titles (*Static Lunge*, *Crunch Floor*), Admin page titles |
| **H2 (Section / Card Title)** | `18px / 1.3` | `600` | Header bar titles (*Workout*, *Habit*, *Nutrition*, *Profile*), Exercise names, Modal titles |
| **H3 (Row / Question Title)** | `16px / 1.35` | `600` | Check-in questions, Task names, Meal sections (*Breakfast*), Table group headers |
| **Body** | `15px / 1.5` | `400` | Coach notes, exercise form cues, check-in text answers |
| **Body Small** | `14px / 1.45` | `400` | Task progress subtitles (`0/15 min`), food serving info (`74 kcals, 1 large`), table cells |
| **Overline / Table Column** | `11px / 1.2` | `600` | Uppercase tracked (`0.08em`) labels: `SUNDAY, DEC 13`, `WORKOUT NOTES`, `REPS`, `WEIGHT`, `RIR`, `TIME`, `AVERAGE`, `INSTRUCTIONS`, `8 EXERCISES` |
| **Metric Input** | `22px / 1.15` | `600` | Tap-to-edit numeric cells inside active workout set rows |

---

## 4. Layout

### Base Grid & Spacing
- Strict **4px base unit** with primary layout rhythm on `8px`, `12px`, `16px`, and `20px` increments.
- Mobile screen horizontal gutter: `16px`. Vertical gap between top-level cards: `16px`. Internal card padding: `16px` (`20px` for modal sheets and admin panels).

### Client App Layout (Mobile-First Responsive Web)
- **Mobile (`< 768px`)**: Single-column scrollable canvas (`max-width: 100%`), bottom safe padding (`96px`) so content scrolls cleanly behind the floating glass bottom navigation pill.
- **Tablet & Desktop (`>= 768px`)**: Centered focused column (`max-width: 560px` for workouts/forms, up to `960px` 2-column grid for Home, Habits, Nutrition, and History) paired with a slim left navigation rail replacing the bottom pill bar.
- **Branded Curved Hero (Client Home)**: Full-bleed branded gradient top header (`180px` height on mobile) housing the Trainer logo, brand name, notification/message pill cluster, date overline, and greeting, transitioning into the `#111112` canvas via a `24px` top-rounded dark content sheet that overlaps the banner slightly.

### Trainer Admin Dashboard Layout (Desktop-First Responsive Web)
- **Desktop (`>= 1024px`)**:
  - **Fixed Left Sidebar (`260px`)**: `#151517` background, `1px` right hairline border. Displays Trainer's custom logo/wordmark at top (with subtle `Train Engine` platform badge in footer), primary nav links (`Overview`, `Clients`, `Workout Schemas`, `Exercise Library`, `Habits & Check-Ins`, `Resources`, `Brand & Domain`), and Trainer profile switcher at bottom.
  - **Top Utility Bar (`64px`)**: Contextual breadcrumbs, global client search (`⌘K`), pending check-in notifications, and primary quick-action CTA (`+ Invite Client` or `+ New Schema`).
  - **Fluid Content Workspace (`max-width: 1360px`, `24px`–`32px` padding)**: 12-column CSS Grid — 4-column KPI summary cards at top, 8/4 split for Client 360° Analytics + Coach Notes Rail, and split-pane editor for Workout Schema Builder (library drawer on left, live structured routine preview on right).
- **Mobile/Tablet Admin (`< 1024px`)**: Sidebar collapses into a slide-over drawer; tables convert into scannable stacked client cards.

---

## 5. Elevation & Depth

Train Engine avoids muddy drop shadows on dark backgrounds and uses a **three-tier depth model**:

1. **Tier 0 — Canvas (`#111112`)**: Deep obsidian base.
2. **Tier 1 — Surface Stepping (`#19191B` → `#222225` → `#2C2F32`)**: Standard cards, nested sub-cards, and exercise header bands separate purely via subtle luminance steps and `1px solid rgba(255, 255, 255, 0.07)` hairlines. **No drop shadows on resting cards.**
3. **Tier 2 — Translucent Frosted Glass (`backdrop-filter: blur(20px) saturate(140%)`)**: Reserved exclusively for floating persistent chrome and transient overlays:
   - Floating 5-tab bottom navigation capsule (`pillGlass` + `floatingPill` shadow)
   - Active workout top timer pill & stopwatch/overflow pill
   - Context popover menus (`Add Section`, `Reposition`, `Discard Workout`)
   - Confirmation alerts (`Discard Workout` modal)
   - Floating rest timer bar docked at the bottom edge during workouts

---

## 6. Shapes

The shape language blends **athletic firmness** with **approachable, thumb-friendly softness**:
- **Bottom Sheets & Routine Hero Cards**: `24px` (`2xl`) top/outer radius, with a centered `36px × 4px` muted drag handle (`rgba(255, 255, 255, 0.25)`) at top of sheets.
- **Primary Section Cards**: `20px` (`xl`) radius (`Tasks`, `Resources`, `Notes`, `Exercise Logging Card`, `Calendar`, `Stat Tiles`).
- **Nested Cards, Media Stages & Chart Frames**: `16px` (`lg`) radius (`Vault`, `Collections`, white anatomical demo video container).
- **Exercise Thumbnails & Form Inputs**: `12px` (`md`) radius (`44×44px` white anatomical icons, text inputs, numeric quick-log boxes).
- **Inline Schema Badges & Section Tags**: `8px`–`10px` (`sm`) radius (`2 sets`, `10-12 reps`, `Warmup`, `End of Warmup`, set index badges `1`, `2`, `3`).
- **Primary Actions, Segmented Controls & Navigation Capsules**: `9999px` (`pill`) radius (`Start Workout`, `Finish Workout`, `Submit`, `How To | History`, `Week | Month`, `Log | Plan`, floating bottom nav bar, circular back/settings icon buttons).

---

## 7. Components

### 7.1 Floating Glass Bottom Navigation Bar (Client Mobile)
- Centered floating capsule (`height: 64px`, `margin: 0 16px 12px`, `border-radius: 9999px`), `rgba(48, 48, 50, 0.78)` with `20px` backdrop blur and `1px` top highlight border.
- **5 Equal-Width Slots**: Home (house), Workouts (dumbbell), Habits (leaf), Nutrition (apple), Profile (circular `28px` client avatar).
- **Active State**: Encased in a dark `#18181A` inner pill capsule (`height: 52px`), icon stroke tinted to `--brand-primary` (`#5992ED`); avatar gains a `2px` `--brand-primary` ring.

### 7.2 Branded Hero Header (Client Home)
- Full-width gradient (`--brand-header-gradient-start` → `--brand-header-gradient-end`).
- Top row: Trainer brand icon mark left, Trainer brand name centered (`17px` Semibold), and translucent pill housing Notification Bell (with white unread indicator dot) + Coach Chat bubble right.
- Lower row: Uppercase date (`SUNDAY, DEC 13`, `75%` white) above bold greeting (`Hi Ivy`, `24px` Bold white).

### 7.3 Task & Habit List Rows
- Stacked inside a `#19191B` card with `1px` internal horizontal dividers.
- Left: `40×40px` circular icon container (`#222225` with subtle border) or circular thumbnail.
- Middle: Task title (`15px` Medium `#F5F5F7`) + progress subtitle (`13px` `#A1A1AA`, e.g., `0/15 min`, `0/8 cups`, `Not Started`).
- Right: `24×24px` circular completion checkbox (muted ring when incomplete; filled `--brand-primary` with white checkmark when done).

### 7.4 Structured Workout Timeline & Section Cards
- **Preview Timeline**: Section marker pills (`Warmup`, `Workout`, `Bike Cooldown` and closing `End of Warmup` pills in `--brand-primary-tint` fill with `--brand-primary` text) connected by a `1.5px` vertical line (`rgba(255,255,255,0.12)`) passing behind exercise rows.
- **Section Overview Card (Active Workout)**: Top bar with exercise thumbnail (or 2×2 exercise collage for multi-exercise sections), section title, pill badges (`4 Exercises`, `Regular`), numbered exercise list, and bottom dual buttons (`Edit` compact pill + `Start Section` flex-grow pill).

### 7.5 Active Exercise Set-Logging Card (Signature Component)
- **Two-zone dark card (`radius: 20px`)**:
  - **Header Zone (`#2C2F32`)**: `44×44px` white rounded anatomical thumbnail, Exercise Name (`16px` Semibold), inline prescription chips (`2 sets`, `10-12 reps`, `8-10sec time`), overflow `...` and collapse chevron, plus optional full-width trainer coaching note paragraph (`14px` `#D4D4D8`).
  - **Logging Grid (`#242528`)**: Dynamic column headers (`11px` uppercase `#71717A`) adapting to the exercise schema:
    - Strength: `REPS` | `WEIGHT` | `RIR` (optional)
    - Isometric / Mobility: `REPS` | `TIME`
    - Cardio: `TIME` | `DISTANCE`
  - **Set Rows**: Left set badge (`28×24px`, `#323338`, radius `6px`), centered `22px` tabular numeric tap inputs separated by subtle vertical hairlines, and right `34×34px` circular check toggle:
    - *Pending*: `#323338` fill, muted checkmark.
    - *Next / Active*: `#323338` fill with `2px solid --brand-primary` ring.
    - *Completed*: Solid `--brand-primary` fill with white checkmark; numeric text brightens from muted gray to crisp `#F5F5F7`.
  - **Footer Action Row**: `+ Add Set` pill button (flex-grow), `History` pill button with trend-line icon, and double-check `Complete All` circular button.

### 7.6 Exercise Detail Sheet (`How To` & `History`)
- Top 2-way pill segmented control (`How To` | `History`).
- **`How To` Tab**:
  - Pure white `#FFFFFF` rounded stage (`radius: 16px`, `16:10` aspect ratio) playing the looping anatomical demonstration video (from CloudFront CDN, e.g. `Crunches.mp4`) with highlighted target muscle groups.
  - **Optional Trainer Technique Video (YouTube)**: When the trainer has attached a YouTube technique link (regular video or vertical Short), display either a clean inline media pill switcher (`Animation` | `Coach Video`) above the player or a dedicated dark `COACH TECHNIQUE VIDEO` card directly beneath the anatomical loop using a click-to-load YouTube thumbnail facade (`youtube-nocookie.com`) with a `--brand-primary` play button.
  - Dark `#19191B` `INSTRUCTIONS` card (plus trainer-specific coaching cue callout when present).
- **`History` Tab**:
  - Metric switcher pill bar (`Weight` | `Reps` | `Time` | `1RM` | `Volume`).
  - Smooth line/area chart (`2px` `--brand-primary` stroke, vertical gradient fill from `30%` to `0%` `--brand-primary`, horizontal dashed gridlines, right-aligned Y-axis) under an `AVERAGE` KPI readout.
  - 2×2 Personal Record stat grid (`Max Weight`, `Max 1RM`, `Best Volume`, `Sessions`) with `36×36px` brand-tinted icon squares.
  - Chronological session history cards displaying routine name, date, and compact set breakdown table.

### 7.7 Floating Rest Timer Dock
- Full-width bar anchored to bottom during an active workout (`#19191B` / frosted glass).
- Top edge features a `3px` `--brand-primary` countdown progress bar.
- Left: Bold `28px` tabular countdown (`0:29`). Right: Segmented glass pill control with `-` (`-15s`), `+` (`+15s`), Pause `||`, and Dismiss `×`.

### 7.8 Check-In Form Cards
- Each question lives in its own `#19191B` card (`radius: 16px`, `16px` padding), numbered (`1. How difficult was the workout today? *`) with coral-red required asterisk (`#EE7573`).
- Supported input controls:
  - **1–10 Scale Slider**: Dark track (`#323338`), oversized white pill thumb (`36×22px`), evenly spaced `1`–`10` numeric scale beneath.
  - **Binary Toggle**: Joined 2-segment control (`No` | `Yes`) with `#262629` container and `--brand-primary` active fill.
  - **Radio Group**: `20px` hollow circular radios with `12px` vertical spacing (`Poor`, `Good`, `Excellent`).
  - **Text Input**: Recessed `#262629` input box (`radius: 10px`, `Enter your answer here`).

### 7.9 Nutrition Macro Donut & Meal Cards
- **Macro Summary Card**: `64×64px` segmented donut ring (`6px` stroke) displaying total `cal` centered inside, paired with 3 equal columns for **Carbs** (`#62C5D6`), **Fat** (`#946FF0`), and **Protein** (`#E9A23A`) showing `%`, grams, and label.
- **Meal Accordion Cards**: `#19191B` rounded rows (`Breakfast`, `Lunch`, `Dinner`, `Snacks`) with left circular `+` button (`--brand-primary` icon) and right overflow `...` menu.
- **Quick-Log & Food Search**: 3-column dark action tiles (`Barcode scan`, `Add photo`, `Quick Log`), verified food rows with `#67CE67` check badge, and Quick Log bottom sheet with live macro ring update.

### 7.10 Trainer Admin Dashboard Components
- **Client Roster Table**: `#19191B` container, sticky column headers (`Client`, `Active Program`, `Weekly Adherence`, `Last Workout`, `Pending Check-Ins`, `Actions`), client avatar + email/OAuth provider badge, adherence micro progress bar in `--brand-primary`, and status pills (`Active`, `Needs Review`, `Invited`).
- **Workout Schema Builder**: Split-pane workspace — searchable Exercise Library drawer (showing white anatomical thumbnails + muscle group tags) on the left; draggable Section containers (`Warmup`, `Workout`, `Cooldown`) on the right with inline editable targets (`Sets`, `Rep Range`, `Time`, `RIR`, `Coach Cue`).
- **Coach Note Composer & Check-In Reviewer**: Split view showing client's submitted Check-In responses (slider scores highlighted visually, pain/discomfort flags highlighted in `#EE7573`) alongside a Trainer Note & Goal Adjustment panel that pushes live updates straight to the client's Home `Notes` feed.
- **White-Label Brand & Domain Customizer**: Left settings form (Brand Name, Logo Upload, Accent Color Picker with live WCAG contrast badge, Hero Image, Custom Domain CNAME/Nginx SSL verification status); right live interactive mobile preview showing the client Home & Workout screens updating in real time.

---

## 8. Do's and Don'ts

- **Do** keep all primary surfaces neutral dark charcoal (`#111112`, `#19191B`, `#222225`) so any trainer's custom `--brand-primary` color looks intentional and premium.
- **Do** render anatomical exercise illustrations and demo videos (like `Crunches.mp4`) inside crisp `#FFFFFF` rounded containers (`12px` for thumbnails, `16px` for detail players) — never invert or tint anatomical art dark, as muscle-group highlights lose clarity.
- **Do** enforce `tabular-nums` on every timer, weight, rep, RIR, macro, streak, and chart axis value.
- **Do** keep primary action buttons (`Start Workout`, `Finish Workout`, `Submit`, `Save Schema`) full-pill (`9999px`) and limited to one dominant primary CTA per viewport.
- **Do** pair every client data metric (Exercise History, Habit Calendar, Steps, Check-Ins) with an identical analytical view inside the Trainer Admin Client 360° workspace so trainer and client speak the same visual language.
- **Don't** apply heavy drop shadows to standard dark cards — use luminance stepping and `1px solid rgba(255,255,255,0.07)` borders instead.
- **Don't** tint the entire app background with the trainer's brand color; confine brand saturation to the Home curved hero banner, primary buttons, active indicators, charts, and subtle `14%` tinted icon badges.
- **Don't** hardcode brand names (like "HubFit" or "Train Engine") into client-facing headers — always bind to `{tenant.brandName}` and `{tenant.logoUrl}`, reserving "Train Engine" for platform admin onboarding and optional white-label footer attribution.
- **Don't** let macro chart colors (`Carbs`, `Fat`, `Protein`) or destructive red (`#EE7573`) get overridden by a trainer's brand primary token.

---

## 9. Screen Inventory & Flows (For Stitch Generation)

Use this inventory when prompting Google Stitch to generate screens so the entire white-label React web app stays cohesive across mobile and desktop:

### A. Authentication & White-Label Entry (Branded per Trainer Domain)
1. **White-Label Login / Client Invite Signup**: Centered `#19191B` card on `#111112` canvas (with subtle top radial glow of `--brand-primary`), displaying Trainer's custom logo & studio name, OAuth buttons (`Continue with Google`, `Continue with Apple`), Email/Password fields, and subtle `Powered by Train Engine` footer (configurable).

### B. Client Web App Screens (Mobile-First, Responsive Desktop)
2. **Home Dashboard**: Branded curved gradient hero (`Logo`, `Brand Name`, Notification/Chat pill, `Date`, `Hi {Client}`), `Tasks` card (`0/3 Completed` with Check-In & Habit rows), `Resources` card (`Vault` & `Collections`), `Notes` card (Coach updates), floating 5-tab glass bottom nav.
3. **Workouts & Routine Preview**: Assigned programs list + swipeable Routine Preview sheet with brand-tinted gym hero image, `X EXERCISES` pill, vertical sectioned timeline (`Warmup` / `Workout` / `Cooldown`), white anatomical thumbnails, and sticky `Start Workout` pill CTA.
4. **Active Workout — Section Overview & Set Logger**: Top glass timer pill (`00:16`) + stopwatch/menu pill, `WORKOUT NOTES` coach card, Exercise cards with `REPS | WEIGHT | RIR` or `REPS | TIME` tabular inputs, blue completion checks, `+ Add Set` / `History` buttons, floating Rest Timer dock (`0:29`), and `Finish Workout` CTA.
5. **Exercise Detail Drawer (`How To` & `History`)**: Segmented toggle, white rounded stage with anatomical looping video/illustration + optional Trainer YouTube Technique Video card/switcher (`Animation | Coach Video`, click-to-load `youtube-nocookie.com` facade) + `INSTRUCTIONS` card; `History` tab with metric pills (`Weight | Reps | Time | 1RM | Volume`), blue area chart, 2×2 PR stat grid, and session log cards.
6. **Post-Workout Check-In Sheet**: Photographic header card (`8 QUESTIONS`, date picker), numbered dark question cards (1–10 sliders, `No/Yes` toggles, radio options, text areas) with coral-red required asterisks, sticky `Submit` pill CTA.
7. **Habits Overview & Habit Detail**: `Weekly Progress` ring, `Last 7 days` summary, 7-day `Mo–Su` habit dot matrix; Detail view with Coach Goal Note & Frequency, interactive Monthly Calendar, 2×3 stat grid (`Total Completed`, `Completion Rate`, `Current Streak`, `Best Streak`, `Vol. Total`, `Average`), and circular quick-log sheet (`0 min / 15`).
8. **Nutrition Log, Food Search & Quick Log**: `Log | Plan` toggle, 7-day ring strip, Macro Donut Summary (`Carbs` teal / `Fat` purple / `Protein` amber), Meal rows (`Breakfast`, `Lunch`, `Dinner`, `Snacks`), Food Search (`All | My Meals | My Foods`, `Barcode scan | Add photo | Quick Log`, verified `#67CE67` food rows), and Quick Log / Create Meal sheets.
9. **Profile, Check-Ins, Activity & Settings**: Profile hub (`Check Ins`, `Gallery`, `Steps` mini bar-chart card), Steps Detail (`Week | Month` toggle, rounded blue bar chart, daily log), and grouped Settings screen (`Profile`, `Preferences` incl. Dark/Light/System Appearance, `App Integrations`, `Account Actions`).

### C. Trainer Admin Dashboard Screens (Desktop-First Web Console)
10. **Trainer Overview Dashboard**: 4 KPI cards (`Active Clients`, `Workouts Logged This Week`, `Check-Ins Pending Review`, `Avg Habit Adherence`), "Needs Attention" check-in queue (flagging pain/low-energy responses in `#EE7573`), and live client activity stream.
11. **Clients Directory & Invite Flow**: Search/filter bar, client roster table with adherence bars, active program tags, OAuth/Email auth status, and `+ Invite Client` modal (generates branded email invite or domain signup link).
12. **Client 360° Workspace**: Persistent client header (avatar, goals, quick `Send Note` & `Assign Schema` CTAs) with tabs for `Progress Charts` (mirroring client Exercise History, Habits, Nutrition, Steps), `Assigned Workouts & Goals`, `Check-In Reviews`, and `Coach Notes & Messages`.
13. **Workout Schema Builder**: Split-pane library + routine composer supporting pre-defined templates, draggable sections (`Warmup`, `Workout`, `Cooldown`), per-exercise set/rep/time/RIR targets, coaching cues, paste-to-attach YouTube technique video URL input (with instant thumbnail preview), and one-click bulk assignment to clients.
14. **Habits, Check-In & Resource Templates**: Reusable builders for daily habit goals, custom check-in questionnaires (slider, toggle, radio, text), and Vault/Collections coaching documents.
15. **White-Label Branding & Nginx Domain Settings**: Live brand configurator (Brand Name, Logo/Favicon uploads, Primary Color picker with contrast guard, Hero Banner, Email Sender identity) + Custom Domain panel (`CNAME` instructions, Nginx TLS/SSL status badge, and instant mobile/desktop live preview).

---

## 10. White-Label Runtime & Nginx Delivery Notes

- **Single React SPA Build, Multi-Tenant Domain Routing**: Nginx terminates TLS for `trainengine.app`, `*.trainengine.app`, and trainer custom domains (`app.trainerbrand.com`), serving the same static React bundle with `try_files $uri /index.html` and proxying `/api/*` with the original `Host` header (`proxy_set_header Host $host`).
- **Zero-Flash Theme Hydration**: On boot (or via lightweight Nginx/edge HTML injection), the app resolves the `Host` domain to a cached tenant theme payload (`brandName`, `logoUrl`, `primaryHex`, `onPrimaryHex`, `heroImageUrl`) and applies CSS custom properties (`--brand-primary`, `--brand-primary-tint`, etc.) before first paint.
