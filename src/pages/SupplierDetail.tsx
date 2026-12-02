import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Banknote, ChevronLeft, FilePlus2, FileText, MessageCircle, MoreHorizontal, Pencil, Phone, Trash2 } from 'lucide-react';
import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { SupplierFormDialog } from '@/components/suppliers/SupplierFormDialog';
import { SupplierBillDialog } from '@/components/suppliers/SupplierBillDialog';
import { SupplierPaymentDialog } from '@/components/suppliers/SupplierPaymentDialog';
import { useIsMobile, useToast } from '@/hooks';
import { SUPPLIER_TYPE_LABEL, useSuppliers } from '@/hooks/api/useSuppliers';
import { useSupplierActivity } from '@/hooks/api/useSupplierActivity';
import {
  METHOD_OPTIONS,
  SUPPLIER_LEDGER_LIMIT,
  balanceWords,
  useExpenseCategoryOptions,
  useSupplierAccountActions,
  useSupplierAccountTotals,
  useSupplierLedger,
} from '@/hooks/api/useSupplierAccounts';
import { formatDay, formatMoney } from '@/lib/format';
import { toWhatsAppNumber } from '@/lib/phone';
import { cn } from '@/lib/utils';
import type { SupplierLedgerEntry } from '@/types';

const cardClass = 'rounded-xl border border-border bg-card';
const PURCHASES_SHOWN = 50;
const METHOD_LABEL: Record<string, string> = Object.fromEntries(METHOD_OPTIONS.map(([v, label]) => [v, label]));

function Tile({ label, value, tone }: { label: string; value: string; tone?: 'owe' | 'advance' | 'settled' }) {
  return (
    <div className={cn(cardClass, 'p-4', tone === 'owe' && 'border-warning/40 bg-warning/5')}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-1 font-display text-xl font-semibold tracking-tight text-foreground',
          tone === 'advance' && 'text-success',
        )}
      >
        {value}
      </p>
    </div>
  );
}

/** "Rs. 6,000", "Rs. 2,500 advance" or "Settled", for what was owed after an entry. */
const owedText = (balance: number) => {
  if (balance > 0.004) return formatMoney(balance);
  if (balance < -0.004) return `${formatMoney(-balance)} advance`;
  return 'Settled';
};

export default function SupplierDetail() {
  const { supplierId = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { suppliers, isLoading, updateSupplier, deleteSupplier } = useSuppliers();
  const { summaryFor, itemNameById, isLoading: isLoadingActivity } = useSupplierActivity();
  const accounts = useSupplierAccountTotals();
  const ledger = useSupplierLedger(supplierId || null);
  const accountsOn = accounts.available === true;
  const categories = useExpenseCategoryOptions({ enabled: accountsOn });
  const { deleteBill, deletePayment } = useSupplierAccountActions();
  // Phones get the account as a list; the table needs a tablet's width.
  const isMobile = useIsMobile();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  // Whether they were still bought from when the delete dialog opened, so its words stay put while it closes.
  const [deleteWhileActive, setDeleteWhileActive] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [billForm, setBillForm] = useState<{ open: boolean; bill?: SupplierLedgerEntry | null; opening?: boolean }>({ open: false });
  const [paymentForm, setPaymentForm] = useState<{ open: boolean; payment?: SupplierLedgerEntry | null }>({ open: false });
  // The entry stays set after its dialog closes, so the dialog's words do not change while it fades out.
  const [entryToDelete, setEntryToDelete] = useState<SupplierLedgerEntry | null>(null);
  const [isDeleteEntryOpen, setIsDeleteEntryOpen] = useState(false);
  const [isDeletingEntry, setIsDeletingEntry] = useState(false);

  const supplier = suppliers.find((s) => s.id === supplierId) || null;
  const summary = summaryFor(supplierId);
  const totals = accounts.totalsFor(supplierId);
  const balance = totals?.balance ?? 0;
  const hasMoneyHistory = !!totals && totals.bill_count + totals.payment_count > 0;

  if (!supplier) {
    return (
      <div className="min-h-screen">
        <Header title={isLoading ? 'Supplier' : 'Supplier not found'} />
        <div className="space-y-3 p-4 sm:p-6">
          {isLoading ? (
            <div className="h-40 animate-pulse rounded-xl bg-muted/60" aria-busy="true" aria-label="Loading" />
          ) : (
            <p className="text-sm text-muted-foreground">It may have been deleted.</p>
          )}
          <Link to="/suppliers" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            All suppliers
          </Link>
        </div>
      </div>
    );
  }

  const wa = toWhatsAppNumber(supplier.phone);
  // The Inventory supplier ledger groups items by their typed name and phone, which phase 26 keeps equal to the supplier's.
  const ledgerKey = `${supplier.name.trim().toLowerCase()}|${(supplier.phone || '').trim().toLowerCase()}`;
  const categoryName = (id: string | null) => (id ? categories.options.find((c) => c.id === id)?.name : undefined);

  const reloadAccount = async () => {
    await Promise.all([accounts.refresh(), ledger.refresh()]);
  };

  const afterSave = (message: string) => {
    toast({ title: 'Saved', description: message });
    void reloadAccount();
  };

  // One bill or payment in the account: shared by the table (tablet and up) and the list (phones).
  const entryParts = (e: SupplierLedgerEntry) => {
    const isBill = e.kind === 'bill';
    // The badge already says Bill or Payment, so an entry without its own words shows only the badge.
    const title = isBill
      ? e.description || ''
      : e.description && e.description !== `Payment to ${supplier.name}`
        ? e.description
        : '';
    const details = isBill
      ? [e.reference && `Bill no. ${e.reference}`, e.stock_movement_id && 'from a stock-in', e.notes].filter(Boolean)
      : [e.payment_method && METHOD_LABEL[e.payment_method], categoryName(e.category_id)].filter(Boolean);
    return { isBill, title, details };
  };

  const entryHeading = (isBill: boolean, title: string) => (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <span className={cn('rounded px-1.5 py-0.5 text-[11px] font-medium', isBill ? 'bg-muted text-muted-foreground' : 'bg-success/10 text-success')}>
        {isBill ? 'Bill' : 'Payment'}
      </span>
      {title && <span className="font-medium text-foreground">{title}</span>}
    </span>
  );

  const entryDetails = (e: SupplierLedgerEntry, details: (string | false | null | undefined)[]) =>
    details.length > 0 || e.patient_name ? (
      <span className="mt-0.5 block text-xs text-muted-foreground">
        {e.patient_name && e.patient_id && (
          <>
            <Link to={`/patients/${e.patient_id}`} className="font-medium text-primary hover:underline">
              {e.patient_name}
            </Link>
            {details.length > 0 && ' · '}
          </>
        )}
        {details.join(' · ')}
      </span>
    ) : null;

  const entryMenu = (e: SupplierLedgerEntry, isBill: boolean) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          aria-label={`More for the ${isBill ? 'bill' : 'payment'} of ${formatMoney(e.amount)} on ${formatDay(e.date, { year: true })}`}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => (isBill ? setBillForm({ open: true, bill: e }) : setPaymentForm({ open: true, payment: e }))}>
          <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
          Edit
        </DropdownMenuItem>
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onSelect={() => {
            setEntryToDelete(e);
            setIsDeleteEntryOpen(true);
          }}
        >
          <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const confirmDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    const result = await deleteSupplier(supplier.id);
    setIsDeleting(false);
    if (!result.success) {
      toast({ title: 'Could not delete the supplier', description: result.error, variant: 'destructive' });
      return;
    }
    setIsDeleteOpen(false);
    toast({ title: 'Supplier deleted', description: supplier.name });
    navigate('/suppliers');
  };

  const stopBuying = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    const result = await updateSupplier(supplier.id, {
      name: supplier.name,
      supplier_type: supplier.supplier_type,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      notes: supplier.notes,
      is_active: false,
    });
    setIsDeleting(false);
    if (!result.success) {
      toast({ title: 'Could not change the supplier', description: result.error, variant: 'destructive' });
      return;
    }
    setIsDeleteOpen(false);
    toast({ title: 'Marked as not buying now', description: `${supplier.name} is kept with their account, and hidden when choosing a supplier.` });
  };

  const confirmDeleteEntry = async () => {
    if (!entryToDelete || isDeletingEntry) return;
    setIsDeletingEntry(true);
    const result = entryToDelete.kind === 'bill' ? await deleteBill(entryToDelete.id) : await deletePayment(entryToDelete.id);
    setIsDeletingEntry(false);
    if (!result.success) {
      toast({ title: entryToDelete.kind === 'bill' ? 'Could not delete the bill' : 'Could not delete the payment', description: result.error, variant: 'destructive' });
      return;
    }
    toast({ title: entryToDelete.kind === 'bill' ? 'Bill deleted' : 'Payment deleted', description: formatMoney(entryToDelete.amount) });
    setIsDeleteEntryOpen(false);
    void reloadAccount();
  };

  const actions = (
    <div className="flex flex-wrap gap-2">
      {supplier.phone && (
        <Button variant="outline" asChild>
          <a href={`tel:${supplier.phone.replace(/[^\d+]/g, '')}`}>
            <Phone className="mr-2 h-4 w-4" aria-hidden="true" />
            Call
          </a>
        </Button>
      )}
      {wa && (
        <Button variant="outline" asChild>
          <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
            WhatsApp
          </a>
        </Button>
      )}
      <Button variant={accountsOn ? 'outline' : 'default'} onClick={() => setIsEditOpen(true)}>
        <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
        Edit
      </Button>
    </div>
  );

  const purchases = summary.purchases;
  const words = balanceWords(balance);
  const entries = ledger.entries;

  return (
    <div className="min-h-screen">
      <Header
        title={supplier.name}
        subtitle={[SUPPLIER_TYPE_LABEL[supplier.supplier_type], !supplier.is_active && 'not buying from them now'].filter(Boolean).join(' · ')}
        actions={actions}
      />

      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/suppliers" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            All suppliers
          </Link>
          {summary.items.length > 0 && (
            <Link
              to={`/inventory?sl=1&slSupplier=${encodeURIComponent(ledgerKey)}&slTab=overview&slRange=30d`}
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Stock ledger, PDF and WhatsApp share
            </Link>
          )}
        </div>

        {accountsOn ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label={words.label} value={words.tone === 'settled' ? formatMoney(0) : formatMoney(Math.abs(balance))} tone={words.tone} />
            <Tile label="Billed so far" value={formatMoney(totals?.billed ?? 0)} />
            <Tile label="Paid so far" value={formatMoney(totals?.paid ?? 0)} />
            <Tile label="Their items in stock" value={formatMoney(summary.stockValue)} />
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Items" value={String(summary.items.length)} />
            <Tile label="In stock now" value={formatMoney(summary.stockValue)} />
            <Tile label="Bought (stock in)" value={formatMoney(summary.bought)} />
            <Tile label="Last purchase" value={summary.lastPurchase ? formatDay(summary.lastPurchase, { year: true }) : '—'} />
          </div>
        )}

        {accountsOn && (
          <section className={cardClass} aria-labelledby="supplier-account-title">
            <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-5">
              <div>
                <h2 id="supplier-account-title" className="font-display text-base font-semibold text-foreground">
                  Account
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Bills add to what you owe them; payments take it down.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => setBillForm({ open: true })}>
                  <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  Add bill
                </Button>
                <Button size="sm" onClick={() => setPaymentForm({ open: true })}>
                  <Banknote className="mr-2 h-4 w-4" aria-hidden="true" />
                  Record payment
                </Button>
              </div>
            </div>

            {ledger.loadError ? (
              <p role="status" className="mx-4 my-4 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-foreground sm:mx-5">
                The account could not be loaded. {ledger.loadError}
              </p>
            ) : entries.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-8 text-center sm:px-5">
                <p className="max-w-md text-sm text-muted-foreground">
                  {ledger.isLoading
                    ? 'Loading…'
                    : `No bills or payments yet. Add a bill when ${supplier.name} gives you one, and record each payment you make.`}
                </p>
                {!ledger.isLoading && (
                  <Button variant="link" size="sm" onClick={() => setBillForm({ open: true, opening: true })}>
                    Already owe them money? Add what you owe now
                  </Button>
                )}
              </div>
            ) : (
              <div className="mt-3">
                {isMobile ? (
                  <ul className="divide-y divide-border border-t border-border">
                    {entries.map((e) => {
                      const { isBill, title, details } = entryParts(e);
                      return (
                        <li key={`${e.kind}-${e.id}`} className="flex items-start gap-2 py-3 pl-4 pr-2 text-sm">
                          <div className="min-w-0 flex-1">
                            {entryHeading(isBill, title)}
                            {entryDetails(e, details)}
                            <span className="mt-1 block text-xs text-muted-foreground">
                              {formatDay(e.date, { year: true })}
                              {' · '}
                              {e.balance > 0.004
                                ? `owed after: ${formatMoney(e.balance)}`
                                : e.balance < -0.004
                                  ? `advance after: ${formatMoney(-e.balance)}`
                                  : 'settled'}
                            </span>
                          </div>
                          <span
                            className={cn(
                              'shrink-0 whitespace-nowrap pt-0.5 font-semibold tabular-nums',
                              isBill ? 'text-foreground' : 'text-success',
                            )}
                          >
                            {formatMoney(e.amount)}
                          </span>
                          <span className="-mt-1 shrink-0">{entryMenu(e, isBill)}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-left text-xs text-muted-foreground">
                          <th className="px-4 py-2 font-medium sm:px-5">Date</th>
                          <th className="px-2 py-2 font-medium">Details</th>
                          <th className="px-2 py-2 text-right font-medium">Bill</th>
                          <th className="px-2 py-2 text-right font-medium">Paid</th>
                          <th className="px-2 py-2 text-right font-medium">Owed after</th>
                          <th className="w-10 px-2 py-2 sm:pr-4">
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {entries.map((e) => {
                          const { isBill, title, details } = entryParts(e);
                          return (
                            <tr key={`${e.kind}-${e.id}`} className="align-top">
                              <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:px-5">{formatDay(e.date, { year: true })}</td>
                              <td className="min-w-[10rem] px-2 py-2.5">
                                {entryHeading(isBill, title)}
                                {entryDetails(e, details)}
                              </td>
                              <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-foreground">{isBill ? formatMoney(e.amount) : ''}</td>
                              <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-success">{isBill ? '' : formatMoney(e.amount)}</td>
                              <td
                                className={cn(
                                  'whitespace-nowrap px-2 py-2.5 text-right tabular-nums',
                                  e.balance > 0.004 ? 'text-foreground' : 'text-muted-foreground',
                                )}
                              >
                                {owedText(e.balance)}
                              </td>
                              <td className="px-2 py-1.5 text-right sm:pr-4">{entryMenu(e, isBill)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {entries.length >= SUPPLIER_LEDGER_LIMIT && (
                  <p className="px-4 py-3 text-xs text-muted-foreground sm:px-5">
                    Showing the latest {SUPPLIER_LEDGER_LIMIT}. The amounts owed count every earlier bill and payment too.
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          <section className={cn(cardClass, 'p-4 sm:p-5 lg:col-span-1')} aria-labelledby="supplier-details-title">
            <h2 id="supplier-details-title" className="font-display text-base font-semibold text-foreground">
              Details
            </h2>
            <dl className="mt-3 space-y-3 text-sm">
              {[
                ['Phone', supplier.phone],
                ['Email', supplier.email],
                ['Address', supplier.address],
                ['Notes', supplier.notes],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 whitespace-pre-line break-words text-foreground">{value || '—'}</dd>
                </div>
              ))}
            </dl>
            <Button
              variant="ghost"
              size="sm"
              className="mt-4 text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => {
                setDeleteWhileActive(supplier.is_active);
                setIsDeleteOpen(true);
              }}
            >
              <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Delete supplier
            </Button>
          </section>

          <section className={cn(cardClass, 'lg:col-span-2')} aria-labelledby="supplier-items-title">
            <div className="flex items-center justify-between gap-2 px-4 pt-4 sm:px-5">
              <h2 id="supplier-items-title" className="font-display text-base font-semibold text-foreground">
                Items they supply
              </h2>
              <Link to="/inventory" className="text-sm font-medium text-primary hover:underline">
                Inventory
              </Link>
            </div>
            {summary.items.length === 0 ? (
              <p className="px-4 py-8 text-sm text-muted-foreground sm:px-5">
                {isLoadingActivity ? 'Loading…' : 'No items yet. In Inventory, choose this supplier on an item to link it.'}
              </p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="px-4 py-2 font-medium sm:px-5">Item</th>
                      <th className="px-2 py-2 font-medium">In stock</th>
                      <th className="px-2 py-2 text-right font-medium">Unit cost</th>
                      <th className="px-4 py-2 text-right font-medium sm:px-5">Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {summary.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-2.5 sm:px-5">
                          <span className="font-medium text-foreground">{item.item_name}</span>
                          {item.category_name && <span className="block text-xs text-muted-foreground">{item.category_name}</span>}
                        </td>
                        <td className="px-2 py-2.5 tabular-nums text-foreground">
                          {item.current_quantity} {item.unit_of_measure}
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-muted-foreground">{formatMoney(item.unit_cost)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-foreground sm:px-5">
                          {formatMoney(item.current_quantity * item.unit_cost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <section className={cardClass} aria-labelledby="supplier-purchases-title">
          <div className="px-4 pt-4 sm:px-5">
            <h2 id="supplier-purchases-title" className="font-display text-base font-semibold text-foreground">
              Stock received
            </h2>
            {purchases.length > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatMoney(summary.bought)} of stock in so far
                {summary.lastPurchase ? `, last on ${formatDay(summary.lastPurchase, { year: true })}` : ''}. This is the stock record; what you owe is in
                the account{accountsOn ? ' above' : ''}.
              </p>
            )}
          </div>
          {purchases.length === 0 ? (
            <p className="px-4 py-8 text-sm text-muted-foreground sm:px-5">
              {isLoadingActivity ? 'Loading…' : 'No stock-in recorded for their items yet. Record one with Stock in on an item in Inventory.'}
            </p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2 font-medium sm:px-5">Date</th>
                    <th className="px-2 py-2 font-medium">Item</th>
                    <th className="px-2 py-2 text-right font-medium">Qty</th>
                    <th className="px-2 py-2 text-right font-medium">Unit cost</th>
                    <th className="px-4 py-2 text-right font-medium sm:px-5">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {purchases.slice(0, PURCHASES_SHOWN).map((p) => (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:px-5">{formatDay(p.date, { year: true })}</td>
                      <td className="px-2 py-2.5 text-foreground">{itemNameById.get(p.inventory_item_id) || 'Deleted item'}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-foreground">{p.quantity}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-muted-foreground">{formatMoney(p.unit_cost)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-foreground sm:px-5">{formatMoney(p.quantity * p.unit_cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {purchases.length > PURCHASES_SHOWN && (
                <p className="px-4 py-3 text-xs text-muted-foreground sm:px-5">
                  Showing the latest {PURCHASES_SHOWN} of {purchases.length}. The stock ledger has them all.
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      <SupplierFormDialog
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
        supplier={supplier}
        onSave={(input) => updateSupplier(supplier.id, input)}
        onSaved={(s) => toast({ title: 'Supplier updated', description: s.name })}
      />

      {accountsOn && (
        <>
          <SupplierBillDialog
            open={billForm.open}
            onOpenChange={(open) => setBillForm((prev) => ({ ...prev, open }))}
            supplier={supplier}
            bill={billForm.bill}
            opening={billForm.opening}
            categories={categories.options}
            onAddCategory={categories.addCategory}
            onSaved={afterSave}
          />
          <SupplierPaymentDialog
            open={paymentForm.open}
            onOpenChange={(open) => setPaymentForm((prev) => ({ ...prev, open }))}
            supplier={supplier}
            payment={paymentForm.payment}
            owed={balance}
            categories={categories.options}
            onAddCategory={categories.addCategory}
            onSaved={afterSave}
          />
        </>
      )}

      <AlertDialog open={isDeleteEntryOpen} onOpenChange={(open) => !open && !isDeletingEntry && setIsDeleteEntryOpen(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{entryToDelete?.kind === 'payment' ? 'Delete this payment?' : 'Delete this bill?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {entryToDelete?.kind === 'payment'
                ? `${formatMoney(entryToDelete.amount)} paid on ${formatDay(entryToDelete.date, { year: true })}. It is removed from Expenses too, and what you owe ${supplier.name} goes up by that much.`
                : entryToDelete
                  ? `${formatMoney(entryToDelete.amount)} billed on ${formatDay(entryToDelete.date, { year: true })}. What you owe ${supplier.name} goes down by that much.${
                      entryToDelete.stock_movement_id ? ' The stock-in itself stays in Inventory.' : ''
                    } A payment made with it stays; delete that too if it was also a mistake.`
                  : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingEntry}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingEntry}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteEntry();
              }}
            >
              {isDeletingEntry ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isDeleteOpen} onOpenChange={(open) => !isDeleting && setIsDeleteOpen(open)}>
        <AlertDialogContent>
          {hasMoneyHistory ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{supplier.name} cannot be deleted</AlertDialogTitle>
                <AlertDialogDescription>
                  They have bills or payments on record, and those must stay for your accounts.{' '}
                  {deleteWhileActive
                    ? 'Mark them as not buying now instead: they stay here with their account, and are hidden when you choose a supplier for an item.'
                    : 'They are already marked as not buying now, so they are hidden when you choose a supplier for an item.'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isDeleting}>Close</AlertDialogCancel>
                {deleteWhileActive && (
                  <AlertDialogAction
                    disabled={isDeleting}
                    onClick={(e) => {
                      e.preventDefault();
                      void stopBuying();
                    }}
                  >
                    {isDeleting ? 'Saving…' : 'Mark as not buying now'}
                  </AlertDialogAction>
                )}
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {supplier.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  {summary.items.length === 1
                    ? 'Their item stays in Inventory with the supplier’s name still typed on it, just no longer linked. Its purchase history stays too.'
                    : summary.items.length > 1
                      ? `Their ${summary.items.length} items stay in Inventory with the supplier’s name still typed on them, just no longer linked. Their purchase history stays too.`
                      : 'They have no items, so nothing else changes.'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isDeleting}>Keep supplier</AlertDialogCancel>
                <AlertDialogAction
                  disabled={isDeleting}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={(e) => {
                    e.preventDefault();
                    void confirmDelete();
                  }}
                >
                  {isDeleting ? 'Deleting…' : 'Delete supplier'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
