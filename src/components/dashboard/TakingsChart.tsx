import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatMoney, shortMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

type RevenueRange = 'week' | 'month' | 'year' | 'allTime';

const RANGES: { key: RevenueRange; label: string }[] = [
  { key: 'week', label: '7 days' },
  { key: 'month', label: 'This month' },
  { key: 'year', label: 'This year' },
  { key: 'allTime', label: '5 years' },
];

type Series = Record<RevenueRange, Array<{ label: string; revenue: number }>>;

const cardClass = 'rounded-xl border border-border bg-card';

/**
 * The "Money collected" chart on Today. It lives in its own file so the large chart library loads after the
 * rest of the page, which is then usable straight away.
 */
export default function TakingsChart({ revenueSeries, year }: { revenueSeries: Series; year: { current_month: number; previous_month: number; ytd_revenue: number } }) {
  const [range, setRange] = useState<RevenueRange>('week');
  const chartData = useMemo(() => revenueSeries?.[range] || [], [revenueSeries, range]);
  const chartTotal = useMemo(() => chartData.reduce((sum, d) => sum + (d.revenue || 0), 0), [chartData]);
  const stats = { year };

  return (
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
  );
}
