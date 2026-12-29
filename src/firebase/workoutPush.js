import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import app from './config';
import { saveWorkoutConfig } from './workoutService';
import { getIstDateKey, shiftDateKey, WORKOUT_ROUTINE_SEED } from '../utils/workoutSchedule';
import { planCalendarSyncOperations } from '../utils/workoutStateHelpers';

export async function registerWorkoutPush(userId, customVapidKey = '') {
  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    throw new Error('This browser does not support Web Push notifications.');
  }

  const supported = await isSupported().catch(() => false);
  if (!supported) {
    throw new Error('Firebase Web Messaging is unavailable in this browser context. Use Google Calendar Sync for phone alerts.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was denied. Allow notifications in Chrome site settings or use Google Calendar alerts.');
  }

  const swRegistration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;

  const messaging = getMessaging(app);
  const options = {
    serviceWorkerRegistration: swRegistration
  };
  if (customVapidKey && customVapidKey.trim()) {
    options.vapidKey = customVapidKey.trim();
  }

  const token = await getToken(messaging, options);
  if (!token) {
    throw new Error('Could not obtain a push token for this device.');
  }

  if (userId) {
    await saveWorkoutConfig(userId, {
      reminderSettings: {
        fcmToken: token,
        fcmUpdatedAt: new Date().toISOString(),
        ...(customVapidKey?.trim() ? { vapidKey: customVapidKey.trim() } : {})
      }
    });
  }

  return { token, swRegistration };
}

export async function listenForegroundPush(onPayload) {
  if (typeof window === 'undefined') return () => {};
  const supported = await isSupported().catch(() => false);
  if (!supported) return () => {};
  const messaging = getMessaging(app);
  return onMessage(messaging, (payload) => {
    onPayload?.(payload);
  });
}

export async function showLocalWorkoutNotification(title, body, dayKey = 'today') {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const targetUrl = `/?tab=workout&day=${encodeURIComponent(dayKey)}&autoplay=1&layout=landscape&source=notification`;
  const sparkUrl = `/?tab=workout&day=${encodeURIComponent(dayKey)}&autoplay=1&layout=landscape&spark=1&source=notification`;

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js') || await navigator.serviceWorker.ready;
      if (reg?.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: '/lifeos-icon.svg',
          badge: '/lifeos-icon.svg',
          tag: `lifeos-workout-${dayKey}`,
          renotify: true,
          data: {
            url: targetUrl,
            sparkUrl,
            snoozeUrl: '/?tab=workout&action=snooze15&source=notification',
            dayKey
          },
          actions: [
            { action: 'start', title: 'Start Landscape' },
            { action: 'spark5', title: '5-Min Spark' },
            { action: 'snooze15', title: 'Snooze 15m' }
          ]
        });
        return true;
      }
    } catch (err) {
      console.warn('Service worker notification failed, falling back:', err);
    }
  }

  new Notification(title, { body, icon: '/lifeos-icon.svg', tag: `lifeos-workout-${dayKey}` });
  return true;
}

export async function syncWorkoutCalendarWeek({
  accessToken,
  routine = WORKOUT_ROUTINE_SEED,
  adaptiveTargetTime = '08:00',
  sundayReminderMode = 'gentle_optional',
  appOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://tusharraut.web.app'
}) {
  if (!accessToken) {
    throw new Error('Connect Google Calendar first to sync morning workout alerts.');
  }

  const todayKey = getIstDateKey();
  const timeMin = `${todayKey}T00:00:00+05:30`;
  const endDateKey = shiftDateKey(todayKey, 7);
  const timeMax = `${endDateKey}T23:59:59+05:30`;

  const listUrl =
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&maxResults=50` +
    `&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}` +
    `&q=${encodeURIComponent('LifeOS')}`;

  const listRes = await fetch(listUrl, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const listJson = await listRes.json();
  if (!listRes.ok) {
    throw new Error(listJson?.error?.message || 'Could not inspect Google Calendar events.');
  }

  const existingByDate = {};
  for (const item of listJson.items || []) {
    const taggedDate = item?.extendedProperties?.private?.lifeosWorkoutDate;
    if (taggedDate) existingByDate[taggedDate] = item;
  }

  const ops = planCalendarSyncOperations({
    todayKey,
    routine,
    adaptiveTargetTime,
    sundayReminderMode,
    existingByDate,
    appOrigin
  });

  let createdCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;

  for (const op of ops) {
    if (op.action === 'delete') {
      const delRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(op.eventId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` }
        }
      );
      if (!delRes.ok && delRes.status !== 404 && delRes.status !== 410) {
        const errJson = await delRes.json().catch(() => ({}));
        throw new Error(errJson?.error?.message || 'Could not remove disabled Sunday workout alert.');
      }
      deletedCount++;
    } else if (op.action === 'patch') {
      const patchRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(op.eventId)}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(op.payload)
        }
      );
      if (!patchRes.ok) {
        const errJson = await patchRes.json().catch(() => ({}));
        throw new Error(errJson?.error?.message || 'Could not update Google Calendar workout event.');
      }
      updatedCount++;
    } else if (op.action === 'create') {
      const createRes = await fetch(
        'https://www.googleapis.com/calendar/v3/calendars/primary/events',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(op.payload)
        }
      );
      if (!createRes.ok) {
        const errJson = await createRes.json().catch(() => ({}));
        throw new Error(errJson?.error?.message || 'Could not create Google Calendar workout event.');
      }
      createdCount++;
    }
  }

  return { createdCount, updatedCount, deletedCount };
}
