# TrainEngine — Project & Mobile Release Knowledge Base

> Last updated: 2026-12-18  
> Workspace: `/Users/james/Documents/Dev/Fitness`  
> Bundle / Application ID: `app.trainengine.mobile`  
> Production Domain: `https://trainengine.app` (multi-tenant subdomains: `*.trainengine.app`)

---

## 1. Current Release Status

| Platform | Version | Build Artifact | Status |
| :--- | :--- | :--- | :--- |
| **Apple App Store (iOS)** | `1.0` | Archived & uploaded via Xcode | **Submitted — Awaiting Apple Review** |
| **Google Play (Android)** | `1.0` (`versionCode 1`) | `apps/web/android/app/release/app-release.aab` (7.2 MB, signed) | **Built & ready to upload** — waiting for Google Play Console developer account approval |
| **Web / API (EC2)** | Live | `apps/web` + `apps/api` | Live; Resend API (`RESEND_API_KEY` + `EMAIL_FROM`) configured for password reset & client invites |

---

## 2. Mobile Stack, Tooling & Constraints

- **Capacitor versions (KEEP PINNED — do not bump to v9):**
  - `@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`: `8.7.1`
  - `@capacitor/browser`: `8.0.5`
  - `@capgo/capacitor-health`: `8.14.1`
- **Local macOS Android Toolchain:**
  - `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`
  - `ANDROID_HOME="$HOME/Library/Android/sdk"` (configured in `apps/web/android/local.properties`)
  - AGP `9.3.3` / Gradle `9.5.0` / `compileSdk = 36` / `targetSdk = 36` / `minSdk = 26`
  - `apps/web/android/app/build.gradle` uses `getDefaultProguardFile('proguard-android-optimize.txt')` (required by AGP 9).
- **Useful NPM Scripts (run from repo root):**
  - `npm run mobile:sync:all` — builds web app and syncs both iOS and Android projects
  - `npm run mobile:open:ios` — opens Xcode workspace
  - `npm run mobile:open:android` — opens Android Studio project
  - `npm run test:api` — runs API test suite (15/15 passing)
  - `npm run db:copy-workout` — CLI helper (`apps/api/src/db/copyWorkoutToTrainer.ts`) to copy saved workouts across trainers
- **Native OAuth & Deep Linking:**
  - Custom URL scheme: `trainengine://` (registered in `apps/web/ios/App/App/Info.plist` and `apps/web/android/app/src/main/AndroidManifest.xml`).
  - OAuth flows open via `@capacitor/browser` with `?native=1` and return to `trainengine://auth/callback?token=...&host=...`.
- **Health Sync (Apple HealthKit & Google Health Connect / Samsung Health):**
  - Logic lives in `apps/web/src/lib/nativeHealth.ts` and syncs to `POST /api/client/health-sync/native`.
  - **CRITICAL Android Manifest Fix (already applied):** `@capgo/capacitor-health` declares 47 Health Connect permissions by default. `apps/web/android/app/src/main/AndroidManifest.xml` strips 43 unused permissions via `tools:node="remove"`.
  - The merged release manifest declares **only 4 Health Connect read scopes**:
    1. `android.permission.health.READ_STEPS`
    2. `android.permission.health.READ_WEIGHT`
    3. `android.permission.health.READ_BODY_FAT`
    4. `android.permission.health.READ_EXERCISE`
  - Privacy policy rationale URL configured in `apps/web/android/app/src/main/res/values/strings.xml` → `https://trainengine.app/privacy`.
  - Confirmed working end-to-end on real Samsung device with Samsung Health via Health Connect.
- **Compliance & Brand Assets Already In Place:**
  - Self-service account deletion: `DELETE /api/client/account` + typed `DELETE` modal in `ClientProfilePage.tsx`.
  - iOS `PrivacyInfo.xcprivacy` registered in Xcode project + `ITSAppUsesNonExemptEncryption = false` in `Info.plist`.
  - Brand icon: gear + emerald weight-plate (`scratch/TrainEngine-SQ.svg`, `scratch/blkTrainEngine-SQ.png`, `apps/web/public/brand/trainengine-sq-dark.svg` & `trainengine-sq-light.svg`, Obsidian `#111112` splashes & icons generated for iOS and Android).

---

## 3. Ready-to-Upload Store Graphics

### Google Play (`scratch/GooglePlay/`) — all opaque 24-bit RGB PNG
- **App Icon (`512 × 512`):** `scratch/GooglePlay/00_Play_Icon_512x512.png`
- **Feature Graphic (`1024 × 500`):** `scratch/GooglePlay/00_Feature_Graphic_1024x500.png`
- **Phone Screenshots (`1206 × 2400`, 1.99:1 — passes Play's `<= 2:1` limit, iOS status bar cropped):**
  1. `01_Home_Hub.png`
  2. `02_Workout_Plan_Preview.png`
  3. `03_Active_Workout_Logger.png`
  4. `04_Exercise_Demo_HowTo.png`
  5. `05_Muscle_Distribution_HeatMap.png`
  6. `06_Habits_And_Activities.png`
  - *(Optional)* Snap a 7th screenshot from Samsung Profile screen showing **Google Health Connect · Connected**.

### Apple App Store (`scratch/AppStore/`) — opaque RGB PNG `1206 × 2622`
- `01_Home_Hub.png` through `07_Profile_Apple_Health_Sync.png` (already uploaded & submitted).

---

## 4. Resume Checklist — When Play Console Account Is Approved

### A. Create App
- **App name:** `TrainEngine` | **Language:** English (Australia) | **App** | **Free**

### B. Main Store Listing
- **Short description (80 chars):**
  `Coach-built workouts, exercise demos, habits, nutrition & Health Connect sync.`
- **Full description:**
  > TrainEngine is the mobile companion for personal training clients coached on the TrainEngine platform. Connect directly to your trainer's branded studio portal to follow your program, log workouts, and track progress in one place.
  >
  > **Structured Workouts & Logging**
  > • View weekly training schedules and coach-assigned workout plans
  > • Log sets, reps, weight, and RIR with built-in rest timers and plate/weight pickers
  > • Swap exercises on the fly when equipment is busy or joints need an alternative
  > • Watch exercise technique demos and step-by-step cues right inside your session
  >
  > **Progress, Muscle Heat Maps & History**
  > • Track personal records, volume trends, and exercise-by-exercise history
  > • Visualise your weekly and monthly muscle-group distribution heat map
  > • Review workout summaries and coach notes directly on your Home Hub
  >
  > **Habits, Activities & Nutrition**
  > • Check off daily habits and log extra activities like walking, running, or swimming
  > • Follow nutrition targets and check in on body metrics with your coach
  >
  > **Google Health Connect & Samsung Health Sync**
  > • Optionally connect Google Health Connect (including Samsung Health) to automatically sync daily steps, body weight, body fat percentage, and external workouts into your profile.
  >
  > *Requires an active client invitation or account with a TrainEngine coach.*
- **Category:** `Health & Fitness` | **Website:** `https://trainengine.app`
- Upload icon, feature graphic, and `01`–`06` screenshots from `scratch/GooglePlay/`.

### C. App Content Declarations
1. **Privacy policy:** `https://trainengine.app/privacy`
2. **App access:** Restricted — provide the demo client account on `jb.trainengine.app` (same test credentials given to Apple Review).
3. **Ads:** No.
4. **Content rating (IARC):** No to all → Everyone / PEGI 3.
5. **Target audience:** 18 and over (do not check under 13).
6. **News / COVID-19 / Government / Financial:** No to all.
7. **Data safety:**
   - Collects user data: **Yes** | Encrypted in transit: **Yes** | Deletion available: **Yes** (`https://trainengine.app/privacy` + in-app Profile → Delete My Account).
   - Data collected (all **Collected**, **Not shared**, **App functionality**):
     - Personal info: Name, Email address
     - Health & fitness: Fitness info (workouts, steps, external activities), Health info (body weight, optional body fat %)
8. **Health apps declaration:**
   - Categories: **Activity and fitness** (and optionally **Nutrition and weight management**).
   - Justifications for the **4 Health Connect read permissions**:
     - `READ_STEPS` — Displays daily step count chart in Profile and shares progress with the client's trainer.
     - `READ_WEIGHT` — Syncs body weight entries to the Profile body-metrics trend chart.
     - `READ_BODY_FAT` — Optionally attaches body fat % alongside synced body weight entries.
     - `READ_EXERCISE` — Imports external workouts (walks, runs, swims, rides) from Health Connect / Samsung Health into Habits & Activities.
   - *(If Play asks for a Health Connect demo video, record a 20–30s screen recording on Samsung showing Connect → permission grant → steps/weight appearing in Profile and link it as unlisted YouTube/Drive.)*

### D. Upload `.aab` & Publish
1. **Testing → Internal testing → Create new release**:
   - Accept **Play App Signing**.
   - Upload `apps/web/android/app/release/app-release.aab` (already built & signed!).
   - Once uploaded under your verified account, Android Studio's *"This package name (App ID) is not registered by a verified developer"* notice will auto-resolve.
2. **Path to Production:**
   - **Organization account:** Submit straight to **Production**.
   - **Personal account (post-Nov 2023):** Run **Closed Testing** with **12 opted-in testers for 14 continuous days**, then click **Apply for production**.

---

## 5. Pending Git Housekeeping (Optional)
Uncommitted changes currently in working tree from Android release prep:
- `apps/web/android/app/src/main/AndroidManifest.xml` (stripped 43 unused Health Connect permissions)
- `apps/web/android/app/build.gradle` (`proguard-android-optimize.txt` for AGP 9)
- `apps/web/android/build.gradle`, `gradle.properties`, `gradle-wrapper.properties` (Android Studio AGP 9.3.3 upgrade)
- `apps/web/ios/App/App.xcodeproj/project.pbxproj`
- Consider adding `apps/web/android/.idea/` and `apps/web/android/app/release/` to `.gitignore` before committing.
