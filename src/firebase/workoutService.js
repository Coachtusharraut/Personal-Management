import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc
} from 'firebase/firestore';
import { db } from './config';
import { addItem, updateItem } from './firestoreService';
import { saveMissionState } from './missionService';
import {
  DEFAULT_GAMIFICATION,
  DEFAULT_REMINDER_SETTINGS,
  WORKOUT_ROUTINE_SEED,
  computeWorkoutStats,
  evaluatePlaybackMilestone,
  getIstDateKey
} from '../utils/workoutSchedule';
import {
  appendMorningOpenHistory,
  buildSyncedWorkoutHabitState,
  computeMissionXpUpdate
} from '../utils/workoutStateHelpers';

export {
  appendMorningOpenHistory,
  buildSyncedWorkoutHabitState,
  computeMissionXpUpdate
};

const getConfigCacheKey = (userId) => `tushar_lifeos_${userId || 'guest'}_workout_config`;
const getLogsCacheKey = (userId) => `tushar_lifeos_${userId || 'guest'}_workout_logs`;

function buildDefaultConfig() {
  return {
    routine: WORKOUT_ROUTINE_SEED.map((d) => ({ ...d })),
    reminderSettings: { ...DEFAULT_REMINDER_SETTINGS },
    gamification: { ...DEFAULT_GAMIFICATION },
    updatedAt: new Date().toISOString()
  };
}

function readJsonCache(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonCache(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('Could not persist workout local cache:', err);
  }
}

function mergeWithSeedConfig(raw = {}) {
  const defaults = buildDefaultConfig();
  const existingRoutineByKey = Object.fromEntries(
    (Array.isArray(raw.routine) ? raw.routine : []).map((r) => [r.dayKey, r])
  );
  const routine = defaults.routine.map((seedDay) => ({
    ...seedDay,
    ...(existingRoutineByKey[seedDay.dayKey] || {})
  }));
  return {
    routine,
    reminderSettings: {
      ...defaults.reminderSettings,
      ...(raw.reminderSettings || {})
    },
    gamification: {
      ...defaults.gamification,
      ...(raw.gamification || {})
    },
    updatedAt: raw.updatedAt || defaults.updatedAt
  };
}

export function subscribeWorkoutConfig(userId, callback) {
  if (!userId) {
    callback(buildDefaultConfig());
    return () => {};
  }
  const cacheKey = getConfigCacheKey(userId);
  const cached = readJsonCache(cacheKey, null);
  if (cached) callback(mergeWithSeedConfig(cached));

  const docRef = doc(db, 'users', userId, 'workout_meta', 'config');
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        const merged = mergeWithSeedConfig(snap.data());
        writeJsonCache(cacheKey, merged);
        callback(merged);
      } else {
        const seed = buildDefaultConfig();
        writeJsonCache(cacheKey, seed);
        setDoc(docRef, seed).catch(() => {});
        callback(seed);
      }
    },
    (err) => {
      console.warn('Workout config snapshot error, using cached:', err);
      callback(mergeWithSeedConfig(readJsonCache(cacheKey, buildDefaultConfig())));
    }
  );
}

export function subscribeWorkoutLogs(userId, callback) {
  if (!userId) {
    callback({});
    return () => {};
  }
  const cacheKey = getLogsCacheKey(userId);
  const cached = readJsonCache(cacheKey, {});
  if (cached && Object.keys(cached).length > 0) callback(cached);

  const colRef = collection(db, 'users', userId, 'workout_logs');
  return onSnapshot(
    colRef,
    (snapshot) => {
      const byDate = {};
      snapshot.docs.forEach((item) => {
        const data = item.data();
        const key = data?.date || item.id;
        byDate[key] = { id: item.id, ...data };
      });
      writeJsonCache(cacheKey, byDate);
      callback(byDate);
    },
    (err) => {
      console.warn('Workout logs snapshot error, using cached:', err);
      callback(readJsonCache(cacheKey, {}));
    }
  );
}

export async function saveWorkoutConfig(userId, updates) {
  if (!userId) return null;
  const cacheKey = getConfigCacheKey(userId);
  const current = mergeWithSeedConfig(readJsonCache(cacheKey, buildDefaultConfig()));
  const next = mergeWithSeedConfig({
    ...current,
    ...updates,
    reminderSettings: {
      ...current.reminderSettings,
      ...(updates.reminderSettings || {})
    },
    gamification: {
      ...current.gamification,
      ...(updates.gamification || {})
    },
    updatedAt: new Date().toISOString()
  });

  writeJsonCache(cacheKey, next);
  try {
    await setDoc(doc(db, 'users', userId, 'workout_meta', 'config'), next, { merge: true });
  } catch (err) {
    console.warn('Could not save workout config to Firestore:', err);
  }
  return next;
}

export async function recordMorningOpen(userId, config, source = 'manual') {
  if (!userId) return null;
  const currentSettings = config?.reminderSettings || DEFAULT_REMINDER_SETTINGS;
  const result = appendMorningOpenHistory(
    currentSettings.openHistory || [],
    new Date(),
    source,
    currentSettings
  );
  if (!result.recorded) return config;

  return saveWorkoutConfig(userId, {
    reminderSettings: {
      openHistory: result.openHistory,
      adaptiveTargetTime: result.adaptiveTargetTime
    }
  });
}

export async function snoozeWorkoutReminders(userId, minutes = 15) {
  const until = new Date(Date.now() + Math.max(5, Number(minutes) || 15) * 60 * 1000).toISOString();
  await saveWorkoutConfig(userId, {
    reminderSettings: {
      snoozedUntil: until
    }
  });
  return until;
}

export async function saveWorkoutProgress({
  userId,
  dateKey,
  dayPlan,
  activeSeconds,
  lastPositionSec,
  videoDurationSec = 0,
  isEnded = false,
  forceComplete = false,
  openedFromNotification = false,
  notes,
  backfilled = false,
  missionState = null,
  habits = [],
  workoutConfig = null,
  allLogs = {}
}) {
  if (!userId || !dateKey || !dayPlan) return null;

  const existingLog = allLogs?.[dateKey] || {};
  const milestone = evaluatePlaybackMilestone({
    activeSeconds,
    targetMinutes: dayPlan.durationMinutes,
    videoDurationSec,
    isEnded,
    forceComplete,
    isRestDay: Boolean(dayPlan.isRestDay),
    currentStatus: existingLog.status || 'not_started',
    currentXpAwarded: existingLog.xpAwarded || 0
  });

  const nextLog = {
    date: dateKey,
    dayKey: dayPlan.dayKey,
    focus: dayPlan.focus,
    instructor: dayPlan.instructor,
    videoId: dayPlan.youtubeId,
    targetMinutes: dayPlan.durationMinutes || dayPlan.optionalDurationMinutes || 20,
    activeSeconds: Math.max(Number(existingLog.activeSeconds) || 0, Math.floor(Number(activeSeconds) || 0)),
    lastPositionSec: Math.max(0, Math.floor(Number(lastPositionSec) || 0)),
    videoDurationSec: Math.max(Number(existingLog.videoDurationSec) || 0, Math.floor(Number(videoDurationSec) || 0)),
    completionPct: Math.max(Number(existingLog.completionPct) || 0, milestone.completionPct),
    status: milestone.status,
    startedAt: existingLog.startedAt || new Date().toISOString(),
    completedAt:
      milestone.status === 'completed'
        ? existingLog.completedAt || new Date().toISOString()
        : existingLog.completedAt || null,
    openedFromNotification: Boolean(existingLog.openedFromNotification || openedFromNotification),
    notes: notes !== undefined ? notes : existingLog.notes || '',
    xpAwarded: Math.max(Number(existingLog.xpAwarded) || 0, milestone.targetXp),
    backfilled: Boolean(existingLog.backfilled || backfilled),
    updatedAt: new Date().toISOString()
  };

  const logsCacheKey = getLogsCacheKey(userId);
  const nextLogsMap = { ...(allLogs || {}), [dateKey]: nextLog };
  writeJsonCache(logsCacheKey, nextLogsMap);

  try {
    await setDoc(doc(db, 'users', userId, 'workout_logs', dateKey), nextLog, { merge: true });
  } catch (err) {
    console.warn('Could not persist workout log to Firestore:', err);
  }

  // Silence remaining nudges for today once workout is active
  const todayKey = getIstDateKey();
  const nextStats = computeWorkoutStats(
    nextLogsMap,
    workoutConfig?.routine || WORKOUT_ROUTINE_SEED,
    todayKey,
    workoutConfig?.gamification
  );

  const configPatch = {
    gamification: {
      currentStreak: nextStats.currentStreak,
      longestStreak: nextStats.longestStreak,
      streakShields: nextStats.streakShields,
      fullCompletionsTowardShield: nextStats.fullCompletionsTowardShield,
      totalWorkoutsCompleted: nextStats.totalWorkoutsCompleted,
      totalActiveMinutes: nextStats.totalActiveMinutes,
      unlockedBadges: nextStats.unlockedBadges
    }
  };
  if (dateKey === todayKey && milestone.status !== 'not_started') {
    configPatch.reminderSettings = {
      snoozedUntil: null
    };
  }
  await saveWorkoutConfig(userId, configPatch);

  // Sync XP & Boss completions into LifeOS mission state
  if (missionState && (milestone.xpDelta > 0 || milestone.completedNow)) {
    const missionUpdates = {};
    if (milestone.xpDelta > 0) {
      missionUpdates.userLevel = computeMissionXpUpdate(missionState.userLevel, milestone.xpDelta);
    }
    if (milestone.completedNow) {
      missionUpdates.workoutCompletions = Number(missionState.workoutCompletions || 0) + 1;
    }
    await saveMissionState(userId, missionUpdates);
  }

  // Auto-check off "Daily Morning Workout" habit when >= 5 mins achieved
  if (milestone.status === 'spark_5min' || milestone.status === 'completed') {
    const habitAction = buildSyncedWorkoutHabitState(habits, dateKey, nextStats.currentStreak);
    try {
      if (habitAction.action === 'create') {
        await addItem(userId, 'habits', habitAction.payload);
      } else if (habitAction.action === 'update') {
        await updateItem(userId, 'habits', habitAction.habitId, habitAction.payload);
      }
    } catch (err) {
      console.warn('Could not sync workout habit state:', err);
    }
  }

  return {
    log: nextLog,
    stats: nextStats,
    xpDelta: milestone.xpDelta,
    unlockedSpark: milestone.unlockedSpark,
    completedNow: milestone.completedNow
  };
}

export async function applyStreakShieldOrRest({
  userId,
  dateKey,
  dayPlan,
  mode = 'shield',
  workoutConfig,
  allLogs = {}
}) {
  if (!userId || !dateKey) return null;
  const existing = allLogs?.[dateKey] || {};
  const nextLog = {
    date: dateKey,
    dayKey: dayPlan?.dayKey || 'mon',
    focus: dayPlan?.focus || 'Recovery',
    instructor: dayPlan?.instructor || 'LifeOS',
    videoId: dayPlan?.youtubeId || '',
    targetMinutes: dayPlan?.durationMinutes || 0,
    activeSeconds: existing.activeSeconds || 0,
    lastPositionSec: existing.lastPositionSec || 0,
    completionPct: existing.completionPct || 0,
    status: mode === 'rest' ? 'rest_day' : 'skipped_recovered',
    usedShield: mode === 'shield',
    notes: mode === 'shield' ? 'Protected with earned Streak Shield' : 'Intentional Rest & Recovery Day',
    updatedAt: new Date().toISOString()
  };

  const nextLogsMap = { ...(allLogs || {}), [dateKey]: nextLog };
  writeJsonCache(getLogsCacheKey(userId), nextLogsMap);
  await setDoc(doc(db, 'users', userId, 'workout_logs', dateKey), nextLog, { merge: true });

  const stats = computeWorkoutStats(
    nextLogsMap,
    workoutConfig?.routine || WORKOUT_ROUTINE_SEED,
    getIstDateKey(),
    workoutConfig?.gamification
  );

  await saveWorkoutConfig(userId, {
    gamification: {
      currentStreak: stats.currentStreak,
      longestStreak: stats.longestStreak,
      streakShields: stats.streakShields,
      fullCompletionsTowardShield: stats.fullCompletionsTowardShield,
      totalWorkoutsCompleted: stats.totalWorkoutsCompleted,
      totalActiveMinutes: stats.totalActiveMinutes,
      unlockedBadges: stats.unlockedBadges
    }
  });
  return { log: nextLog, stats };
}

export async function updateRoutineDay(userId, config, dayKey, patch) {
  const currentRoutine = config?.routine || WORKOUT_ROUTINE_SEED;
  const nextRoutine = currentRoutine.map((item) =>
    item.dayKey === dayKey ? { ...item, ...patch } : item
  );
  return saveWorkoutConfig(userId, { routine: nextRoutine });
}

export async function fetchWorkoutConfigOnce(userId) {
  if (!userId) return buildDefaultConfig();
  const snap = await getDoc(doc(db, 'users', userId, 'workout_meta', 'config'));
  return snap.exists() ? mergeWithSeedConfig(snap.data()) : buildDefaultConfig();
}
