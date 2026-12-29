# Tushar LifeOS Workout Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore Tushar LifeOS (`102af21` baseline) as `/` on `Coachtusharraut/Personal-Management`, integrate the 7-day Workout Studio with YouTube IFrame active playback tracking, Android landscape/vertical/theater modes, missed-day `"5-Min Spark"` recovery & backfill, adaptive 8:00–9:00 AM IST reminders (FCM Web Push + Antigravity cron + Google Calendar deep-link sync), deploy live to Firebase Hosting (`tusharraut.web.app` & `personal-mgmt-app.web.app`), and open a clean PR.

**Architecture:** Pure domain/scheduling helpers live in `src/utils/workoutSchedule.js` (100% unit-tested with `node:test`), Firestore & Habits/XP/Boss integration lives in `src/firebase/workoutService.js`, Web Push + Calendar sync lives in `src/firebase/workoutPush.js`, and the UI splits cleanly between `src/components/WorkoutPlayerModal.jsx` (native `<dialog>` + YouTube IFrame API + orientation/fullscreen controller) and `src/modules/WorkoutView.jsx`. Existing LifeOS modules and `public/go-eagle.html` remain intact.

**Tech Stack:** React 18, Vite 6, Tailwind CSS 3, Firebase 11 (Auth, Firestore, Messaging), Lucide React, Canvas Confetti, Node 22 `node:test`, Google Calendar REST / `gcalendar`, FCM HTTP v1 API.

**Spec:** [`docs/superpowers/specs/2026-12-29-lifeos-workout-routine-design.md`](../specs/2026-12-29-lifeos-workout-routine-design.md)

## Global Constraints

- Exact 7-day routine seed (`mon` `cO4nVRvQ5lI` 33m Upper Body Strength / Sydney Cummings; `tue` `qU30aFBByZo` 32m Full Body A / Sydney Cummings; `wed` `iHrubSLWEjA` 20m Gentle Yoga / Yoga with Kassandra; `thu` `nzFe1zBtWQ4` 32m Lower Body Strength / Sydney Cummings; `fri` `McJJzDiS7N8` 32m Full Body B / Sydney Cummings; `sat` `3UTK7fEgNTg` 33m Tone Up + Upper Body & Abs / Sydney Cummings; `sun` `iHrubSLWEjA` 0m Complete Rest + Optional 20m Gentle Yoga).
- Equipment: `Dumbbells + Yoga Mat` · Goal: `Strength | Muscle Development | Athletic Body | Mobility | Consistency` · Rule: `Don't chase exhaustion. Chase consistency and progressive strength.` · Motto: `Let's make this a lifestyle, not a 7-day motivation challenge!`
- All dates, day-of-week lookups, and reminder windows MUST evaluate in `Asia/Kolkata` (`IST`), never local browser/UTC midnight.
- `public/manifest.webmanifest` MUST use `"orientation": "any"` (never `"portrait"`), and `public/go-eagle.html` MUST remain untouched and accessible at `/go-eagle.html`.
- YouTube embeds MUST use `https://www.youtube-nocookie.com` with honest UI disclosure that YouTube ads depend on YouTube Premium (or optional custom MP4 URL).
- Native `<dialog>` (`showModal()`) MUST follow Modern Web Guidance (`overscroll-behavior: contain` on `dialog:modal` and `dialog::backdrop`, no redundant `role="dialog"`/`aria-modal`, `URLSearchParams` for deep-links).
- Owner-only `users/{uid}/...` Firestore access rules MUST be preserved without loosening security.

## Review Focus

1. **IST vs UTC midnight drift:** Date keys and weekday lookups between 00:00–05:30 IST (18:30–24:00 UTC) must resolve to the IST calendar date, not UTC.
2. **Monotonic XP & streak deduplication:** Pausing, closing, reopening, or replaying a completed day must never award XP twice or double-increment totals.
3. **Scrubbing immunity:** Seeking forward inside the YouTube player must never add fake active workout seconds; only real playing seconds count.
4. **Adaptive window bounds:** Opening Workout Studio in the afternoon/evening must not pull `adaptiveTargetTime` outside `[08:00, 09:00]` IST.
5. **Sunday Rest & Backfill healing:** Skipping Sunday must not break streaks, and backfilling a missed weekday via Go-Back must restore streak continuity cleanly.

---

### Task 1: Pure Workout Schedule, Adaptive Reminder & Gamification Engine

**Files:**
- Create: `src/utils/workoutSchedule.js`
- Create: `tests/workoutSchedule.test.mjs`
- Modify: `package.json` (add `"test": "node --test tests/*.test.mjs"`)

**Interfaces:**
- Produces in `src/utils/workoutSchedule.js`:
  - `IST_TIMEZONE = 'Asia/Kolkata'`
  - `WORKOUT_ROUTINE_META` (`{ equipment, goal, rule, motto }`)
  - `WORKOUT_ROUTINE_SEED` (7-item array `mon`..`sun`)
  - `DEFAULT_REMINDER_SETTINGS`
  - `DEFAULT_GAMIFICATION`
  - `WORKOUT_BADGES`
  - `getIstDateKey(date?: Date) -> string` (`YYYY-MM-DD`)
  - `getIstDayKey(date?: Date) -> 'mon'|'tue'|'wed'|'thu'|'fri'|'sat'|'sun'`
  - `getIstMinuteOfDay(date?: Date) -> number`
  - `shiftDateKey(dateKey: string, deltaDays: number) -> string`
  - `getDayKeyForDateKey(dateKey: string) -> 'mon'|...|'sun'`
  - `parseMinutesFromHHMM(hhmm: string) -> number`
  - `formatHHMMFromMinutes(mins: number) -> string`
  - `computeAdaptiveReminderTime(openHistory: Array<{minuteOfDay:number}>, settings?: object) -> string`
  - `buildMorningNudgeSlots(settings: object, dayKey: string) -> Array<{ slotIndex:number, time:string, minuteOfDay:number, kind:string }>`
  - `evaluatePlaybackMilestone({ activeSeconds:number, targetMinutes:number, videoDurationSec?:number, isEnded?:boolean, isRestDay?:boolean, currentStatus?:string, currentXpAwarded?:number }) -> { status:string, completionPct:number, targetXp:number, xpDelta:number, unlockedSpark:boolean, completedNow:boolean }`
  - `computeWorkoutStats(logsByDate: Record<string, object>, routine: Array, todayKey: string, existingGamification?: object) -> { currentStreak:number, longestStreak:number, streakShields:number, fullCompletionsTowardShield:number, totalWorkoutsCompleted:number, totalActiveMinutes:number, recentMissedDays:Array<{date:string, dayKey:string, dayPlan:object}>, unlockedBadges:string[] }`
  - `pickFriendlyReminderCopy({ dayPlan:object, streak:number, missedYesterday:boolean, slotIndex:number, isSunday:boolean }) -> { title:string, body:string }`
  - `parseWorkoutDeepLink(search: string) -> { tab:string|null, day:string|null, autoplay:boolean, layout:string|null, spark:boolean, source:string|null, action:string|null }`
  - `extractYoutubeVideoId(input: string) -> string`

- [ ] **Step 1: Add `"test"` script to `package.json` and write failing tests in `tests/workoutSchedule.test.mjs`**

Test cases must assert:
- IST date formatting at `2026-12-29T20:00:00Z` -> `'2026-12-30'` and dayKey `'wed'` (Review Focus #1).
- Adaptive reminder ignores evening opens (e.g. `21:15` = 1275m), computes median of morning opens (`08:25`, `08:30`, `08:20` -> median `08:25` minus `5m` lead = `'08:20'`), and clamps within `[08:00, 09:00]` (Review Focus #4).
- Morning nudge slots generate up to 3 spaced slots (`08:20`, `08:40`, `08:55`) on weekdays, max 1 gentle ping on Sunday (`gentle_optional`), 0 slots on Sunday when `silent`.
- Playback milestones: `299s` -> `'in_progress'` (`xpDelta: 0`), `300s` -> `'spark_5min'` (`targetXp: 50`, `unlockedSpark: true`), re-evaluating `300s` with `currentXpAwarded: 50` -> `xpDelta: 0` (Review Focus #2), `80%` of 20m (`960s`) -> `'completed'` (`targetXp: 150`, `xpDelta: 100`).
- Streak & missed-day backfill: Mon+Tue+Wed completed, Thu missed, Fri completed -> detects Thu in `recentMissedDays` (`[{date:'...', dayKey:'thu'}]`), Sunday preserves streak without failing, and backfilling Thu (`status: 'completed'`) heals the full 5-day streak (Review Focus #5).
- Deep link parser handles `'?tab=workout&day=today&autoplay=1&layout=landscape&spark=1&source=notification'`.

- [ ] **Step 2: Run test suite to confirm failure**

Run: `npm test`
Expected: FAIL (`Cannot find module '../src/utils/workoutSchedule.js'`).

- [ ] **Step 3: Implement `src/utils/workoutSchedule.js`**

Implement all exported constants and pure functions using `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })`, `URLSearchParams`, and clean deterministic math.

- [ ] **Step 4: Run test suite to verify all tests pass**

Run: `npm test`
Expected: PASS (all assertions green, 0 failures).

- [ ] **Step 5: Commit**

```bash
git add package.json src/utils/workoutSchedule.js tests/workoutSchedule.test.mjs
git commit -m "feat(workout): add IST workout schedule, adaptive reminder, and streak engine"
```

---

### Task 2: Restore LifeOS Baseline Entry & PWA Shell + Unified Push/Offline Service Worker

**Files:**
- Modify: `index.html` (restore LifeOS entry from `102af21`, add YouTube `preconnect` tags, `/manifest.webmanifest`, `/lifeos-icon.svg`)
- Modify: `src/main.jsx` (restore LifeOS ErrorBoundary + `/sw.js` registration)
- Modify: `src/index.css` (restore `102af21` dark/glass CSS + add `dialog:modal`/`dialog::backdrop` `overscroll-behavior: contain` + `.workout-css-landscape` helper)
- Modify: `public/manifest.webmanifest` (`Tushar LifeOS`, `"orientation": "any"`, `start_url: "/"`)
- Modify: `public/sw.js` (LifeOS shell cache + `/go-eagle.html` support + Web Push `push` listener with `"Start in Landscape"`, `"5-Min Spark"`, `"Snooze 15m"` actions + `notificationclick` focus/navigate/openWindow deep-linker)
- Restore from `102af21`: `src/components/Navbar.jsx`, `src/components/AuthGate.jsx` (preserving Google Sign-In UX), `src/modules/DashboardView.jsx` (base restored before Task 6 workout hero injection)

- [ ] **Step 1: Inspect `102af21` files to ensure no lost improvements from `main`**
- [ ] **Step 2: Update `index.html`, `public/manifest.webmanifest`, `public/sw.js`, `src/main.jsx`, `src/index.css`**
- [ ] **Step 3: Restore `src/components/Navbar.jsx`, `src/components/AuthGate.jsx`, `src/modules/DashboardView.jsx` from `102af21`**
- [ ] **Step 4: Commit**

```bash
git add index.html public/manifest.webmanifest public/sw.js src/main.jsx src/index.css src/components/Navbar.jsx src/components/AuthGate.jsx src/modules/DashboardView.jsx
git commit -m "chore(lifeos): restore LifeOS root entry, PWA manifest, and push-ready service worker"
```

---

### Task 3: Firestore Workout Service, Habit/XP/Boss Sync & Web Push + Calendar Sync

**Files:**
- Create: `src/firebase/workoutService.js`
- Create: `src/firebase/workoutPush.js`
- Modify: `src/firebase/firestoreService.js` (export/preserve `DATA_COLLECTIONS` cleanly, include `workout_meta` & `workout_logs` in `exportAllData` / `clearAllUserData`)
- Create: `tests/workoutService.test.mjs` (unit tests for XP/Boss award logic, snooze expiry, morning openHistory filtering, and habit synchronization payload)

**Interfaces:**
- Produces in `src/firebase/workoutService.js`:
  - `subscribeWorkoutConfig(userId, callback) -> Unsubscribe`
  - `subscribeWorkoutLogs(userId, callback) -> Unsubscribe`
  - `saveWorkoutConfig(userId, updates) -> Promise<object>`
  - `recordMorningOpen(userId, config, source) -> Promise<object>`
  - `snoozeWorkoutReminders(userId, minutes = 15) -> Promise<string>`
  - `saveWorkoutProgress({ userId, dateKey, dayPlan, activeSeconds, lastPositionSec, videoDurationSec, isEnded, forceComplete, openedFromNotification, notes, backfilled, missionState, habits, workoutConfig, allLogs }) -> Promise<{ log, xpDelta, unlockedSpark, completedNow }>`
  - `applyStreakShieldOrRest({ userId, dateKey, dayPlan, mode, workoutConfig, allLogs }) -> Promise<void>`
  - `updateRoutineDay(userId, config, dayKey, patch) -> Promise<object>`
- Produces in `src/firebase/workoutPush.js`:
  - `registerWorkoutPush(userId, existingVapidKey?) -> Promise<{ token:string, swRegistration:ServiceWorkerRegistration }>`
  - `listenForegroundPush(onPayload) -> Unsubscribe`
  - `showLocalWorkoutNotification(title, body, data)`
  - `syncWorkoutCalendarWeek({ accessToken, routine, adaptiveTargetTime, sundayReminderMode, appOrigin }) -> Promise<{ createdCount:number, updatedCount:number }>`

- [ ] **Step 1: Write failing unit tests in `tests/workoutService.test.mjs`** (pure state transition helpers exported from `workoutService.js`: `buildSyncedWorkoutHabitUpdate`, `appendOpenHistory`, `computeXpAndBossDelta`)
- [ ] **Step 2: Run `npm test` and confirm failure**
- [ ] **Step 3: Implement `src/firebase/workoutService.js`, `src/firebase/workoutPush.js`, and update `src/firebase/firestoreService.js` export/clear helpers**
- [ ] **Step 4: Run `npm test` and confirm PASS**
- [ ] **Step 5: Commit**

```bash
git add src/firebase/workoutService.js src/firebase/workoutPush.js src/firebase/firestoreService.js tests/workoutService.test.mjs
git commit -m "feat(workout): add Firestore workout sync, XP/habit hooks, FCM push, and Calendar sync"
```

---

### Task 4: Landscape-Ready In-App YouTube Workout Player Modal (`WorkoutPlayerModal.jsx`)

**Files:**
- Create: `src/components/WorkoutPlayerModal.jsx`

**Interfaces:**
- Consumes: `evaluatePlaybackMilestone` from `workoutSchedule.js`
- Props: `{ isOpen, onClose, dayPlan, dateKey, existingLog, initialLayout = 'landscape', sparkGoalOnly = false, autoplay = true, openedFromNotification = false, onSaveProgress }`

Features implemented strictly per spec & Modern Web Guidance:
- Native `<dialog ref={dialogRef}>` opened via `.showModal()`, closed cleanly resetting `returnValue = ''`, `cancel` event handled without leaking active timers.
- Layout mode toolbar with `aria-pressed`:
  1. `Horizontal (Landscape)` — invokes `requestFullscreen()` + `screen.orientation.lock('landscape')` when tapped/supported, plus a CSS rotated-landscape toggle if portrait lock isn't active.
  2. `Full Size (Theater)` — expands edge-to-edge inside `<dialog>`.
  3. `Vertical (Portrait)` — 16:9 top video + live HUD, 5-Min Spark meter, dumbbell weight/notes field, and `"Mark Finished"` button below.
- Eager YouTube IFrame API loader (`https://www.youtube.com/iframe_api` with `host: 'https://www.youtube-nocookie.com'`, `playsinline: 1`, `rel: 0`, `modestbranding: 1`, `iv_load_policy: 3`) + optional `<video controls>` fallback if `dayPlan.customVideoUrl` is provided.
- Unmuted autoplay attempt -> if player stays paused/unstarted after 900ms, falls back to muted autoplay + single-tap `"Tap to Unmute & Lock Landscape"` overlay pill.
- Real 1000ms playing-tick counter (`YT.PlayerState.PLAYING === 1` only — immune to scrubbing), resuming from `existingLog.lastPositionSec`, syncing every 10s + on pause/5m milestone/completion/close, with celebratory `confetti` + `aria-live="polite"` announcement at 5:00 (`300s`) and completion!
- Subtle honest note in player info drawer: `"Ad-free tip: YouTube ads are controlled by your browser's YouTube Premium sign-in (or attach a direct MP4 link in Routine Settings)."`

- [ ] **Step 1: Create `src/components/WorkoutPlayerModal.jsx`**
- [ ] **Step 2: Run `npm run build` to verify JSX/import integrity**
- [ ] **Step 3: Commit**

```bash
git add src/components/WorkoutPlayerModal.jsx
git commit -m "feat(workout): add native-dialog WorkoutPlayerModal with landscape lock and active minute timer"
```

---

### Task 5: Workout Studio View (`WorkoutView.jsx`) — Recovery, Weekly Grid, Heatmap & Adaptive Reminders

**Files:**
- Create: `src/modules/WorkoutView.jsx`

Features:
- **Hero Today Card:** Shows today's focus (`IST`), instructor, equipment (`Dumbbells + Yoga Mat`), rule motto, progress ring (`activeMinutes / targetMinutes`), `"Start in Landscape"` primary CTA, `"5-Min Quick Spark"` CTA, and snooze indicator if active.
- **Compassionate Missed-Day Recovery Banner:** Appears when `stats.recentMissedDays.length > 0` with warm copy (*"Missed Tuesday? Totally okay — don't chase exhaustion. Even 5 minutes today keeps your identity alive."*), one-tap `"Start Today in 5-Min Spark"`, `"Go Back & Complete Missed Day"` selector for any missed day in the past 7 days, and `"Use Streak Shield"` (`stats.streakShields > 0`).
- **7-Day Routine Cards (Mon–Sun):** Status badges (`Completed`, `5m Spark`, `Rest Day`, `Pending`), quick launch in Landscape/Vertical, inline modal/drawer to customize YouTube URL, duration, or attach an optional direct MP4 stream URL.
- **30-Day Consistency Heatmap & Gamification HUD:** Streak, Longest Streak, Streak Shields (`🛡️ x/3` + progress bar toward next shield), Total Active Minutes, Badges grid.
- **Adaptive Morning Reminder Control Panel:**
  - Displays current `adaptiveTargetTime` (e.g. `08:20 AM IST`) and learned open-time history dots!
  - Configure window (`08:00`–`09:00` IST), max nudges (`1–3`), Sunday mode (`gentle_optional` vs `silent`), preferred default layout (`landscape`/`fullsize`/`vertical`).
  - **One-Tap `"Enable Phone Push Alerts"`** (FCM Web Push registration + test notification button + optional advanced VAPID key input).
  - **One-Tap `"Sync Morning Alerts to Google Calendar"`** (uses `requestCalendarAccess()` for 1 daily adaptive deep-link event/day for 7 days).
  - **One-Tap `"Install App on Android"`** prompt when `beforeinstallprompt` fires!

- [ ] **Step 1: Create `src/modules/WorkoutView.jsx`**
- [ ] **Step 2: Run `npm run build` to verify clean bundle**
- [ ] **Step 3: Commit**

```bash
git add src/modules/WorkoutView.jsx
git commit -m "feat(workout): add WorkoutView studio, missed-day recovery, heatmap, and reminder controls"
```

---

### Task 6: Wire LifeOS App Shell, Deep-Linking, Dashboard Hero, Boss Damage & Settings + Optional Blaze Cloud Function

**Files:**
- Restore & update: `src/App.jsx` (from `102af21` + Workout Studio tab, deep-link URL query parsing `?tab=workout&day=...&autoplay=1&layout=landscape&spark=1&action=snooze15`, foreground FCM listener, SW `postMessage` navigation listener, `beforeinstallprompt` capture, `WorkoutPlayerModal` launcher)
- Modify: `src/components/Sidebar.jsx` (restore `102af21` + add prominent `{ id: 'workout', label: 'Daily Workout Studio', icon: Dumbbell, badgeKey: 'workoutStatus' }` right near top!)
- Modify: `src/modules/DashboardView.jsx` (add Today's Workout Hero + Missed-Day Quick Start card right below Heroic Command Banner!)
- Modify: `src/modules/BossChallengeView.jsx` (include workout HP damage `workoutCompletions * 500` in Boss HP calculation!)
- Modify: `src/modules/SettingsView.jsx` (add link to `/go-eagle.html` GO EAGLE team tracker + note on Workout Cloud Push & Calendar backup)
- Create: `functions/index.js` & `functions/package.json` (ready-to-deploy optional Firebase Blaze scheduled push dispatcher)

- [ ] **Step 1: Update `src/components/Sidebar.jsx`, `src/modules/DashboardView.jsx`, `src/modules/BossChallengeView.jsx`, `src/modules/SettingsView.jsx`, and `src/App.jsx`**
- [ ] **Step 2: Add ready-to-deploy optional Blaze Cloud Function in `functions/index.js` + `functions/package.json`**
- [ ] **Step 3: Run `npm test` and `npm run build`**
- [ ] **Step 4: Commit**

```bash
git add src/App.jsx src/components/Sidebar.jsx src/modules/DashboardView.jsx src/modules/BossChallengeView.jsx src/modules/SettingsView.jsx functions/
git commit -m "feat(lifeos): wire Workout Studio, deep-linking, Boss damage, and GO EAGLE link"
```

---

### Task 7: Verification, Firebase Hosting Deploy, Google Calendar Sync, Antigravity Cron & PR

**Files:**
- Verify `tests/*.test.mjs`, `npm run build`, and browser UI (desktop `1280x800` & mobile `390x844` + deep-link `?tab=workout&day=wed&autoplay=1&layout=landscape`, checking zero console/runtime errors)
- Deploy `dist/` to `personal-mgmt-app` Firebase Hosting (`tusharraut.web.app` & `personal-mgmt-app.web.app`)
- Sync Google Calendar (`gcalendar`) daily adaptive morning workout series in `Asia/Kolkata` with deep-link URL
- Create Antigravity morning cron trigger (`create_trigger` in `Asia/Kolkata`: `0,20,40 8 * * *`, `model_tier: "flash_lite"`) to check Firestore & fire FCM HTTP v1 pushes + sync Calendar when adaptive time shifts
- Push `feat/workout-studio` branch and create PR against `main`

- [ ] **Step 1: Run `npm test` and `npm run build`**
- [ ] **Step 2: Start Vite preview (`IsDaemon: true`) and inspect UI via Browser subagent on desktop & mobile + deep-link params**
- [ ] **Step 3: Deploy `dist/` to both Firebase Hosting sites (`tusharraut` and `personal-mgmt-app`) and verify live HTTP responses**
- [ ] **Step 4: Check Google Calendar & create/update adaptive 8:00 AM IST Workout Calendar series + create Antigravity morning dispatcher trigger**
- [ ] **Step 5: Push `feat/workout-studio` and open PR on `Coachtusharraut/Personal-Management`**
