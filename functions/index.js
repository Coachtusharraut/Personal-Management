const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const messaging = admin.messaging();

function getIstParts(date = new Date()) {
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);

  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short'
  })
    .format(date)
    .toLowerCase()
    .slice(0, 3);

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);

  const rawHour = Number(timeParts.find((p) => p.type === 'hour')?.value || 0);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(timeParts.find((p) => p.type === 'minute')?.value || 0);
  return { dateKey, dayKey: weekday, minuteOfDay: hour * 60 + minute };
}

function parseMinutesFromHHMM(hhmm, fallbackMinutes = 480) {
  if (typeof hhmm !== 'string' || !hhmm.includes(':')) return fallbackMinutes;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallbackMinutes;
  const total = h * 60 + m;
  return total >= 0 && total < 1440 ? total : fallbackMinutes;
}

exports.dispatchMorningWorkoutPush = onSchedule(
  {
    schedule: '*/5 6-10 * * *',
    timeZone: 'Asia/Kolkata',
    region: 'asia-south1'
  },
  async () => {
    const now = new Date();
    const { dateKey, dayKey, minuteOfDay } = getIstParts(now);

    const configs = await db.collectionGroup('workout_meta').get();
    for (const cfgDoc of configs.docs) {
      if (cfgDoc.id !== 'config') continue;
      const uid = cfgDoc.ref.parent.parent?.id;
      if (!uid) continue;

      try {
        const cfg = cfgDoc.data() || {};
        const settings = cfg.reminderSettings || {};
        if (!settings.enabled || !settings.fcmToken) continue;
        if (settings.snoozedUntil && new Date(settings.snoozedUntil).getTime() > now.getTime()) continue;

        const logSnap = await db.doc(`users/${uid}/workout_logs/${dateKey}`).get();
        const log = logSnap.exists ? logSnap.data() : null;
        if (log && ['in_progress', 'spark_5min', 'completed', 'rest_day', 'skipped_recovered'].includes(log.status)) {
          continue;
        }

        const startMin = parseMinutesFromHHMM(settings.windowStart, 480);
        const endMin = Math.max(startMin, parseMinutesFromHHMM(settings.windowEnd, 540));
        const targetMin = Math.max(
          startMin,
          Math.min(endMin, parseMinutesFromHHMM(settings.adaptiveTargetTime || settings.windowStart, startMin))
        );
        if (minuteOfDay < targetMin || minuteOfDay > endMin) continue;

        const dayPlan = (cfg.routine || []).find((r) => r.dayKey === dayKey);
        if (!dayPlan) continue;
        if (dayPlan.isRestDay && settings.sundayReminderMode === 'silent') continue;

        const maxNudges = Math.max(1, Math.min(3, Number(settings.maxNudgesPerMorning || 3)));
        const sentToday = settings.lastNudgeDate === dateKey ? Number(settings.nudgeCountToday || 0) : 0;
        if (sentToday >= (dayPlan.isRestDay ? 1 : maxNudges)) continue;

        const lastSentAt = settings.lastNudgeSentAt ? new Date(settings.lastNudgeSentAt).getTime() : 0;
        if (sentToday > 0 && now.getTime() - lastSentAt < 18 * 60 * 1000) continue;

        const targetUrl = `/?tab=workout&day=${encodeURIComponent(dayKey)}&autoplay=1&layout=landscape&source=notification`;
        await messaging.send({
          token: settings.fcmToken,
          data: {
            title: dayPlan.isRestDay
              ? 'Happy Sunday Rest Day 🌿'
              : `${dayPlan.focus} (${dayPlan.durationMinutes} min) 💪`,
            body: dayPlan.isRestDay
              ? 'Recovery builds strength. Tap only if you feel like 20 min of Gentle Yoga.'
              : `${dayPlan.instructor} is queued in landscape. Even 5 minutes locks in your streak!`,
            dayKey,
            url: targetUrl,
            sparkUrl: `/?tab=workout&day=${encodeURIComponent(dayKey)}&autoplay=1&layout=landscape&spark=1&source=notification`,
            tag: `lifeos-workout-${dayKey}`
          }
        });

        await cfgDoc.ref.set(
          {
            reminderSettings: {
              ...settings,
              lastNudgeDate: dateKey,
              nudgeCountToday: sentToday + 1,
              lastNudgeSentAt: now.toISOString()
            }
          },
          { merge: true }
        );
      } catch (err) {
        console.error(`Failed workout push dispatch for user ${uid}:`, err);
        const code = err?.code || '';
        if (code === 'messaging/registration-token-not-registered' || code === 'messaging/invalid-registration-token') {
          await cfgDoc.ref.set({ reminderSettings: { fcmToken: null } }, { merge: true }).catch(() => {});
        }
      }
    }
  }
);
