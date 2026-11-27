import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/format';
import type { Appointment, AppointmentStatus } from '@/types';
import { fromIsoDay, fromMinutes, isFuture, isoDay, layoutColumns, toMinutes } from './helpers';

/** Height of one minute on the grid. An hour is 72px: enough for name, type and time in a half-hour visit. */
const PX_PER_MIN = 1.2;

const STATUS_STYLE: Record<AppointmentStatus, string> = {
  scheduled: 'border-l-status-scheduled bg-status-scheduled/10',
  confirmed: 'border-l-status-confirmed bg-status-confirmed/10',
  completed: 'border-l-status-completed bg-status-completed/10',
  cancelled: 'border-l-border bg-muted text-muted-foreground line-through opacity-70',
  no_show: 'border-l-status-no-show bg-muted text-muted-foreground',
};

const STATUS_WORD: Record<AppointmentStatus, string> = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No show',
};

interface ScheduleGridProps {
  /** One day (day view) or seven (week view), as YYYY-MM-DD. */
  days: string[];
  appointments: Appointment[];
  /** First and last hour shown. */
  startHour: number;
  endHour: number;
  patientName: (appointment: Appointment) => string;
  onSlot: (day: string, time: string) => void;
  onOpen: (appointment: Appointment) => void;
  /** Week view: a click on a day's heading opens that day. */
  onPickDay?: (day: string) => void;
}

const nowMinutes = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

export function ScheduleGrid({ days, appointments, startHour, endHour, patientName, onSlot, onOpen, onPickDay }: ScheduleGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(nowMinutes);
  const today = isoDay(new Date());
  const startMin = startHour * 60;
  const endMin = endHour * 60;
  const height = (endMin - startMin) * PX_PER_MIN;
  const isWeek = days.length > 1;

  // The red "now" line moves once a minute.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(nowMinutes()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const byDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const day of days) map.set(day, []);
    for (const a of appointments) map.get(a.appointment_date)?.push(a);
    return map;
  }, [appointments, days]);

  // Open on the part of the day that matters: now (today) or the first appointment.
  const dayKey = days.join(',');
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const firstStart = Math.min(...days.flatMap((d) => (byDay.get(d) || []).map((a) => toMinutes(a.start_time))).filter(Number.isFinite), Infinity);
    // Late in the evening "now" is past the last hour, so the first appointment is the better place to start.
    const nowInRange = days.includes(today) && now >= startMin && now <= endMin - 60;
    const target = nowInRange ? now - 60 : Number.isFinite(firstStart) ? firstStart - 30 : startMin + 60;
    el.scrollTop = Math.max(0, (target - startMin) * PX_PER_MIN);
    // Only when the days shown change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);

  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const halfHours = Array.from({ length: (endMin - startMin) / 30 }, (_, i) => startMin + i * 30);

  return (
    <div ref={scrollRef} className="max-h-[calc(100vh-14rem)] min-h-[24rem] overflow-auto rounded-xl border border-border bg-card">
      <div className={cn('relative', isWeek && 'min-w-[52rem]')}>
        {/* Day headings stay in view while the hours scroll. */}
        <div className="sticky top-0 z-20 flex border-b border-border bg-card">
          <div className="w-16 shrink-0" />
          {days.map((day) => {
            const date = fromIsoDay(day);
            const isToday = day === today;
            const count = (byDay.get(day) || []).filter((a) => a.status !== 'cancelled').length;
            const label = (
              <>
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {date.toLocaleDateString('en-GB', { weekday: 'short' })}
                </span>
                <span
                  className={cn(
                    'flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-sm font-semibold',
                    isToday ? 'bg-primary text-primary-foreground' : 'text-foreground',
                  )}
                >
                  {date.getDate()}
                </span>
                {isWeek && <span className="text-[11px] text-muted-foreground">{count === 0 ? 'Free' : `${count} booked`}</span>}
              </>
            );
            return (
              <div key={day} className="flex-1 border-l border-border first:border-l-0">
                {isWeek && onPickDay ? (
                  <button
                    type="button"
                    onClick={() => onPickDay(day)}
                    className="flex w-full flex-col items-center gap-0.5 py-2 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    aria-label={`Open ${date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`}
                  >
                    {label}
                  </button>
                ) : (
                  <div className="flex flex-col items-center gap-0.5 py-2">{label}</div>
                )}
              </div>
            );
          })}
        </div>

        <div className="relative flex" style={{ height }}>
          {/* Hour labels */}
          <div className="relative w-16 shrink-0" aria-hidden="true">
            {hours.map((h) => (
              <div
                key={h}
                className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground"
                style={{ top: (h * 60 - startMin) * PX_PER_MIN }}
              >
                {h === startHour ? '' : formatTime(fromMinutes(h * 60))}
              </div>
            ))}
          </div>

          {days.map((day) => {
            const dayAppointments = byDay.get(day) || [];
            const columns = layoutColumns(dayAppointments);
            const dateLabel = fromIsoDay(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
            return (
              <div key={day} className="relative flex-1 border-l border-border first:border-l-0">
                {/* Hour and half-hour lines */}
                {halfHours.map((m) => (
                  <div
                    key={m}
                    aria-hidden="true"
                    className={cn('absolute inset-x-0 border-t', m % 60 === 0 ? 'border-border' : 'border-dashed border-border/60')}
                    style={{ top: (m - startMin) * PX_PER_MIN }}
                  />
                ))}

                {/* Empty half hours ahead of now: a click books them. */}
                {halfHours.map((m) => {
                  const time = fromMinutes(m);
                  if (!isFuture(day, time)) return null;
                  return (
                    <button
                      key={`slot-${m}`}
                      type="button"
                      onClick={() => onSlot(day, time)}
                      aria-label={`Book ${dateLabel} at ${formatTime(time)}`}
                      className="group absolute inset-x-0.5 flex items-start rounded-md px-1.5 pt-0.5 text-left text-[11px] text-transparent transition-colors hover:bg-primary/5 hover:text-primary focus-visible:bg-primary/5 focus-visible:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      style={{ top: (m - startMin) * PX_PER_MIN + 1, height: 30 * PX_PER_MIN - 2 }}
                    >
                      <Plus className="mr-0.5 mt-0.5 h-3 w-3" aria-hidden="true" />
                      {formatTime(time)}
                    </button>
                  );
                })}

                {/* Past days and earlier today are shaded. */}
                {(day < today || day === today) && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 bg-muted/40"
                    style={{ height: day < today ? height : Math.max(0, Math.min(height, (now - startMin) * PX_PER_MIN)) }}
                  />
                )}

                {dayAppointments.map((a) => {
                  const start = toMinutes(a.start_time);
                  const end = toMinutes(a.end_time);
                  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
                  const top = (Math.max(start, startMin) - startMin) * PX_PER_MIN;
                  const blockHeight = Math.max(18, (Math.min(end, endMin) - Math.max(start, startMin)) * PX_PER_MIN - 2);
                  const place = columns.get(a.id) || { column: 0, columns: 1 };
                  const width = 100 / place.columns;
                  const unmarked = (a.status === 'scheduled' || a.status === 'confirmed') && (day < today || (day === today && end <= now));
                  const name = patientName(a);
                  const roomy = blockHeight >= 40;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onOpen(a)}
                      aria-label={`${name}, ${formatTime(a.start_time)} to ${formatTime(a.end_time)}, ${a.appointment_type}, ${unmarked ? 'not marked' : STATUS_WORD[a.status]}`}
                      className={cn(
                        'absolute z-10 overflow-hidden rounded-md border border-l-4 border-border px-1.5 py-0.5 text-left text-xs text-foreground shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        STATUS_STYLE[a.status],
                        unmarked && 'border-l-warning bg-warning/10',
                      )}
                      style={{ top: top + 1, height: blockHeight, left: `calc(${place.column * width}% + 2px)`, width: `calc(${width}% - 4px)` }}
                    >
                      <span className={cn('block truncate font-semibold', !roomy && 'inline')}>{name}</span>
                      {roomy ? (
                        <>
                          <span className="block truncate text-muted-foreground">
                            {formatTime(a.start_time)} · {a.appointment_type}
                          </span>
                          {unmarked && <span className="block truncate font-medium text-warning">Not marked</span>}
                        </>
                      ) : (
                        <span className="text-muted-foreground"> · {formatTime(a.start_time)}</span>
                      )}
                    </button>
                  );
                })}

                {day === today && now >= startMin && now <= endMin && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-destructive"
                    style={{ top: (now - startMin) * PX_PER_MIN }}
                  >
                    <span className="absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-destructive" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
