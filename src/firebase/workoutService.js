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
  computeMissionXpUpdate,
  resolveEffectiveMissionState
} from '../utils/workoutStateHelpers';

export {
  appendMorningOpenHistory,
  buildSyncedWorkoutHabitState,
  computeMissionXpUpdate,
  resolveEffectiveMissionState
};

const getConfigCacheKey = (userId) => `tushar_lifeos_${userId || 'guest'}_workout_config`;
const getLogsCacheKey = (userId) => `tushar_lifeos_${userId || 'guest'}_workout_logs`;
const getHabitDatesCacheKey = (userId) => `tushar_lifeos_${userId || 'guest'}_workout_habit_dates`;
const getMissionCacheKey = (userId) => `tushar_lifeos_${userId || 'guest'}_state`;

const STATUS_RANK = {
  not_started: 0,
  in_progress: 1,
  rest_day: 2,
  skipped_recovered: 2,
  spark_5min: 3,
  completed: 4
};

const saveQueues = new Map();
function enqueueUserWrite(userId, task) {
  const key = userId || 'guest';
  const prev = saveQueues.get(key) || Promise.resolve();
  const next = prev.catch(() => {}).then(task);
  saveQueues.set(key, next);
  return next;
}

function mergeExistingLog(a = {}, b = {}) {
  const statusA = a?.status || 'not_started';
  const statusB = b?.status || 'not_started';
  const status = (STATUS_RANK[statusB] || 0) >= (STATUS_RANK[statusA] || 0) ? statusB : statusA;
  return {
    ...a,
    ...b,
    status,
    activeSeconds: Math.max(Number(a?.activeSeconds) || 0, Number(b?.activeSeconds) || 0),
    videoDurationSec: Math.max(Number(a?.videoDurationSec) || 0, Number(b?.videoDurationSec) || 0),
    completionPct: Math.max(Number(a?.completionPct) || 0, Number(b?.completionPct) || 0),
    xpAwarded: Math.max(Number(a?.xpAwarded) || 0, Number(b?.xpAwarded) || 0),
    habitSynced: Boolean(a?.habitSynced || b?.habitSynced),
    openedFromNotification: Boolean(a?.openedFromNotification || b?.openedFromNotification),
    backfilled: Boolean(a?.backfilled || b?.backfilled),
    startedAt: a?.startedAt || b?.startedAt,
    completedAt: a?.completedAt || b?.completedAt || null
  };
}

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

async function writeWorkoutConfigDirect(userId, updates) {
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

export function saveWorkoutConfig(userId, updates) {
  if (!userId) return Promise.resolve(null);
  return enqueueUserWrite(userId, () => writeWorkoutConfigDirect(userId, updates));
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

export function saveWorkoutProgress({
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
  if (!userId || !dateKey || !dayPlan) return Promise.resolve(null);

  return enqueueUserWrite(userId, async () => {
    const logsCacheKey = getLogsCacheKey(userId);
    const cachedLogs = readJsonCache(logsCacheKey, {});
    const mergedAllLogs = { ...cachedLogs, ...(allLogs || {}) };
    const existingLog = mergeExistingLog(allLogs?.[dateKey] || {}, cachedLogs?.[dateKey] || {});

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

    const nextStatus =
      (STATUS_RANK[milestone.status] || 0) >= (STATUS_RANK[existingLog.status] || 0)
        ? milestone.status
        : existingLog.status;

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
      status: nextStatus,
      startedAt: existingLog.startedAt || new Date().toISOString(),
      completedAt:
        nextStatus === 'completed'
          ? existingLog.completedAt || new Date().toISOString()
          : existingLog.completedAt || null,
      openedFromNotification: Boolean(existingLog.openedFromNotification || openedFromNotification),
      notes: notes !== undefined ? notes : existingLog.notes || '',
      xpAwarded: Math.max(Number(existingLog.xpAwarded) || 0, milestone.targetXp),
      backfilled: Boolean(existingLog.backfilled || backfilled),
      habitSynced: Boolean(existingLog.habitSynced),
      updatedAt: new Date().toISOString()
    };

    const nextLogsMap = { ...mergedAllLogs, [dateKey]: nextLog };
    writeJsonCache(logsCacheKey, nextLogsMap);

    try {
      await setDoc(doc(db, 'users', userId, 'workout_logs', dateKey), nextLog, { merge: true });
    } catch (err) {
      console.warn('Could not persist workout log to Firestore:', err);
    }

    const latestConfig = mergeWithSeedConfig(
      readJsonCache(getConfigCacheKey(userId), workoutConfig || buildDefaultConfig())
    );
    const todayKey = getIstDateKey();
    const nextStats = computeWorkoutStats(
      nextLogsMap,
      latestConfig?.routine || WORKOUT_ROUTINE_SEED,
      todayKey,
      latestConfig?.gamification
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
    if (dateKey === todayKey && nextStatus !== 'not_started') {
      configPatch.reminderSettings = {
        snoozedUntil: null
      };
    }
    await writeWorkoutConfigDirect(userId, configPatch);

    // Sync XP & Boss completions into LifeOS mission state using latest cached or Firestore state
    if (milestone.xpDelta > 0 || milestone.completedNow) {
      const missionCacheKey = getMissionCacheKey(userId);
      const cachedMission = readJsonCache(missionCacheKey, null);
      let effectiveMission = resolveEffectiveMissionState(missionState, cachedMission);
      if (missionState && cachedMission) {
        const liveXp = Number(missionState?.userLevel?.totalXp ?? missionState?.userLevel?.currentXp ?? 0);
        const cachedXp = Number(cachedMission?.userLevel?.totalXp ?? cachedMission?.userLevel?.currentXp ?? 0);
        effectiveMission = {
          ...(cachedXp > liveXp ? cachedMission : missionState),
          userLevel: cachedXp > liveXp ? cachedMission.userLevel : missionState.userLevel,
          workoutCompletions: Math.max(
            Number(missionState?.workoutCompletions || 0),
            Number(cachedMission?.workoutCompletions || 0)
          )
        };
      }
      if (!effectiveMission) {
        try {
          const snap = await getDoc(doc(db, 'users', userId, 'lifeos_mission', 'primary'));
          if (snap.exists()) effectiveMission = snap.data();
        } catch {}
      }
      if (!effectiveMission) {
        effectiveMission = {
          userLevel: {
            level: 1,
            title: 'Novice Warrior',
            currentXp: 0,
            totalXp: 0,
            nextLevelXp: 500
          },
          workoutCompletions: 0
        };
      }

      const missionUpdates = {};
      if (milestone.xpDelta > 0) {
        missionUpdates.userLevel = computeMissionXpUpdate(effectiveMission.userLevel, milestone.xpDelta);
      }
      if (milestone.completedNow) {
        missionUpdates.workoutCompletions = Number(effectiveMission.workoutCompletions || 0) + 1;
      }
      await saveMissionState(userId, missionUpdates);
    }

    // Auto-check off "Daily Morning Workout" habit once per date when >= 5 mins achieved
    const habitDatesKey = getHabitDatesCacheKey(userId);
    const syncedHabitDates = readJsonCache(habitDatesKey, []);
    const alreadySyncedHabit =
      Boolean(nextLog.habitSynced) ||
      (Array.isArray(syncedHabitDates) && syncedHabitDates.includes(dateKey));

    if ((nextStatus === 'spark_5min' || nextStatus === 'completed') && !alreadySyncedHabit) {
      const habitAction = buildSyncedWorkoutHabitState(habits, dateKey, nextStats.currentStreak);
      try {
        if (habitAction.action === 'create') {
          await addItem(userId, 'habits', habitAction.payload);
        } else if (habitAction.action === 'update') {
          await updateItem(userId, 'habits', habitAction.habitId, habitAction.payload);
        }
        nextLog.habitSynced = true;
        nextLogsMap[dateKey] = nextLog;
        writeJsonCache(logsCacheKey, nextLogsMap);
        writeJsonCache(
          habitDatesKey,
          [...(Array.isArray(syncedHabitDates) ? syncedHabitDates : []), dateKey].slice(-60)
        );
        await setDoc(
          doc(db, 'users', userId, 'workout_logs', dateKey),
          { habitSynced: true },
          { merge: true }
        ).catch(() => {});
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
  });
}

export function applyStreakShieldOrRest({
  userId,
  dateKey,
  dayPlan,
  mode = 'shield',
  workoutConfig,
  allLogs = {}
}) {
  if (!userId || !dateKey) return Promise.resolve(null);

  return enqueueUserWrite(userId, async () => {
    const logsCacheKey = getLogsCacheKey(userId);
    const cachedLogs = readJsonCache(logsCacheKey, {});
    const mergedAllLogs = { ...cachedLogs, ...(allLogs || {}) };
    const existing = mergeExistingLog(allLogs?.[dateKey] || {}, cachedLogs?.[dateKey] || {});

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

    const nextLogsMap = { ...mergedAllLogs, [dateKey]: nextLog };
    writeJsonCache(logsCacheKey, nextLogsMap);
    await setDoc(doc(db, 'users', userId, 'workout_logs', dateKey), nextLog, { merge: true });

    const latestConfig = mergeWithSeedConfig(
      readJsonCache(getConfigCacheKey(userId), workoutConfig || buildDefaultConfig())
    );
    const stats = computeWorkoutStats(
      nextLogsMap,
      latestConfig?.routine || WORKOUT_ROUTINE_SEED,
      getIstDateKey(),
      latestConfig?.gamification
    );

    await writeWorkoutConfigDirect(userId, {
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
  });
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
