import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Inbox, RefreshCw } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { formatDay, formatMoney, todayIso } from '@/lib/format';
import { useCachedState } from '@/lib/pageCache';
import { cn } from '@/lib/utils';

const cardClass = 'rounded-xl border border-border bg-card';

type PendingRequest = { id: string; created_at: string; clinic_name: string | null; city: string | null; owner_name: string | null };
type NewClinic = { id: string; name: string; created_at: string };

type Overview = {
  clinics: number | null;
  pending: number | null;
  users: number | null;
  monthPayments: number | null;
  pendingList: PendingRequest[];
  newestClinics: NewClinic[];
  problems: string[];
};

const EMPTY: Overview = { clinics: null, pending: null, users: null, monthPayments: null, pendingList: [], newestClinics: [], problems: [] };

function Tile({ label, value, detail, to, tone }: { label: string; value: string; detail?: string; to?: string; tone?: 'attention' }) {
  const body = (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn('mt-1 font-display text-2xl font-semibold tracking-tight text-foreground', tone === 'attention' && 'text-primary')}>{value}</p>
      {detail && <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>}
    </>
  );
  if (!to) return <div className={cn(cardClass, 'p-4')}>{body}</div>;
  return (
    <Link
      to={to}
      className={cn(cardClass, 'block p-4 transition-colors hover:border-[hsl(var(--border-hover))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
    >
      {body}
    </Link>
  );
}

export default function SaasOverview() {
  const [data, setData, startedFromCache] = useCachedState<Overview>('saas-overview', EMPTY);
  const [isLoading, setIsLoading] = useState(!startedFromCache);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    // The first of this month in local time (toISOString would shift it to the previous day east of UTC).
    const monthStart = `${todayIso().slice(0, 8)}01`;
    const [clinicsRes, pendingRes, usersRes, paymentsRes] = await Promise.all([
      supabase.from('clinics').select('id, name, created_at', { count: 'exact' }).order('created_at', { ascending: false }).limit(5),
      supabase
        .from('clinic_requests')
        .select('id, created_at, clinic_name, city, owner_name', { count: 'exact' })
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(5),
      supabase.from('user_roles').select('user_id', { count: 'exact', head: true }).not('clinic_id', 'is', null),
      supabase.from('payments').select('amount').gte('payment_date', monthStart),
    ]);

    const problems: string[] = [];
    if (clinicsRes.error) problems.push('clinics');
    if (pendingRes.error) problems.push('requests');
    if (usersRes.error) problems.push('users');
    if (paymentsRes.error) problems.push('payments');

    setData({
      clinics: clinicsRes.error ? null : clinicsRes.count ?? 0,
      pending: pendingRes.error ? null : pendingRes.count ?? 0,
      users: usersRes.error ? null : usersRes.count ?? 0,
      monthPayments: paymentsRes.error ? null : (paymentsRes.data || []).reduce((sum, p) => sum + Number(p.amount || 0), 0),
      pendingList: (pendingRes.data as PendingRequest[] | null) || [],
      newestClinics: (clinicsRes.data as NewClinic[] | null) || [],
      problems,
    });
  }, [setData]);

  useEffect(() => {
    let cancelled = false;
    void load().finally(() => {
      if (!cancelled) setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const refresh = async () => {
    setIsRefreshing(true);
    try {
      await load();
    } finally {
      setIsRefreshing(false);
    }
  };

  const count = (n: number | null) => (n === null ? '—' : n.toLocaleString('en-US'));
  const month = new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  return (
    <div className="min-h-screen">
      <Header
        title="Overview"
        subtitle="All clinics on the platform"
        actions={
          <Button variant="outline" size="sm" onClick={refresh} disabled={isRefreshing || isLoading}>
            <RefreshCw className={cn('mr-2 h-4 w-4', isRefreshing && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        }
      />

      <div className="space-y-4 p-4 sm:p-6">
        {data.problems.length > 0 && (
          <p role="status" className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-foreground">
            Could not load {data.problems.join(', ')}. Check the connection and press Refresh.
          </p>
        )}

        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true" aria-label="Loading">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[92px] animate-pulse rounded-xl bg-muted/60" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile
              label="Waiting for approval"
              value={count(data.pending)}
              detail={data.pending ? 'Open requests' : 'Nothing waiting'}
              to="/saas/requests"
              tone={data.pending ? 'attention' : undefined}
            />
            <Tile label="Clinics" value={count(data.clinics)} detail="Open clinics" to="/saas/clinics" />
            <Tile label="Clinic users" value={count(data.users)} detail="Staff with a clinic role" to="/saas/users" />
            <Tile label="Payments taken" value={data.monthPayments === null ? '—' : formatMoney(data.monthPayments)} detail={`All clinics, ${month}`} />
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <section className={cardClass} aria-labelledby="pending-title">
            <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
              <h2 id="pending-title" className="font-display text-base font-semibold text-foreground">
                Waiting for approval
              </h2>
              <Link to="/saas/requests" className="text-sm font-medium text-primary hover:underline">
                All requests
              </Link>
            </div>
            {data.pendingList.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                <p className="text-sm text-muted-foreground">{isLoading ? 'Loading…' : 'No clinic is waiting. New sign-ups show here.'}</p>
              </div>
            ) : (
              <ul className="mt-2 divide-y divide-border">
                {data.pendingList.map((r) => (
                  <li key={r.id}>
                    <Link
                      to="/saas/requests"
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{r.clinic_name || 'Unnamed clinic'}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[r.owner_name, r.city].filter(Boolean).join(' · ') || 'No details'}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{formatDay(r.created_at)}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={cardClass} aria-labelledby="newest-title">
            <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-5">
              <h2 id="newest-title" className="font-display text-base font-semibold text-foreground">
                Newest clinics
              </h2>
              <Link to="/saas/clinics" className="text-sm font-medium text-primary hover:underline">
                All clinics
              </Link>
            </div>
            {data.newestClinics.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted-foreground">{isLoading ? 'Loading…' : 'No clinics yet.'}</p>
            ) : (
              <ul className="mt-2 divide-y divide-border">
                {data.newestClinics.map((c) => (
                  <li key={c.id}>
                    <Link
                      to={`/saas/clinics/${c.id}`}
                      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{c.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">Joined {formatDay(c.created_at)}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
