import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  Maximize2,
  Monitor,
  Play,
  RotateCw,
  Smartphone,
  Sparkles,
  Volume2,
  X
} from 'lucide-react';
import {
  evaluatePlaybackMilestone,
  extractYoutubeVideoId,
  resolveResumeStartSec
} from '../utils/workoutSchedule';

let ytApiPromise = null;

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function WorkoutPlayerModal({
  isOpen,
  onClose,
  dayPlan,
  dateKey,
  existingLog = null,
  initialLayout = 'landscape',
  sparkGoalOnly = false,
  autoplay = true,
  openedFromNotification = false,
  backfilled = false,
  onSaveProgress
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const stageRef = useRef(null);
  const ytHostRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const mp4Ref = useRef(null);

  const [layoutMode, setLayoutMode] = useState(initialLayout || 'landscape');
  const [cssRotateLandscape, setCssRotateLandscape] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMutedBanner, setIsMutedBanner] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [activeSeconds, setActiveSeconds] = useState(Number(existingLog?.activeSeconds) || 0);
  const [videoDurationSec, setVideoDurationSec] = useState(
    Number(existingLog?.videoDurationSec) || (Number(dayPlan?.durationMinutes) || 20) * 60
  );
  const [notes, setNotes] = useState(existingLog?.notes || '');
  const [announcement, setAnnouncement] = useState('');
  const [saving, setSaving] = useState(false);

  const activeSecondsRef = useRef(activeSeconds);
  const lastPosRef = useRef(Number(existingLog?.lastPositionSec) || 0);
  const durationRef = useRef(videoDurationSec);
  const notesRef = useRef(notes);
  const statusRef = useRef(existingLog?.status || 'not_started');
  const xpRef = useRef(Number(existingLog?.xpAwarded) || 0);
  const sparkCelebratedRef = useRef(
    existingLog?.status === 'spark_5min' || existingLog?.status === 'completed'
  );
  const completeCelebratedRef = useRef(existingLog?.status === 'completed');

  useEffect(() => {
    activeSecondsRef.current = activeSeconds;
  }, [activeSeconds]);

  useEffect(() => {
    durationRef.current = videoDurationSec;
  }, [videoDurationSec]);

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  // Reset per session open
  useEffect(() => {
    if (!isOpen || !dayPlan) return;
    setLayoutMode(initialLayout || 'landscape');
    setCssRotateLandscape(false);
    const initialActive = Number(existingLog?.activeSeconds) || 0;
    const initialDuration =
      Number(existingLog?.videoDurationSec) ||
      (Number(dayPlan.durationMinutes) || Number(dayPlan.optionalDurationMinutes) || 20) * 60;
    setActiveSeconds(initialActive);
    activeSecondsRef.current = initialActive;
    lastPosRef.current = Number(existingLog?.lastPositionSec) || 0;
    setVideoDurationSec(initialDuration);
    durationRef.current = initialDuration;
    setNotes(existingLog?.notes || '');
    notesRef.current = existingLog?.notes || '';
    statusRef.current = existingLog?.status || 'not_started';
    xpRef.current = Number(existingLog?.xpAwarded) || 0;
    sparkCelebratedRef.current =
      existingLog?.status === 'spark_5min' || existingLog?.status === 'completed';
    completeCelebratedRef.current = existingLog?.status === 'completed';
    setAnnouncement('');
    setIsPlaying(false);
    setIsMutedBanner(false);
  }, [isOpen, dayPlan?.dayKey, dateKey]);

  // Reconcile late-arriving existingLog without overwriting active playback progress
  useEffect(() => {
    if (!isOpen || !existingLog) return;
    const incomingActive = Number(existingLog.activeSeconds) || 0;
    if (incomingActive > activeSecondsRef.current) {
      activeSecondsRef.current = incomingActive;
      setActiveSeconds(incomingActive);
    }
    const incomingPos = Number(existingLog.lastPositionSec) || 0;
    if (lastPosRef.current === 0 && incomingPos > 0) {
      lastPosRef.current = incomingPos;
    }
    const incomingDur = Number(existingLog.videoDurationSec) || 0;
    if (incomingDur > durationRef.current) {
      durationRef.current = incomingDur;
      setVideoDurationSec(incomingDur);
    }
    const STATUS_RANK = {
      not_started: 0,
      in_progress: 1,
      rest_day: 2,
      skipped_recovered: 2,
      spark_5min: 3,
      completed: 4
    };
    if ((STATUS_RANK[existingLog.status] || 0) > (STATUS_RANK[statusRef.current] || 0)) {
      statusRef.current = existingLog.status;
      if (existingLog.status === 'spark_5min' || existingLog.status === 'completed') {
        sparkCelebratedRef.current = true;
      }
      if (existingLog.status === 'completed') {
        completeCelebratedRef.current = true;
      }
    }
    const incomingXp = Number(existingLog.xpAwarded) || 0;
    if (incomingXp > xpRef.current) {
      xpRef.current = incomingXp;
    }
    if (!notesRef.current && existingLog.notes) {
      notesRef.current = existingLog.notes;
      setNotes(existingLog.notes);
    }
  }, [
    isOpen,
    existingLog?.activeSeconds,
    existingLog?.lastPositionSec,
    existingLog?.videoDurationSec,
    existingLog?.status,
    existingLog?.xpAwarded,
    existingLog?.notes
  ]);

  // Manage native <dialog> top-layer modal open/close cleanly
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [isOpen]);

  // Listen for fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active && screen.orientation?.unlock) {
        try {
          screen.orientation.unlock();
        } catch {}
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const flushProgressRef = useRef(null);

  const flushProgress = async ({ isEnded = false, forceComplete = false } = {}) => {
    if (!onSaveProgress || !dayPlan || !dateKey) return;
    setSaving(true);
    try {
      const res = await onSaveProgress({
        dateKey,
        dayPlan,
        activeSeconds: activeSecondsRef.current,
        lastPositionSec: lastPosRef.current,
        videoDurationSec: durationRef.current,
        isEnded,
        forceComplete,
        openedFromNotification,
        notes: notesRef.current,
        backfilled
      });
      if (res?.log) {
        statusRef.current = res.log.status;
        xpRef.current = res.log.xpAwarded;
      }
    } finally {
      setSaving(false);
    }
  };

  flushProgressRef.current = flushProgress;

  const enterLandscapeFullscreen = async () => {
    setLayoutMode('landscape');
    try {
      if (stageRef.current && !document.fullscreenElement && stageRef.current.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      }
      if (screen.orientation?.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch {
      // Fallback: if browser declines orientation lock, user still has wide theater or CSS 90deg rotate
    }
  };

  const handleUnmuteAndLandscape = async () => {
    setIsMutedBanner(false);
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.unMute?.();
        ytPlayerRef.current.setVolume?.(100);
        ytPlayerRef.current.playVideo?.();
      } catch {}
    } else if (mp4Ref.current) {
      try {
        mp4Ref.current.muted = false;
        await mp4Ref.current.play();
      } catch {}
    }
    await enterLandscapeFullscreen();
  };

  const videoId = useMemo(() => extractYoutubeVideoId(dayPlan?.youtubeId || dayPlan?.youtubeUrl || ''), [dayPlan]);
  const hasCustomMp4 = Boolean(dayPlan?.customVideoUrl && String(dayPlan.customVideoUrl).trim());

  // Initialize YouTube IFrame API player
  useEffect(() => {
    if (!isOpen || !dayPlan || hasCustomMp4) return;
    let cancelled = false;
    let fallbackTimer = null;

    setPlayerReady(false);

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT || !ytHostRef.current) return;

      const mountEl = document.createElement('div');
      mountEl.className = 'w-full h-full';
      ytHostRef.current.replaceChildren(mountEl);

      const initialDuration =
        Number(existingLog?.videoDurationSec) ||
        (Number(dayPlan?.durationMinutes) || Number(dayPlan?.optionalDurationMinutes) || 20) * 60;
      const startSec = resolveResumeStartSec(
        Number(existingLog?.lastPositionSec) || 0,
        initialDuration
      );

      const player = new YT.Player(mountEl, {
        host: 'https://www.youtube-nocookie.com',
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: autoplay ? 1 : 0,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          iv_load_policy: 3,
          controls: 1,
          fs: 1,
          start: startSec > 0 ? startSec : undefined,
          origin: window.location.origin
        },
        events: {
          onReady: (e) => {
            if (cancelled) return;
            setPlayerReady(true);
            const dur = Math.floor(e.target.getDuration?.() || 0);
            if (dur > 30) {
              setVideoDurationSec(dur);
              durationRef.current = dur;
            }
            if (autoplay) {
              try {
                e.target.playVideo();
              } catch {}
              fallbackTimer = window.setTimeout(() => {
                if (cancelled) return;
                const state = e.target.getPlayerState?.();
                if (state !== YT.PlayerState.PLAYING && state !== YT.PlayerState.BUFFERING) {
                  try {
                    e.target.mute();
                    e.target.playVideo();
                    setIsMutedBanner(true);
                  } catch {}
                }
              }, 900);
            }
          },
          onStateChange: (e) => {
            if (cancelled) return;
            if (e.data === YT.PlayerState.PLAYING) {
              setIsPlaying(true);
              const dur = Math.floor(e.target.getDuration?.() || 0);
              if (dur > 30) {
                setVideoDurationSec(dur);
                durationRef.current = dur;
              }
            } else {
              setIsPlaying(false);
              if (e.data === YT.PlayerState.PAUSED) {
                lastPosRef.current = Math.floor(e.target.getCurrentTime?.() || lastPosRef.current);
                flushProgressRef.current?.();
              } else if (e.data === YT.PlayerState.ENDED) {
                lastPosRef.current = Math.floor(e.target.getDuration?.() || lastPosRef.current);
                flushProgressRef.current?.({ isEnded: true });
              }
            }
          }
        }
      });

      ytPlayerRef.current = player;
    });

    return () => {
      cancelled = true;
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      if (ytPlayerRef.current?.destroy) {
        try {
          ytPlayerRef.current.destroy();
        } catch {}
      }
      ytPlayerRef.current = null;
    };
  }, [isOpen, videoId, hasCustomMp4, dateKey]);

  // Real 1-second active playback counter (scrubbing immune)
  useEffect(() => {
    if (!isOpen || !isPlaying) return;

    const timer = window.setInterval(() => {
      const nextActive = activeSecondsRef.current + 1;
      activeSecondsRef.current = nextActive;
      setActiveSeconds(nextActive);

      if (ytPlayerRef.current?.getCurrentTime) {
        try {
          lastPosRef.current = Math.floor(ytPlayerRef.current.getCurrentTime() || lastPosRef.current);
        } catch {}
      } else if (mp4Ref.current) {
        lastPosRef.current = Math.floor(mp4Ref.current.currentTime || lastPosRef.current);
      }

      const check = evaluatePlaybackMilestone({
        activeSeconds: nextActive,
        targetMinutes: dayPlan?.durationMinutes,
        videoDurationSec: durationRef.current,
        isRestDay: Boolean(dayPlan?.isRestDay),
        currentStatus: statusRef.current,
        currentXpAwarded: xpRef.current
      });

      if (nextActive === 30) {
        flushProgressRef.current?.();
      } else if (check.unlockedSpark && !sparkCelebratedRef.current) {
        sparkCelebratedRef.current = true;
        confetti({ particleCount: 45, spread: 60, origin: { y: 0.7 } });
        setAnnouncement('5-Minute Spark unlocked! Your daily streak is protected.');
        flushProgressRef.current?.();
      } else if (check.completedNow && !completeCelebratedRef.current) {
        completeCelebratedRef.current = true;
        confetti({ particleCount: 90, spread: 80, origin: { y: 0.65 } });
        setAnnouncement('Workout completed! Full XP and streak progress saved.');
        flushProgressRef.current?.();
      } else if (nextActive % 10 === 0) {
        flushProgressRef.current?.();
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isOpen, isPlaying, dayPlan?.dayKey, dateKey]);

  const handleClose = async () => {
    setIsPlaying(false);
    setCssRotateLandscape(false);
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {}
    }
    await flushProgress();
    if (dialogRef.current) dialogRef.current.returnValue = '';
    onClose?.();
  };

  if (!dayPlan) return null;

  const liveMilestone = evaluatePlaybackMilestone({
    activeSeconds,
    targetMinutes: dayPlan.durationMinutes,
    videoDurationSec,
    isRestDay: Boolean(dayPlan.isRestDay),
    currentStatus: statusRef.current,
    currentXpAwarded: xpRef.current
  });

  const sparkRemaining = Math.max(0, 300 - activeSeconds);
  const activeMins = Math.floor(activeSeconds / 60);
  const targetMins = dayPlan.durationMinutes || dayPlan.optionalDurationMinutes || 20;

  const modalSizeClasses =
    layoutMode === 'fullsize'
      ? 'w-screen h-[100dvh] max-w-none max-h-none m-0 rounded-none'
      : layoutMode === 'vertical'
        ? 'w-full max-w-md rounded-3xl my-auto mx-auto max-h-[94dvh]'
        : 'w-full max-w-5xl rounded-3xl my-auto mx-auto max-h-[95dvh]';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      className={`bg-[#090f1e] text-slate-100 border border-amber-500/35 p-0 shadow-2xl overflow-hidden ${modalSizeClasses}`}
    >
      <div className="flex flex-col h-full max-h-[95dvh]">
        {/* Header Bar */}
        <header className="px-4 py-3 border-b border-slate-800/90 bg-[#070b14] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30">
              <Flame className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h1 id={titleId} className="text-sm sm:text-base font-extrabold text-white truncate">
                {dayPlan.dayLabel} · {dayPlan.focus}
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                {dayPlan.instructor} · {targetMins} min · {dateKey}
                {backfilled ? ' (Backfill Recovery)' : ''}
              </p>
            </div>
          </div>

          {/* Layout Mode Switcher */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              aria-pressed={layoutMode === 'landscape'}
              onClick={enterLandscapeFullscreen}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition ${
                layoutMode === 'landscape'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-amber-500/40'
              }`}
              title="Horizontal / Landscape mode"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Horizontal</span>
            </button>

            <button
              type="button"
              aria-pressed={layoutMode === 'vertical'}
              onClick={() => {
                setCssRotateLandscape(false);
                setLayoutMode('vertical');
              }}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition ${
                layoutMode === 'vertical'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-amber-500/40'
              }`}
              title="Vertical portrait workout layout"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Vertical</span>
            </button>

            <button
              type="button"
              aria-pressed={layoutMode === 'fullsize'}
              onClick={() => {
                setCssRotateLandscape(false);
                setLayoutMode('fullsize');
              }}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition ${
                layoutMode === 'fullsize'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-amber-500/40'
              }`}
              title="Full viewport theater size"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Full Size</span>
            </button>

            <button
              type="button"
              aria-pressed={cssRotateLandscape}
              onClick={() => setCssRotateLandscape((v) => !v)}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 transition ${
                cssRotateLandscape
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-emerald-500/40'
              }`}
              title="Rotate player 90 degrees inside portrait screen"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rotate 90°</span>
            </button>

            <a
              href={`https://www.youtube.com/watch?v=${videoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-slate-900 text-slate-400 hover:text-white border border-slate-800 flex items-center justify-center"
              aria-label="Open video on YouTube"
            >
              <ExternalLink className="w-4 h-4" />
            </a>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Close workout player"
              className="min-h-[36px] min-w-[36px] p-2 rounded-xl bg-slate-900 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-800 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Video Stage */}
        <div
          ref={stageRef}
          className={`relative bg-black flex-shrink-0 ${
            cssRotateLandscape
              ? 'workout-css-landscape'
              : layoutMode === 'fullsize'
                ? 'flex-1 min-h-[56vh]'
                : 'w-full aspect-video'
          }`}
        >
          {hasCustomMp4 ? (
            <video
              ref={mp4Ref}
              src={dayPlan.customVideoUrl}
              controls
              playsInline
              autoPlay={autoplay}
              className="w-full h-full object-contain bg-black"
              onPlay={() => setIsPlaying(true)}
              onPlaying={() => setIsPlaying(true)}
              onWaiting={() => setIsPlaying(false)}
              onStalled={() => setIsPlaying(false)}
              onPause={() => {
                setIsPlaying(false);
                flushProgressRef.current?.();
              }}
              onEnded={() => {
                setIsPlaying(false);
                flushProgressRef.current?.({ isEnded: true });
              }}
              onLoadedMetadata={(e) => {
                const dur = Math.floor(e.currentTarget.duration || 0);
                if (dur > 30) {
                  setVideoDurationSec(dur);
                  durationRef.current = dur;
                }
                const resumeSec = resolveResumeStartSec(lastPosRef.current, dur);
                if (resumeSec > 0) {
                  e.currentTarget.currentTime = resumeSec;
                }
              }}
            />
          ) : (
            <div ref={ytHostRef} className="w-full h-full" />
          )}

          {!playerReady && !hasCustomMp4 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 text-slate-300 gap-2 pointer-events-none">
              <Play className="w-8 h-8 text-amber-400 animate-pulse" />
              <span className="text-xs font-semibold">Loading {dayPlan.focus}…</span>
            </div>
          )}

          {isMutedBanner && (
            <div className="absolute inset-x-0 bottom-4 flex justify-center px-4 z-20">
              <button
                type="button"
                onClick={handleUnmuteAndLandscape}
                className="px-4 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-xl shadow-amber-500/30 flex items-center gap-2"
              >
                <Volume2 className="w-4 h-4" />
                <span>Tap for Sound + Fullscreen Landscape</span>
              </button>
            </div>
          )}

          {cssRotateLandscape && (
            <button
              type="button"
              onClick={() => setCssRotateLandscape(false)}
              className="absolute top-3 right-3 z-30 px-3 py-1.5 rounded-full bg-black/75 text-white border border-white/20 text-xs font-bold"
            >
              Exit 90° View
            </button>
          )}
        </div>

        {/* Live Tracking HUD & Notes */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 bg-[#090f1e]">
          <div className="sr-only" aria-live="polite">
            {announcement}
          </div>

          {announcement && (
            <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-xs font-bold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>{announcement}</span>
            </div>
          )}

          {/* Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                Active Playback
              </span>
              <div className="text-lg font-black text-white flex items-center gap-1.5 mt-0.5">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>{formatClock(activeSeconds)}</span>
              </div>
              <span className="text-[11px] text-slate-400">{activeMins} of {targetMins} min</span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                {sparkGoalOnly || sparkRemaining > 0 ? '5-Min Spark Goal' : 'Completion'}
              </span>
              <div className="text-lg font-black text-amber-300 mt-0.5">
                {sparkRemaining > 0 ? `${formatClock(sparkRemaining)} left` : `${liveMilestone.completionPct}%`}
              </div>
              <span className="text-[11px] text-slate-400">
                {sparkRemaining > 0 ? 'Unlocks streak win' : 'Momentum locked in'}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                Session Status
              </span>
              <div className="text-sm font-extrabold text-emerald-300 mt-1 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {liveMilestone.status === 'completed'
                    ? 'Completed'
                    : liveMilestone.status === 'spark_5min'
                      ? '5-Min Spark'
                      : liveMilestone.status === 'in_progress'
                        ? 'In Progress'
                        : 'Ready'}
                </span>
              </div>
              <span className="text-[11px] text-slate-400">+{xpRef.current || liveMilestone.targetXp} XP</span>
            </div>

            <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800 flex flex-col justify-between">
              <button
                type="button"
                disabled={activeSeconds < 300 || liveMilestone.status === 'completed' || saving}
                onClick={() => flushProgress({ forceComplete: true })}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition"
              >
                <Award className="w-4 h-4" />
                <span>
                  {liveMilestone.status === 'completed'
                    ? 'Completed ✓'
                    : activeSeconds >= 300
                      ? 'Mark Finished'
                      : '5m to unlock'}
                </span>
              </button>
              <span className="text-[10px] text-slate-500 text-center mt-1">
                {isFullscreen ? 'Landscape Fullscreen Active' : 'Auto-saves every 10s'}
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1">
            <div className="h-2.5 w-full bg-slate-900 rounded-full overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-400 transition-all duration-500"
                style={{ width: `${liveMilestone.completionPct}%` }}
              />
            </div>
          </div>

          {/* Session Note */}
          <div className="flex flex-col sm:flex-row gap-2">
            <label htmlFor={`${titleId}-note`} className="sr-only">
              Dumbbell weights or session notes
            </label>
            <input
              id={`${titleId}-note`}
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Quick note (e.g., 7.5kg dumbbells felt strong, good energy today)"
              className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-200 placeholder-slate-500 focus:border-amber-500/50 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => flushProgress()}
              disabled={saving}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold border border-slate-700 transition"
            >
              {saving ? 'Saving…' : 'Save Log'}
            </button>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Playback tip: YouTube embeds use privacy-enhanced mode (<code className="text-slate-400">youtube-nocookie.com</code>). Mid-video YouTube ads depend on whether Chrome on your phone is signed into YouTube Premium—or attach a direct MP4 link in Routine Settings.
          </p>
        </div>
      </div>
    </dialog>
  );
}
