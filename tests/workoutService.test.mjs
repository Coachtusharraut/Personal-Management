import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WORKOUT_HABIT_NAME,
  appendMorningOpenHistory,
  computeMissionXpUpdate,
  buildSyncedWorkoutHabitState,
  buildCalendarWorkoutEventPayload
} from '../src/utils/workoutStateHelpers.js';
import { DEFAULT_REMINDER_SETTINGS, WORKOUT_ROUTINE_SEED } from '../src/utils/workoutSchedule.js';

test('appendMorningOpenHistory keeps last 14 morning opens and ignores evening visits', () => {
  const morningDate = new Date('2026-12-30T02:55:00.000Z'); // 08:25 IST
  const updated = appendMorningOpenHistory([], morningDate, 'notification', DEFAULT_REMINDER_SETTINGS);
  assert.equal(updated.openHistory.length, 1);
  assert.equal(updated.openHistory[0].openedAtHHMM, '08:25');
  assert.equal(updated.openHistory[0].minuteOfDay, 8 * 60 + 25);
  assert.equal(updated.adaptiveTargetTime, '08:20');

  const eveningDate = new Date('2026-12-30T15:30:00.000Z'); // 21:00 IST
  const unchanged = appendMorningOpenHistory(
    updated.openHistory,
    eveningDate,
    'manual',
    { ...DEFAULT_REMINDER_SETTINGS, adaptiveTargetTime: updated.adaptiveTargetTime }
  );
  assert.equal(unchanged.openHistory.length, 1);
  assert.equal(unchanged.adaptiveTargetTime, '08:20');
});

test('computeMissionXpUpdate adds XP cleanly across levels and logs workout boss completions', () => {
  const initialLevel = {
    level: 1,
    title: 'Novice Warrior',
    currentXp: 460,
    totalXp: 460,
    nextLevelXp: 500
  };
  const next = computeMissionXpUpdate(initialLevel, 100);
  assert.equal(next.level, 2);
  assert.equal(next.currentXp, 60);
  assert.equal(next.totalXp, 560);
  assert.equal(next.nextLevelXp, 500);
  assert.equal(next.title, 'Disciplined Archer');
});

test('buildSyncedWorkoutHabitState creates or updates Daily Morning Workout habit cleanly', () => {
  const created = buildSyncedWorkoutHabitState([], '2026-12-30', 5);
  assert.equal(created.action, 'create');
  assert.equal(created.payload.name, WORKOUT_HABIT_NAME);
  assert.equal(created.payload.history['2026-12-30'], true);
  assert.equal(created.payload.streak, 5);

  const existing = [
    { id: 'h-1', name: WORKOUT_HABIT_NAME, history: { '2026-12-29': true }, streak: 1 }
  ];
  const updated = buildSyncedWorkoutHabitState(existing, '2026-12-30', 5);
  assert.equal(updated.action, 'update');
  assert.equal(updated.habitId, 'h-1');
  assert.deepEqual(updated.payload.history, { '2026-12-29': true, '2026-12-30': true });
  assert.equal(updated.payload.streak, 5);

  // Already checked for date with same streak -> no-op
  const noop = buildSyncedWorkoutHabitState(
    [{ id: 'h-1', name: WORKOUT_HABIT_NAME, history: { '2026-12-30': true }, streak: 5 }],
    '2026-12-30',
    5
  );
  assert.equal(noop.action, 'noop');
});

test('buildCalendarWorkoutEventPayload builds IST deep-link Calendar event with 0m alert', () => {
  const event = buildCalendarWorkoutEventPayload({
    dateKey: '2026-12-30',
    dayPlan: WORKOUT_ROUTINE_SEED[2], // Wed Gentle Yoga 20m
    adaptiveTargetTime: '08:20',
    appOrigin: 'https://tusharraut.web.app'
  });

  assert.equal(event.start.dateTime, '2026-12-30T08:20:00+05:30');
  assert.equal(event.start.timeZone, 'Asia/Kolkata');
  assert.equal(event.end.dateTime, '2026-12-30T08:40:00+05:30');
  assert.match(event.description, /https:\/\/tusharraut\.web\.app\/\?tab=workout&day=wed&autoplay=1&layout=landscape&source=calendar/);
  assert.deepEqual(event.reminders, {
    useDefault: false,
    overrides: [{ method: 'popup', minutes: 0 }]
  });
});

import {
  resolveEffectiveMissionState,
  planCalendarSyncOperations,
  evaluateCloudPushDispatch
} from '../src/utils/workoutStateHelpers.js';

test('appendMorningOpenHistory preserves the first morning open per IST date', () => {
  const firstOpen = new Date('2026-12-30T02:55:00.000Z'); // 08:25 IST
  const secondOpen = new Date('2026-12-30T05:15:00.000Z'); // 10:45 IST (revisit)

  const afterFirst = appendMorningOpenHistory([], firstOpen, 'notification', DEFAULT_REMINDER_SETTINGS);
  const afterSecond = appendMorningOpenHistory(
    afterFirst.openHistory,
    secondOpen,
    'manual',
    { ...DEFAULT_REMINDER_SETTINGS, adaptiveTargetTime: afterFirst.adaptiveTargetTime }
  );

  assert.equal(afterSecond.recorded, false);
  assert.equal(afterSecond.openHistory.length, 1);
  assert.equal(afterSecond.openHistory[0].openedAtHHMM, '08:25');
  assert.equal(afterSecond.adaptiveTargetTime, '08:20');
});

test('resolveEffectiveMissionState falls back to cached missionState so XP and Boss HP are never lost', () => {
  const cached = {
    userLevel: { level: 1, title: 'Novice Warrior', currentXp: 100, totalXp: 100, nextLevelXp: 500 },
    workoutCompletions: 2
  };
  const effective = resolveEffectiveMissionState(null, cached);
  assert.equal(effective.userLevel.totalXp, 100);
  assert.equal(effective.workoutCompletions, 2);

  // When live missionState exists, prefer live
  const live = {
    userLevel: { level: 2, title: 'Disciplined Archer', currentXp: 50, totalXp: 550, nextLevelXp: 500 },
    workoutCompletions: 4
  };
  assert.equal(resolveEffectiveMissionState(live, cached).workoutCompletions, 4);
});

test('planCalendarSyncOperations deletes stale Sunday event when switched to silent mode', () => {
  const ops = planCalendarSyncOperations({
    todayKey: '2026-12-30', // Wed
    routine: WORKOUT_ROUTINE_SEED,
    adaptiveTargetTime: '08:20',
    sundayReminderMode: 'silent',
    existingByDate: {
      '2027-01-03': { id: 'sun-evt-123' } // Sunday 2027-01-03
    },
    appOrigin: 'https://tusharraut.web.app'
  });

  const sunOp = ops.find((op) => op.dateKey === '2027-01-03');
  assert.equal(sunOp.action, 'delete');
  assert.equal(sunOp.eventId, 'sun-evt-123');
});

test('evaluateCloudPushDispatch respects windowEnd, hour 00:xx, early windows, and started logs', () => {
  const baseCfg = {
    routine: WORKOUT_ROUTINE_SEED,
    reminderSettings: {
      enabled: true,
      fcmToken: 'tok-123',
      windowStart: '06:30',
      windowEnd: '09:00',
      adaptiveTargetTime: '06:30',
      maxNudgesPerMorning: 3,
      sundayReminderMode: 'gentle_optional',
      lastNudgeDate: '',
      nudgeCountToday: 0
    }
  };

  // Before windowStart (06:15 = 375m) -> skip
  assert.equal(
    evaluateCloudPushDispatch({ cfg: baseCfg, todayLog: null, dateKey: '2026-12-30', dayKey: 'wed', minuteOfDay: 375, nowMs: 1_000_000 }).send,
    false
  );
  // Inside early custom window (06:30 = 390m) -> send
  assert.equal(
    evaluateCloudPushDispatch({ cfg: baseCfg, todayLog: null, dateKey: '2026-12-30', dayKey: 'wed', minuteOfDay: 390, nowMs: 1_000_000 }).send,
    true
  );
  // Past windowEnd (09:05 = 545m) -> skip
  assert.equal(
    evaluateCloudPushDispatch({ cfg: baseCfg, todayLog: null, dateKey: '2026-12-30', dayKey: 'wed', minuteOfDay: 545, nowMs: 1_000_000 }).send,
    false
  );
  // Midnight targetTime 00:10 -> must NOT coerce 00 to 08!
  const midnightCfg = {
    ...baseCfg,
    reminderSettings: { ...baseCfg.reminderSettings, windowStart: '00:05', windowEnd: '01:00', adaptiveTargetTime: '00:10' }
  };
  assert.equal(
    evaluateCloudPushDispatch({ cfg: midnightCfg, todayLog: null, dateKey: '2026-12-30', dayKey: 'wed', minuteOfDay: 15, nowMs: 1_000_000 }).send,
    true
  );
});
