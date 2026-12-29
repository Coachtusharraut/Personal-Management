import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from './firebase/auth';
import { subscribeCollection } from './firebase/firestoreService';
import { subscribeMissionData, saveMissionState } from './firebase/missionService';
import {
  applyStreakShieldOrRest,
  recordMorningOpen,
  saveWorkoutProgress,
  snoozeWorkoutReminders,
  subscribeWorkoutConfig,
  subscribeWorkoutLogs,
  updateRoutineDay,
  saveWorkoutConfig
} from './firebase/workoutService';
import {
  listenForegroundPush,
  showLocalWorkoutNotification
} from './firebase/workoutPush';
import {
  WORKOUT_ROUTINE_SEED,
  buildMorningNudgeSlots,
  computeWorkoutStats,
  getIstDateKey,
  getIstDayKey,
  getIstMinuteOfDay,
  parseWorkoutDeepLink,
  pickFriendlyReminderCopy,
  shiftDateKey
} from './utils/workoutSchedule';
import Navbar from './components/Navbar';
import Sidebar, { NAV_ITEMS } from './components/Sidebar';
import QuickAddModal from './components/QuickAddModal';
import YouTubePlayerModal from './components/YouTubePlayerModal';
import WorkoutPlayerModal from './components/WorkoutPlayerModal';
import MissionAIChatModal from './components/MissionAIChatModal';

import DashboardView from './modules/DashboardView';
import WorkoutView from './modules/WorkoutView';
import DailyRemindersView from './modules/DailyRemindersView';
import MoodSanctuaryView from './modules/MoodSanctuaryView';
import LegacyChroniclesView from './modules/LegacyChroniclesView';
import BossChallengeView from './modules/BossChallengeView';
import MissionLabView from './modules/MissionLabView';
import CampaignView from './modules/CampaignView';
import GoalHierarchyView from './modules/GoalHierarchyView';
import TasksView from './modules/TasksView';
import HabitsView from './modules/HabitsView';
import NotesView from './modules/NotesView';
import FinanceView from './modules/FinanceView';
import FocusTimerView from './modules/FocusTimerView';
import SettingsView from './modules/SettingsView';
import AuthGate from './components/AuthGate';
import CareerGrowthView from './modules/CareerGrowthView';
import StoryForgeView from './modules/StoryForgeView';
import OpportunitiesView from './modules/OpportunitiesView';
import CalendarView from './modules/CalendarView';

import { Bot, CheckCircle2, Dumbbell, Play, X } from 'lucide-react';

export default function App() {
  const { user, loading, isGuest } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isTimerRunning, setIsTimerRunning] = useState(false);

  // Modals
  const [isAiChatOpen, setIsAiChatOpen] = useState(false);
  const [activeVideoModal, setActiveVideoModal] = useState(null);
  const [activeWorkoutSession, setActiveWorkoutSession] = useState(null);
  const [toastBanner, setToastBanner] = useState(null);
  const [installPromptEvent, setInstallPromptEvent] = useState(null);

  // Core LifeOS Mission & Workout State
  const [missionState, setMissionState] = useState(null);
  const [workoutConfig, setWorkoutConfig] = useState(null);
  const [workoutLogs, setWorkoutLogs] = useState({});

  // Existing collections state
  const [tasks, setTasks] = useState([]);
  const [habits, setHabits] = useState([]);
  const [notes, setNotes] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [goals, setGoals] = useState([]);
  const [stories, setStories] = useState([]);
  const [opportunities, setOpportunities] = useState([]);

  const [pendingDeepLink, setPendingDeepLink] = useState(() =>
    typeof window !== 'undefined' ? parseWorkoutDeepLink(window.location.search) : null
  );

  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event) => {
      if (event.data?.type === 'WORKOUT_NAVIGATE' && event.data?.url) {
        const parsed = parseWorkoutDeepLink(event.data.url.split('?')[1] || '');
        setPendingDeepLink(parsed);
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, []);

  useEffect(() => {
    if (!user) return;
    const unsubMission = subscribeMissionData(user.uid, setMissionState);
    const unsubWorkoutCfg = subscribeWorkoutConfig(user.uid, setWorkoutConfig);
    const unsubWorkoutLogs = subscribeWorkoutLogs(user.uid, setWorkoutLogs);
    const unsubTasks = subscribeCollection(user.uid, 'tasks', setTasks);
    const unsubHabits = subscribeCollection(user.uid, 'habits', setHabits);
    const unsubNotes = subscribeCollection(user.uid, 'notes', setNotes);
    const unsubExpenses = subscribeCollection(user.uid, 'expenses', setExpenses);
    const unsubGoals = subscribeCollection(user.uid, 'goals', setGoals);
    const unsubStories = subscribeCollection(user.uid, 'stories', setStories);
    const unsubOpportunities = subscribeCollection(user.uid, 'opportunities', setOpportunities);

    return () => {
      unsubMission();
      unsubWorkoutCfg();
      unsubWorkoutLogs();
      unsubTasks();
      unsubHabits();
      unsubNotes();
      unsubExpenses();
      unsubGoals();
      unsubStories();
      unsubOpportunities();
    };
  }, [user]);

  const showBanner = (text, actionLabel = null, onAction = null) => {
    setToastBanner({ text, actionLabel, onAction });
  };

  // Launch Workout Player Modal & track adaptive morning open time
  const handleLaunchWorkout = ({
    dayPlan,
    dateKey = getIstDateKey(),
    layout,
    sparkGoalOnly = false,
    autoplay = true,
    openedFromNotification = false,
    backfilled = false
  }) => {
    const routine = workoutConfig?.routine || WORKOUT_ROUTINE_SEED;
    const resolvedDay =
      dayPlan ||
      routine.find((d) => d.dayKey === getIstDayKey()) ||
      routine[0];
    const preferred = layout || workoutConfig?.reminderSettings?.preferredLayout || 'landscape';

    setActiveWorkoutSession({
      dayPlan: resolvedDay,
      dateKey,
      layout: preferred,
      sparkGoalOnly,
      autoplay,
      openedFromNotification,
      backfilled
    });

    if (user && dateKey === getIstDateKey()) {
      recordMorningOpen(user.uid, workoutConfig, openedFromNotification ? 'notification' : 'manual').catch(() => {});
    }
  };

  // Consume deep-link query params (?tab=workout&day=...&autoplay=1&layout=landscape&spark=1&action=snooze15)
  useEffect(() => {
    if (!user || !workoutConfig || !missionState || !pendingDeepLink) return;
    const dl = pendingDeepLink;
    if (!dl.tab && !dl.day && !dl.action && !dl.autoplay) return;

    if (dl.tab === 'workout' || dl.day || dl.action || dl.autoplay) {
      setActiveTab('workout');
    }

    if (dl.action === 'snooze15') {
      snoozeWorkoutReminders(user.uid, 15).then(() => {
        showBanner('Snoozed for 15 minutes — gentle nudge will wait until you are ready.');
      });
    } else if (dl.autoplay || dl.day || dl.spark) {
      const routine = workoutConfig.routine || WORKOUT_ROUTINE_SEED;
      const resolvedDayKey = !dl.day || dl.day === 'today' ? getIstDayKey() : dl.day;
      const matchedDay = routine.find((d) => d.dayKey === resolvedDayKey) || routine[0];
      handleLaunchWorkout({
        dayPlan: matchedDay,
        dateKey: getIstDateKey(),
        layout: dl.layout || 'landscape',
        sparkGoalOnly: dl.spark,
        autoplay: true,
        openedFromNotification: dl.source === 'notification' || dl.source === 'calendar'
      });
    }

    setPendingDeepLink(null);
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [user, workoutConfig, missionState, pendingDeepLink]);

  // Listen for foreground FCM pushes while app is open
  useEffect(() => {
    if (!user) return;
    let unsub = () => {};
    listenForegroundPush((payload) => {
      const data = payload?.data || {};
      const notif = payload?.notification || {};
      const dayKey = data.dayKey || getIstDayKey();
      const routine = workoutConfig?.routine || WORKOUT_ROUTINE_SEED;
      const dayPlan = routine.find((d) => d.dayKey === dayKey) || routine[0];
      showBanner(
        data.title || notif.title || `${dayPlan.focus} is ready 💪`,
        'Start in Landscape',
        () => {
          setActiveTab('workout');
          handleLaunchWorkout({
            dayPlan,
            dateKey: getIstDateKey(),
            layout: 'landscape',
            autoplay: true,
            openedFromNotification: true
          });
        }
      );
    }).then((fn) => {
      if (typeof fn === 'function') unsub = fn;
    });
    return () => unsub();
  }, [user, workoutConfig]);

  // Adaptive morning workout nudge check + 3x ritual check while LifeOS is open
  useEffect(() => {
    if (!user) return;

    const checkMorningWorkoutAndRituals = () => {
      const now = new Date();
      const clock = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).format(now);
      const dayDateKey = getIstDateKey(now);

      // 1. Existing LifeOS 3x ritual reminders
      if (missionState?.dailyReminders?.length && 'Notification' in window && Notification.permission === 'granted') {
        missionState.dailyReminders.forEach((slot) => {
          const match = String(slot.time || '').match(/([01]\d|2[0-3]):([0-5]\d)/);
          if (!match || clock !== match[0]) return;
          const key = `lifeos-ritual-${user.uid}-${slot.id}-${dayDateKey}`;
          if (localStorage.getItem(key)) return;
          try {
            new Notification(slot.slotName || 'LifeOS daily ritual', {
              body: slot.quote || 'Open LifeOS for your next ritual.',
              tag: key,
              icon: '/lifeos-icon.svg'
            });
            localStorage.setItem(key, '1');
          } catch (error) {
            console.warn('Ritual notification was not displayed:', error);
          }
        });
      }

      // 2. Adaptive Workout Morning Nudges (never fires if started/completed/snoozed)
      const settings = workoutConfig?.reminderSettings;
      if (!settings?.enabled) return;
      if (settings.snoozedUntil && new Date(settings.snoozedUntil).getTime() > now.getTime()) return;

      const todayLog = workoutLogs?.[dayDateKey];
      if (todayLog && ['in_progress', 'spark_5min', 'completed', 'rest_day', 'skipped_recovered'].includes(todayLog.status)) {
        return;
      }

      const dayKey = getIstDayKey(now);
      const slots = buildMorningNudgeSlots(settings, dayKey);
      const nowMin = getIstMinuteOfDay(now);
      const dueSlot = slots.find((s) => Math.abs(nowMin - s.minuteOfDay) <= 1);
      if (!dueSlot) return;

      const dedupeKey = `lifeos-workout-nudge-${user.uid}-${dayDateKey}-${dueSlot.slotIndex}`;
      if (localStorage.getItem(dedupeKey)) return;

      const routine = workoutConfig?.routine || WORKOUT_ROUTINE_SEED;
      const dayPlan = routine.find((d) => d.dayKey === dayKey) || routine[0];
      const stats = computeWorkoutStats(workoutLogs, routine, dayDateKey, workoutConfig?.gamification);
      const yesterdayKey = shiftDateKey(dayDateKey, -1);
      const missedYesterday = stats.recentMissedDays.some(
        (m) => m.date === yesterdayKey
      );
      const copy = pickFriendlyReminderCopy({
        dayPlan,
        streak: stats.currentStreak,
        missedYesterday,
        slotIndex: dueSlot.slotIndex,
        isSunday: dayPlan.isRestDay
      });

      localStorage.setItem(dedupeKey, '1');
      if ('Notification' in window && Notification.permission === 'granted') {
        showLocalWorkoutNotification(copy.title, copy.body, dayKey);
      } else {
        showBanner(`${copy.title} — ${copy.body}`, 'Start in Landscape', () => {
          setActiveTab('workout');
          handleLaunchWorkout({
            dayPlan,
            dateKey: dayDateKey,
            layout: 'landscape',
            autoplay: true,
            openedFromNotification: true
          });
        });
      }
    };

    checkMorningWorkoutAndRituals();
    const timer = window.setInterval(checkMorningWorkoutAndRituals, 20000);
    return () => window.clearInterval(timer);
  }, [missionState?.dailyReminders, workoutConfig, workoutLogs, user?.uid]);

  const handleSaveMissionState = (updates) => {
    if (!user) return;
    saveMissionState(user.uid, updates);
  };

  const handleAddQuestFromSource = (questData) => {
    const dailyQuests = missionState?.dailyQuests || [];
    const newQuest = {
      id: `quest-${Date.now()}`,
      title: questData.title,
      description: questData.description || 'Added from LifeOS Growth Station',
      category: questData.category || 'Learning',
      tier: questData.tier || 'supporting',
      priority: questData.priority || 'high',
      durationMins: questData.durationMins || 20,
      dueDate: getIstDateKey(),
      status: 'todo',
      xp: questData.xp || 75,
      completed: false
    };

    handleSaveMissionState({
      dailyQuests: [newQuest, ...dailyQuests]
    });
  };

  const todayKey = getIstDateKey();
  const todayDayKey = getIstDayKey();
  const routine = workoutConfig?.routine || WORKOUT_ROUTINE_SEED;
  const todayWorkoutPlan = routine.find((d) => d.dayKey === todayDayKey) || routine[0];
  const todayWorkoutLog = workoutLogs?.[todayKey];
  const workoutBadge = useMemo(() => {
    if (todayWorkoutLog?.status === 'completed') return 'Done ✓';
    if (todayWorkoutLog?.status === 'spark_5min') return '5m+ ✓';
    if (todayWorkoutPlan?.isRestDay) return 'Rest';
    return `${todayWorkoutPlan?.durationMinutes || 30}m`;
  }, [todayWorkoutLog?.status, todayWorkoutPlan]);

  const pendingTasks = tasks.filter((t) => t.status !== 'done').length;
  const pendingHabitsToday = habits.filter((h) => !h.history || !h.history[todayKey]).length;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070b14] text-slate-200 grid place-items-center">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-amber-300/20 border-t-amber-300" />
          <p className="text-sm font-bold">Securing your LifeOS…</p>
        </div>
      </div>
    );
  }
  if (!user || isGuest) return <AuthGate />;

  return (
    <div className="min-h-screen bg-[#070b14] text-slate-100 flex flex-col font-sans selection:bg-amber-500/30 selection:text-amber-200 relative">
      {/* Top Command Navbar */}
      <Navbar
        onOpenQuickAdd={() => setIsQuickAddOpen(true)}
        onNavigate={setActiveTab}
        activeTab={activeTab}
        missionState={missionState}
      />

      {/* Non-intrusive live toast banner */}
      {toastBanner && (
        <div className="fixed top-20 right-4 left-4 sm:left-auto sm:max-w-md z-50 p-3.5 rounded-2xl bg-[#0c1527]/95 border border-amber-400/50 shadow-2xl flex items-center justify-between gap-3 text-xs backdrop-blur-xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span className="text-slate-100 font-semibold leading-snug">{toastBanner.text}</span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {toastBanner.actionLabel && (
              <button
                type="button"
                onClick={() => {
                  const fn = toastBanner.onAction;
                  setToastBanner(null);
                  fn?.();
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-black flex items-center gap-1"
              >
                <Play className="w-3 h-3 fill-slate-950" />
                <span>{toastBanner.actionLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setToastBanner(null)}
              aria-label="Dismiss message"
              className="p-1 rounded-lg text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Layout with Sidebar */}
      <div className="flex-1 flex max-w-[1680px] w-full mx-auto">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          counts={{ pendingTasks, pendingHabitsToday, workoutBadge }}
          isTimerRunning={isTimerRunning}
        />

        {/* Dynamic Module Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto pb-32 md:pb-12 min-w-0">
          {activeTab === 'dashboard' && (
            <DashboardView
              missionState={missionState}
              onSaveMissionState={handleSaveMissionState}
              tasks={tasks}
              habits={habits}
              expenses={expenses}
              goals={goals}
              onNavigate={setActiveTab}
              onOpenQuickAdd={() => setIsQuickAddOpen(true)}
              workoutConfig={workoutConfig}
              workoutLogs={workoutLogs}
              onLaunchWorkout={handleLaunchWorkout}
            />
          )}

          {activeTab === 'workout' && (
            <WorkoutView
              workoutConfig={workoutConfig}
              workoutLogs={workoutLogs}
              onLaunchWorkout={handleLaunchWorkout}
              onSaveConfig={(updates) => saveWorkoutConfig(user.uid, updates)}
              onUpdateRoutineDay={(dayKey, patch) => updateRoutineDay(user.uid, workoutConfig, dayKey, patch)}
              onApplyRecovery={({ dateKey, dayPlan, mode }) =>
                applyStreakShieldOrRest({
                  userId: user.uid,
                  dateKey,
                  dayPlan,
                  mode,
                  workoutConfig,
                  allLogs: workoutLogs
                })
              }
              onSnooze15={() =>
                snoozeWorkoutReminders(user.uid, 15).then(() =>
                  showBanner('Morning workout reminders snoozed for 15 minutes.')
                )
              }
              installPromptEvent={installPromptEvent}
              onClearInstallPrompt={() => setInstallPromptEvent(null)}
            />
          )}

          {activeTab === 'reminders' && (
            <DailyRemindersView
              missionState={missionState}
              onSaveMissionState={handleSaveMissionState}
              onPlayVideo={(vid) => setActiveVideoModal(vid)}
            />
          )}

          {activeTab === 'mood' && (
            <MoodSanctuaryView
              missionState={missionState}
              onSaveMissionState={handleSaveMissionState}
              onPlayVideo={(vid) => setActiveVideoModal(vid)}
            />
          )}

          {activeTab === 'chronicles' && (
            <LegacyChroniclesView
              missionState={missionState}
              onSaveMissionState={handleSaveMissionState}
            />
          )}

          {activeTab === 'boss' && (
            <BossChallengeView missionState={missionState} onNavigate={setActiveTab} />
          )}

          {activeTab === 'mission_lab' && (
            <MissionLabView
              missionState={missionState}
              onSaveMissionState={handleSaveMissionState}
            />
          )}

          {activeTab === 'campaign' && (
            <CampaignView
              missionState={missionState}
              onSaveMissionState={handleSaveMissionState}
            />
          )}

          {activeTab === 'career' && (
            <CareerGrowthView
              goals={goals}
              missionState={missionState}
              onAddQuest={handleAddQuestFromSource}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'story_forge' && (
            <StoryForgeView
              missionState={missionState}
              stories={stories}
              tasks={tasks}
              habits={habits}
              opportunities={opportunities}
              onAddQuest={handleAddQuestFromSource}
            />
          )}
          {activeTab === 'opportunities' && (
            <OpportunitiesView
              opportunities={opportunities}
              onAddQuest={handleAddQuestFromSource}
            />
          )}
          {activeTab === 'calendar' && <CalendarView tasks={tasks} />}

          {activeTab === 'goal_hierarchy' && <GoalHierarchyView missionState={missionState} />}
          {activeTab === 'tasks' && <TasksView tasks={tasks} />}
          {activeTab === 'habits' && <HabitsView habits={habits} />}
          {activeTab === 'notes' && <NotesView notes={notes} />}
          {activeTab === 'finance' && <FinanceView expenses={expenses} />}
          {activeTab === 'focus' && (
            <FocusTimerView
              isTimerRunning={isTimerRunning}
              setIsTimerRunning={setIsTimerRunning}
            />
          )}
          {activeTab === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Floating Action Button: ASK MY MISSION AI */}
      <div className="fixed bottom-20 md:bottom-6 right-5 z-40">
        <button
          onClick={() => setIsAiChatOpen(true)}
          className="group relative flex items-center gap-2.5 px-4 sm:px-5 py-3 rounded-full bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600 text-slate-950 font-black text-xs sm:text-sm shadow-xl shadow-amber-500/30 hover:shadow-amber-500/50 hover:scale-105 active:scale-95 transition-all duration-300 border-2 border-amber-300"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-slate-950 animate-ping absolute top-1 right-1" />
          <Bot className="w-5 h-5 stroke-[2.5] text-slate-950 animate-bounce" />
          <span className="tracking-tight">ASK MY MISSION AI</span>
        </button>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile sections"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#070b14]/95 backdrop-blur-xl border-t border-slate-800/80 px-2 py-2 flex items-center gap-1 overflow-x-auto"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              aria-label={item.label}
              className={`min-w-[62px] flex-shrink-0 flex flex-col items-center justify-center px-1.5 py-1.5 rounded-xl text-[9px] font-bold transition ${
                isActive
                  ? 'text-amber-300 bg-amber-300/10'
                  : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span className="max-w-[70px] truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Quick Add Universal Modal */}
      <QuickAddModal
        isOpen={isQuickAddOpen}
        onClose={() => setIsQuickAddOpen(false)}
        onCreated={(type) => {
          if (type === 'task') setActiveTab('tasks');
          if (type === 'habit') setActiveTab('habits');
          if (type === 'note') setActiveTab('notes');
          if (type === 'expense') setActiveTab('finance');
        }}
      />

      {/* Curated Growth YouTube Modal */}
      <YouTubePlayerModal
        isOpen={!!activeVideoModal}
        onClose={() => setActiveVideoModal(null)}
        video={activeVideoModal}
        onAddQuestFromVideo={handleAddQuestFromSource}
      />

      {/* Landscape-Ready Workout Player Modal */}
      <WorkoutPlayerModal
        isOpen={!!activeWorkoutSession}
        onClose={() => setActiveWorkoutSession(null)}
        dayPlan={activeWorkoutSession?.dayPlan}
        dateKey={activeWorkoutSession?.dateKey}
        existingLog={
          activeWorkoutSession?.dateKey ? workoutLogs?.[activeWorkoutSession.dateKey] : null
        }
        initialLayout={activeWorkoutSession?.layout || 'landscape'}
        sparkGoalOnly={Boolean(activeWorkoutSession?.sparkGoalOnly)}
        autoplay={activeWorkoutSession?.autoplay !== false}
        openedFromNotification={Boolean(activeWorkoutSession?.openedFromNotification)}
        backfilled={Boolean(activeWorkoutSession?.backfilled)}
        onSaveProgress={(progressPayload) =>
          saveWorkoutProgress({
            userId: user.uid,
            ...progressPayload,
            missionState,
            habits,
            workoutConfig,
            allLogs: workoutLogs
          })
        }
      />

      {/* Mission AI Chat Modal */}
      <MissionAIChatModal
        isOpen={isAiChatOpen}
        onClose={() => setIsAiChatOpen(false)}
        missionState={missionState}
        onAddQuest={handleAddQuestFromSource}
      />
    </div>
  );
}
