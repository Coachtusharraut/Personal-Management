import React, { useMemo, useState } from 'react';
import {
  Award,
  Bell,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  Dumbbell,
  Edit3,
  Flame,
  HeartHandshake,
  History,
  Maximize2,
  Monitor,
  Play,
  Shield,
  Smartphone,
  Sparkles,
  Sun,
  Trophy,
  Zap
} from 'lucide-react';
import {
  DEFAULT_REMINDER_SETTINGS,
  WORKOUT_BADGES,
  WORKOUT_ROUTINE_META,
  WORKOUT_ROUTINE_SEED,
  buildMorningNudgeSlots,
  computeWorkoutStats,
  extractYoutubeVideoId,
  formatDisplayTime12h,
  getDayKeyForDateKey,
  getIstDateKey,
  getIstDayKey,
  shiftDateKey
} from '../utils/workoutSchedule';
import {
  registerWorkoutPush,
  showLocalWorkoutNotification,
  syncWorkoutCalendarWeek
} from '../firebase/workoutPush';
import { useAuth } from '../firebase/auth';

function getStatusBadge(status, isRestDay) {
  if (status === 'completed') {
    return { label: 'Completed', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' };
  }
  if (status === 'spark_5min') {
    return { label: '5-Min Spark', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35' };
  }
  if (status === 'skipped_recovered') {
    return { label: 'Shield Saved', cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35' };
  }
  if (status === 'rest_day' || isRestDay) {
    return { label: 'Rest / Yoga', cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35' };
  }
  if (status === 'in_progress') {
    return { label: 'In Progress', cls: 'bg-orange-500/15 text-orange-300 border-orange-500/35' };
  }
  return { label: 'Ready', cls: 'bg-slate-800 text-slate-300 border-slate-700' };
}

export default function WorkoutView({
  workoutConfig,
  workoutLogs = {},
  onLaunchWorkout,
  onSaveConfig,
  onUpdateRoutineDay,
  onApplyRecovery,
  onSnooze15,
  installPromptEvent,
  onClearInstallPrompt
}) {
  const { user, calendarAccessToken, calendarTokenExpiresAt, requestCalendarAccess } = useAuth();
  const todayKey = getIstDateKey();
  const todayDayKey = getIstDayKey();

  const routine = workoutConfig?.routine || WORKOUT_ROUTINE_SEED;
  const settings = {
    ...DEFAULT_REMINDER_SETTINGS,
    ...(workoutConfig?.reminderSettings || {})
  };

  const stats = useMemo(
    () => computeWorkoutStats(workoutLogs, routine, todayKey, workoutConfig?.gamification),
    [workoutLogs, routine, todayKey, workoutConfig?.gamification]
  );

  const routineByDay = useMemo(
    () => Object.fromEntries(routine.map((item) => [item.dayKey, item])),
    [routine]
  );

  const todayPlan = routineByDay[todayDayKey] || routine[0];
  const todayLog = workoutLogs[todayKey] || null;
  const todayBadge = getStatusBadge(todayLog?.status, todayPlan?.isRestDay);
  const todayActiveMins = Math.floor((Number(todayLog?.activeSeconds) || 0) / 60);
  const todayTargetMins = todayPlan?.durationMinutes || todayPlan?.optionalDurationMinutes || 20;

  const nudgeSlots = useMemo(
    () => buildMorningNudgeSlots(settings, todayDayKey),
    [settings, todayDayKey]
  );

  const last30Days = useMemo(() => {
    return Array.from({ length: 30 }, (_, idx) => {
      const date = shiftDateKey(todayKey, -(29 - idx));
      const dayKey = getDayKeyForDateKey(date);
      const dayPlan = routineByDay[dayKey];
      const log = workoutLogs[date];
      return { date, dayKey, dayPlan, log };
    });
  }, [todayKey, routineByDay, workoutLogs]);

  const [editingDay, setEditingDay] = useState(null);
  const [editForm, setEditForm] = useState({
    focus: '',
    instructor: '',
    durationMinutes: 30,
    youtubeUrl: '',
    customVideoUrl: ''
  });

  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState('');
  const [showAdvancedVapid, setShowAdvancedVapid] = useState(false);
  const [vapidInput, setVapidInput] = useState(settings.vapidKey || '');
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarMsg, setCalendarMsg] = useState('');

  const isSnoozed = settings.snoozedUntil && new Date(settings.snoozedUntil).getTime() > Date.now();
  const snoozeClock = isSnoozed
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit'
      }).format(new Date(settings.snoozedUntil))
    : '';

  const openEditor = (day) => {
    setEditingDay(day.dayKey);
    setEditForm({
      focus: day.focus || '',
      instructor: day.instructor || '',
      durationMinutes: Number(day.durationMinutes) || 0,
      youtubeUrl: day.youtubeUrl || `https://www.youtube.com/watch?v=${day.youtubeId}`,
      customVideoUrl: day.customVideoUrl || ''
    });
  };

  const handleSaveDayEdit = async (e) => {
    e.preventDefault();
    if (!editingDay || !onUpdateRoutineDay) return;
    const ytId = extractYoutubeVideoId(editForm.youtubeUrl);
    await onUpdateRoutineDay(editingDay, {
      focus: editForm.focus.trim(),
      instructor: editForm.instructor.trim(),
      durationMinutes: Math.max(0, Number(editForm.durationMinutes) || 0),
      youtubeId: ytId,
      youtubeUrl: editForm.youtubeUrl.trim(),
      customVideoUrl: editForm.customVideoUrl.trim()
    });
    setEditingDay(null);
  };

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushStatusMsg('');
    try {
      const { token } = await registerWorkoutPush(user?.uid, vapidInput);
      setPushStatusMsg(`Phone push connected (${token.slice(0, 12)}…). Ready for morning deep-link nudges!`);
    } catch (err) {
      setPushStatusMsg(err?.message || 'Could not enable Web Push in this browser.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestNotification = async () => {
    const ok = await showLocalWorkoutNotification(
      `${todayPlan.focus} (${todayTargetMins} min) 💪`,
      'Tap to launch directly inside LifeOS in horizontal landscape mode!',
      todayDayKey
    );
    setPushStatusMsg(
      ok
        ? 'Test notification sent! Tap it to test direct landscape launch.'
        : 'Enable notifications first so Chrome can display the alert.'
    );
  };

  const handleCalendarSync = async () => {
    setCalendarBusy(true);
    setCalendarMsg('');
    try {
      const tokenValid =
        Boolean(calendarAccessToken) &&
        Number(calendarTokenExpiresAt || 0) > Date.now() + 60_000;
      let token = tokenValid ? calendarAccessToken : null;
      if (!token) {
        const res = await requestCalendarAccess();
        token = res.accessToken;
      }
      const result = await syncWorkoutCalendarWeek({
        accessToken: token,
        routine,
        adaptiveTargetTime: settings.adaptiveTargetTime || '08:00',
        sundayReminderMode: settings.sundayReminderMode || 'gentle_optional'
      });
      await onSaveConfig?.({
        reminderSettings: { calendarSyncEnabled: true }
      });
      const parts = [`${result.createdCount} added`, `${result.updatedCount} updated`];
      if (result.deletedCount > 0) parts.push(`${result.deletedCount} removed`);
      setCalendarMsg(
        `Synced 7-day morning workout alerts (${parts.join(', ')}) at ${formatDisplayTime12h(settings.adaptiveTargetTime)} IST.`
      );
    } catch (err) {
      setCalendarMsg(err?.message || 'Could not sync Google Calendar events.');
    } finally {
      setCalendarBusy(false);
    }
  };

  const handleInstallPwa = async () => {
    if (!installPromptEvent) return;
    try {
      await installPromptEvent.prompt();
      await installPromptEvent.userChoice;
    } finally {
      onClearInstallPrompt?.();
    }
  };

  const updateReminderSetting = (patch) => {
    onSaveConfig?.({
      reminderSettings: patch
    });
  };

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* 1. Hero Today Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0e1b33] via-[#070b14] to-[#1a1324] border border-amber-500/35 p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                <Dumbbell className="w-3.5 h-3.5" />
                Today · {todayPlan.dayLabel}
              </span>
              <span className={`text-[11px] px-2.5 py-0.5 rounded-full border font-bold ${todayBadge.cls}`}>
                {todayBadge.label}
              </span>
              {isSnoozed && (
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 font-semibold">
                  Snoozed until {snoozeClock} IST
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
              {todayPlan.focus}
            </h1>

            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              Coach: <span className="text-amber-300 font-semibold">{todayPlan.instructor}</span> ·{' '}
              {todayPlan.isRestDay ? 'Complete Rest (Optional 20 min Gentle Yoga)' : `${todayTargetMins} min`} ·{' '}
              Equipment: <span className="text-slate-200 font-medium">{WORKOUT_ROUTINE_META.equipment}</span>
            </p>

            <p className="text-xs italic text-amber-200/90 bg-black/30 border border-amber-500/20 rounded-2xl px-3.5 py-2.5">
              “{WORKOUT_ROUTINE_META.rule}” — {WORKOUT_ROUTINE_META.motto}
            </p>

            {/* Primary Launch Controls */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() =>
                  onLaunchWorkout({
                    dayPlan: todayPlan,
                    dateKey: todayKey,
                    layout: 'landscape',
                    autoplay: true
                  })
                }
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-xl shadow-amber-500/25 flex items-center gap-2 transition active:scale-95"
              >
                <Monitor className="w-4 h-4 stroke-[2.5]" />
                <span>Start in Landscape</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onLaunchWorkout({
                    dayPlan: todayPlan,
                    dateKey: todayKey,
                    layout: 'landscape',
                    sparkGoalOnly: true,
                    autoplay: true
                  })
                }
                className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 font-bold text-xs flex items-center gap-2 transition"
              >
                <Zap className="w-4 h-4" />
                <span>Just 5-Min Spark</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onLaunchWorkout({
                    dayPlan: todayPlan,
                    dateKey: todayKey,
                    layout: 'vertical',
                    autoplay: true
                  })
                }
                className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-bold text-xs flex items-center gap-1.5 transition"
              >
                <Smartphone className="w-4 h-4 text-slate-400" />
                <span>Vertical</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onLaunchWorkout({
                    dayPlan: todayPlan,
                    dateKey: todayKey,
                    layout: 'fullsize',
                    autoplay: true
                  })
                }
                className="min-h-[44px] px-3.5 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-bold text-xs flex items-center gap-1.5 transition"
              >
                <Maximize2 className="w-4 h-4 text-slate-400" />
                <span>Full Size</span>
              </button>
            </div>
          </div>

          {/* Right Streak & Today Progress Card */}
          <div className="p-5 rounded-3xl bg-[#090f1e]/95 border border-amber-500/30 lg:w-80 flex-shrink-0 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider block">
                  Consistency Streak
                </span>
                <div className="text-3xl font-black text-amber-300 flex items-center gap-2 mt-0.5">
                  <Flame className="w-6 h-6 text-amber-400 fill-amber-400/30" />
                  <span>{stats.currentStreak} days</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Shields</span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-xs font-extrabold mt-0.5">
                  <Shield className="w-3.5 h-3.5" />
                  {stats.streakShields}/3
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-semibold text-slate-300">
                <span>Today’s Playback</span>
                <span className="text-emerald-300">{todayActiveMins} / {todayTargetMins} min</span>
              </div>
              <div className="h-2.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-500"
                  style={{ width: `${Math.min(100, todayLog?.completionPct || 0)}%` }}
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2 rounded-xl bg-slate-900/70 border border-slate-800">
                <span className="text-slate-400 block">Best Streak</span>
                <b className="text-white">{stats.longestStreak} days</b>
              </div>
              <div className="p-2 rounded-xl bg-slate-900/70 border border-slate-800">
                <span className="text-slate-400 block">Total Active</span>
                <b className="text-white">{stats.totalActiveMinutes} min</b>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Compassionate Missed-Day Recovery Banner */}
      {stats.recentMissedDays.length > 0 && (
        <section className="rounded-3xl bg-gradient-to-r from-rose-950/35 via-[#13182b] to-amber-950/30 border border-amber-400/35 p-5 sm:p-6 shadow-xl space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-extrabold text-amber-300">
                <HeartHandshake className="w-4 h-4 text-amber-400" />
                <span>Gentle Comeback · No Guilt, Just Momentum</span>
              </div>
              <h2 className="text-lg font-extrabold text-white">
                Missed {stats.recentMissedDays[0].dayPlan?.dayLabel} ({stats.recentMissedDays[0].dayPlan?.focus})? Totally okay.
              </h2>
              <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
                Don’t chase perfection—it takes just <span className="text-amber-300 font-bold">5 minutes</span> to restart your chain, or you can go back and finish any missed day from this week to heal your streak.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onLaunchWorkout({
                    dayPlan: todayPlan,
                    dateKey: todayKey,
                    layout: 'landscape',
                    sparkGoalOnly: true,
                    autoplay: true
                  })
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-1.5 transition"
              >
                <Zap className="w-4 h-4" />
                <span>Just 5 Minutes Today</span>
              </button>

              {stats.streakShields > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onApplyRecovery({
                      dateKey: stats.recentMissedDays[0].date,
                      dayPlan: stats.recentMissedDays[0].dayPlan,
                      mode: 'shield'
                    })
                  }
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border border-sky-500/40 font-bold text-xs flex items-center gap-1.5 transition"
                >
                  <Shield className="w-4 h-4" />
                  <span>Use Streak Shield ({stats.streakShields})</span>
                </button>
              )}
            </div>
          </div>

          {/* Go Back & Complete Missed Days */}
          <div className="pt-3 border-t border-white/10 space-y-2">
            <span className="text-[11px] uppercase tracking-wider font-bold text-slate-400 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-amber-400" />
              <span>Go Back & Complete a Missed Session</span>
            </span>
            <div className="flex flex-wrap gap-2">
              {stats.recentMissedDays.map((missed) => (
                <div
                  key={missed.date}
                  className="flex items-center gap-2 px-3 py-2 rounded-2xl bg-slate-900/80 border border-slate-700/80 text-xs"
                >
                  <div>
                    <b className="text-slate-100 block">{missed.dayPlan?.dayLabel} ({missed.date})</b>
                    <small className="text-slate-400">{missed.dayPlan?.focus}</small>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchWorkout({
                        dayPlan: missed.dayPlan,
                        dateKey: missed.date,
                        layout: settings.preferredLayout || 'landscape',
                        backfilled: true,
                        autoplay: true
                      })
                    }
                    className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-bold text-[11px] border border-amber-500/30"
                  >
                    Play & Heal
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onApplyRecovery({
                        dateKey: missed.date,
                        dayPlan: missed.dayPlan,
                        mode: 'rest'
                      })
                    }
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                    title="Mark as intentional recovery day"
                  >
                    Log Rest
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. Weekly Routine Grid */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-amber-400" />
              <span>Your Weekly Strength & Mobility Plan</span>
            </h2>
            <p className="text-xs text-slate-400">
              Goal: {WORKOUT_ROUTINE_META.goal}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {routine.map((day) => {
            const isToday = day.dayKey === todayDayKey;
            const dateForCard = isToday ? todayKey : null;
            const log = dateForCard ? workoutLogs[dateForCard] : null;
            const badge = getStatusBadge(log?.status, day.isRestDay);
            const videoId = extractYoutubeVideoId(day.youtubeId || day.youtubeUrl);

            return (
              <article
                key={day.dayKey}
                className={`rounded-3xl p-4 border transition flex flex-col justify-between gap-4 ${
                  isToday
                    ? 'bg-gradient-to-br from-amber-500/10 via-[#0b1326] to-[#090f1e] border-amber-400/50 shadow-lg shadow-amber-500/10'
                    : 'bg-[#090f1e] border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      {day.dayLabel}
                      {isToday && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px]">
                          TODAY
                        </span>
                      )}
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>

                  {/* Thumbnail Preview */}
                  <div className="relative aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 group">
                    <img
                      src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
                      alt={`${day.focus} with ${day.instructor}`}
                      loading="lazy"
                      className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition duration-300"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onLaunchWorkout({
                          dayPlan: day,
                          dateKey: todayKey,
                          layout: settings.preferredLayout || 'landscape',
                          autoplay: true
                        })
                      }
                      aria-label={`Play ${day.dayLabel} ${day.focus} in app`}
                      className="absolute inset-0 flex items-center justify-center bg-black/35 group-hover:bg-black/20 transition"
                    >
                      <span className="w-12 h-12 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-xl">
                        <Play className="w-5 h-5 fill-slate-950 ml-0.5" />
                      </span>
                    </button>
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-lg bg-black/75 text-[10px] font-bold text-white">
                      {day.isRestDay ? 'Rest · 20m opt' : `${day.durationMinutes} min`}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-extrabold text-white">{day.focus}</h3>
                    <p className="text-xs text-slate-400 mt-0.5">{day.instructor}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchWorkout({
                        dayPlan: day,
                        dateKey: todayKey,
                        layout: 'landscape',
                        autoplay: true
                      })
                    }
                    className="min-h-[38px] flex-1 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Play Landscape</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditor(day)}
                    className="min-h-[38px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-semibold flex items-center gap-1"
                    aria-label={`Customize ${day.dayLabel} video`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                </div>

                {editingDay === day.dayKey && (
                  <form onSubmit={handleSaveDayEdit} className="pt-3 border-t border-slate-800 space-y-2 text-xs">
                    <input
                      type="text"
                      value={editForm.focus}
                      onChange={(e) => setEditForm({ ...editForm, focus: e.target.value })}
                      placeholder="Workout focus"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                      required
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editForm.instructor}
                        onChange={(e) => setEditForm({ ...editForm, instructor: e.target.value })}
                        placeholder="Instructor"
                        className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                      />
                      <input
                        type="number"
                        min="0"
                        max="180"
                        value={editForm.durationMinutes}
                        onChange={(e) => setEditForm({ ...editForm, durationMinutes: e.target.value })}
                        placeholder="Minutes"
                        className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                      />
                    </div>
                    <input
                      type="text"
                      value={editForm.youtubeUrl}
                      onChange={(e) => setEditForm({ ...editForm, youtubeUrl: e.target.value })}
                      placeholder="YouTube watch URL or video ID"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                    />
                    <input
                      type="url"
                      value={editForm.customVideoUrl}
                      onChange={(e) => setEditForm({ ...editForm, customVideoUrl: e.target.value })}
                      placeholder="Optional direct MP4 URL (ad-free custom stream)"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingDay(null)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-bold"
                      >
                        Save Day
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* 4. 30-Day Consistency Heatmap & Badges */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-6 rounded-3xl bg-[#090f1e] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              <span>30-Day Everyday Tracking</span>
            </h2>
            <span className="text-xs text-slate-400">{stats.totalWorkoutsCompleted} workouts logged</span>
          </div>

          <div className="grid grid-cols-6 sm:grid-cols-10 gap-2">
            {last30Days.map((cell) => {
              const status = cell.log?.status;
              let tileCls = 'bg-slate-900 border-slate-800 text-slate-500';
              if (status === 'completed') tileCls = 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200';
              else if (status === 'spark_5min') tileCls = 'bg-amber-500/25 border-amber-400/50 text-amber-200';
              else if (status === 'skipped_recovered' || status === 'rest_day' || (!status && cell.dayPlan?.isRestDay)) {
                tileCls = 'bg-sky-500/15 border-sky-500/35 text-sky-200';
              }

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() =>
                    onLaunchWorkout({
                      dayPlan: cell.dayPlan,
                      dateKey: cell.date,
                      layout: settings.preferredLayout || 'landscape',
                      backfilled: cell.date !== todayKey,
                      autoplay: false
                    })
                  }
                  title={`${cell.date} (${cell.dayPlan?.dayLabel}): ${status || (cell.dayPlan?.isRestDay ? 'Rest' : 'Tap to log')}`}
                  className={`p-2 rounded-xl border text-center transition hover:scale-105 ${tileCls} ${
                    cell.date === todayKey ? 'ring-2 ring-amber-400' : ''
                  }`}
                >
                  <span className="text-[9px] uppercase block font-bold">{cell.dayPlan?.shortLabel}</span>
                  <span className="text-xs font-extrabold">{cell.date.slice(-2)}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-3 text-[11px] text-slate-400 pt-1">
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded bg-emerald-400 inline-block" /> Full Workout</span>
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded bg-amber-400 inline-block" /> 5-Min Spark</span>
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded bg-sky-400 inline-block" /> Rest / Shield</span>
            <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded bg-slate-800 border border-slate-700 inline-block" /> Tap any past day to backfill</span>
          </div>
        </div>

        {/* Gamification Badges & Shields */}
        <div className="p-6 rounded-3xl bg-[#090f1e] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              <span>Streak Shields & Milestones</span>
            </h2>
            <span className="text-xs text-amber-300 font-bold">
              {stats.fullCompletionsTowardShield}/5 to next Shield
            </span>
          </div>

          <div className="h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-indigo-400 transition-all"
              style={{ width: `${Math.round((stats.fullCompletionsTowardShield / 5) * 100)}%` }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {WORKOUT_BADGES.map((badge) => {
              const unlocked = stats.unlockedBadges.includes(badge.id);
              return (
                <div
                  key={badge.id}
                  className={`p-3 rounded-2xl border flex items-start gap-2.5 ${
                    unlocked
                      ? 'bg-amber-500/10 border-amber-400/40 text-amber-100'
                      : 'bg-slate-900/50 border-slate-800 text-slate-500'
                  }`}
                >
                  <Award className={`w-4 h-4 mt-0.5 flex-shrink-0 ${unlocked ? 'text-amber-400' : 'text-slate-600'}`} />
                  <div>
                    <b className="text-xs block">{badge.title}</b>
                    <small className="text-[11px] leading-snug block">{badge.desc}</small>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Adaptive Morning Reminder Control Center */}
      <section className="p-6 rounded-3xl bg-gradient-to-br from-[#0b1326] to-[#090f1e] border border-indigo-500/30 space-y-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
              <BellRing className="w-5 h-5 text-amber-400" />
              <span>Adaptive Morning Reminders (8:00–9:00 AM IST)</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Learns when you actually start and shifts tomorrow’s first friendly nudge 5 minutes earlier—and stops automatically the second you press play.
            </p>
          </div>

          <div className="px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-right">
            <span className="text-[10px] uppercase font-bold text-amber-200 block">Learned Primary Time</span>
            <b className="text-lg text-amber-300 font-black">
              {formatDisplayTime12h(settings.adaptiveTargetTime)} IST
            </b>
          </div>
        </div>

        {/* Settings Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
          <label className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-1.5 block">
            <span className="text-slate-400 font-bold block">Morning Window Start</span>
            <input
              type="time"
              value={settings.windowStart}
              onChange={(e) => updateReminderSetting({ windowStart: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
            />
          </label>

          <label className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-1.5 block">
            <span className="text-slate-400 font-bold block">Morning Window End</span>
            <input
              type="time"
              value={settings.windowEnd}
              onChange={(e) => updateReminderSetting({ windowEnd: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
            />
          </label>

          <label className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-1.5 block">
            <span className="text-slate-400 font-bold block">Max Friendly Nudges</span>
            <select
              value={settings.maxNudgesPerMorning}
              onChange={(e) => updateReminderSetting({ maxNudgesPerMorning: Number(e.target.value) })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
            >
              <option value={1}>1 gentle ping</option>
              <option value={2}>Up to 2 spaced pings</option>
              <option value={3}>Up to 3 spaced pings</option>
            </select>
          </label>

          <label className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-1.5 block">
            <span className="text-slate-400 font-bold block">Sunday Rest Day Alerts</span>
            <select
              value={settings.sundayReminderMode}
              onChange={(e) => updateReminderSetting({ sundayReminderMode: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
            >
              <option value="gentle_optional">1 soft Rest / Optional Yoga ping</option>
              <option value="silent">Keep Sundays completely silent</option>
            </select>
          </label>

          <label className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-1.5 block">
            <span className="text-slate-400 font-bold block">Default Player Mode</span>
            <select
              value={settings.preferredLayout || 'landscape'}
              onChange={(e) => updateReminderSetting({ preferredLayout: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white"
            >
              <option value="landscape">Horizontal / Landscape</option>
              <option value="fullsize">Full Size (Theater)</option>
              <option value="vertical">Vertical / Portrait</option>
            </select>
          </label>
        </div>

        {/* Scheduled Nudge Slots Preview */}
        <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="w-4 h-4 text-amber-400" />
            <span className="text-slate-300 font-bold">Today’s Adaptive Slots:</span>
            {nudgeSlots.length === 0 ? (
              <span className="text-slate-400">Silent today (Sunday rest)</span>
            ) : (
              nudgeSlots.map((slot) => (
                <span
                  key={slot.slotIndex}
                  className="px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 font-bold"
                >
                  {formatDisplayTime12h(slot.time)}
                </span>
              ))
            )}
          </div>

          <button
            type="button"
            onClick={() => onSnooze15?.()}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold border border-slate-700"
          >
            Snooze 15m
          </button>
        </div>

        {/* Android Push & Calendar Connect Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleEnablePush}
            disabled={pushBusy}
            className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs flex items-center gap-2 transition"
          >
            <Bell className="w-4 h-4" />
            <span>
              {pushBusy
                ? 'Connecting Phone Push…'
                : settings.fcmToken
                  ? 'Refresh Phone Push Alerts ✓'
                  : 'Enable Phone Push Alerts'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleTestNotification}
            className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-bold text-xs flex items-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Send Test Notification</span>
          </button>

          <button
            type="button"
            onClick={handleCalendarSync}
            disabled={calendarBusy}
            className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-indigo-600/25 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/40 font-bold text-xs flex items-center gap-2"
          >
            <Sun className="w-4 h-4 text-indigo-300" />
            <span>{calendarBusy ? 'Syncing Calendar…' : 'Sync 7-Day Google Calendar Alerts'}</span>
          </button>

          {installPromptEvent && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 font-bold text-xs flex items-center gap-2"
            >
              <Smartphone className="w-4 h-4" />
              <span>Install App on Android Home Screen</span>
            </button>
          )}
        </div>

        <div className="space-y-2 text-xs">
          {pushStatusMsg && (
            <p className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200">
              {pushStatusMsg}
            </p>
          )}
          {calendarMsg && (
            <p className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-200">
              {calendarMsg}
            </p>
          )}

          <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-1">
            <span>
              Android setup: Open this site in Chrome → tap <strong>⋮ → Install app</strong> so notifications open straight into the standalone LifeOS app in landscape.
            </span>
            <button
              type="button"
              onClick={() => setShowAdvancedVapid((v) => !v)}
              className="text-amber-300 underline hover:text-amber-200"
            >
              {showAdvancedVapid ? 'Hide VAPID Key' : 'Custom Firebase VAPID Key'}
            </button>
          </div>

          {showAdvancedVapid && (
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                value={vapidInput}
                onChange={(e) => setVapidInput(e.target.value)}
                placeholder="Optional Firebase Web Push certificate VAPID key"
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                onClick={handleEnablePush}
                className="px-4 py-2 rounded-xl bg-slate-800 text-amber-300 font-bold text-xs border border-slate-700"
              >
                Save & Re-register
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
