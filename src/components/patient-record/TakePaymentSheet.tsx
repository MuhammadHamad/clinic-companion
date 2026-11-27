import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks';
import { formatDay, formatMoney, parseAmount } from '@/lib/format';
import type { Invoice, Patient, PaymentMethod } from '@/types';
import { focusFirstInvalid, invoiceSummary } from './helpers';

export type RecordPayment = (
  invoiceId: string,
  payment: {
    amount: number;
    payment_method: PaymentMethod;
    reference_number?: string;
    notes?: string;
    requestId?: string;
  },
) => Promise<{ success: boolean; error?: string }>;

interface TakePaymentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: Patient;
  /** Invoices with money still owed, oldest first. */
  unpaidInvoices: Invoice[];
  /** The invoice to start on. Without it, the oldest unpaid invoice is chosen. */
  initialInvoiceId?: string | null;
  recordPayment: RecordPayment;
  /** Runs after a payment is saved, to reload what the page shows. */
  onSaved: () => void | Promise<void>;
}

const NOTE_LIMIT = 200;

export function TakePaymentSheet({ open, onOpenChange, patient, unpaidInvoices, initialInvoiceId, recordPayment, onSaved }: TakePaymentSheetProps) {
  const { toast } = useToast();
  const ids = useId();
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [amountError, setAmountError] = useState('');
  const [notesError, setNotesError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // Set the moment a save starts. State alone updates a render later, which lets a double click through.
  const savingRef = useRef(false);
  // One id per opening of the panel: saving twice from the same panel records one payment.
  const [requestId, setRequestId] = useState('');

  useEffect(() => {
    if (!open) return;
    const start = unpaidInvoices.find((inv) => inv.id === initialInvoiceId) || unpaidInvoices[0];
    setInvoiceId(start?.id || '');
    setAmount(start ? String(start.balance) : '');
    setMethod('cash');
    setReference('');
    setNotes('');
    setAmountError('');
    setNotesError('');
    setSaveError('');
    setIsSaving(false);
    setRequestId(crypto.randomUUID());
    // Only when the panel opens: a refresh of the invoices behind it must not wipe what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // The list can arrive a moment after the panel opens (straight after an invoice is created).
  useEffect(() => {
    if (!open || unpaidInvoices.length === 0) return;
    if (unpaidInvoices.some((inv) => inv.id === invoiceId)) return;
    const start = unpaidInvoices.find((inv) => inv.id === initialInvoiceId) || unpaidInvoices[0];
    setInvoiceId(start.id);
    setAmount(String(start.balance));
  }, [open, unpaidInvoices, invoiceId, initialInvoiceId]);

  const invoice = unpaidInvoices.find((inv) => inv.id === invoiceId) || null;
  const totalDue = unpaidInvoices.reduce((sum, inv) => sum + inv.balance, 0);

  const chooseInvoice = (id: string) => {
    const next = unpaidInvoices.find((inv) => inv.id === id);
    setInvoiceId(id);
    setAmount(next ? String(next.balance) : '');
    setAmountError('');
    setSaveError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || !invoice) return;

    const value = parseAmount(amount);
    let nextAmountError = '';
    if (!amount.trim()) nextAmountError = 'Enter an amount.';
    else if (value === null) nextAmountError = 'Enter the amount as a number, like 1500 or 1500.50.';
    else if (value <= 0) nextAmountError = 'Enter an amount above zero.';
    else if (value > invoice.balance + 0.009) {
      nextAmountError = `That is more than the ${formatMoney(invoice.balance)} due on ${invoice.invoice_number}.`;
    }
    const nextNotesError = notes.length > NOTE_LIMIT ? `Keep the note under ${NOTE_LIMIT} characters.` : '';
    setAmountError(nextAmountError);
    setNotesError(nextNotesError);
    setSaveError('');
    if (nextAmountError || nextNotesError || value === null) {
      focusFirstInvalid(e.currentTarget as HTMLElement);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    const result = await recordPayment(invoice.id, {
      amount: value,
      payment_method: method,
      reference_number: reference.trim() || undefined,
      notes: notes.trim() || undefined,
      requestId,
    });
    savingRef.current = false;
    setIsSaving(false);

    if (!result.success) {
      setSaveError(result.error || 'The payment could not be saved. Check your connection and try again.');
      return;
    }
    toast({
      title: 'Payment saved',
      description: `${formatMoney(value)} for ${invoice.invoice_number}`,
    });
    onOpenChange(false);
    await onSaved();
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="text-left">
          <SheetTitle>Take payment</SheetTitle>
          <SheetDescription>
            {patient.first_name} {patient.last_name} · {totalDue > 0 ? `${formatMoney(totalDue)} due in total` : 'No balance due'}
          </SheetDescription>
        </SheetHeader>

        {unpaidInvoices.length === 0 || !invoice ? (
          <div className="mt-6 space-y-4">
            <p className="text-sm text-foreground">Nothing is due, so there is no payment to take.</p>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-foreground">Invoice</legend>
              {unpaidInvoices.length === 1 ? (
                <div className="rounded-lg border border-border p-3 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-semibold text-foreground">{invoice.invoice_number}</span>
                    <span className="font-semibold text-destructive">{formatMoney(invoice.balance)} due</span>
                  </div>
                  <div className="text-muted-foreground">
                    {formatDay(invoice.invoice_date)} · {invoiceSummary(invoice)}
                  </div>
                </div>
              ) : (
                <RadioGroup value={invoiceId} onValueChange={chooseInvoice} className="gap-2">
                  {unpaidInvoices.map((inv) => (
                    <Label
                      key={inv.id}
                      htmlFor={`${ids}-inv-${inv.id}`}
                      className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm font-normal has-[[data-state=checked]]:border-primary"
                    >
                      <RadioGroupItem id={`${ids}-inv-${inv.id}`} value={inv.id} className="mt-0.5" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="font-semibold text-foreground">{inv.invoice_number}</span>
                          <span className="font-semibold text-destructive">{formatMoney(inv.balance)} due</span>
                        </span>
                        <span className="block text-muted-foreground">
                          {formatDay(inv.invoice_date)} · {invoiceSummary(inv)}
                        </span>
                      </span>
                    </Label>
                  ))}
                </RadioGroup>
              )}
              {unpaidInvoices.length > 1 && (
                <p className="text-xs text-muted-foreground">A payment goes to one invoice. The oldest is chosen first.</p>
              )}
            </fieldset>

            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-amount`}>Amount (Rs.)</Label>
              <Input
                id={`${ids}-amount`}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setAmountError('');
                  setSaveError('');
                }}
                aria-invalid={!!amountError}
                aria-describedby={amountError ? `${ids}-amount-error` : undefined}
                className={amountError ? 'border-destructive focus-visible:ring-destructive' : undefined}
              />
              {amountError && (
                <p id={`${ids}-amount-error`} role="alert" className="text-sm font-medium text-destructive">
                  {amountError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-method`}>Method</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                <SelectTrigger id={`${ids}-method`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="bank_transfer">Bank transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-reference`}>
                Reference <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={`${ids}-reference`}
                value={reference}
                maxLength={100}
                autoComplete="off"
                onChange={(e) => setReference(e.target.value)}
                placeholder="TXN-48213"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-notes`}>
                Note <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id={`${ids}-notes`}
                rows={2}
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setNotesError('');
                }}
                aria-invalid={!!notesError}
                aria-describedby={notesError ? `${ids}-notes-error` : undefined}
              />
              {notesError && (
                <p id={`${ids}-notes-error`} role="alert" className="text-sm font-medium text-destructive">
                  {notesError}
                </p>
              )}
            </div>

            {saveError && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive">
                {saveError}
              </p>
            )}

            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => onOpenChange(false)} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" className="flex-[2]" disabled={isSaving}>
                {isSaving ? 'Saving…' : 'Save payment'}
              </Button>
            </div>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
