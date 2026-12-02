import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, FileText, MessageCircle, Pencil, Phone, Trash2 } from 'lucide-react';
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
import { SupplierFormDialog } from '@/components/suppliers/SupplierFormDialog';
import { useToast } from '@/hooks';
import { SUPPLIER_TYPE_LABEL, useSuppliers } from '@/hooks/api/useSuppliers';
import { useSupplierActivity } from '@/hooks/api/useSupplierActivity';
import { formatDay, formatMoney } from '@/lib/format';
import { toWhatsAppNumber } from '@/lib/phone';
import { cn } from '@/lib/utils';

const cardClass = 'rounded-xl border border-border bg-card';
const PURCHASES_SHOWN = 50;

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className={cn(cardClass, 'p-4')}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-xl font-semibold tracking-tight text-foreground">{value}</p>
    </div>
  );
}

export default function SupplierDetail() {
  const { supplierId = '' } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { suppliers, isLoading, updateSupplier, deleteSupplier } = useSuppliers();
  const { summaryFor, itemNameById, isLoading: isLoadingActivity } = useSupplierActivity();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const supplier = suppliers.find((s) => s.id === supplierId) || null;
  const summary = summaryFor(supplierId);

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
      <Button onClick={() => setIsEditOpen(true)}>
        <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
        Edit
      </Button>
    </div>
  );

  const purchases = summary.purchases;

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
              Ledger, PDF and WhatsApp share
            </Link>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Items" value={String(summary.items.length)} />
          <Tile label="In stock now" value={formatMoney(summary.stockValue)} />
          <Tile label="Bought (stock in)" value={formatMoney(summary.bought)} />
          <Tile label="Last purchase" value={summary.lastPurchase ? formatDay(summary.lastPurchase, { year: true }) : '—'} />
        </div>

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
              onClick={() => setIsDeleteOpen(true)}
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
          <h2 id="supplier-purchases-title" className="px-4 pt-4 font-display text-base font-semibold text-foreground sm:px-5">
            Purchases
          </h2>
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
                  Showing the latest {PURCHASES_SHOWN} of {purchases.length}. The ledger has them all.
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

      <AlertDialog open={isDeleteOpen} onOpenChange={(open) => !isDeleting && setIsDeleteOpen(open)}>
        <AlertDialogContent>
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
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
