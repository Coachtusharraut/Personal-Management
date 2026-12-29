export const IST_TIMEZONE = 'Asia/Kolkata';

export const WORKOUT_ROUTINE_META = {
  equipment: 'Dumbbells + Yoga Mat',
  goal: 'Strength | Muscle Development | Athletic Body | Mobility | Consistency',
  rule: "Don't chase exhaustion. Chase consistency and progressive strength.",
  motto: "Let's make this a lifestyle, not a 7-day motivation challenge!"
};

export const WORKOUT_ROUTINE_SEED = [
  {
    dayKey: 'mon',
    dayLabel: 'Monday',
    shortLabel: 'Mon',
    focus: 'Upper Body Strength',
    instructor: 'Sydney Cummings',
    durationMinutes: 33,
    youtubeId: 'cO4nVRvQ5lI',
    youtubeUrl: 'https://www.youtube.com/watch?v=cO4nVRvQ5lI',
    customVideoUrl: '',
    isRestDay: false
  },
  {
    dayKey: 'tue',
    dayLabel: 'Tuesday',
    shortLabel: 'Tue',
    focus: 'Full Body A',
    instructor: 'Sydney Cummings',
    durationMinutes: 32,
    youtubeId: 'qU30aFBByZo',
    youtubeUrl: 'https://www.youtube.com/watch?v=qU30aFBByZo',
    customVideoUrl: '',
    isRestDay: false
  },
  {
    dayKey: 'wed',
    dayLabel: 'Wednesday',
    shortLabel: 'Wed',
    focus: 'Gentle Yoga',
    instructor: 'Yoga with Kassandra',
    durationMinutes: 20,
    youtubeId: 'iHrubSLWEjA',
    youtubeUrl: 'https://www.youtube.com/watch?v=iHrubSLWEjA',
    customVideoUrl: '',
    isRestDay: false
  },
  {
    dayKey: 'thu',
    dayLabel: 'Thursday',
    shortLabel: 'Thu',
    focus: 'Lower Body Strength',
    instructor: 'Sydney Cummings',
    durationMinutes: 32,
    youtubeId: 'nzFe1zBtWQ4',
    youtubeUrl: 'https://www.youtube.com/watch?v=nzFe1zBtWQ4',
    customVideoUrl: '',
    isRestDay: false
  },
  {
    dayKey: 'fri',
    dayLabel: 'Friday',
    shortLabel: 'Fri',
    focus: 'Full Body B',
    instructor: 'Sydney Cummings',
    durationMinutes: 32,
    youtubeId: 'McJJzDiS7N8',
    youtubeUrl: 'https://www.youtube.com/watch?v=McJJzDiS7N8',
    customVideoUrl: '',
    isRestDay: false
  },
  {
    dayKey: 'sat',
    dayLabel: 'Saturday',
    shortLabel: 'Sat',
    focus: 'Tone Up + Upper Body & Abs',
    instructor: 'Sydney Cummings',
    durationMinutes: 33,
    youtubeId: '3UTK7fEgNTg',
    youtubeUrl: 'https://www.youtube.com/watch?v=3UTK7fEgNTg',
    customVideoUrl: '',
    isRestDay: false
  },
  {
    dayKey: 'sun',
    dayLabel: 'Sunday',
    shortLabel: 'Sun',
    focus: 'Complete Rest (Optional Gentle Yoga)',
    instructor: 'Yoga with Kassandra',
    durationMinutes: 0,
    optionalDurationMinutes: 20,
    youtubeId: 'iHrubSLWEjA',
    youtubeUrl: 'https://www.youtube.com/watch?v=iHrubSLWEjA',
    customVideoUrl: '',
    isRestDay: true
  }
];

export const DEFAULT_REMINDER_SETTINGS = {
  enabled: true,
  windowStart: '08:00',
  windowEnd: '09:00',
  maxNudgesPerMorning: 3,
  adaptiveLeadMinutes: 5,
  adaptiveTargetTime: '08:00',
  sundayReminderMode: 'gentle_optional',
  preferredLayout: 'landscape',
  openHistory: [],
  fcmToken: null,
  vapidKey: '',
  snoozedUntil: null,
  lastNudgeDate: '',
  nudgeCountToday: 0,
  calendarSyncEnabled: false
};

export const DEFAULT_GAMIFICATION = {
  currentStreak: 0,
  longestStreak: 0,
  streakShields: 0,
  fullCompletionsTowardShield: 0,
  totalWorkoutsCompleted: 0,
  totalActiveMinutes: 0,
  unlockedBadges: []
};

export const WORKOUT_BADGES = [
  { id: 'first_spark', title: 'First 5-Min Spark', desc: 'Started with at least 5 active workout minutes.', minStreak: 1 },
  { id: 'week_warrior', title: '7-Day Rhythm', desc: 'Kept consistency alive for 7 straight days.', minStreak: 7 },
  { id: 'habit_forged', title: '21-Day Lifestyle', desc: '21 days of showing up without chasing exhaustion.', minStreak: 21 },
  { id: 'iron_30', title: '30-Day Iron Consistency', desc: 'A full month of progressive strength & mobility.', minStreak: 30 },
  { id: 'five_completions', title: 'Shield Earner', desc: 'Completed 5 full workout sessions.', minFullCompletions: 5 }
];

const WEEKDAY_MAP = {
  Mon: 'mon',
  Tue: 'tue',
  Wed: 'wed',
  Thu: 'thu',
  Fri: 'fri',
  Sat: 'sat',
  Sun: 'sun'
};

const DAY_KEYS_BY_UTC_DAY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const STATUS_RANK = {
  not_started: 0,
  in_progress: 1,
  spark_5min: 2,
  skipped_recovered: 2,
  rest_day: 2,
  completed: 3
};

export function getIstDateKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

export function getIstDayKey(date = new Date()) {
  const short = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    weekday: 'short'
  }).format(date);
  return WEEKDAY_MAP[short] || 'mon';
}

export function getIstMinuteOfDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  return hour * 60 + minute;
}

export function shiftDateKey(dateKey, deltaDays) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d, 12, 0, 0) + deltaDays * 86400000;
  const shifted = new Date(ms);
  const yy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getDayKeyForDateKey(dateKey) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return DAY_KEYS_BY_UTC_DAY[dt.getUTCDay()];
}

export function parseMinutesFromHHMM(hhmm, fallback = 480) {
  const match = String(hhmm || '').match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return fallback;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatHHMMFromMinutes(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatDisplayTime12h(hhmm) {
  const mins = parseMinutesFromHHMM(hhmm, 480);
  const hour24 = Math.floor(mins / 60);
  const minute = String(mins % 60).padStart(2, '0');
  const suffix = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${minute} ${suffix}`;
}

export function computeAdaptiveReminderTime(openHistory = [], settings = DEFAULT_REMINDER_SETTINGS) {
  const startMin = parseMinutesFromHHMM(settings.windowStart, 480);
  const rawEndMin = parseMinutesFromHHMM(settings.windowEnd, 540);
  const endMin = Math.max(startMin, rawEndMin);
  const lead = Number.isFinite(settings.adaptiveLeadMinutes) ? settings.adaptiveLeadMinutes : 5;

  const morningMins = (openHistory || [])
    .map((entry) => Number(entry?.minuteOfDay))
    .filter((m) => Number.isFinite(m) && m >= 390 && m <= 660)
    .slice(-7)
    .toSorted((a, b) => a - b);

  if (morningMins.length === 0) {
    return formatHHMMFromMinutes(startMin);
  }

  const mid = Math.floor(morningMins.length / 2);
  const median =
    morningMins.length % 2 === 1
      ? morningMins[mid]
      : Math.round((morningMins[mid - 1] + morningMins[mid]) / 2);

  const target = Math.max(startMin, Math.min(endMin, median - lead));
  return formatHHMMFromMinutes(target);
}

export function buildMorningNudgeSlots(settings = DEFAULT_REMINDER_SETTINGS, dayKey = 'mon') {
  if (settings.enabled === false) return [];
  const startMin = parseMinutesFromHHMM(settings.windowStart, 480);
  const endMin = Math.max(startMin, parseMinutesFromHHMM(settings.windowEnd, 540));
  const primaryRaw = parseMinutesFromHHMM(settings.adaptiveTargetTime || settings.windowStart, startMin);
  const primaryMin = Math.max(startMin, Math.min(endMin, primaryRaw));

  if (dayKey === 'sun') {
    if (settings.sundayReminderMode === 'silent') return [];
    return [
      {
        slotIndex: 0,
        time: formatHHMMFromMinutes(primaryMin),
        minuteOfDay: primaryMin,
        kind: 'sunday_optional'
      }
    ];
  }

  const maxNudges = Math.max(1, Math.min(3, Number(settings.maxNudgesPerMorning || 3)));
  const slots = [
    {
      slotIndex: 0,
      time: formatHHMMFromMinutes(primaryMin),
      minuteOfDay: primaryMin,
      kind: 'primary'
    }
  ];

  if (maxNudges === 2) {
    const secondMin = Math.min(endMin, Math.max(primaryMin + 20, Math.round((primaryMin + endMin) / 2)));
    if (secondMin - primaryMin >= 10) {
      slots.push({
        slotIndex: 1,
        time: formatHHMMFromMinutes(secondMin),
        minuteOfDay: secondMin,
        kind: 'spark_nudge'
      });
    }
    return slots;
  }

  if (maxNudges >= 3) {
    const secondMin = Math.min(endMin - 15, primaryMin + 20);
    if (secondMin - primaryMin >= 10) {
      slots.push({
        slotIndex: 1,
        time: formatHHMMFromMinutes(secondMin),
        minuteOfDay: secondMin,
        kind: 'spark_nudge'
      });
    }

    const lastAnchor = slots.at(-1).minuteOfDay;
    const thirdMin = Math.max(lastAnchor + 15, endMin - 5);
    if (thirdMin <= endMin && thirdMin - lastAnchor >= 10) {
      slots.push({
        slotIndex: slots.length,
        time: formatHHMMFromMinutes(thirdMin),
        minuteOfDay: thirdMin,
        kind: 'last_call'
      });
    }
  }

  return slots;
}

export function evaluatePlaybackMilestone({
  activeSeconds = 0,
  targetMinutes = 30,
  videoDurationSec = 0,
  isEnded = false,
  forceComplete = false,
  isRestDay = false,
  currentStatus = 'not_started',
  currentXpAwarded = 0
}) {
  const safeActive = Math.max(0, Math.floor(Number(activeSeconds) || 0));
  const targetMins = Number(targetMinutes) > 0 ? Number(targetMinutes) : isRestDay ? 20 : 30;
  const effectiveTargetSec = videoDurationSec > 60 ? Math.min(videoDurationSec, targetMins * 60) : targetMins * 60;
  const completionPct = Math.min(100, Math.round((safeActive / effectiveTargetSec) * 100));

  let nextStatus = currentStatus || 'not_started';
  let targetXp = Number(currentXpAwarded) || 0;

  if (isRestDay) {
    if (safeActive >= 300 || (forceComplete && safeActive >= 60)) {
      nextStatus = 'completed';
      targetXp = Math.max(targetXp, 75);
    } else if (safeActive >= 30 && STATUS_RANK[nextStatus] < STATUS_RANK.in_progress) {
      nextStatus = 'in_progress';
    }
  } else {
    const fullThreshold = Math.max(300, Math.round(effectiveTargetSec * 0.8));
    const endedThreshold = Math.max(300, Math.round(effectiveTargetSec * 0.5));
    const reachedFull =
      safeActive >= fullThreshold ||
      (isEnded && safeActive >= endedThreshold) ||
      (forceComplete && safeActive >= 300);

    if (reachedFull) {
      nextStatus = 'completed';
      targetXp = Math.max(targetXp, 150);
    } else if (safeActive >= 300) {
      if (STATUS_RANK[nextStatus] < STATUS_RANK.spark_5min) {
        nextStatus = 'spark_5min';
      }
      targetXp = Math.max(targetXp, 50);
    } else if (safeActive >= 30 && STATUS_RANK[nextStatus] < STATUS_RANK.in_progress) {
      nextStatus = 'in_progress';
    }
  }

  if (STATUS_RANK[nextStatus] < STATUS_RANK[currentStatus]) {
    nextStatus = currentStatus;
  }

  const xpDelta = Math.max(0, targetXp - (Number(currentXpAwarded) || 0));
  const unlockedSpark = currentStatus !== 'spark_5min' && currentStatus !== 'completed' && (nextStatus === 'spark_5min' || nextStatus === 'completed');
  const completedNow = currentStatus !== 'completed' && nextStatus === 'completed';

  return {
    status: nextStatus,
    completionPct,
    targetXp,
    xpDelta,
    unlockedSpark,
    completedNow
  };
}

export function resolveResumeStartSec(lastPositionSec = 0, videoDurationSec = 0) {
  const pos = Math.max(0, Math.floor(Number(lastPositionSec) || 0));
  const dur = Math.max(0, Math.floor(Number(videoDurationSec) || 0));
  if (pos <= 5) return 0;
  if (dur > 0 && pos >= dur - 5) return 0;
  return pos;
}

function isLoggedQualifyingStatus(log) {
  if (!log) return false;
  return (
    log.status === 'completed' ||
    log.status === 'spark_5min' ||
    log.status === 'skipped_recovered' ||
    log.status === 'rest_day'
  );
}

function isStreakQualifyingLog(log, dayKey) {
  if (log) return isLoggedQualifyingStatus(log);
  return dayKey === 'sun';
}

export function computeWorkoutStats(logsByDate = {}, routine = WORKOUT_ROUTINE_SEED, todayKey = getIstDateKey(), existingGamification = {}) {
  const routineByDay = Object.fromEntries((routine || WORKOUT_ROUTINE_SEED).map((item) => [item.dayKey, item]));
  const allEntries = Object.values(logsByDate || {}).filter(Boolean);

  let totalWorkoutsCompleted = 0;
  let fullCompletions = 0;
  let shieldsUsed = 0;
  let totalSeconds = 0;
  let earliestQualifyingDate = null;

  for (const log of allEntries) {
    totalSeconds += Number(log.activeSeconds) || 0;
    if (log.status === 'completed' || log.status === 'spark_5min') {
      totalWorkoutsCompleted++;
    }
    if (isLoggedQualifyingStatus(log) && log.date) {
      if (!earliestQualifyingDate || log.date < earliestQualifyingDate) {
        earliestQualifyingDate = log.date;
      }
    }
    if (log.status === 'completed' && !routineByDay[log.dayKey]?.isRestDay) {
      fullCompletions++;
    }
    if (log.status === 'skipped_recovered' && log.usedShield) {
      shieldsUsed++;
    }
  }

  const totalActiveMinutes = Math.round(totalSeconds / 60);
  const earnedShieldsTotal = Math.floor(fullCompletions / 5);
  const streakShields = Math.max(0, Math.min(3, earnedShieldsTotal - shieldsUsed));
  const fullCompletionsTowardShield = fullCompletions % 5;

  // Compute current streak backwards from today (or yesterday if today isn't logged yet).
  // An unlogged Sunday can only bridge an existing qualifying streak, never originate one.
  const todayDayKey = getDayKeyForDateKey(todayKey);
  const todayLog = logsByDate[todayKey];
  const todayQualifies = isLoggedQualifyingStatus(todayLog);

  let currentStreak = 0;
  let hasRealWorkoutInStreak = false;
  let cursor = todayQualifies ? todayKey : shiftDateKey(todayKey, -1);

  for (let i = 0; i < 365; i++) {
    const dk = getDayKeyForDateKey(cursor);
    const log = logsByDate[cursor];
    if (isStreakQualifyingLog(log, dk)) {
      if (isLoggedQualifyingStatus(log)) {
        hasRealWorkoutInStreak = true;
      }
      currentStreak++;
      cursor = shiftDateKey(cursor, -1);
    } else {
      break;
    }
  }

  if (!hasRealWorkoutInStreak) {
    currentStreak = 0;
  } else if (!todayQualifies && todayDayKey === 'sun' && currentStreak > 0) {
    currentStreak++;
  }

  // Compute historical longest streak across logged dates; unlogged Sundays only extend active runs
  const sortedDates = Object.keys(logsByDate || {}).toSorted();
  let longestStreak = Math.max(currentStreak, Number(existingGamification?.longestStreak) || 0);
  if (sortedDates.length > 0 && earliestQualifyingDate) {
    const firstDate = earliestQualifyingDate;
    let run = 0;
    let scan = firstDate;
    for (let i = 0; i < 730; i++) {
      const dk = getDayKeyForDateKey(scan);
      const log = logsByDate[scan];
      if (isLoggedQualifyingStatus(log)) {
        run++;
        if (run > longestStreak) longestStreak = run;
      } else if (!log && dk === 'sun' && run > 0) {
        run++;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
      if (scan >= todayKey) break;
      scan = shiftDateKey(scan, 1);
    }
  }

  // Detect recent missed scheduled weekdays strictly after the user's first qualifying day
  const recentMissedDays = [];
  if (earliestQualifyingDate) {
    for (let offset = 1; offset <= 7; offset++) {
      const date = shiftDateKey(todayKey, -offset);
      if (date < earliestQualifyingDate) break;
      const dayKey = getDayKeyForDateKey(date);
      const dayPlan = routineByDay[dayKey];
      if (dayPlan?.isRestDay) continue;
      const log = logsByDate[date];
      if (!isLoggedQualifyingStatus(log)) {
        recentMissedDays.push({ date, dayKey, dayPlan });
      }
    }
  }

  const unlockedBadges = WORKOUT_BADGES.filter((badge) => {
    if (badge.minStreak && longestStreak >= badge.minStreak) return true;
    if (badge.minFullCompletions && fullCompletions >= badge.minFullCompletions) return true;
    return false;
  }).map((b) => b.id);

  return {
    currentStreak,
    longestStreak,
    streakShields,
    fullCompletionsTowardShield,
    totalWorkoutsCompleted,
    totalActiveMinutes,
    recentMissedDays,
    unlockedBadges
  };
}

export function pickFriendlyReminderCopy({
  dayPlan,
  streak = 0,
  missedYesterday = false,
  slotIndex = 0,
  isSunday = false
}) {
  const focus = dayPlan?.focus || 'Daily Workout';
  const instructor = dayPlan?.instructor || 'Sydney Cummings';
  const mins = dayPlan?.durationMinutes || 30;

  if (isSunday || dayPlan?.isRestDay) {
    return {
      title: 'Happy Sunday Rest Day 🌿',
      body: 'Recovery builds strength. Take full rest today—or tap for 20 min of Gentle Yoga whenever it feels good.'
    };
  }

  if (missedYesterday) {
    if (slotIndex === 0) {
      return {
        title: `Fresh start: ${focus} ✨`,
        body: `Yesterday is in the past. Just press play for 5 minutes with ${instructor}—that keeps your habit alive.`
      };
    }
    return {
      title: 'Just 5 minutes is a full win 🌱',
      body: `No pressure to finish all ${mins} min—tap to open ${focus} in landscape for just 5 minutes.`
    };
  }

  if (slotIndex === 0) {
    const streakNote = streak > 0 ? `Day ${streak + 1} awaits! ` : '';
    return {
      title: `${focus} (${mins} min) 💪`,
      body: `${streakNote}${instructor} is ready in landscape. Consistency beats exhaustion—tap to start.`
    };
  }

  if (slotIndex === 1) {
    return {
      title: `Gentle morning nudge · ${focus}`,
      body: `Ready for 5 quick minutes on the mat? Once you hit play, today's reminders automatically stop.`
    };
  }

  return {
    title: 'Last friendly ping before 9 AM ☀️',
    body: `Tap once for ${focus}—even 5 minutes locks in your daily streak.`
  };
}

export function parseWorkoutDeepLink(search = '') {
  const raw = String(search || '');
  const query = raw.startsWith('#') ? raw.slice(1) : raw;
  const params = new URLSearchParams(query);
  return {
    tab: params.get('tab'),
    day: params.get('day'),
    autoplay: params.get('autoplay') === '1' || params.get('autoplay') === 'true',
    layout: params.get('layout'),
    spark: params.get('spark') === '1' || params.get('spark') === 'true',
    source: params.get('source'),
    action: params.get('action')
  };
}

export function extractYoutubeVideoId(input = '') {
  const trimmed = String(input || '').trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const vParam = url.searchParams.get('v');
    if (vParam) return vParam;
    if (url.hostname.includes('youtu.be')) {
      return url.pathname.replace(/^\//, '').split('/')[0] || '';
    }
    const embedMatch = url.pathname.match(/\/embed\/([^/?]+)/);
    if (embedMatch) return embedMatch[1];
  } catch {
    const match = trimmed.match(/(?:v=|youtu\.be\/|embed\/)([a-zA-Z0-9_-]{11})/);
    if (match) return match[1];
  }
  return trimmed;
}
