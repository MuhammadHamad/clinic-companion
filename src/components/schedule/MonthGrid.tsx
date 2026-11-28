import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/format';
import type { Appointment, AppointmentStatus } from '@/types';
import { fromIsoDay, isoDay, monthDays } from './helpers';

const DOT: Record<AppointmentStatus, string> = {
  scheduled: 'bg-status-scheduled',
  confirmed: 'bg-status-confirmed',
  completed: 'bg-status-completed',
  cancelled: 'bg-muted-foreground/50',
  no_show: 'bg-status-no-show',
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Appointments listed in a day before "+N more". */
const MAX_LISTED = 3;

interface MonthGridProps {
  /** Any day in the month to show. */
  month: Date;
  /** Appointments to show (cancelled ones already left out unless asked for). */
  appointments: Appointment[];
  patientName: (appointment: Appointment) => string;
  /** Phones: each day shows how many are booked instead of the list. */
  compact?: boolean;
  /** A click on a day opens it in the day view. */
  onPickDay: (day: string) => void;
  onOpen: (appointment: Appointment) => void;
}

export function MonthGrid({ month, appointments, patientName, compact = false, onPickDay, onOpen }: MonthGridProps) {
  const days = useMemo(() => monthDays(month), [month]);
  const monthIndex = month.getMonth();
  const today = isoDay(new Date());

  const byDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const a of appointments) {
      const list = map.get(a.appointment_date);
      if (list) list.push(a);
      else map.set(a.appointment_date, [a]);
    }
    for (const list of map.values()) list.sort((x, y) => x.start_time.localeCompare(y.start_time));
    return map;
  }, [appointments]);

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="grid grid-cols-7 border-b border-border bg-muted/40" aria-hidden="true">
        {WEEKDAYS.map((w) => (
          <div key={w} className="px-2 py-2 text-center text-xs font-medium text-muted-foreground sm:text-left">
            {compact ? w.slice(0, 1) : w}
          </div>
        ))}
      </div>

      <ul className="grid grid-cols-7" aria-label={month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}>
        {days.map((day, index) => {
          const date = fromIsoDay(day);
          const inMonth = date.getMonth() === monthIndex;
          const list = byDay.get(day) || [];
          const isToday = day === today;
          const isPast = day < today;
          const dayLabel = date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
          const countLabel = list.length === 0 ? 'nothing booked' : `${list.length} ${list.length === 1 ? 'appointment' : 'appointments'}`;
          const cellClass = cn(
            'min-w-0 border-border',
            index % 7 !== 6 && 'border-r',
            index < days.length - 7 && 'border-b',
            !inMonth && 'bg-muted/30',
          );
          const number = (
            <span
              className={cn(
                'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-medium',
                isToday
                  ? 'bg-primary text-primary-foreground'
                  : inMonth
                    ? isPast
                      ? 'text-muted-foreground'
                      : 'text-foreground'
                    : 'text-muted-foreground/60',
              )}
            >
              {date.getDate()}
            </span>
          );

          if (compact) {
            return (
              <li key={day} className={cellClass}>
                <button
                  type="button"
                  onClick={() => onPickDay(day)}
                  aria-label={`${dayLabel}: ${countLabel}`}
                  aria-current={isToday ? 'date' : undefined}
                  className="flex h-16 w-full flex-col items-center gap-1 pt-1.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  {number}
                  {list.length > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 text-[11px] font-semibold leading-4',
                        inMonth ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {list.length}
                    </span>
                  )}
                </button>
              </li>
            );
          }

          return (
            <li key={day} className={cn(cellClass, 'flex min-h-[7.5rem] flex-col p-1.5')}>
              <button
                type="button"
                onClick={() => onPickDay(day)}
                aria-label={`Open ${dayLabel}: ${countLabel}`}
                aria-current={isToday ? 'date' : undefined}
                className="-m-0.5 self-start rounded-full p-0.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {number}
              </button>
              <div className="mt-1 min-w-0 space-y-0.5">
                {list.slice(0, MAX_LISTED).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onOpen(a)}
                    title={`${formatTime(a.start_time)} ${patientName(a)} · ${a.appointment_type}`}
                    className={cn(
                      'flex w-full min-w-0 items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      a.status === 'cancelled' && 'text-muted-foreground line-through',
                      !inMonth && 'opacity-60',
                    )}
                  >
                    <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT[a.status])} aria-hidden="true" />
                    <span className="shrink-0 tabular-nums text-muted-foreground">{formatTime(a.start_time)}</span>
                    <span className="min-w-0 truncate font-medium text-foreground">{patientName(a)}</span>
                  </button>
                ))}
                {list.length > MAX_LISTED && (
                  <button
                    type="button"
                    onClick={() => onPickDay(day)}
                    className="w-full rounded px-1 py-0.5 text-left text-xs font-medium text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    +{list.length - MAX_LISTED} more
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
