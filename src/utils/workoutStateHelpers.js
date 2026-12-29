import {
  DEFAULT_REMINDER_SETTINGS,
  computeAdaptiveReminderTime,
  formatHHMMFromMinutes,
  getIstDateKey,
  getIstMinuteOfDay,
  parseMinutesFromHHMM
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

  const withoutTodaySame = (existingHistory || []).filter((item) => item?.date !== date);
  const nextHistory = [
    ...withoutTodaySame,
    { date, openedAtHHMM, minuteOfDay, source }
  ].slice(-14);

  const adaptiveTargetTime = computeAdaptiveReminderTime(nextHistory, settings);
  return {
    openHistory: nextHistory,
    adaptiveTargetTime,
    recorded: true
  };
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
