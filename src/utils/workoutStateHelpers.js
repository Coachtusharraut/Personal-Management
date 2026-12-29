import {
  DEFAULT_REMINDER_SETTINGS,
  WORKOUT_ROUTINE_SEED,
  computeAdaptiveReminderTime,
  formatHHMMFromMinutes,
  getDayKeyForDateKey,
  getIstDateKey,
  getIstMinuteOfDay,
  parseMinutesFromHHMM,
  shiftDateKey
} from './workoutSchedule.js';

export const WORKOUT_HABIT_NAME = 'Daily Morning Workout';

export const LIFEOS_LEVEL_TITLES = [
  'Novice Warrior',
  'Disciplined Archer',
  'Pathfinder',
  'Dharma Vanguard',
  'Champion',
  'Legacy Builder',
  'Master of the Path'
];

export function appendMorningOpenHistory(
  existingHistory = [],
  now = new Date(),
  source = 'manual',
  settings = DEFAULT_REMINDER_SETTINGS
) {
  const minuteOfDay = getIstMinuteOfDay(now);
  const date = getIstDateKey(now);
  const openedAtHHMM = formatHHMMFromMinutes(minuteOfDay);

  if (minuteOfDay < 390 || minuteOfDay > 660) {
    return {
      openHistory: existingHistory || [],
      adaptiveTargetTime: settings.adaptiveTargetTime || computeAdaptiveReminderTime(existingHistory, settings),
      recorded: false
    };
  }

  // Preserve the first morning open of the day so later morning revisits don't skew adaptive timing
  if ((existingHistory || []).some((item) => item?.date === date)) {
    return {
      openHistory: existingHistory,
      adaptiveTargetTime: settings.adaptiveTargetTime || computeAdaptiveReminderTime(existingHistory, settings),
      recorded: false
    };
  }

  const nextHistory = [
    ...(existingHistory || []),
    { date, openedAtHHMM, minuteOfDay, source }
  ].slice(-14);

  const adaptiveTargetTime = computeAdaptiveReminderTime(nextHistory, settings);
  return {
    openHistory: nextHistory,
    adaptiveTargetTime,
    recorded: true
  };
}

export function resolveEffectiveMissionState(liveMissionState, cachedMissionState) {
  return liveMissionState || cachedMissionState || null;
}

export function computeMissionXpUpdate(userLevel = {}, xpDelta = 0) {
  const safeDelta = Math.max(0, Number(xpDelta) || 0);
  const totalXp = Math.max(0, (userLevel.totalXp ?? userLevel.currentXp ?? 0) + safeDelta);
  const level = Math.floor(totalXp / 500) + 1;
  const levelStartXp = (level - 1) * 500;
  return {
    ...userLevel,
    totalXp,
    level,
    title: LIFEOS_LEVEL_TITLES[Math.min(level - 1, LIFEOS_LEVEL_TITLES.length - 1)],
    currentXp: totalXp - levelStartXp,
    nextLevelXp: 500
  };
}

export function buildSyncedWorkoutHabitState(habits = [], dateKey, streak = 0) {
  const existing = (habits || []).find(
    (h) => String(h?.name || '').trim().toLowerCase() === WORKOUT_HABIT_NAME.toLowerCase()
  );

  if (!existing) {
    return {
      action: 'create',
      payload: {
        name: WORKOUT_HABIT_NAME,
        description: 'Weekly Sydney Cummings strength + Yoga with Kassandra mobility loop',
        category: 'Health',
        streak: Number(streak) || 1,
        targetDays: 7,
        history: { [dateKey]: true }
      }
    };
  }

  const nextHistory = { ...(existing.history || {}), [dateKey]: true };
  const nextStreak = Math.max(Number(streak) || 0, Number(existing.streak) || 0);

  if (existing.history?.[dateKey] === true && existing.streak === nextStreak) {
    return { action: 'noop', habitId: existing.id };
  }

  return {
    action: 'update',
    habitId: existing.id,
    payload: {
      history: nextHistory,
      streak: nextStreak
    }
  };
}

export function buildCalendarWorkoutEventPayload({
  dateKey,
  dayPlan,
  adaptiveTargetTime = '08:00',
  appOrigin = 'https://tusharraut.web.app'
}) {
  const startMin = parseMinutesFromHHMM(adaptiveTargetTime, 480);
  const durationMins = Number(dayPlan?.durationMinutes) > 0
    ? Number(dayPlan.durationMinutes)
    : Number(dayPlan?.optionalDurationMinutes) || 20;
  const endMin = startMin + durationMins;

  const startHHMM = formatHHMMFromMinutes(startMin);
  const endHHMM = formatHHMMFromMinutes(endMin);
  const dayKey = dayPlan?.dayKey || 'today';
  const origin = String(appOrigin || 'https://tusharraut.web.app').replace(/\/+$/, '');
  const deepLink = `${origin}/?tab=workout&day=${encodeURIComponent(dayKey)}&autoplay=1&layout=landscape&source=calendar`;

  const isRest = Boolean(dayPlan?.isRestDay);
  const summary = isRest
    ? 'LifeOS Rest & Optional Gentle Yoga (20 min)'
    : `LifeOS Workout: ${dayPlan?.focus || 'Training'} (${durationMins} min)`;

  return {
    summary,
    description: [
      `Instructor: ${dayPlan?.instructor || 'Sydney Cummings'}`,
      `Equipment: Dumbbells + Yoga Mat`,
      `Rule: Don't chase exhaustion. Chase consistency and progressive strength.`,
      ``,
      `Tap to open directly in Landscape inside LifeOS:`,
      deepLink
    ].join('\n'),
    start: {
      dateTime: `${dateKey}T${startHHMM}:00+05:30`,
      timeZone: 'Asia/Kolkata'
    },
    end: {
      dateTime: `${dateKey}T${endHHMM}:00+05:30`,
      timeZone: 'Asia/Kolkata'
    },
    reminders: {
      useDefault: false,
      overrides: [{ method: 'popup', minutes: 0 }]
    },
    extendedProperties: {
      private: {
        lifeosWorkoutDate: dateKey,
        lifeosWorkoutDay: dayKey
      }
    }
  };
}

export function planCalendarSyncOperations({
  todayKey,
  routine = WORKOUT_ROUTINE_SEED,
  adaptiveTargetTime = '08:00',
  sundayReminderMode = 'gentle_optional',
  existingByDate = {},
  appOrigin = 'https://tusharraut.web.app'
}) {
  const routineByDay = Object.fromEntries((routine || WORKOUT_ROUTINE_SEED).map((r) => [r.dayKey, r]));
  const ops = [];

  for (let offset = 0; offset < 7; offset++) {
    const dateKey = shiftDateKey(todayKey, offset);
    const dayKey = getDayKeyForDateKey(dateKey);
    const dayPlan = routineByDay[dayKey];
    if (!dayPlan) continue;
    const existing = existingByDate[dateKey];

    if (dayPlan.isRestDay && sundayReminderMode === 'silent') {
      if (existing?.id) {
        ops.push({ action: 'delete', dateKey, eventId: existing.id });
      }
      continue;
    }

    const payload = buildCalendarWorkoutEventPayload({
      dateKey,
      dayPlan,
      adaptiveTargetTime,
      appOrigin
    });

    if (existing?.id) {
      ops.push({ action: 'patch', dateKey, eventId: existing.id, payload });
    } else {
      ops.push({ action: 'create', dateKey, payload });
    }
  }

  return ops;
}

export function evaluateCloudPushDispatch({
  cfg = {},
  todayLog = null,
  dateKey,
  dayKey,
  minuteOfDay,
  nowMs = Date.now()
}) {
  const settings = cfg.reminderSettings || {};
  if (!settings.enabled || !settings.fcmToken) return { send: false, reason: 'disabled_or_no_token' };
  if (settings.snoozedUntil && new Date(settings.snoozedUntil).getTime() > nowMs) {
    return { send: false, reason: 'snoozed' };
  }
  if (todayLog && ['in_progress', 'spark_5min', 'completed', 'rest_day', 'skipped_recovered'].includes(todayLog.status)) {
    return { send: false, reason: 'already_active_today' };
  }

  const startMin = parseMinutesFromHHMM(settings.windowStart, 480);
  const endMin = Math.max(startMin, parseMinutesFromHHMM(settings.windowEnd, 540));
  const targetMin = Math.max(startMin, Math.min(endMin, parseMinutesFromHHMM(settings.adaptiveTargetTime || settings.windowStart, startMin)));

  if (minuteOfDay < targetMin || minuteOfDay > endMin) {
    return { send: false, reason: 'outside_window' };
  }

  const dayPlan = (cfg.routine || WORKOUT_ROUTINE_SEED).find((r) => r.dayKey === dayKey);
  if (!dayPlan) return { send: false, reason: 'missing_day_plan' };
  if (dayPlan.isRestDay && settings.sundayReminderMode === 'silent') {
    return { send: false, reason: 'sunday_silent' };
  }

  const maxNudges = Math.max(1, Math.min(3, Number(settings.maxNudgesPerMorning || 3)));
  const sentToday = settings.lastNudgeDate === dateKey ? Number(settings.nudgeCountToday || 0) : 0;
  if (sentToday >= (dayPlan.isRestDay ? 1 : maxNudges)) {
    return { send: false, reason: 'max_nudges_reached' };
  }

  const lastSentAt = settings.lastNudgeSentAt ? new Date(settings.lastNudgeSentAt).getTime() : 0;
  if (sentToday > 0 && nowMs - lastSentAt < 18 * 60 * 1000) {
    return { send: false, reason: 'cooldown' };
  }

  return { send: true, dayPlan, sentToday };
}
