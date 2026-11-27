import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FilePlus2, FileText, Loader2, MoreHorizontal, Search, Trash2 } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTablePagination } from '@/components/ui/data-table-pagination';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InvoiceViewDialog } from '@/components/invoices/InvoiceViewDialog';
import { PatientPickerDialog } from '@/components/invoices/PatientPickerDialog';
import { NewInvoiceSheet } from '@/components/patient-record/NewInvoiceSheet';
import { TakePaymentSheet } from '@/components/patient-record/TakePaymentSheet';
import { InvoiceStatusBadge } from '@/components/patient-record/status';
import { invoiceSummary } from '@/components/patient-record/helpers';
import { useInvoices, usePatients, useToast } from '@/hooks';
import { formatDay, formatMoney, todayIso } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Invoice, Patient } from '@/types';

type Filter = 'all' | 'open' | 'overdue' | 'paid' | 'void';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Unpaid' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'paid', label: 'Paid' },
  { key: 'void', label: 'Void' },
];

const PAGE_SIZE = 25;

const owes = (inv: Invoice) => !inv.is_void && inv.balance > 0.009;

const matchesFilter = (inv: Invoice, filter: Filter) => {
  switch (filter) {
    case 'open':
      return owes(inv);
    case 'overdue':
      return !inv.is_void && inv.status === 'overdue';
    case 'paid':
      return !inv.is_void && inv.balance <= 0.009 && inv.total_amount > 0;
    case 'void':
      return !!inv.is_void;
    default:
      return true;
  }
};

export default function Invoices() {
  const { invoices, isLoading, isRefreshing, fetchInvoices, fetchInvoiceById, createInvoice, recordPayment, updateInvoiceDiscount, deleteInvoice } = useInvoices();
  const { patients } = usePatients();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const [viewId, setViewId] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<Invoice | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [invoiceFor, setInvoiceFor] = useState<Patient | null>(null);
  const [toDelete, setToDelete] = useState<Invoice | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Links into this page: ?q= fills the search, ?patientId= starts an invoice for that patient.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const q = params.get('q');
    const patientId = params.get('patientId');
    if (q) setSearch(q);
    if (patientId) {
      const patient = patients.find((p) => p.id === patientId);
      if (!patient) return; // wait for the list of patients
      setInvoiceFor(patient);
    }
    if (q || patientId) {
      params.delete('q');
      params.delete('patientId');
      const next = params.toString();
      navigate({ pathname: location.pathname, search: next ? `?${next}` : '' }, { replace: true });
    }
  }, [location.pathname, location.search, navigate, patients]);

  useEffect(() => setPage(1), [search, filter]);

  const afterMoneyChange = async () => {
    await fetchInvoices();
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['patient-record'] });
  };

  const totals = useMemo(() => {
    const monthStart = `${todayIso().slice(0, 7)}-01`;
    let owed = 0;
    let overdueCount = 0;
    let overdueAmount = 0;
    let invoicedThisMonth = 0;
    for (const inv of invoices) {
      if (inv.is_void) continue;
      if (inv.balance > 0.009) owed += inv.balance;
      if (inv.status === 'overdue') {
        overdueCount += 1;
        overdueAmount += inv.balance;
      }
      if (inv.invoice_date >= monthStart) invoicedThisMonth += inv.total_amount;
    }
    return { owed, overdueCount, overdueAmount, invoicedThisMonth };
  }, [invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return invoices
      .filter((inv) => matchesFilter(inv, filter))
      .filter((inv) => {
        if (!q) return true;
        const name = `${inv.patient?.first_name || ''} ${inv.patient?.last_name || ''}`.toLowerCase();
        return (
          inv.invoice_number.toLowerCase().includes(q) ||
          name.includes(q) ||
          (inv.patient?.patient_number || '').toLowerCase().includes(q) ||
          (digits.length >= 3 && (inv.patient?.phone || '').replace(/\D/g, '').includes(digits))
        );
      })
      .sort((a, b) => `${b.invoice_date} ${b.created_at}`.localeCompare(`${a.invoice_date} ${a.created_at}`));
  }, [invoices, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const start = (page - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);
  const viewed = viewId ? invoices.find((inv) => inv.id === viewId) || null : null;

  const patientName = (inv: Invoice) => (inv.patient ? `${inv.patient.first_name} ${inv.patient.last_name}`.trim() : 'Unknown patient');

  const confirmDelete = async () => {
    if (!toDelete || isDeleting) return;
    setIsDeleting(true);
    const result = await deleteInvoice(toDelete.id);
    setIsDeleting(false);
    if (!result.success) {
      toast({ title: 'Could not delete the invoice', description: result.error || 'Try again.', variant: 'destructive' });
      return;
    }
    toast({ title: 'Invoice deleted', description: toDelete.invoice_number });
    setToDelete(null);
    await afterMoneyChange();
  };

  const rowMenu = (inv: Invoice) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`More for ${inv.invoice_number}`}>
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onSelect={() => setViewId(inv.id)}>
          <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
          Open invoice
        </DropdownMenuItem>
        {inv.patient_id && (
          <DropdownMenuItem asChild>
            <Link to={`/patients/${inv.patient_id}?tab=billing`}>
              <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
              Open patient
            </Link>
          </DropdownMenuItem>
        )}
        {inv.amount_paid <= 0.009 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setToDelete(inv)} className="text-destructive focus:text-destructive">
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Delete invoice
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const header = (
    <Header
      title="Billing"
      subtitle="Every invoice and what is still owed"
      actions={
        <Button onClick={() => setIsPickerOpen(true)}>
          <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
          New invoice
        </Button>
      }
    />
  );

  if (isLoading && invoices.length === 0) {
    return (
      <div className="min-h-screen">
        {header}
        <div className="space-y-4 p-4 sm:p-6" aria-busy="true" aria-label="Loading invoices">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {header}

      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setFilter('open')}
            className="rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-[hsl(var(--border-hover))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="text-sm text-muted-foreground">Owed to the clinic</p>
            <p className={cn('mt-1 font-display text-2xl font-semibold', totals.owed > 0 ? 'text-destructive' : 'text-foreground')}>{formatMoney(totals.owed)}</p>
          </button>
          <button
            type="button"
            onClick={() => setFilter('overdue')}
            className="rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-[hsl(var(--border-hover))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <p className="text-sm text-muted-foreground">Overdue</p>
            <p className="mt-1 font-display text-2xl font-semibold text-foreground">
              {totals.overdueCount} {totals.overdueCount === 1 ? 'invoice' : 'invoices'}
            </p>
            {totals.overdueCount > 0 && <p className="text-xs text-muted-foreground">{formatMoney(totals.overdueAmount)} due</p>}
          </button>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">Invoiced this month</p>
            <p className="mt-1 font-display text-2xl font-semibold text-foreground">{formatMoney(totals.invoicedThisMonth)}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Search invoices"
              placeholder="Invoice number, patient name or phone"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div role="group" aria-label="Show" className="inline-flex w-fit flex-wrap rounded-md border border-border bg-muted p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={cn(
                  'rounded px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  filter === f.key ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          {isRefreshing && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Updating" />}
        </div>

        {pageRows.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-6 py-12 text-center">
            <p className="font-medium text-foreground">
              {search.trim() ? `No invoice matches “${search.trim()}”.` : invoices.length === 0 ? 'No invoices yet.' : 'No invoices in this view.'}
            </p>
            {invoices.length === 0 ? (
              <Button className="mt-4" onClick={() => setIsPickerOpen(true)}>
                <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
                Create the first invoice
              </Button>
            ) : (
              (search.trim() || filter !== 'all') && (
                <Button
                  variant="outline"
                  className="mt-4"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                >
                  Show all invoices
                </Button>
              )
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <ul className="divide-y divide-border md:hidden">
              {pageRows.map((inv) => (
                <li key={inv.id} className="space-y-1.5 px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" onClick={() => setViewId(inv.id)} className="font-semibold text-primary hover:underline">
                      {inv.invoice_number}
                    </button>
                    <InvoiceStatusBadge invoice={inv} />
                  </div>
                  <p className="truncate text-sm text-foreground">{patientName(inv)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatDay(inv.invoice_date)} · {invoiceSummary(inv)}
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm">
                      {formatMoney(inv.total_amount)} <span className="text-muted-foreground">total</span>
                      {owes(inv) && <span className="font-semibold text-destructive"> · {formatMoney(inv.balance)} due</span>}
                    </p>
                    <div className="flex items-center gap-1">
                      {owes(inv) && inv.patient && (
                        <Button variant="outline" size="sm" onClick={() => setPayFor(inv)}>
                          Take payment
                        </Button>
                      )}
                      {rowMenu(inv)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <Table className="hidden md:table">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Invoice</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>For</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setViewId(inv.id)}
                        className="font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {inv.invoice_number}
                      </button>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDay(inv.invoice_date)}</TableCell>
                    <TableCell className="max-w-[12rem]">
                      {inv.patient_id ? (
                        <Link to={`/patients/${inv.patient_id}?tab=billing`} className="block truncate text-foreground hover:text-primary hover:underline">
                          {patientName(inv)}
                        </Link>
                      ) : (
                        patientName(inv)
                      )}
                    </TableCell>
                    <TableCell className="max-w-[12rem] truncate text-muted-foreground" title={(inv.items || []).map((i) => i.description).join(', ')}>
                      {invoiceSummary(inv)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">{formatMoney(inv.total_amount)}</TableCell>
                    <TableCell className={cn('whitespace-nowrap text-right', owes(inv) ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
                      {owes(inv) ? formatMoney(inv.balance) : '-'}
                    </TableCell>
                    <TableCell>
                      <InvoiceStatusBadge invoice={inv} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-1">
                        {owes(inv) && inv.patient && (
                          <Button variant="outline" size="sm" onClick={() => setPayFor(inv)}>
                            Take payment
                          </Button>
                        )}
                        {rowMenu(inv)}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {filtered.length > PAGE_SIZE && (
          <DataTablePagination
            currentPage={page}
            totalPages={totalPages}
            startIndex={start}
            endIndex={Math.min(start + PAGE_SIZE, filtered.length)}
            totalItems={filtered.length}
            onPageChange={setPage}
          />
        )}
      </div>

      <InvoiceViewDialog
        presentation="panel"
        paymentLabel="Take payment"
        open={!!viewed}
        onOpenChange={(open) => {
          if (!open) setViewId(null);
        }}
        invoice={viewed}
        onUpdatePayment={(inv) => {
          setViewId(null);
          setPayFor(inv);
        }}
        onUpdateDiscount={async (inv, amount) => {
          const result = await updateInvoiceDiscount(inv.id, amount);
          if (!result.success) {
            toast({ title: 'Could not save the discount', description: result.error, variant: 'destructive' });
            return false;
          }
          toast({ title: 'Discount saved' });
          await afterMoneyChange();
          return true;
        }}
      />

      {payFor?.patient && (
        <TakePaymentSheet
          open={!!payFor}
          onOpenChange={(open) => {
            if (!open) setPayFor(null);
          }}
          patient={payFor.patient}
          unpaidInvoices={[payFor]}
          initialInvoiceId={payFor.id}
          recordPayment={recordPayment}
          onSaved={afterMoneyChange}
        />
      )}

      <PatientPickerDialog
        open={isPickerOpen}
        onOpenChange={setIsPickerOpen}
        patients={patients}
        title="New invoice for…"
        onPick={(patient) => {
          setIsPickerOpen(false);
          setInvoiceFor(patient);
        }}
      />

      {invoiceFor && (
        <NewInvoiceSheet
          open={!!invoiceFor}
          onOpenChange={(open) => {
            if (!open) setInvoiceFor(null);
          }}
          patient={invoiceFor}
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

      <AlertDialog open={!!toDelete} onOpenChange={(open) => !open && !isDeleting && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {toDelete?.invoice_number}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the invoice for {toDelete ? patientName(toDelete) : ''} for good. Only an invoice with no payments can be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              Delete invoice
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
