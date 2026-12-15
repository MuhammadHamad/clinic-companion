import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';

// The chart library is large: Today shows everything else first.
const TakingsChart = lazy(() => import('@/components/dashboard/TakingsChart'));
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarDays, CalendarPlus, Check, CheckCheck, ChevronRight, Clock, Loader2, Receipt, RefreshCw, UserPlus, UserX } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AppointmentStatusBadge } from '@/components/patient-record/status';
import { PAYMENT_METHOD_LABEL } from '@/components/patient-record/helpers';
import { NewInvoiceSheet } from '@/components/patient-record/NewInvoiceSheet';
import { TakePaymentSheet } from '@/components/patient-record/TakePaymentSheet';
import { AppointmentSheet } from '@/components/schedule/AppointmentSheet';
import { HALF_HOURS, holdsTime, isoDay, toMinutes } from '@/components/schedule/helpers';
import { useAppointments, useDashboard, useInvoices, useToast, useUserRole } from '@/hooks';
import type { TodayPatient } from '@/hooks/api/useDashboard';
import { useQuickActions } from '@/components/quick-actions/context';
import { formatDay, formatMoney, formatTime } from '@/lib/format';
import { medicalAlerts } from '@/lib/medical';
import { cn } from '@/lib/utils';
import type { Appointment, AppointmentStatus, Invoice, Patient } from '@/types';


const cardClass = 'rounded-xl border border-border bg-card';

const nowHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function Tile({ label, value, detail, tone, to }: { label: string; value: string; detail?: string; tone?: 'danger'; to?: string }) {
  const body = (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn('mt-1 font-display text-2xl font-semibold tracking-tight text-foreground', tone === 'danger' && 'text-destructive')}>
        {value}
      </p>
      {detail && <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>}
    </>
  );
  if (!to) return <div className={cn(cardClass, 'p-4')}>{body}</div>;
  return (
    <Link
      to={to}
      className={cn(
        cardClass,
        'block p-4 transition-colors hover:border-[hsl(var(--border-hover))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      {body}
    </Link>
  );
}

function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
      <h2 className="font-display text-base font-semibold text-foreground">{children}</h2>
      {action}
    </div>
  );
}

const isOpenStatus = (a: Appointment) => a.status === 'scheduled' || a.status === 'confirmed';
const fullName = (a: Appointment) => (a.patient ? `${a.patient.first_name} ${a.patient.last_name}`.trim() : '') || 'Unknown patient';

const STATUS_WORD: Record<AppointmentStatus, string> = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No show',
};

/** "45 min", "1 h", "1 h 30 min". */
const spanLabel = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
};

/** The time of day as HH:MM, kept current so the schedule's markers move on while the page stays open all day. */
function useClock() {
  const [now, setNow] = useState(nowHHMM);
  useEffect(() => {
    const tick = () => setNow(nowHHMM());
    const timer = window.setInterval(tick, 15_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

/**
 * Keeps keyboard focus in Today's schedule when it would otherwise fall to the page: Done and No-show give way to the
 * visit's new state, a booking fills the free time it was made from, a visit is deleted, or a panel opened from the
 * list (the booking form) closes with nothing to hand focus back to. Focus goes back to what had it, else the same
 * visit's row, else what now stands in that place in the list. It does nothing once focus is anywhere else, and a click
 * on the page starts afresh, so it never pulls focus back from someone using the mouse.
 */
function useKeepFocusInList(section: HTMLElement | null) {
  useEffect(() => {
    // Panels, pickers and menus opened from the list render outside the page (in portals): working in them still
    // counts as working in the list.
    const page = document.getElementById('root');
    if (!section || !page) return;
    let last: { element: HTMLElement; visit: string | null; place: number } | null = null;

    const onFocusIn = (event: FocusEvent) => {
      const element = event.target;
      if (element instanceof HTMLElement && section.contains(element)) {
        const item = element.closest('li');
        last = {
          element,
          visit: item?.dataset.appointmentId ?? null,
          place: item?.parentElement ? Array.from(item.parentElement.children).indexOf(item) : 0,
        };
      } else if (element instanceof Node && page.contains(element)) {
        last = null;
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && page.contains(event.target)) last = null;
    };
    const restore = () => {
      const active = document.activeElement;
      if (!last || (active && active !== document.body)) return;
      const { element, visit, place } = last;
      last = null;
      if (element.isConnected) {
        element.focus();
        return;
      }
      const items = Array.from(section.querySelector('ul')?.children ?? []);
      const control = (index: number) => items[index]?.querySelector<HTMLElement>('button, a[href]') ?? null;
      let target = visit ? section.querySelector<HTMLElement>(`[data-appointment-id="${visit}"] > button`) : null;
      for (let step = 0; !target && step < items.length; step++) target = control(place + step) ?? control(place - step);
      // An empty day: its "Book one" button.
      (target ?? section.querySelector<HTMLElement>('button'))?.focus();
    };

    const observer = new MutationObserver(restore);
    observer.observe(section, { childList: true, subtree: true });
    // A panel that closes takes the focus inside it away with it.
    observer.observe(document.body, { childList: true });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      observer.disconnect();
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [section]);
}

type Entry =
  | { kind: 'visit'; appointment: Appointment }
  // `from` is null when the free time has already begun.
  | { kind: 'free'; from: string | null; to: string; bookAt: string }
  | { kind: 'now' };

/**
 * Today's visits in time order, with the free time between them that can still be booked (half an hour or more,
 * from the next half hour on), and a line at the current time between what has started and what is to come.
 */
function scheduleEntries(appointments: Appointment[], now: string): Entry[] {
  // Time taken, with visits that overlap (two chairs) counted once.
  const taken: Array<{ from: string; to: string }> = [];
  for (const a of appointments.filter(holdsTime).sort((x, y) => x.start_time.localeCompare(y.start_time))) {
    const last = taken[taken.length - 1];
    if (last && a.start_time <= last.to) {
      if (a.end_time > last.to) last.to = a.end_time;
    } else {
      taken.push({ from: a.start_time, to: a.end_time });
    }
  }
  const gaps: Array<{ at: string; entry: Entry }> = [];
  for (let i = 1; i < taken.length; i++) {
    const at = taken[i - 1].to;
    const to = taken[i].from;
    const bookAt = HALF_HOURS.find((t) => t >= at && t > now);
    if (!bookAt || toMinutes(to) - toMinutes(bookAt) < 30) continue;
    gaps.push({ at, entry: { kind: 'free', from: at > now ? at : null, to, bookAt } });
  }

  const entries: Entry[] = [];
  let nextGap = 0;
  for (const appointment of appointments) {
    while (nextGap < gaps.length && gaps[nextGap].at <= appointment.start_time) entries.push(gaps[nextGap++].entry);
    entries.push({ kind: 'visit', appointment });
  }
  // Only worth drawing where it falls between entries.
  const ahead = entries.findIndex((e) => e.kind === 'free' || (e.kind === 'visit' && e.appointment.start_time > now));
  if (ahead > 0) entries.splice(ahead, 0, { kind: 'now' });
  return entries;
}

function TodayRow({
  appointment,
  now,
  isNext,
  info,
  divided,
  canBill,
  busy,
  locked,
  onOpen,
  onMark,
  onBill,
}: {
  appointment: Appointment;
  now: string;
  isNext: boolean;
  info?: TodayPatient;
  divided: boolean;
  canBill: boolean;
  /** The status this row is being set to, while that is under way. */
  busy: AppointmentStatus | null;
  /** Another row is being saved. */
  locked: boolean;
  onOpen: () => void;
  onMark: (status: 'completed' | 'no_show') => void;
  onBill: () => void;
}) {
  const name = fullName(appointment);
  const open = isOpenStatus(appointment);
  const started = appointment.start_time <= now;
  const unmarked = open && appointment.end_time <= now;
  // Nobody is coming in for a cancelled visit or a no-show, so what the patient needs flagged doesn't apply here.
  const flagged = appointment.status !== 'cancelled' && appointment.status !== 'no_show';
  const alerts = medicalAlerts(flagged ? appointment.patient : null);
  const alert = alerts.allergies
    ? `Allergy: ${alerts.allergies}`
    : alerts.conditions || (alerts.medications ? `Medicines: ${alerts.medications}` : null);
  const owed = flagged ? (info?.owed ?? 0) : 0;
  const firstVisit = flagged && !!info?.firstVisit;
  const canMark = open && started;
  const canBillVisit = appointment.status === 'completed' && canBill && !!appointment.patient;
  const when = formatTime(appointment.start_time);
  const label = [
    name,
    `${when} to ${formatTime(appointment.end_time)}`,
    appointment.appointment_type,
    unmarked ? 'Not marked' : STATUS_WORD[appointment.status],
    alerts.any ? 'Medical alert' : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <li
      data-appointment-id={appointment.id}
      className={cn(
        'relative flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-5',
        divided && 'border-t border-border',
        isNext && 'bg-primary/5',
      )}
    >
      {/* The whole row opens the visit. Its contents let clicks through to this, apart from their own buttons. */}
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        className="absolute inset-0 h-full w-full transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      />
      <div className="pointer-events-none relative w-[4.5rem] shrink-0 text-sm">
        <div className="font-semibold text-foreground">{when}</div>
        <div className="text-xs text-muted-foreground">{formatTime(appointment.end_time)}</div>
      </div>
      <div className="pointer-events-none relative min-w-0 flex-1">
        <p className={cn('truncate font-medium', open ? 'text-foreground' : 'text-muted-foreground')}>{name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {appointment.appointment_type}
          {appointment.reason_for_visit ? ` · ${appointment.reason_for_visit}` : ''}
        </p>
        {(alert || firstVisit || owed > 0) && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {alert && (
              <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{alert}</span>
              </span>
            )}
            {firstVisit && (
              <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">First visit</span>
            )}
            {owed > 0 && (
              <span className="max-w-full truncate whitespace-nowrap rounded-full bg-warning/10 px-2 py-0.5 text-[11px] font-medium text-warning">
                Owes {formatMoney(owed)}
              </span>
            )}
          </div>
        )}
      </div>
      {/* On phones the buttons get a line of their own under the visit, so the name keeps its room. */}
      <div className="pointer-events-none contents sm:relative sm:flex sm:shrink-0 sm:flex-col sm:items-end sm:gap-1.5">
        <div className="relative flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
          {isNext && <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">{started ? 'Now' : 'Next'}</span>}
          <AppointmentStatusBadge status={appointment.status} unmarked={unmarked} />
        </div>
        {(canMark || canBillVisit) && (
          <div className="pointer-events-auto relative flex basis-full flex-wrap gap-1.5 pl-[5.25rem] sm:basis-auto sm:justify-end sm:pl-0">
            {canMark && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => onMark('completed')}
                  disabled={!!busy || locked}
                  aria-label={`Mark ${name}'s ${when} visit completed`}
                >
                  {busy === 'completed' ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCheck className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Done
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => onMark('no_show')}
                  disabled={!!busy || locked}
                  aria-label={`Mark ${name}'s ${when} visit as no-show`}
                >
                  {busy === 'no_show' ? (
                    <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <UserX className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  No-show
                </Button>
              </>
            )}
            {canBillVisit &&
              (info?.billedToday ? (
                <Link
                  to={`/patients/${appointment.patient_id}?tab=billing`}
                  className="inline-flex h-7 items-center gap-1 rounded text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Billed today
                </Link>
              ) : (
                <Button variant="outline" size="sm" className="h-7 px-2 text-xs" onClick={onBill} aria-label={`Create a bill for ${name}`}>
                  <Receipt className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                  Bill
                </Button>
              ))}
          </div>
        )}
      </div>
    </li>
  );
}

export default function Dashboard() {
  const { stats, todayAppointments, todayPatients, revenueSeries, todayByMethod, unpaidInvoices, isLoading, isRefreshing, lastUpdated, refresh } =
    useDashboard();
  const { role, canManageInvoices } = useUserRole();
  const quick = useQuickActions();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  // The full schedule loads only once a visit is opened here: moving one needs every day's bookings to avoid clashes.
  const { appointments: schedule, fetchAppointments, updateAppointmentStatus, rescheduleAppointment, deleteAppointment } = useAppointments({
    autoFetch: false,
  });
  const { createInvoice, fetchInvoiceById, recordPayment } = useInvoices({ autoFetch: false });
  const scheduleLoadedRef = useRef(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [marking, setMarking] = useState<{ id: string; status: AppointmentStatus } | null>(null);
  const markingRef = useRef(false);
  const [billFor, setBillFor] = useState<Patient | null>(null);
  const [payFor, setPayFor] = useState<Invoice | null>(null);
  const isAdmin = role === 'admin' || role === 'super_admin';

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const now = useClock();
  const todayIso = isoDay(new Date());
  const nextId = todayAppointments.find((a) => isOpenStatus(a) && a.end_time > now)?.id;
  const done = todayAppointments.filter((a) => a.status === 'completed').length;
  const notMarked = todayAppointments.filter((a) => isOpenStatus(a) && a.end_time <= now).length;
  const toCome = todayAppointments.filter((a) => isOpenStatus(a) && a.end_time > now).length;
  const entries = scheduleEntries(todayAppointments, now);

  // Today's copies win: they are the ones kept current here. Anything else comes from the full schedule, once loaded.
  const sheetAppointments = useMemo(() => {
    const byId = new Map(schedule.map((a) => [a.id, a]));
    for (const a of todayAppointments) byId.set(a.id, a);
    return [...byId.values()];
  }, [schedule, todayAppointments]);
  const opened = openId ? (todayAppointments.find((a) => a.id === openId) ?? schedule.find((a) => a.id === openId) ?? null) : null;

  // The panels opened from Today have no trigger of their own to hand focus back to when they close, so it goes back
  // to what opened them, or to the visit's row once that has gone (a Bill button that became "Billed today").
  const openerRef = useRef<{ element: Element | null; appointmentId: string } | null>(null);
  const rememberOpener = (appointmentId: string) => {
    openerRef.current = { element: document.activeElement, appointmentId };
  };
  const returnFocus = () => {
    const opener = openerRef.current;
    if (!opener) return;
    // Once the panel has gone and its focus trap has let go.
    window.setTimeout(() => {
      const { element, appointmentId } = opener;
      const target =
        element instanceof HTMLElement && element.isConnected && element !== document.body
          ? element
          : document.querySelector<HTMLElement>(`[data-appointment-id="${appointmentId}"] > button`);
      target?.focus();
    }, 0);
  };

  const openVisit = (id: string) => {
    rememberOpener(id);
    setOpenId(id);
    if (!scheduleLoadedRef.current) {
      scheduleLoadedRef.current = true;
      void fetchAppointments();
    }
  };

  const mark = async (appointment: Appointment, status: 'completed' | 'no_show') => {
    if (markingRef.current) return;
    markingRef.current = true;
    setMarking({ id: appointment.id, status });
    const result = await updateAppointmentStatus(appointment.id, status);
    // Today reloads first, so the row has changed by the time the message shows.
    await refresh();
    markingRef.current = false;
    setMarking(null);
    if (!result.success) {
      toast({ title: 'Could not update the appointment', description: result.error || 'Check your connection and try again.', variant: 'destructive' });
      return;
    }
    toast({
      title: status === 'completed' ? 'Marked completed' : 'Marked as no-show',
      description: `${fullName(appointment)}, ${formatTime(appointment.start_time)}`,
    });
  };

  const afterMoneyChange = async () => {
    queryClient.invalidateQueries({ queryKey: ['patient-record'] });
    await refresh();
  };
  const methods = Object.entries(todayByMethod).filter(([, amount]) => amount > 0);

  // Today's schedule keeps one size whatever the day holds: 26rem on every screen, with the cards beside it matching
  // on wide screens. Visits that do not fit scroll inside it.

  // A list that scrolls starts at the next visit, with the one before it still in view. Half of the row above that
  // stays as a cut edge, so the list reads as scrollable where scrollbars are hidden (phones).
  // Once someone scrolls or clicks in the list, it stays where they left it for a minute, even if the next visit changes.
  const scheduleRef = useRef<HTMLUListElement>(null);
  const touchedAtRef = useRef(0);
  const noteTouch = () => {
    touchedAtRef.current = Date.now();
  };
  useEffect(() => {
    if (Date.now() - touchedAtRef.current < 60_000) return;
    const list = scheduleRef.current;
    const row = nextId ? list?.querySelector<HTMLElement>(`[data-appointment-id="${nextId}"]`) : null;
    if (!list || !row) return;
    // The visit before the next one, past the time line and any free time.
    let anchor = row.previousElementSibling as HTMLElement | null;
    while (anchor && !anchor.dataset.appointmentId) anchor = anchor.previousElementSibling as HTMLElement | null;
    anchor = anchor ?? row;
    const above = anchor.previousElementSibling as HTMLElement | null;
    list.scrollTop = Math.max(0, anchor.offsetTop - (above ? above.offsetHeight / 2 : 0));
  }, [nextId, isLoading, todayAppointments.length]);

  const [todaySection, setTodaySection] = useState<HTMLElement | null>(null);
  useKeepFocusInList(todaySection);

  const actions = (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={refresh}
        disabled={isRefreshing}
        aria-label="Refresh"
        title={lastUpdated ? `Updated ${formatTime(`${lastUpdated.getHours()}:${lastUpdated.getMinutes()}`)}` : 'Refresh'}
      >
        <RefreshCw className={cn('h-4 w-4', isRefreshing && 'animate-spin')} aria-hidden="true" />
      </Button>
      <Button variant="outline" onClick={quick.addPatient}>
        <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
        Add patient
      </Button>
      <Button onClick={() => quick.bookAppointment()}>
        <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
        New appointment
      </Button>
    </>
  );

  if (isLoading) {
    return (
      <div className="min-h-screen">
        <Header title="Today" subtitle={today} />
        <div className="space-y-4 p-4 sm:p-6" aria-busy="true" aria-label="Loading today">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-[26rem]">
            <Skeleton className="h-[26rem] rounded-xl lg:col-span-2" />
            <Skeleton className="h-72 rounded-xl lg:h-auto" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header title="Today" subtitle={today} actions={actions} />

      <div className="space-y-4 p-4 sm:p-6">
        {/* Things that need attention, only when there are any. */}
        {(stats.alerts.overdue_invoices_count > 0 || (isAdmin && stats.alerts.low_stock_count > 0)) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
            <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            {stats.alerts.overdue_invoices_count > 0 && (
              <span className="text-foreground">
                {stats.alerts.overdue_invoices_count} overdue {stats.alerts.overdue_invoices_count === 1 ? 'invoice' : 'invoices'}
                {canManageInvoices && (
                  <Link to="/invoices" className="ml-2 font-medium text-primary hover:underline">
                    Open billing
                  </Link>
                )}
              </span>
            )}
            {isAdmin && stats.alerts.low_stock_count > 0 && (
              <span className="text-foreground">
                {stats.alerts.low_stock_count} {stats.alerts.low_stock_count === 1 ? 'item' : 'items'} low on stock
                <Link to="/inventory" className="ml-2 font-medium text-primary hover:underline">
                  Open inventory
                </Link>
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Collected today" value={formatMoney(stats.today.revenue)} detail={`${formatMoney(stats.month.revenue)} this month`} />
          <Tile
            label="Appointments today"
            value={String(done + notMarked + toCome)}
            detail={
              done + notMarked + toCome === 0
                ? 'Nothing booked'
                : [`${done} done`, notMarked > 0 && `${notMarked} not marked`, `${toCome} to come`].filter(Boolean).join(' · ')
            }
            to="/appointments"
          />
          <Tile
            label="Owed to the clinic"
            value={formatMoney(stats.month.outstanding)}
            detail={stats.alerts.overdue_invoices_count > 0 ? `${stats.alerts.overdue_invoices_count} overdue` : 'Unpaid balances, all patients'}
            tone={stats.month.outstanding > 0 ? 'danger' : undefined}
            to={canManageInvoices ? '/invoices' : undefined}
          />
          <Tile label="New patients today" value={String(stats.today.new_patients)} detail="Registered today" to="/patients" />
        </div>

        {/* A fixed row on wide screens, so the schedule and the cards beside it always end on the same line. */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-[26rem]">
          {/* One column below lg that never grows past the screen: long rows shorten their text instead. */}
          <section
            ref={setTodaySection}
            className={cn(cardClass, 'flex h-[26rem] min-w-0 flex-col lg:col-span-2')}
            aria-labelledby="today-schedule"
          >
            <SectionTitle
              action={
                <Link to="/appointments" className="inline-flex items-center text-sm font-medium text-primary hover:underline">
                  Open schedule
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              }
            >
              <span id="today-schedule">Today's schedule</span>
            </SectionTitle>
            {todayAppointments.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 pb-6 text-center sm:px-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                  <CalendarDays className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm text-muted-foreground">No appointments today.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={() => quick.bookAppointment()}>
                  <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Book one
                </Button>
              </div>
            ) : (
              <ul
                ref={scheduleRef}
                onPointerDown={noteTouch}
                onWheel={noteTouch}
                onTouchStart={noteTouch}
                onKeyDown={noteTouch}
                className="relative mt-2 min-h-0 flex-1 overflow-y-auto rounded-b-xl pb-1"
              >
                {entries.map((entry, index) => {
                  const divided = index > 0 && entries[index - 1].kind !== 'now';
                  if (entry.kind === 'now') {
                    return (
                      <li key="now" aria-hidden="true" className="pointer-events-none flex items-center gap-2 px-4 py-1 sm:px-5">
                        <span className="rounded-full bg-destructive px-1.5 py-px text-[11px] font-semibold text-destructive-foreground">
                          {formatTime(now)}
                        </span>
                        <span className="h-px flex-1 bg-destructive/50" />
                      </li>
                    );
                  }
                  if (entry.kind === 'free') {
                    const minutes = toMinutes(entry.to) - toMinutes(entry.from ?? now);
                    return (
                      <li key={`free-${entry.to}`} className={cn('px-4 py-2 sm:px-5', divided && 'border-t border-border')}>
                        <div className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-1.5">
                          <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
                            {/* Each time stays on one line when the text wraps on a phone. */}
                            {entry.from ? (
                              <>
                                Free <span className="whitespace-nowrap">{formatTime(entry.from)}</span> to{' '}
                                <span className="whitespace-nowrap">{formatTime(entry.to)}</span>
                              </>
                            ) : (
                              <>
                                Free now until <span className="whitespace-nowrap">{formatTime(entry.to)}</span>
                              </>
                            )}
                            <span className="whitespace-nowrap text-xs"> · {spanLabel(minutes)}</span>
                          </p>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 shrink-0 px-2 text-xs"
                            onClick={() => quick.bookAppointment({ day: todayIso, time: entry.bookAt })}
                            aria-label={`Book a visit at ${formatTime(entry.bookAt)}`}
                          >
                            <CalendarPlus className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                            Book
                          </Button>
                        </div>
                      </li>
                    );
                  }
                  const { appointment } = entry;
                  return (
                    <TodayRow
                      key={appointment.id}
                      appointment={appointment}
                      now={now}
                      isNext={appointment.id === nextId}
                      info={appointment.patient_id ? todayPatients[appointment.patient_id] : undefined}
                      divided={divided}
                      canBill={canManageInvoices}
                      busy={marking?.id === appointment.id ? marking.status : null}
                      locked={!!marking && marking.id !== appointment.id}
                      onOpen={() => openVisit(appointment.id)}
                      onMark={(status) => void mark(appointment, status)}
                      onBill={() => {
                        if (!appointment.patient) return;
                        rememberOpener(appointment.id);
                        setBillFor(appointment.patient);
                      }}
                    />
                  );
                })}
              </ul>
            )}
          </section>

          <div className="flex flex-col gap-4 lg:min-h-0">
            {/* On wide screens this card takes the height the row leaves; its list scrolls when it needs more. */}
            <section className={cn(cardClass, 'flex flex-col lg:min-h-0 lg:flex-1')} aria-labelledby="money-owed">
              <SectionTitle
                action={
                  canManageInvoices ? (
                    <Link to="/invoices" className="inline-flex items-center text-sm font-medium text-primary hover:underline">
                      Billing
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  ) : undefined
                }
              >
                <span id="money-owed">Money owed</span>
              </SectionTitle>
              {unpaidInvoices.length === 0 ? (
                <p className="px-4 pb-5 pt-2 text-sm text-muted-foreground sm:px-5">Nothing owed. Every invoice is paid.</p>
              ) : (
                <ul className="mt-2 divide-y divide-border pb-1 lg:min-h-0 lg:overflow-y-auto">
                  {unpaidInvoices.map((inv) => (
                    <li key={inv.id}>
                      <Link
                        to={`/patients/${inv.patient_id}?tab=billing`}
                        className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none sm:px-5"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">{inv.patient_name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {inv.invoice_number} · {formatDay(inv.invoice_date)}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold text-destructive">{formatMoney(inv.balance)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-auto border-t border-border px-4 py-2.5 text-xs text-muted-foreground sm:px-5">Oldest first.</p>
            </section>

            <section className={cn(cardClass, 'shrink-0')} aria-labelledby="collected-today">
              <SectionTitle>
                <span id="collected-today">Collected today</span>
              </SectionTitle>
              <div className="px-4 pb-4 pt-1 sm:px-5">
                <p className="font-display text-2xl font-semibold text-foreground">{formatMoney(stats.today.revenue)}</p>
                {methods.length === 0 ? (
                  <p className="mt-1 text-sm text-muted-foreground">No payments yet today.</p>
                ) : (
                  <dl className="mt-2 space-y-1 text-sm">
                    {methods.map(([method, amount]) => (
                      <div key={method} className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">{PAYMENT_METHOD_LABEL[method] || 'Other'}</dt>
                        <dd className="font-medium text-foreground">{formatMoney(amount)}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            </section>
          </div>
        </div>

        <Suspense fallback={<div className={cn(cardClass, 'h-[23rem] animate-pulse bg-muted/40')} aria-hidden="true" />}>
          <TakingsChart revenueSeries={revenueSeries} year={stats.year} />
        </Suspense>
      </div>

      {/* A visit opened from Today, with everything the Schedule page offers for it. */}
      <AppointmentSheet
        appointment={opened}
        patient={opened?.patient}
        onOpenChange={(open) => {
          if (open) return;
          setOpenId(null);
          returnFocus();
        }}
        appointments={sheetAppointments}
        patientName={fullName}
        onStatus={updateAppointmentStatus}
        onReschedule={rescheduleAppointment}
        onDelete={deleteAppointment}
      />

      {billFor && (
        <NewInvoiceSheet
          open={!!billFor}
          onOpenChange={(open) => {
            if (open) return;
            setBillFor(null);
            returnFocus();
          }}
          patient={billFor}
          createInvoice={createInvoice}
          onSaved={async (invoiceId, takePayment) => {
            await afterMoneyChange();
            if (takePayment && invoiceId) {
              const fresh = await fetchInvoiceById(invoiceId);
              if (fresh.success && fresh.data) setPayFor(fresh.data);
            }
          }}
        />
      )}

      {payFor?.patient && (
        <TakePaymentSheet
          open={!!payFor}
          onOpenChange={(open) => {
            if (open) return;
            setPayFor(null);
            returnFocus();
          }}
          patient={payFor.patient}
          unpaidInvoices={[payFor]}
          initialInvoiceId={payFor.id}
          recordPayment={recordPayment}
          onSaved={afterMoneyChange}
        />
      )}
    </div>
  );
}
