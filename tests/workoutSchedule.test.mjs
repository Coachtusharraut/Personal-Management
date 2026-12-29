import test from 'node:test';
import assert from 'node:assert/strict';

import {
  IST_TIMEZONE,
  WORKOUT_ROUTINE_META,
  WORKOUT_ROUTINE_SEED,
  DEFAULT_REMINDER_SETTINGS,
  getIstDateKey,
  getIstDayKey,
  getIstMinuteOfDay,
  shiftDateKey,
  getDayKeyForDateKey,
  computeAdaptiveReminderTime,
  buildMorningNudgeSlots,
  evaluatePlaybackMilestone,
  computeWorkoutStats,
  pickFriendlyReminderCopy,
  parseWorkoutDeepLink,
  extractYoutubeVideoId,
  resolveResumeStartSec
} from '../src/utils/workoutSchedule.js';

test('weekly routine seed contains all 7 user-specified videos and ethos metadata', () => {
  assert.equal(IST_TIMEZONE, 'Asia/Kolkata');
  assert.equal(WORKOUT_ROUTINE_SEED.length, 7);
  assert.deepEqual(
    WORKOUT_ROUTINE_SEED.map((d) => [d.dayKey, d.youtubeId, d.durationMinutes, d.isRestDay]),
    [
      ['mon', 'cO4nVRvQ5lI', 33, false],
      ['tue', 'qU30aFBByZo', 32, false],
      ['wed', 'iHrubSLWEjA', 20, false],
      ['thu', 'nzFe1zBtWQ4', 32, false],
      ['fri', 'McJJzDiS7N8', 32, false],
      ['sat', '3UTK7fEgNTg', 33, false],
      ['sun', 'iHrubSLWEjA', 0, true]
    ]
  );
  assert.equal(WORKOUT_ROUTINE_META.equipment, 'Dumbbells + Yoga Mat');
  assert.match(WORKOUT_ROUTINE_META.rule, /Don't chase exhaustion/);
});

test('IST date helpers handle post-midnight IST without drifting back to UTC day', () => {
  // 2026-12-29T20:00:00Z === 2026-12-30 01:30:00 IST (Wednesday)
  const utcLateNight = new Date('2026-12-29T20:00:00.000Z');
  assert.equal(getIstDateKey(utcLateNight), '2026-12-30');
  assert.equal(getIstDayKey(utcLateNight), 'wed');
  assert.equal(getIstMinuteOfDay(utcLateNight), 90);

  assert.equal(shiftDateKey('2026-12-30', -1), '2026-12-29');
  assert.equal(getDayKeyForDateKey('2026-12-29'), 'tue');
  assert.equal(getDayKeyForDateKey('2026-12-27'), 'sun');
});

test('computeAdaptiveReminderTime ignores evening opens and clamps inside morning window', () => {
  const history = [
    { minuteOfDay: 8 * 60 + 25 },
    { minuteOfDay: 8 * 60 + 30 },
    { minuteOfDay: 8 * 60 + 20 },
    { minuteOfDay: 21 * 60 + 15 }, // evening open must be ignored
    { minuteOfDay: 5 * 60 + 10 }   // pre-dawn open must be ignored
  ];
  // Median of [505, 510, 500] = 505 (08:25) - 5m lead = 08:20
  assert.equal(computeAdaptiveReminderTime(history, DEFAULT_REMINDER_SETTINGS), '08:20');

  // If user opens right at 08:02, subtracting 5m lead clamps cleanly to windowStart 08:00
  assert.equal(
    computeAdaptiveReminderTime([{ minuteOfDay: 8 * 60 + 2 }], DEFAULT_REMINDER_SETTINGS),
    '08:00'
  );

  // If user opens at 09:20 (inside 06:30..11:00 window), lead time still clamps inside windowEnd 09:00
  assert.equal(
    computeAdaptiveReminderTime([{ minuteOfDay: 9 * 60 + 20 }], DEFAULT_REMINDER_SETTINGS),
    '09:00'
  );
});

test('buildMorningNudgeSlots generates non-irritating weekday nudges and gentle Sunday option', () => {
  const weekdaySlots = buildMorningNudgeSlots(
    {
      ...DEFAULT_REMINDER_SETTINGS,
      adaptiveTargetTime: '08:20',
      maxNudgesPerMorning: 3
    },
    'mon'
  );
  assert.deepEqual(
    weekdaySlots.map((s) => s.time),
    ['08:20', '08:40', '08:55']
  );

  const twoSlots = buildMorningNudgeSlots(
    { ...DEFAULT_REMINDER_SETTINGS, adaptiveTargetTime: '08:00', maxNudgesPerMorning: 2 },
    'tue'
  );
  assert.deepEqual(
    twoSlots.map((s) => s.time),
    ['08:00', '08:30']
  );

  const sundayOptional = buildMorningNudgeSlots(
    { ...DEFAULT_REMINDER_SETTINGS, adaptiveTargetTime: '08:25', sundayReminderMode: 'gentle_optional' },
    'sun'
  );
  assert.equal(sundayOptional.length, 1);
  assert.equal(sundayOptional[0].kind, 'sunday_optional');

  const sundaySilent = buildMorningNudgeSlots(
    { ...DEFAULT_REMINDER_SETTINGS, sundayReminderMode: 'silent' },
    'sun'
  );
  assert.equal(sundaySilent.length, 0);
});

test('evaluatePlaybackMilestone transitions through spark_5min and completed with monotonic XP', () => {
  const beforeSpark = evaluatePlaybackMilestone({
    activeSeconds: 299,
    targetMinutes: 30,
    currentStatus: 'in_progress',
    currentXpAwarded: 0
  });
  assert.equal(beforeSpark.status, 'in_progress');
  assert.equal(beforeSpark.xpDelta, 0);
  assert.equal(beforeSpark.unlockedSpark, false);

  const atFiveMins = evaluatePlaybackMilestone({
    activeSeconds: 300,
    targetMinutes: 30,
    currentStatus: 'in_progress',
    currentXpAwarded: 0
  });
  assert.equal(atFiveMins.status, 'spark_5min');
  assert.equal(atFiveMins.targetXp, 50);
  assert.equal(atFiveMins.xpDelta, 50);
  assert.equal(atFiveMins.unlockedSpark, true);

  // Re-evaluating same state must never double-award XP
  const repeatTick = evaluatePlaybackMilestone({
    activeSeconds: 305,
    targetMinutes: 30,
    currentStatus: 'spark_5min',
    currentXpAwarded: 50
  });
  assert.equal(repeatTick.xpDelta, 0);
  assert.equal(repeatTick.unlockedSpark, false);

  // 80% of 20 min = 16 min = 960s -> completed (+100 more XP to reach 150 total)
  const completed = evaluatePlaybackMilestone({
    activeSeconds: 960,
    targetMinutes: 20,
    currentStatus: 'spark_5min',
    currentXpAwarded: 50
  });
  assert.equal(completed.status, 'completed');
  assert.equal(completed.targetXp, 150);
  assert.equal(completed.xpDelta, 100);
  assert.equal(completed.completedNow, true);

  // Sunday optional yoga awards 75 XP when watched >= 5 min
  const sundayYoga = evaluatePlaybackMilestone({
    activeSeconds: 300,
    targetMinutes: 20,
    isRestDay: true,
    currentStatus: 'not_started',
    currentXpAwarded: 0
  });
  assert.equal(sundayYoga.status, 'completed');
  assert.equal(sundayYoga.targetXp, 75);
  assert.equal(sundayYoga.xpDelta, 75);
});

test('computeWorkoutStats preserves streaks over Sunday, detects missed days, and heals on backfill', () => {
  // Reference today: Wed 2026-12-30; Sun 2026-12-27 was rest; Mon 28 completed; Tue 29 missed
  const logsWithMiss = {
    '2026-12-26': { date: '2026-12-26', dayKey: 'sat', status: 'completed', activeSeconds: 1800 },
    '2026-12-28': { date: '2026-12-28', dayKey: 'mon', status: 'spark_5min', activeSeconds: 360 }
  };
  const statsWithMiss = computeWorkoutStats(logsWithMiss, WORKOUT_ROUTINE_SEED, '2026-12-30');
  assert.equal(statsWithMiss.recentMissedDays.some((d) => d.date === '2026-12-29' && d.dayKey === 'tue'), true);
  assert.equal(statsWithMiss.currentStreak, 0);

  // Now backfill Tue 2026-12-29 as completed and complete Wed 2026-12-30 -> streak spans Sat + Sun(rest) + Mon + Tue + Wed = 5
  const healedLogs = {
    ...logsWithMiss,
    '2026-12-29': { date: '2026-12-29', dayKey: 'tue', status: 'completed', activeSeconds: 1700, backfilled: true },
    '2026-12-30': { date: '2026-12-30', dayKey: 'wed', status: 'completed', activeSeconds: 1100 }
  };
  const healedStats = computeWorkoutStats(healedLogs, WORKOUT_ROUTINE_SEED, '2026-12-30');
  assert.equal(healedStats.recentMissedDays.some((d) => d.date === '2026-12-29'), false);
  assert.equal(healedStats.currentStreak, 5);
  assert.equal(healedStats.streakShields, 0); // 3 full completions (Sat, Tue, Wed) -> 3/5 toward next shield
  assert.equal(healedStats.fullCompletionsTowardShield, 3);
});

test('parseWorkoutDeepLink and extractYoutubeVideoId parse notification URLs cleanly', () => {
  const parsed = parseWorkoutDeepLink('?tab=workout&day=wed&autoplay=1&layout=landscape&spark=1&source=notification');
  assert.deepEqual(parsed, {
    tab: 'workout',
    day: 'wed',
    autoplay: true,
    layout: 'landscape',
    spark: true,
    source: 'notification',
    action: null
  });

  assert.equal(extractYoutubeVideoId('https://www.youtube.com/watch?v=cO4nVRvQ5lI&t=10s'), 'cO4nVRvQ5lI');
  assert.equal(extractYoutubeVideoId('https://youtu.be/iHrubSLWEjA?si=abc'), 'iHrubSLWEjA');
  assert.equal(extractYoutubeVideoId('nzFe1zBtWQ4'), 'nzFe1zBtWQ4');

  const copy = pickFriendlyReminderCopy({
    dayPlan: WORKOUT_ROUTINE_SEED[2],
    streak: 4,
    missedYesterday: true,
    slotIndex: 1,
    isSunday: false
  });
  assert.match(copy.body, /5[\s-]minute/i);
});

test('computeWorkoutStats never invents phantom streaks on unlogged Sundays for empty or broken accounts', () => {
  // Brand-new Day 1 user on Monday 2026-12-28 (yesterday was Sunday)
  const emptyStats = computeWorkoutStats({}, WORKOUT_ROUTINE_SEED, '2026-12-28');
  assert.equal(emptyStats.currentStreak, 0);
  assert.equal(emptyStats.longestStreak, 0);
  assert.deepEqual(emptyStats.unlockedBadges, []);
  assert.deepEqual(emptyStats.recentMissedDays, []);

  // Completed Friday 25th, missed Saturday 26th, checked Monday 28th -> streak is broken (0)
  const brokenSat = {
    '2026-12-25': { date: '2026-12-25', dayKey: 'fri', status: 'completed', activeSeconds: 1800 }
  };
  const brokenStats = computeWorkoutStats(brokenSat, WORKOUT_ROUTINE_SEED, '2026-12-28');
  assert.equal(brokenStats.currentStreak, 0);
  assert.equal(brokenStats.longestStreak, 1);

  // 30s in_progress log on Saturday before Sunday must not unlock first_spark or streak 1
  const onlyInProgress = {
    '2026-12-26': { date: '2026-12-26', dayKey: 'sat', status: 'in_progress', activeSeconds: 30 }
  };
  const inProgStats = computeWorkoutStats(onlyInProgress, WORKOUT_ROUTINE_SEED, '2026-12-28');
  assert.equal(inProgStats.currentStreak, 0);
  assert.equal(inProgStats.longestStreak, 0);
  assert.deepEqual(inProgStats.unlockedBadges, []);
});

test('resolveResumeStartSec restarts near-finished videos from 0 and preserves mid-video resumes', () => {
  assert.equal(resolveResumeStartSec(0, 1800), 0);
  assert.equal(resolveResumeStartSec(4, 1800), 0);
  assert.equal(resolveResumeStartSec(420, 1800), 420);
  assert.equal(resolveResumeStartSec(1796, 1800), 0);
  assert.equal(resolveResumeStartSec(1800, 1800), 0);
});
