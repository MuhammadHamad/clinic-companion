import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarPlus, ChevronRight, RefreshCw, UserPlus } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AppointmentStatusBadge } from '@/components/patient-record/status';
import { PAYMENT_METHOD_LABEL } from '@/components/patient-record/helpers';
import { useDashboard, useUserRole } from '@/hooks';
import { formatDay, formatMoney, formatTime, shortMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Appointment } from '@/types';

type RevenueRange = 'week' | 'month' | 'year' | 'allTime';

const RANGES: { key: RevenueRange; label: string }[] = [
  { key: 'week', label: '7 days' },
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
  { key: 'allTime', label: '5 years' },
];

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

function ScheduleRow({ appointment, isNext }: { appointment: Appointment; isNext: boolean }) {
  const name = appointment.patient ? `${appointment.patient.first_name} ${appointment.patient.last_name}`.trim() : 'Unknown patient';
  return (
    <li className={cn('flex items-center gap-3 px-4 py-3 sm:px-5', isNext && 'bg-primary/5')}>
      <div className="w-[4.5rem] shrink-0 text-sm">
        <div className="font-semibold text-foreground">{formatTime(appointment.start_time)}</div>
        <div className="text-xs text-muted-foreground">{formatTime(appointment.end_time)}</div>
      </div>
      <div className="min-w-0 flex-1">
        {appointment.patient_id ? (
          <Link to={`/patients/${appointment.patient_id}`} className="block truncate font-medium text-foreground hover:text-primary hover:underline">
            {name}
          </Link>
        ) : (
          <span className="block truncate font-medium text-foreground">{name}</span>
        )}
        <p className="truncate text-xs text-muted-foreground">
          {appointment.appointment_type}
          {appointment.reason_for_visit ? ` · ${appointment.reason_for_visit}` : ''}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {isNext && <span className="text-[11px] font-semibold uppercase tracking-wide text-primary">Next</span>}
        <AppointmentStatusBadge status={appointment.status} />
      </div>
    </li>
  );
}

export default function Dashboard() {
  const { stats, todayAppointments, revenueSeries, todayByMethod, unpaidInvoices, isLoading, isRefreshing, lastUpdated, refresh } = useDashboard();
  const { role, canManageInvoices } = useUserRole();
  const [range, setRange] = useState<RevenueRange>('week');
  const isAdmin = role === 'admin' || role === 'super_admin';

  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const chartData = useMemo(() => revenueSeries?.[range] || [], [revenueSeries, range]);
  const chartTotal = useMemo(() => chartData.reduce((sum, d) => sum + (d.revenue || 0), 0), [chartData]);

  const now = nowHHMM();
  const nextId = todayAppointments.find((a) => (a.status === 'scheduled' || a.status === 'confirmed') && a.end_time >= now)?.id;
  const done = stats.today.appointments_completed;
  const toCome = stats.today.appointments_scheduled;
  const methods = Object.entries(todayByMethod).filter(([, amount]) => amount > 0);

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
      <Button variant="outline" asChild>
        <Link to="/patients?new=1">
          <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
          Add patient
        </Link>
      </Button>
      <Button asChild>
        <Link to="/appointments?new=1">
          <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
          New appointment
        </Link>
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
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-80 rounded-xl lg:col-span-2" />
            <Skeleton className="h-80 rounded-xl" />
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
            value={String(done + toCome)}
            detail={done + toCome === 0 ? 'Nothing booked' : `${done} done · ${toCome} to come`}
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

        <div className="grid gap-4 lg:grid-cols-3">
          <section className={cn(cardClass, 'lg:col-span-2')} aria-labelledby="today-schedule">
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
              <div className="px-4 pb-6 pt-3 sm:px-5">
                <p className="text-sm text-muted-foreground">No appointments today.</p>
                <Button variant="outline" size="sm" className="mt-3" asChild>
                  <Link to="/appointments?new=1">
                    <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                    Book one
                  </Link>
                </Button>
              </div>
            ) : (
              <ul className="mt-2 divide-y divide-border pb-1">
                {todayAppointments.map((appointment) => (
                  <ScheduleRow key={appointment.id} appointment={appointment} isNext={appointment.id === nextId} />
                ))}
              </ul>
            )}
          </section>

          <div className="space-y-4">
            <section className={cardClass} aria-labelledby="money-owed">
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
                <ul className="mt-2 divide-y divide-border pb-1">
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
              <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground sm:px-5">Oldest first.</p>
            </section>

            <section className={cardClass} aria-labelledby="collected-today">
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

        <section className={cardClass} aria-labelledby="revenue-heading">
          <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-5">
            <div>
              <h2 id="revenue-heading" className="font-display text-base font-semibold text-foreground">
                Money collected
              </h2>
              <p className="text-sm text-muted-foreground">
                {formatMoney(chartTotal)} in {RANGES.find((r) => r.key === range)?.label.toLowerCase()}
              </p>
            </div>
            <div role="group" aria-label="Period" className="inline-flex rounded-md border border-border bg-muted p-0.5">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  aria-pressed={range === r.key}
                  onClick={() => setRange(r.key)}
                  className={cn(
                    'rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    range === r.key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          <div className="h-64 px-2 pb-3 pt-4 sm:px-4">
            {chartData.length === 0 || chartTotal === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No payments in this period.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={44}
                    tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                    tickFormatter={(v: number) => shortMoney(v)}
                  />
                  <Tooltip
                    cursor={{ fill: 'hsl(var(--muted))' }}
                    contentStyle={{
                      background: 'hsl(var(--popover))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: 8,
                      color: 'hsl(var(--popover-foreground))',
                      fontSize: 12,
                    }}
                    formatter={(value: number) => [formatMoney(value), 'Collected']}
                  />
                  <Bar dataKey="revenue" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
          <dl className="grid grid-cols-3 border-t border-border text-sm">
            {[
              ['This month', stats.year.current_month],
              ['Last month', stats.year.previous_month],
              ['This year', stats.year.ytd_revenue],
            ].map(([label, value]) => (
              <div key={label as string} className="px-4 py-3 sm:px-5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-semibold text-foreground">{formatMoney(value as number)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
