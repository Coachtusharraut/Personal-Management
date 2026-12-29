# Final Design Doc: Personalized Workout Routine, Adaptive Reminders & Landscape Video Studio in Tushar LifeOS

**Date:** 2026-12-29
**Target Repository:** `Coachtusharraut/Personal-Management`
**Firebase Project:** `personal-mgmt-app` (live sites: `https://tusharraut.web.app` and `https://personal-mgmt-app.web.app`)
**Primary Device Target:** Android (Chrome PWA, India Standard Time `Asia/Kolkata`)

---

## 1. Intent & Why

Tushar wants a sustainable, lifelong fitness habit built around consistency and progressive strength rather than short bursts of motivation or exhaustion. His 7-day workout routine should live inside his personal **Tushar LifeOS** app as a supportive daily habit loop:

- A warm, adaptive morning phone notification (8:00–9:00 AM IST window) tuned to when he actually opens the app, with gentle follow-ups that stop immediately once he starts.
- One tap on the notification opens today's workout video directly inside LifeOS in horizontal/landscape playback mode, ready to start with minimal friction.
- Automatic minute and completion tracking driven by real video playback, seamlessly feeding streaks, Streak Shields, XP, Boss damage, and missed-day `"just 5 minutes"` recovery prompts so missing a day never triggers an all-or-nothing drop-off.

---

## 2. Current Codebase & Hosting State

1. **Live Production (`tusharraut.web.app` & `personal-mgmt-app.web.app`):** Currently serves **Tushar Raut | Personal Management System (LifeOS)** from commit `102af21` (`DailyRemindersView`, `HabitsView`, `BossChallengeView`, `MoodSanctuaryView`, `YouTubePlayerModal`, `missionService.js`, owner-only Firestore rules under `users/{uid}/...`).
2. **`main` Branch State:** Subsequent commits (`1c982af`..`9ae4e65`) replaced `index.html` and `src/App.jsx` with the Nov 12 React **Eagle Structure** views and a Dec 15 redirect to `public/go-eagle.html`, while GitHub Actions deploys failed due to missing `FIREBASE_SERVICE_ACCOUNT`. All LifeOS module files remain in `src/`.
3. **Firebase Project Tier (`personal-mgmt-app`):** `billingEnabled: false` (Spark plan). `fcm.googleapis.com`, `firebasehosting.googleapis.com`, `firestore.googleapis.com`, `firebaserules.googleapis.com`, and `identitytoolkit.googleapis.com` are enabled.
4. **Calendar Auth Ready:** `src/firebase/auth.jsx` already includes `requestCalendarAccess()` with `calendar.events` scope, and Google Calendar (`gcalendar`) is connected for `tusharraut2001@gmail.com`.

---

## 3. Decisions Made (Your Call Finalization)

1. **Hosting & App Entry (Our Call):** Restore **Tushar LifeOS** (`102af21` baseline + new **Workout Studio**) as the main Vite app at `/` for **both** `tusharraut.web.app` and `personal-mgmt-app.web.app` (matching live production so existing bookmarks keep working). Keep `public/go-eagle.html` untouched and accessible at `/go-eagle.html` (with a quick link in Settings). Retire the superseded Nov 12 React Eagle views from `App.jsx` while keeping `DATA_COLLECTIONS` in `firestoreService.js` backward-compatible so existing Firestore data stays safe.
2. **Zero-Billing Closed-App Notification Architecture (Our Call):** Pair **FCM Web Push** (`firebase/messaging` + `sw.js`) with an **Antigravity scheduled morning dispatcher** (`create_trigger` in `Asia/Kolkata` calling Firestore & FCM HTTP v1 API using `tusharraut2001@gmail.com`) **and** **Google Calendar adaptive daily deep-link alerts** (`gcalendar` + in-app `requestCalendarAccess()`). Also include a ready-to-deploy `functions/` module for optional Firebase Blaze upgrade later.
3. **Calendar Sync Scope (Our Call):** Client-side `requestCalendarAccess()` syncs **1 daily morning event** for the upcoming 7 days on explicit tap (never 3 separate Calendar popups that keep nagging after start) and prompts to refresh if `adaptiveTargetTime` shifts after the ~55-min token expires. The morning trigger also keeps Calendar synced automatically.
4. **Snooze Flow on Spark (Our Call):** Notification action `"Snooze 15m"` opens `/?tab=workout&action=snooze15` (or signals an active PWA window) which sets `snoozedUntil = now + 15 min` in Firestore, schedules a local timer while active, and shows a friendly `"Snoozed 15 min — ready when you are"` state.
5. **5-Min Spark & Streak Rules (Our Call):** Reaching **5 active minutes (`spark_5min`)** preserves and extends the Workout Streak, prevents Streak Shield consumption, awards `+50 XP`, and auto-checks off the `"Daily Morning Workout"` habit in `HabitsView`. Full completion (`>= 80%` target minutes, video ended with `>= 50%` active watch, or manual finish after `>= 5 min`) awards `+150 XP` total, deals `500 HP` Boss damage, and increments the Streak Shield counter (`1` shield earned per `5` full completions, max `3` held).
6. **Sunday Rest Day Behavior (Our Call):** Sundays automatically preserve the streak without requiring playback. Sends **at most 1 soft optional rest/yoga message** at the user's adaptive time (with a `"Keep Sundays Silent"` toggle in Workout Reminder Settings).

---

## 4. Goals, Non-Goals & Anti-Goals

### Goals
- Restore **Tushar LifeOS** (`102af21` baseline) as `/` on `main`, keeping `/go-eagle.html` intact.
- Add a first-class **Workout Studio** (`workout` tab + Dashboard hero card + `?tab=workout` deep-link support) preloaded with the exact 7-day Sydney Cummings & Yoga with Kassandra routine, equipment (`Dumbbells + Yoga Mat`), and coaching ethos.
- Deliver friendly Android phone notifications in the **8:00–9:00 AM IST** window that adapt to Tushar's actual open/start times, send up to 2–3 non-irritating nudges only until started, and deep-link directly into today's video in the app.
- Embed an in-app **YouTube IFrame Player API** workout player with **Horizontal/Landscape (Fullscreen + orientation lock + CSS landscape fallback)**, **Vertical/Portrait**, and **Full-Size/Theater** layouts, automatic active-minute tracking, resume-where-left-off, and **5-Min Spark Mode**.
- Support everyday tracking, missed-day compassionate recovery prompts, going back to backfill/complete any missed day from recent history, and unified LifeOS gamification.

### Non-Goals
- Multi-user/social workout feeds or public sharing.
- Native Android APK / Play Store packaging in this phase (Android Chrome PWA is the target).
- Changing `public/go-eagle.html` behavior.

### Anti-Goals
- No ad-blocking hacks or YouTube stream scraping/downloading.
- No guilt-tripping copy or post-start notification spam.
- No data loss to existing LifeOS Firestore collections (`users/{uid}/...`).

---

## 5. Constraints (Hard Technical Realities)

1. **YouTube Ads:** Embedded YouTube (`youtube-nocookie.com` + YouTube IFrame API) disables personalized tracking cookies and annotations (`iv_load_policy=3`), **but** pre-roll and mid-roll ads are controlled entirely by YouTube and the viewer's YouTube session. Ad-free playback requires signing into **YouTube Premium** in Android Chrome (or optionally providing a self-hosted MP4 URL per day in the routine editor).
2. **Android Autoplay & Orientation Lock:** Navigating from a notification opens a URL; Android Chrome may block unmuted autoplay before Media Engagement is earned and requires a user gesture for `requestFullscreen()` + `screen.orientation.lock('landscape')`.
   - **Handling:** Preconnect to YouTube domains on boot, attempt immediate `autoplay: 1` playback, automatically fall back to muted playback + a prominent single-tap **"Tap for Landscape + Sound"** overlay if blocked, and execute `requestFullscreen()` + `screen.orientation.lock('landscape')` on that tap (plus offer CSS landscape, theater, and portrait modes anytime).
3. **Buffering:** Depends on YouTube CDN and network; minimized via `<link rel="preconnect">`, eager IFrame API script preload, and clean player mount without layout thrash.

---

## 6. Architecture & Component Design

### 6.1 App Entry & PWA Shell (`Coachtusharraut/Personal-Management`)
- Restore `index.html` (with `<link rel="preconnect" href="https://www.youtube-nocookie.com">`, `<link rel="preconnect" href="https://i.ytimg.com">`, and `/manifest.webmanifest`), `src/main.jsx`, `src/App.jsx`, `src/index.css`, `src/components/Navbar.jsx`, `src/components/Sidebar.jsx`, `src/components/AuthGate.jsx`, `src/modules/CalendarView.jsx`, and `src/modules/DashboardView.jsx` from `102af21` baseline.
- Keep `public/go-eagle.html` and `public/eagle-icon.svg` in `public/` intact (linkable from Settings).
- **`public/manifest.webmanifest`:**
  - `name`: `"Tushar LifeOS · Personal Command & Workout"`
  - `short_name`: `"LifeOS"`
  - `display`: `"standalone"`
  - `orientation`: `"any"`
  - `start_url`: `"/"`
  - `icons`: `[{ "src": "/lifeos-icon.svg", "sizes": "any", "type": "image/svg+xml", "purpose": "any maskable" }]`
- **`public/sw.js`:**
  - App-shell caching for LifeOS offline fast start (preserving `/go-eagle.html` bypass/cache too).
  - Handles Web Push `push` events (`self.registration.showNotification(...)` with actions `"Start in Landscape"`, `"5-Min Spark"`, `"Snooze 15m"`).
  - Handles `notificationclick`: maps action (`snooze15` -> `/?tab=workout&action=snooze15`, `spark5` -> `/?tab=workout&day=<day>&autoplay=1&layout=landscape&spark=1&source=notification`, default/start -> `/?tab=workout&day=<day>&autoplay=1&layout=landscape&source=notification`), focuses existing PWA window or opens a new window.

### 6.2 Weekly Routine Seed
| Day | Key | Focus | Instructor | Target Min | Video ID |
|---|---|---|---|---|---|
| Monday | `mon` | Upper Body Strength | Sydney Cummings | 33 | `cO4nVRvQ5lI` |
| Tuesday | `tue` | Full Body A | Sydney Cummings | 32 | `qU30aFBByZo` |
| Wednesday | `wed` | Gentle Yoga | Yoga with Kassandra | 20 | `iHrubSLWEjA` |
| Thursday | `thu` | Lower Body Strength | Sydney Cummings | 32 | `nzFe1zBtWQ4` |
| Friday | `fri` | Full Body B | Sydney Cummings | 32 | `McJJzDiS7N8` |
| Saturday | `sat` | Tone Up + Upper Body & Abs | Sydney Cummings | 33 | `3UTK7fEgNTg` |
| Sunday | `sun` | Complete Rest (Optional Gentle Yoga) | Yoga with Kassandra | 0 (20 opt) | `iHrubSLWEjA` |

Metadata: Equipment `Dumbbells + Yoga Mat` · Goal `Strength | Muscle Development | Athletic Body | Mobility | Consistency` · Rule `Don't chase exhaustion. Chase consistency and progressive strength.` · Motto `Let's make this a lifestyle, not a 7-day motivation challenge!`

### 6.3 Firestore Schema (`users/{uid}/...`)
- **`users/{uid}/workout_meta/config`**:
  - `routine`: 7-day schedule array (editable in-app; supports optional `customVideoUrl`)
  - `reminderSettings`: `enabled`, `windowStart` (`"08:00"`), `windowEnd` (`"09:00"`), `maxNudgesPerMorning` (`3`), `adaptiveLeadMinutes` (`5`), `adaptiveTargetTime` (`"08:00"`), `sundayReminderMode` (`"gentle_optional" | "silent"`), `openHistory` (last 14 opens `{ date, openedAtHHMM, minuteOfDay, source }`), `fcmToken`, `vapidKey`, `preferredLayout` (`"landscape"`), `snoozedUntil`, `lastNudgeDate`, `nudgeCountToday`, `calendarSyncEnabled`
  - `gamification`: `currentStreak`, `longestStreak`, `streakShields`, `fullCompletionsTowardShield`, `totalWorkoutsCompleted`, `totalActiveMinutes`, `unlockedBadges`
- **`users/{uid}/workout_logs/{YYYY-MM-DD}`** (`Asia/Kolkata` date key):
  - `date`, `dayKey`, `focus`, `instructor`, `videoId`, `targetMinutes`, `activeSeconds`, `lastPositionSec`, `videoDurationSec`, `completionPct`, `status` (`not_started | in_progress | spark_5min | completed | rest_day | skipped_recovered`), `startedAt`, `completedAt`, `openedFromNotification`, `notes`, `xpAwarded`, `backfilled`

### 6.4 Deep-Linking, Player Modes & Active Playback Tracking
- **Deep-Link Parser (`App.jsx`):** Reads `?tab=workout&day=...&autoplay=1&layout=landscape&spark=1&source=notification&action=snooze15`. Logs open time to `openHistory` when opened in morning (`06:30–11:00` IST).
- **YouTube IFrame Player (`WorkoutPlayerModal.jsx`):**
  - Native `<dialog>` (`showModal()`) with `overscroll-behavior: contain` and top-layer accessibility.
  - Supports both YouTube IFrame API (`youtube-nocookie.com`) and optional direct `<video>` MP4 fallback if user sets `customVideoUrl`.
  - **Layout Switcher:** `Horizontal / Landscape` (fullscreen + `screen.orientation.lock('landscape')` + CSS rotated-landscape toggle), `Full Size (Theater)` (edge-to-edge in app), and `Vertical / Portrait` (video top + live workout HUD/notes below).
  - **Accurate Active Timer:** Counts `1s` per real playing second (`YT.PlayerState.PLAYING === 1`), tracks `lastPositionSec`, persists locally every 5s and to Firestore every 15s + on pause/milestone/close.
  - **Milestones:** `30s` marks `'in_progress'` (silences further morning nudges); `300s` (5 min) unlocks **5-Min Spark** (+50 XP, preserves/extends streak, checks off `HabitsView`); `>= 80%` active watch (or video ended >= 50%, or manual Finish after >= 5m) unlocks **Completed** (+150 XP total, 500 HP Boss damage, Shield progress).

### 6.5 Missed-Day Recovery, Everyday Tracking & Adaptive Reminders
- **Recovery Banner & Go-Back Drawer:** Detects any missed scheduled day in the last 7 days; displays a warm non-guilt message with one-tap **"Just 5-Min Spark Today"**, **"Go Back & Do Missed Workout"** (plays that day's video & backfills that past date's log + recalculates streak!), or **"Apply Streak Shield / Log Rest"**.
- **Adaptive Morning Reminder Engine (`workoutSchedule.js`):** Computes rolling median of last 7 `openHistory` times, subtracts `5 min` lead time, clamps inside `[windowStart, windowEnd]`, and schedules up to 3 friendly spaced nudges inside 8:00–9:00 AM IST (never firing once today is started/completed or during snooze).
- **Delivery Setup:**
  1. **FCM Web Push (`src/firebase/workoutPush.js`):** Registers `sw.js` and stores device FCM token in Firestore; supports optional VAPID key override in Settings.
  2. **Antigravity Morning Cron (`create_trigger`):** Runs in `Asia/Kolkata` inside the 8–9 AM window (`0,20,40 8 * * *`), checks Firestore (`workout_meta/config` & `workout_logs/{today}`), sends FCM HTTP v1 push if due & unsnoozed, and updates tomorrow's Google Calendar event when `adaptiveTargetTime` shifts.
  3. **Google Calendar Deep-Link Sync (`gcalendar` + `requestCalendarAccess()`):** Creates/syncs daily morning workout reminder events in `Asia/Kolkata` with direct URL `https://tusharraut.web.app/?tab=workout&day=today&autoplay=1&layout=landscape&source=calendar`.

---

## 7. Left to the Builder

- Implement clean, tested modules (`workoutSchedule.js`, `workoutService.js`, `workoutPush.js`), UI views (`WorkoutView.jsx`, `WorkoutPlayerModal.jsx`), and restore/wire `App.jsx`, `DashboardView.jsx`, `BossChallengeView.jsx`, `Sidebar.jsx`, `Navbar.jsx`, `SettingsView.jsx`, `index.html`, `manifest.webmanifest`, and `sw.js`.
- Add unit tests for schedule seeding, adaptive open-time learning, active playback milestones, missed-day backfill, streak & Shield calculations, and reminder slot generation.
- Deploy to `personal-mgmt-app` Firebase Hosting (`tusharraut.web.app` & `personal-mgmt-app.web.app`), verify live UI & mobile/desktop layouts in browser, sync Google Calendar events, and configure the Antigravity scheduled morning dispatcher trigger.
