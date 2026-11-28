import type { Appointment, AppointmentType } from '@/types';

/** Minutes since midnight from "HH:MM" (or "HH:MM:SS"). NaN when it is not a time. */
export const toMinutes = (time: string) => {
  const [h, m] = String(time || '')
    .split(':')
    .map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
};

/** "HH:MM" from minutes since midnight. */
export const fromMinutes = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export const addMinutes = (time: string, minutes: number) => fromMinutes(toMinutes(time) + minutes);

/** "YYYY-MM-DD" for a date, in local time. */
export const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** A local date from "YYYY-MM-DD" (midday, so a time-zone shift can never move it to another day). */
export const fromIsoDay = (value: string) => new Date(`${value}T12:00:00`);

export const shiftDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/** Monday of the week that holds the date (weeks run Monday to Sunday here). */
export const startOfWeek = (date: Date) => shiftDays(date, -((date.getDay() + 6) % 7));

/** True when the start of this slot is still ahead of now. */
export const isFuture = (day: string, time: string) => new Date(`${day}T${time}:00`).getTime() > Date.now();

/** The start times offered for a booking: every half hour from 6 AM. (Earlier slots only lengthened the list.) */
export const HALF_HOURS = Array.from({ length: 48 }, (_, i) => fromMinutes(i * 30)).filter((t) => t >= '06:00');

export const DURATIONS = [
  { value: 15, label: '15 minutes' },
  { value: 30, label: '30 minutes' },
  { value: 45, label: '45 minutes' },
  { value: 60, label: '1 hour' },
  { value: 90, label: '1½ hours' },
  { value: 120, label: '2 hours' },
];

export const APPOINTMENT_TYPES: AppointmentType[] = ['Checkup', 'Cleaning', 'Filling', 'Root Canal', 'Extraction', 'Crown', 'Other'];

/** Cancelled appointments free their time; everything else holds it. */
export const holdsTime = (a: Appointment) => a.status !== 'cancelled';

/** The appointment that already uses part of this time, if any. Two ranges overlap when each starts before the other ends. */
export const findClash = (appointments: Appointment[], day: string, start: string, end: string, ignoreId?: string) =>
  appointments.find((a) => a.id !== ignoreId && a.appointment_date === day && holdsTime(a) && start < a.end_time && end > a.start_time);

/**
 * Side-by-side columns for appointments that overlap on one day (normally only a cancelled one under a new booking).
 * Returns, for each appointment id, its column and how many columns its group needs.
 */
export const layoutColumns = (appointments: Appointment[]) => {
  const sorted = [...appointments].sort((a, b) => a.start_time.localeCompare(b.start_time) || b.end_time.localeCompare(a.end_time));
  const result = new Map<string, { column: number; columns: number }>();
  let group: Appointment[] = [];
  let groupEnd = '';
  let columnEnds: string[] = [];

  const closeGroup = () => {
    for (const a of group) {
      const entry = result.get(a.id);
      if (entry) entry.columns = columnEnds.length;
    }
    group = [];
    columnEnds = [];
  };

  for (const a of sorted) {
    if (group.length > 0 && a.start_time >= groupEnd) closeGroup();
    let column = columnEnds.findIndex((end) => end <= a.start_time);
    if (column === -1) {
      column = columnEnds.length;
      columnEnds.push(a.end_time);
    } else {
      columnEnds[column] = a.end_time;
    }
    result.set(a.id, { column, columns: 1 });
    group.push(a);
    groupEnd = group.length === 1 ? a.end_time : a.end_time > groupEnd ? a.end_time : groupEnd;
  }
  closeGroup();
  return result;
};

/** The days a month view shows: whole weeks, Monday first, from the week of the 1st to the week of the last day. */
export const monthDays = (anyDayInMonth: Date) => {
  const first = new Date(anyDayInMonth.getFullYear(), anyDayInMonth.getMonth(), 1, 12);
  const last = new Date(anyDayInMonth.getFullYear(), anyDayInMonth.getMonth() + 1, 0, 12);
  const end = isoDay(shiftDays(startOfWeek(last), 6));
  const days: string[] = [];
  for (let d = startOfWeek(first); isoDay(d) <= end; d = shiftDays(d, 1)) days.push(isoDay(d));
  return days;
};
