import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, MessageCircle, Phone, Plus, Search, Truck } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SupplierFormDialog } from '@/components/suppliers/SupplierFormDialog';
import { useToast } from '@/hooks';
import { SUPPLIER_TYPE_LABEL, useSuppliers } from '@/hooks/api/useSuppliers';
import { useSupplierActivity } from '@/hooks/api/useSupplierActivity';
import { useSupplierAccountTotals } from '@/hooks/api/useSupplierAccounts';
import { formatDay, formatMoney } from '@/lib/format';
import { toWhatsAppNumber } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { SupplierType } from '@/types';

const cardClass = 'rounded-xl border border-border bg-card';
type Filter = 'all' | SupplierType;
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'depot', label: 'Dental depots' },
  { value: 'lab', label: 'Labs' },
  { value: 'equipment', label: 'Equipment and service' },
  { value: 'other', label: 'Other' },
];

export default function Suppliers() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { suppliers, isLoading, loadError, createSupplier, importFromItems } = useSuppliers();
  const { summaryFor, unlinkedTypedCount, fetchActivity } = useSupplierActivity();
  const accounts = useSupplierAccountTotals();
  const { totalsFor } = accounts;
  const accountsOn = accounts.available === true;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [owedOnly, setOwedOnly] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const owedBy = (id: string) => totalsFor(id)?.balance ?? 0;
    const list = suppliers.filter((s) => {
      if (filter !== 'all' && s.supplier_type !== filter) return false;
      if (owedOnly && owedBy(s.id) <= 0.004) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q) ||
        (digits.length >= 3 && (s.phone || '').replace(/\D/g, '').includes(digits))
      );
    });
    // Largest amount first when looking at who is owed money.
    return owedOnly ? [...list].sort((a, b) => owedBy(b.id) - owedBy(a.id)) : list;
  }, [suppliers, query, filter, owedOnly, totalsFor]);

  const runImport = async () => {
    if (isImporting) return;
    setIsImporting(true);
    const result = await importFromItems();
    setIsImporting(false);
    if (!result.success) {
      toast({ title: 'Could not add them', description: result.error, variant: 'destructive' });
      return;
    }
    await fetchActivity();
    const added = result.data ?? 0;
    toast({
      title: added === 0 ? 'Items linked' : `${added} ${added === 1 ? 'supplier' : 'suppliers'} added`,
      description: 'Their items are now linked. Check each supplier’s type and details.',
    });
  };

  const actions = (
    <Button onClick={() => setIsAddOpen(true)}>
      <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
      Add supplier
    </Button>
  );

  return (
    <div className="min-h-screen">
      <Header title="Suppliers" subtitle="Dental depots, labs and everyone else you buy from" actions={actions} />

      <div className="space-y-4 p-4 sm:p-6">
        {loadError ? (
          <p role="status" className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-foreground">
            {loadError}
          </p>
        ) : (
          unlinkedTypedCount > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3">
              <p className="min-w-0 flex-1 text-sm text-foreground">
                <strong className="font-semibold">{unlinkedTypedCount}</strong> {unlinkedTypedCount === 1 ? 'supplier is' : 'suppliers are'} typed on
                your inventory items but not in this list yet. Adding them links their items, merges spellings of the same name and keeps any other
                phone numbers in the notes.
              </p>
              <Button size="sm" onClick={runImport} disabled={isImporting}>
                {isImporting ? 'Adding…' : 'Add them as suppliers'}
              </Button>
            </div>
          )
        )}

        {accountsOn && (accounts.totalOwed > 0.004 || owedOnly) && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
            <p className="min-w-0 flex-1 text-sm text-foreground">
              {accounts.totalOwed > 0.004 ? (
                <>
                  You owe <strong className="font-semibold tabular-nums">{formatMoney(accounts.totalOwed)}</strong> to {accounts.owedCount}{' '}
                  {accounts.owedCount === 1 ? 'supplier' : 'suppliers'}.
                </>
              ) : (
                'You owe no supplier anything now.'
              )}
            </p>
            <Button size="sm" variant="outline" aria-pressed={owedOnly} onClick={() => setOwedOnly((v) => !v)}>
              {owedOnly ? 'Show all suppliers' : 'Show only them'}
            </Button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, phone or email"
              aria-label="Search suppliers"
              className="pl-9"
            />
          </div>
          <div role="group" aria-label="Type" className="flex flex-wrap gap-1">
            {FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                aria-pressed={filter === f.value}
                onClick={() => setFilter(f.value)}
                className={cn(
                  'rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  filter === f.value
                    ? 'border-primary bg-primary/10 font-medium text-primary'
                    : 'border-border text-muted-foreground hover:text-foreground',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <section className={cardClass} aria-label="Suppliers">
          {isLoading && suppliers.length === 0 ? (
            <div className="space-y-2 p-4" aria-busy="true" aria-label="Loading">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/60" />
              ))}
            </div>
          ) : shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <Truck className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">
                {suppliers.length === 0
                  ? 'No suppliers yet. Add your dental depot, lab and service engineers.'
                  : owedOnly
                    ? 'No supplier you owe money matches. Try another name or type.'
                    : 'No supplier matches. Try another name, number or type.'}
              </p>
              {suppliers.length === 0 && (
                <Button variant="outline" size="sm" onClick={() => setIsAddOpen(true)}>
                  Add supplier
                </Button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {shown.map((s) => {
                const summary = summaryFor(s.id);
                const wa = toWhatsAppNumber(s.phone);
                const totals = accountsOn ? totalsFor(s.id) : undefined;
                const balance = totals?.balance ?? 0;
                // A bill is a purchase too (a lab's crown has no stock-in), so the later of the two counts.
                const lastBill = totals?.last_bill ?? null;
                const lastBought =
                  summary.lastPurchase && lastBill
                    ? summary.lastPurchase.slice(0, 10) > lastBill.slice(0, 10)
                      ? summary.lastPurchase
                      : lastBill
                    : summary.lastPurchase || lastBill;
                return (
                  <li key={s.id} className={cn('flex items-center gap-3 px-4 py-3 sm:px-5', !s.is_active && 'opacity-60')}>
                    <button
                      type="button"
                      onClick={() => navigate(`/suppliers/${s.id}`)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2">
                          <span className="truncate font-medium text-foreground">{s.name}</span>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                            {SUPPLIER_TYPE_LABEL[s.supplier_type]}
                          </span>
                          {!s.is_active && <span className="text-xs text-muted-foreground">Not buying now</span>}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {[
                            summary.items.length > 0 && `${summary.items.length} ${summary.items.length === 1 ? 'item' : 'items'}`,
                            summary.stockValue > 0 && `${formatMoney(summary.stockValue)} in stock`,
                            lastBought && `last bought ${formatDay(lastBought)}`,
                          ]
                            .filter(Boolean)
                            .join(' · ') ||
                            s.phone ||
                            'No purchases recorded yet'}
                        </span>
                      </span>
                      {Math.abs(balance) > 0.004 && (
                        <span className="shrink-0 text-right">
                          <span className={cn('block text-sm font-semibold tabular-nums', balance > 0 ? 'text-foreground' : 'text-success')}>
                            {formatMoney(Math.abs(balance))}
                          </span>
                          <span className="block text-xs text-muted-foreground">{balance > 0 ? 'you owe' : 'advance'}</span>
                        </span>
                      )}
                    </button>
                    {s.phone && (
                      <a
                        href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}
                        aria-label={`Call ${s.name}`}
                        className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Phone className="h-4 w-4" aria-hidden="true" />
                      </a>
                    )}
                    {wa && (
                      <a
                        href={`https://wa.me/${wa}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`WhatsApp ${s.name}`}
                        className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      </a>
                    )}
                    <Link
                      to={`/suppliers/${s.id}`}
                      aria-label={`Open ${s.name}`}
                      className="rounded-md p-1 text-muted-foreground hover:text-foreground"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <SupplierFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        onSave={createSupplier}
        onSaved={(s) => toast({ title: 'Supplier added', description: s.name })}
      />
    </div>
  );
}
