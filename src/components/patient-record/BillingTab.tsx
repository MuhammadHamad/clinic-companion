import { FilePlus2, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { formatDay, formatMoney } from '@/lib/format';
import type { PatientRecord, PatientRecordSummary } from '@/hooks/api/usePatientRecord';
import type { Invoice } from '@/types';
import { ON_CARD_BUTTON, PAYMENT_METHOD_LABEL, invoiceSummary } from './helpers';
import { InvoiceStatusBadge } from './status';

interface BillingTabProps {
  record: PatientRecord;
  summary: PatientRecordSummary;
  canBill: boolean;
  onOpenInvoice: (invoice: Invoice) => void;
  onPayInvoice: (invoice: Invoice) => void;
  onNewInvoice: () => void;
  onStatement: () => void;
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'danger' | 'success' }) {
  return (
    <div className="min-w-[9rem] flex-1 rounded-xl border border-border bg-card px-4 py-3">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div
        className={cn(
          'font-display text-xl font-semibold text-foreground',
          tone === 'danger' && 'text-destructive',
          tone === 'success' && 'text-success',
        )}
      >
        {value}
      </div>
    </div>
  );
}

export function BillingTab({ record, summary, canBill, onOpenInvoice, onPayInvoice, onNewInvoice, onStatement }: BillingTabProps) {
  const numberById = new Map(record.invoices.map((inv) => [inv.id, inv.invoice_number] as const));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-stretch gap-3">
        <Stat label="Billed" value={formatMoney(summary.billed)} />
        <Stat label="Paid" value={formatMoney(summary.paid)} />
        <Stat label="Due" value={formatMoney(summary.due)} tone={summary.due > 0 ? 'danger' : 'success'} />
        {/* Taking a payment lives in the page header and on each unpaid row, so it is not repeated here. */}
        <div className="flex flex-1 basis-40 items-center justify-end">
          <Button variant="outline" onClick={onStatement}>
            <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
            Statement
          </Button>
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-labelledby="invoices-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="invoices-heading" className="font-display text-base font-semibold text-foreground">
            Invoices
          </h2>
          {canBill && (
            <Button variant="ghost" size="sm" className={ON_CARD_BUTTON} onClick={onNewInvoice}>
              <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
              New invoice
            </Button>
          )}
        </div>
        {record.invoices.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No invoices yet.</p>
        ) : (
          <>
            {/* Phones: one block per invoice. In a table the amount due and the pay button end up off to the side. */}
            <ul aria-label="Invoices" className="mt-2 divide-y divide-border md:hidden">
              {record.invoices.map((inv) => {
                const owes = inv.balance > 0.009 && !inv.is_void;
                return (
                  <li key={inv.id} className="space-y-1.5 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenInvoice(inv)}
                        className="font-semibold text-primary underline-offset-2 hover:underline"
                      >
                        {inv.invoice_number}
                      </button>
                      <InvoiceStatusBadge invoice={inv} />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {formatDay(inv.invoice_date)} · {invoiceSummary(inv)}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                      <p className="text-sm text-foreground">
                        {formatMoney(inv.total_amount)} <span className="text-muted-foreground">total</span>
                        {owes && <span className="font-semibold text-destructive"> · {formatMoney(inv.balance)} due</span>}
                      </p>
                      {owes && (
                        <Button variant="ghost" size="sm" className={ON_CARD_BUTTON} onClick={() => onPayInvoice(inv)}>
                          Take payment
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 hidden overflow-x-auto md:block">
              <Table aria-label="Invoices" className="min-w-[760px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>For</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Due</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {record.invoices.map((inv) => (
                    <TableRow key={inv.id}>
                      <TableCell className="whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(inv)}
                          className="font-semibold text-primary underline-offset-2 hover:underline"
                        >
                          {inv.invoice_number}
                        </button>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatDay(inv.invoice_date)}</TableCell>
                      <TableCell className="max-w-[10rem] truncate xl:max-w-[16rem]" title={(inv.items || []).map((i) => i.description).join(', ')}>
                        {invoiceSummary(inv)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">{formatMoney(inv.total_amount)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">{formatMoney(inv.amount_paid)}</TableCell>
                      <TableCell className={cn('whitespace-nowrap text-right font-semibold', inv.balance > 0.009 && 'text-destructive')}>
                        {formatMoney(inv.balance)}
                      </TableCell>
                      <TableCell>
                        <InvoiceStatusBadge invoice={inv} />
                      </TableCell>
                      <TableCell className="text-right">
                        {inv.balance > 0.009 && !inv.is_void && (
                          <Button variant="ghost" size="sm" className={ON_CARD_BUTTON} onClick={() => onPayInvoice(inv)}>
                            Take payment
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-labelledby="payments-heading">
        <h2 id="payments-heading" className="font-display text-base font-semibold text-foreground">
          Payments
        </h2>
        {record.payments.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No payments recorded.</p>
        ) : (
          <>
            <ul aria-label="Payments" className="mt-2 divide-y divide-border md:hidden">
              {record.payments.map((p) => (
                <li key={p.id} className="py-3 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-foreground">{formatMoney(p.amount)}</span>
                    <span className="whitespace-nowrap text-muted-foreground">{formatDay(p.payment_date)}</span>
                  </div>
                  <p className="break-words text-muted-foreground">
                    {[PAYMENT_METHOD_LABEL[p.payment_method] || p.payment_method, numberById.get(p.invoice_id), p.reference_number || p.notes]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </li>
              ))}
            </ul>
            <div className="mt-2 hidden overflow-x-auto md:block">
              <Table aria-label="Payments" className="min-w-[560px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Invoice</TableHead>
                    <TableHead>Reference</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {record.payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="whitespace-nowrap">{formatDay(p.payment_date)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right font-semibold">{formatMoney(p.amount)}</TableCell>
                      <TableCell className="whitespace-nowrap">{PAYMENT_METHOD_LABEL[p.payment_method] || p.payment_method}</TableCell>
                      <TableCell className="whitespace-nowrap">{numberById.get(p.invoice_id) || '-'}</TableCell>
                      <TableCell className="max-w-[14rem] truncate" title={p.reference_number || p.notes || undefined}>
                        {p.reference_number || p.notes || '-'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
