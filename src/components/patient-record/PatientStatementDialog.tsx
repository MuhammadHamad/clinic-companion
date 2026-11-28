import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { useTenant } from '@/contexts/TenantContext';
import type { Invoice, Patient, Payment } from '@/types';

interface PatientStatementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: Patient | null;
  invoices: Invoice[];
  payments: Payment[];
  isLoading?: boolean;
}

/**
 * The printable account statement: every invoice and payment in date order with a running balance.
 * Moved here from the old patient pop-up with the same layout, so the printed page looks the same; the print
 * rules for it are in index.css (.patient-statement-print). One change: entries on the same day are in the
 * order they were recorded.
 */
export function PatientStatementDialog({ open, onOpenChange, patient, invoices, payments, isLoading = false }: PatientStatementDialogProps) {
  // The print rules key off these two classes on <body>.
  useEffect(() => {
    if (!open) return;
    document.body.classList.add('statement-open');
    const afterPrint = () => document.body.classList.remove('printing-statement');
    window.addEventListener('afterprint', afterPrint);
    return () => {
      window.removeEventListener('afterprint', afterPrint);
      document.body.classList.remove('statement-open');
      document.body.classList.remove('printing-statement');
    };
  }, [open]);

  const { activeClinic } = useTenant();

  const handlePrint = () => {
    document.body.classList.add('printing-statement');
    window.print();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto pr-2 patient-statement-print !bg-white !text-slate-900 !border-0">
        <DialogHeader>
          {/* Whose statement this is, on screen and on paper. */}
          {activeClinic?.name && <p className="text-base font-bold text-slate-900">{activeClinic.name}</p>}
          <DialogTitle className="text-xl text-slate-900">Patient Statement</DialogTitle>
          <DialogDescription className="text-slate-600">
            {patient ? `Financial history for ${patient.first_name} ${patient.last_name}` : 'Patient financial history'}
          </DialogDescription>
        </DialogHeader>

        {patient &&
          (() => {
            if (isLoading) {
              return <div className="rounded-lg border p-6 text-center text-muted-foreground">Loading statement...</div>;
            }

            const patientInvoices = invoices;
            const invoiceNumberById = new Map(patientInvoices.map((inv) => [inv.id, inv.invoice_number] as const));

            type LedgerEntry = {
              id: string;
              type: 'invoice' | 'payment';
              date: string;
              sortKey: string;
              reference: string;
              description: string;
              debit: number; // charges
              credit: number; // payments
            };

            // By day, then by the time it was recorded: several entries on one day keep their real order,
            // so the running balance reads right line by line.
            const orderKey = (day?: string, recordedAt?: string) => `${(day || recordedAt || '').slice(0, 10)} ${recordedAt || ''}`;

            const entries: LedgerEntry[] = [
              ...patientInvoices.map((inv) => ({
                id: `inv-${inv.id}`,
                type: 'invoice' as const,
                date: inv.invoice_date || inv.created_at,
                sortKey: orderKey(inv.invoice_date, inv.created_at),
                reference: inv.invoice_number,
                description: inv.notes || 'Treatment invoice',
                debit: inv.total_amount,
                credit: 0,
              })),
              ...payments.map((p) => ({
                id: `pay-${p.id}`,
                type: 'payment' as const,
                date: p.payment_date || p.created_at,
                sortKey: orderKey(p.payment_date, p.created_at),
                reference: invoiceNumberById.get(p.invoice_id) || '-',
                description: p.notes || 'Payment received',
                debit: 0,
                credit: p.amount,
              })),
            ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));

            const formatDate = (value: string) => {
              if (!value) return '-';
              const d = new Date(value);
              if (Number.isNaN(d.getTime())) return value;
              return d.toLocaleDateString('en-GB');
            };

            let running = 0;
            const rows = entries.map((e) => {
              running += e.debit - e.credit;
              return { ...e, balance: running };
            });

            const totalDebits = rows.reduce((sum, r) => sum + r.debit, 0);
            const totalCredits = rows.reduce((sum, r) => sum + r.credit, 0);
            const outstanding = totalDebits - totalCredits;

            return (
              <div className="space-y-4 mt-2 text-sm">
                <div className="p-4 rounded-lg border bg-white text-slate-900 shadow-sm patient-statement-card">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-medium text-slate-600">Patient</div>
                      <div className="text-lg font-semibold text-slate-900">
                        {patient.first_name} {patient.last_name}
                      </div>
                      <div className="mt-1 text-xs text-slate-600">
                        <span className="font-medium text-slate-700">Patient ID:</span> {patient.patient_number || '-'}
                      </div>
                      <div className="mt-1 text-xs text-slate-600">
                        <span className="font-medium text-slate-700">Phone:</span> {patient.phone || '-'}
                        <span className="mx-2 text-slate-300">|</span>
                        <span className="font-medium text-slate-700">Email:</span> {patient.email || '-'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-medium text-slate-600">Statement Date</div>
                      <div className="text-sm font-semibold text-slate-900">{new Date().toLocaleDateString('en-GB')}</div>
                      <div className="mt-1 text-xs text-slate-600">
                        <span className="font-medium text-slate-700">Currency:</span> PKR (Rs.)
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="p-4 rounded-lg border bg-white text-slate-900 shadow-sm patient-statement-card">
                    <div className="text-xs font-medium text-slate-600">Total Debits (Invoices)</div>
                    <div className="text-xl font-semibold text-slate-900">Rs. {totalDebits.toLocaleString()}</div>
                  </div>
                  <div className="p-4 rounded-lg border bg-white text-slate-900 shadow-sm patient-statement-card">
                    <div className="text-xs font-medium text-slate-600">Total Credits (Payments)</div>
                    <div className="text-xl font-semibold text-slate-900">Rs. {totalCredits.toLocaleString()}</div>
                  </div>
                  <div className="p-4 rounded-lg border bg-white text-slate-900 shadow-sm patient-statement-card">
                    <div className="text-xs font-medium text-slate-600">Outstanding Balance</div>
                    <div className={cn('text-xl font-semibold', outstanding > 0 ? 'text-destructive' : 'text-slate-900')}>
                      Rs. {outstanding.toLocaleString()}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border overflow-hidden bg-white shadow-sm patient-statement-table-wrapper">
                  <Table className="patient-statement-table text-sm table-fixed">
                    <TableHeader>
                      <TableRow className="bg-slate-50">
                        <TableHead className="font-semibold text-slate-700 w-[100px]">Date</TableHead>
                        <TableHead className="font-semibold text-slate-700 w-[90px]">Reference</TableHead>
                        <TableHead className="font-semibold text-slate-700">Description</TableHead>
                        <TableHead className="text-right w-[110px] font-semibold text-slate-700">Debit</TableHead>
                        <TableHead className="text-right w-[110px] font-semibold text-slate-700">Credit</TableHead>
                        <TableHead className="text-right w-[110px] font-semibold text-slate-700">Balance</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={6} className="text-center py-8 text-slate-500">
                            No financial activity yet
                          </TableCell>
                        </TableRow>
                      ) : (
                        rows.map((r) => (
                          <TableRow key={r.id} className={cn('hover:bg-slate-50/60', r.type === 'payment' && 'bg-emerald-50/60')}>
                            <TableCell className="text-slate-700 py-3 whitespace-nowrap">{formatDate(r.date)}</TableCell>
                            <TableCell className="font-medium text-slate-900 py-3 whitespace-nowrap">{r.reference}</TableCell>
                            <TableCell className="py-3" title={r.description}>
                              <div className="flex items-start gap-2">
                                <span
                                  className={cn(
                                    'mt-[1px] inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium border whitespace-nowrap',
                                    r.type === 'payment'
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                      : 'bg-slate-100 text-slate-700 border-slate-200',
                                  )}
                                >
                                  {r.type === 'payment' ? 'Payment' : 'Invoice'}
                                </span>
                                <span className="text-slate-700 truncate">{r.description}</span>
                              </div>
                            </TableCell>
                            <TableCell className={cn('text-right py-3 whitespace-nowrap', r.debit ? 'text-rose-700 font-medium' : 'text-slate-400')}>
                              {r.debit ? `Rs. ${r.debit.toLocaleString()}` : '-'}
                            </TableCell>
                            <TableCell
                              className={cn('text-right py-3 whitespace-nowrap', r.credit ? 'text-emerald-700 font-medium' : 'text-slate-400')}
                            >
                              {r.credit ? `Rs. ${r.credit.toLocaleString()}` : '-'}
                            </TableCell>
                            <TableCell
                              className={cn('text-right py-3 whitespace-nowrap font-semibold', r.balance > 0 ? 'text-destructive' : 'text-slate-900')}
                            >
                              Rs. {r.balance.toLocaleString()}
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            );
          })()}

        <DialogFooter className="no-print">
          <Button
            variant="outline"
            className="bg-white text-slate-900 border-slate-300 hover:bg-slate-50 hover:text-slate-900"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button type="button" onClick={handlePrint}>
            Print Statement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
