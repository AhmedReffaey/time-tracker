/**
 * Local reminders (Expo Notifications):
 *  • 15 min before each upcoming shift
 *  • when a statutory break becomes due while clocked in
 * Local notifications need no push token, so they also work in Expo Go.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { ShiftDto } from '@/api/types';
import { formatTime } from './format';

const ENABLED_KEY = 'tt.notifications';
const CHANNEL_ID = 'reminders';
const SHIFT_LEAD_MINUTES = 15;
const MAX_SHIFT_REMINDERS = 20;

type ReminderKind = 'shift' | 'break';

let configured: Promise<void> | null = null;

/**
 * Sets the foreground handler and creates the Android channel. Awaited before asking for
 * permission: on Android 13+ the system prompt only appears once a channel exists.
 */
function configure(): Promise<void> {
  configured ??= configureOnce();
  return configured;
}

async function configureOnce(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Shift & break reminders',
      // eslint-disable-next-line import/namespace -- re-exported enum the import plugin can't follow
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#5B5BD6',
    }).catch(() => undefined);
  }
}

export async function notificationsEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(ENABLED_KEY).catch(() => null)) !== 'off';
}

export async function setNotificationsEnabled(enabled: boolean): Promise<boolean> {
  if (enabled) {
    const granted = await ensurePermission();
    if (!granted) return false;
  }
  await AsyncStorage.setItem(ENABLED_KEY, enabled ? 'on' : 'off');
  if (!enabled) await cancelAllReminders();
  return enabled;
}

export async function ensurePermission(): Promise<boolean> {
  try {
    await configure();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

async function canSchedule(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (!(await notificationsEnabled())) return false;
  return ensurePermission();
}

/**
 * Runs reminder updates one after another. Each update is "cancel old → schedule new";
 * interleaving two of them (e.g. two quick refetches) would leave duplicate reminders.
 */
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function cancelKind(kind: ReminderKind) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as { kind?: string } | undefined)?.kind === kind)
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

async function schedule(kind: ReminderKind, title: string, body: string, date: Date) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, data: { kind }, sound: true },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
    },
  });
}

/** Replaces all shift reminders with one per upcoming shift. */
export function syncShiftReminders(shifts: readonly ShiftDto[]): Promise<void> {
  return serialized(() => syncShiftRemindersNow(shifts));
}

async function syncShiftRemindersNow(shifts: readonly ShiftDto[]): Promise<void> {
  try {
    if (!(await canSchedule())) return;
    await cancelKind('shift');
    const now = Date.now();
    const upcoming = shifts
      .filter((s) => s.status === 'scheduled')
      .map((s) => ({ shift: s, at: new Date(new Date(s.plannedStart).getTime() - SHIFT_LEAD_MINUTES * 60_000) }))
      .filter(({ at }) => at.getTime() > now + 30_000)
      .slice(0, MAX_SHIFT_REMINDERS);

    for (const { shift, at } of upcoming) {
      await schedule(
        'shift',
        `Your shift starts in ${SHIFT_LEAD_MINUTES} min`,
        `${formatTime(shift.plannedStart)} – ${formatTime(shift.plannedEnd)} · ${shift.location}`,
        at,
      );
    }
  } catch {
    // reminders are best-effort
  }
}

/** Schedules the "break due" reminder `minutesUntilDue` from now (replacing any previous one). */
export function scheduleBreakReminder(minutesUntilDue: number, requiredBreakMinutes: number): Promise<void> {
  return serialized(() => scheduleBreakReminderNow(minutesUntilDue, requiredBreakMinutes));
}

async function scheduleBreakReminderNow(minutesUntilDue: number, requiredBreakMinutes: number): Promise<void> {
  try {
    if (!(await canSchedule())) return;
    await cancelKind('break');
    // a few minutes of warning before the rule kicks in
    const leadMinutes = Math.min(10, Math.max(0, minutesUntilDue - 1));
    const at = new Date(Date.now() + (minutesUntilDue - leadMinutes) * 60_000);
    if (at.getTime() <= Date.now() + 30_000) return;
    await schedule(
      'break',
      'Time for a break',
      `Take a ${requiredBreakMinutes} min break within ${leadMinutes || 1} min to meet the break rules.`,
      at,
    );
  } catch {
    // best-effort
  }
}

export function cancelBreakReminder(): Promise<void> {
  return serialized(async () => {
    try {
      if (Platform.OS === 'web') return;
      await cancelKind('break');
    } catch {
      // best-effort
    }
  });
}

export function cancelAllReminders(): Promise<void> {
  return serialized(async () => {
    try {
      if (Platform.OS === 'web') return;
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {
      // best-effort
    }
  });
}
