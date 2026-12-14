import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarPlus, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { AppointmentSheet } from '@/components/schedule/AppointmentSheet';
import { BookingSheet, type BookingStart } from '@/components/schedule/BookingSheet';
import { ScheduleGrid } from '@/components/schedule/ScheduleGrid';
import { MonthGrid } from '@/components/schedule/MonthGrid';
import { fromIsoDay, isoDay, monthDays, shiftDays, startOfWeek, toMinutes } from '@/components/schedule/helpers';
import { useAppointments, usePatients } from '@/hooks';
import { useIsMobile } from '@/hooks/ui/use-mobile';
import { cn } from '@/lib/utils';
import type { Appointment } from '@/types';

type View = 'day' | 'week' | 'month';

/** The hours shown unless an appointment falls outside them. */
const DEFAULT_START = 8;
const DEFAULT_END = 22;

export default function Appointments() {
  const { appointments, isLoading, isRefreshing, createAppointment, updateAppointmentStatus, rescheduleAppointment, deleteAppointment } =
    useAppointments();
  const { patients, createPatient } = usePatients();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  // Week is the default; phones show a day instead, since seven columns do not fit.
  const [view, setView] = useState<View>('week');
  const [anchor, setAnchor] = useState(() => {
    const requested = searchParams.get('date');
    return requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? fromIsoDay(requested) : new Date();
  });
  const [booking, setBooking] = useState<{ open: boolean; start: BookingStart }>({ open: false, start: { day: isoDay(new Date()) } });
  const [openId, setOpenId] = useState<string | null>(null);
  // Cancelled visits are hidden by default: they would cover the time they freed.
  const [showCancelled, setShowCancelled] = useState(false);

  const effectiveView: View = isMobile && view === 'week' ? 'day' : view;
  const today = isoDay(new Date());

  const days = useMemo(() => {
    if (effectiveView === 'day') return [isoDay(anchor)];
    if (effectiveView === 'month') return monthDays(anchor);
    const monday = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => isoDay(shiftDays(monday, i)));
  }, [anchor, effectiveView]);
  // The month view also shows the edges of the months around it; the totals count only the month itself.
  const countedDays = useMemo(
    () => (effectiveView === 'month' ? days.filter((d) => fromIsoDay(d).getMonth() === anchor.getMonth()) : days),
    [days, effectiveView, anchor],
  );

  const inRange = useMemo(() => {
    const wanted = new Set(days);
    return appointments.filter((a) => wanted.has(a.appointment_date));
  }, [appointments, days]);
  const shown = useMemo(() => (showCancelled ? inRange : inRange.filter((a) => a.status !== 'cancelled')), [inRange, showCancelled]);
  const counted = useMemo(() => {
    const wanted = new Set(countedDays);
    return inRange.filter((a) => wanted.has(a.appointment_date));
  }, [inRange, countedDays]);
  const cancelledCount = counted.filter((a) => a.status === 'cancelled').length;

  // Wider than the usual hours when an appointment is earlier or later.
  const [startHour, endHour] = useMemo(() => {
    let start = DEFAULT_START;
    let end = DEFAULT_END;
    for (const a of shown) {
      const s = toMinutes(a.start_time);
      const e = toMinutes(a.end_time);
      if (Number.isFinite(s)) start = Math.min(start, Math.floor(s / 60));
      if (Number.isFinite(e)) end = Math.max(end, Math.ceil(e / 60));
    }
    return [Math.max(0, start), Math.min(24, end)];
  }, [shown]);

  const patientById = useMemo(() => new Map(patients.map((p) => [p.id, p] as const)), [patients]);
  const patientName = (a: Appointment) => {
    const p = a.patient || patientById.get(a.patient_id);
    return p ? `${p.first_name} ${p.last_name}`.trim() : 'Unknown patient';
  };

  const dateParam = searchParams.get('date');
  useEffect(() => {
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) setAnchor(fromIsoDay(dateParam));
  }, [dateParam]);

  // Links from other screens: ?book=<patient id> (from a patient's page), ?new=1 (from Today).
  const bookFor = searchParams.get('book');
  const wantsNew = searchParams.get('new') === '1';
  useEffect(() => {
    if (!bookFor && !wantsNew) return;
    setAnchor(new Date());
    setBooking({ open: true, start: { day: isoDay(new Date()), patientId: bookFor || undefined } });
    const next = new URLSearchParams(searchParams);
    next.delete('book');
    next.delete('new');
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookFor, wantsNew]);

  const step = (direction: 1 | -1) =>
    setAnchor((d) =>
      effectiveView === 'month'
        ? new Date(d.getFullYear(), d.getMonth() + direction, 1, 12)
        : shiftDays(d, direction * (effectiveView === 'day' ? 1 : 7)),
    );
  const unit = effectiveView === 'day' ? 'day' : effectiveView === 'week' ? 'week' : 'month';

  const title =
    effectiveView === 'day'
      ? anchor.toLocaleDateString(
          'en-GB',
          isMobile ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
        )
      : effectiveView === 'month'
        ? anchor.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
        : (() => {
          const first = fromIsoDay(days[0]);
          const last = fromIsoDay(days[6]);
          const sameMonth = first.getMonth() === last.getMonth();
          return `${first.toLocaleDateString('en-GB', { day: 'numeric', month: sameMonth ? undefined : 'short' })} to ${last.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
        })();

  const counts = useMemo(() => {
    const live = counted.filter((a) => a.status !== 'cancelled');
    const done = counted.filter((a) => a.status === 'completed').length;
    const unmarked = counted.filter(
      (a) =>
        (a.status === 'scheduled' || a.status === 'confirmed') &&
        (a.appointment_date < today || (a.appointment_date === today && a.end_time <= nowHHMM())),
    ).length;
    return { booked: live.length, done, unmarked };
  }, [counted, today]);

  const openBooking = (day: string, time?: string) => setBooking({ open: true, start: { day, time } });
  const opened = openId ? appointments.find((a) => a.id === openId) || null : null;

  const actions = (
    <Button onClick={() => openBooking(countedDays.includes(today) || countedDays[0] < today ? today : countedDays[0])}>
      <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
      New appointment
    </Button>
  );

  return (
    <div className="min-h-screen">
      <Header title="Schedule" subtitle="Click a free time to book it, or an appointment to update it." actions={actions} />

      <div className="space-y-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" onClick={() => step(-1)} aria-label={`Previous ${unit}`}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button variant="outline" onClick={() => setAnchor(new Date())}>
              Today
            </Button>
            <Button variant="outline" size="icon" onClick={() => step(1)} aria-label={`Next ${unit}`}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          <h2 className="min-w-0 flex-1 truncate font-display text-base font-semibold text-foreground sm:text-lg" aria-live="polite">
            {title}
          </h2>
          <label className="sr-only" htmlFor="schedule-go-to">
            Go to date
          </label>
          <Input
            id="schedule-go-to"
            type="date"
            value={isoDay(anchor)}
            onChange={(e) => e.target.value && setAnchor(fromIsoDay(e.target.value))}
            className="h-10 w-auto"
          />
          <div role="group" aria-label="View" className="inline-flex rounded-md border border-border bg-muted p-0.5">
            {(isMobile ? (['day', 'month'] as const) : (['day', 'week', 'month'] as const)).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={effectiveView === v}
                onClick={() => setView(v)}
                className={cn(
                  'rounded px-3 py-1.5 text-sm font-medium capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  effectiveView === v ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span>
            <strong className="font-semibold text-foreground">{counts.booked}</strong> booked
          </span>
          <span>
            <strong className="font-semibold text-foreground">{counts.done}</strong> completed
          </span>
          {counts.unmarked > 0 && (
            <span className="text-warning">
              <strong className="font-semibold">{counts.unmarked}</strong> not marked yet
            </span>
          )}
          {cancelledCount > 0 && (
            <button
              type="button"
              onClick={() => setShowCancelled((v) => !v)}
              aria-pressed={showCancelled}
              className="font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showCancelled ? 'Hide' : 'Show'} {cancelledCount} cancelled
            </button>
          )}
          {isRefreshing && (
            <span className="inline-flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Updating
            </span>
          )}
        </div>

        {isLoading && appointments.length === 0 ? (
          <Skeleton className="h-[32rem] w-full rounded-xl" />
        ) : effectiveView === 'month' ? (
          <MonthGrid
            month={anchor}
            appointments={shown}
            patientName={patientName}
            compact={isMobile}
            onOpen={(a) => setOpenId(a.id)}
            onPickDay={(day) => {
              setAnchor(fromIsoDay(day));
              setView('day');
            }}
          />
        ) : (
          <ScheduleGrid
            days={days}
            appointments={shown}
            startHour={startHour}
            endHour={endHour}
            patientName={patientName}
            onSlot={openBooking}
            onOpen={(a) => setOpenId(a.id)}
            onPickDay={(day) => {
              setAnchor(fromIsoDay(day));
              setView('day');
            }}
          />
        )}
      </div>

      <BookingSheet
        open={booking.open}
        onOpenChange={(open) => setBooking((prev) => ({ ...prev, open }))}
        start={booking.start}
        appointments={appointments}
        patients={patients}
        patientName={patientName}
        createPatient={createPatient}
        createAppointment={async (data) => {
          const result = await createAppointment(data);
          if (result.success) setAnchor(fromIsoDay(data.appointment_date));
          return result;
        }}
      />

      <AppointmentSheet
        appointment={opened}
        patient={opened ? patientById.get(opened.patient_id) : undefined}
        onOpenChange={(open) => !open && setOpenId(null)}
        appointments={appointments}
        patientName={patientName}
        onStatus={updateAppointmentStatus}
        onReschedule={async (id, next) => {
          const result = await rescheduleAppointment(id, next);
          if (result.success) setAnchor(fromIsoDay(next.appointment_date));
          return result;
        }}
        onDelete={deleteAppointment}
      />
    </div>
  );
}

function nowHHMM() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
