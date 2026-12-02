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
import { cn } from '@/lib/utils';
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

export type RecordSplitPayment = (
  patientId: string,
  payment: {
    parts: { invoiceId: string; amount: number }[];
    payment_method: PaymentMethod;
    reference_number?: string;
    notes?: string;
    requestId?: string;
  },
) => Promise<{ success: boolean; error?: string; alreadySaved?: boolean }>;

interface TakePaymentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: Patient;
  /** Invoices with money still owed, oldest first. */
  unpaidInvoices: Invoice[];
  /** The invoice to start on. Without it, the oldest unpaid invoice is chosen. */
  initialInvoiceId?: string | null;
  recordPayment: RecordPayment;
  /** Spreads one payment over several invoices. Without it, only one invoice can be paid at a time. */
  recordSplitPayment?: RecordSplitPayment;
  /** Runs after a payment is saved, to reload what the page shows. */
  onSaved: () => void | Promise<void>;
}

const NOTE_LIMIT = 200;

/** Oldest invoice first: fills each one's balance until the amount is used up. */
const spreadOldestFirst = (amount: number, invoices: Invoice[]) => {
  let left = Math.round(amount * 100);
  const parts: Record<string, string> = {};
  for (const inv of invoices) {
    const due = Math.round(inv.balance * 100);
    const take = Math.max(0, Math.min(left, due));
    parts[inv.id] = take > 0 ? String(take / 100) : '';
    left -= take;
  }
  return parts;
};

export function TakePaymentSheet({
  open,
  onOpenChange,
  patient,
  unpaidInvoices,
  initialInvoiceId,
  recordPayment,
  recordSplitPayment,
  onSaved,
}: TakePaymentSheetProps) {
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
  // Spreading one payment over several invoices.
  const [mode, setMode] = useState<'one' | 'split'>('one');
  const [splitAmount, setSplitAmount] = useState('');
  const [parts, setParts] = useState<Record<string, string>>({});
  // Once a part is typed by hand, a new total no longer re-spreads the parts.
  const [partsEdited, setPartsEdited] = useState(false);
  const [splitError, setSplitError] = useState('');
  const [partErrors, setPartErrors] = useState<Record<string, string>>({});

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
    setMode('one');
    setSplitAmount('');
    setParts({});
    setPartsEdited(false);
    setSplitError('');
    setPartErrors({});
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

  const canSplit = !!recordSplitPayment && unpaidInvoices.length > 1;
  const splitValue = splitAmount.trim() === '' ? null : parseAmount(splitAmount);
  const partsTotal = unpaidInvoices.reduce((sum, inv) => sum + (parseAmount(parts[inv.id] || '') ?? 0), 0);
  const unplaced = splitValue === null ? 0 : Math.round((splitValue - partsTotal) * 100) / 100;

  const changeSplitAmount = (raw: string) => {
    setSplitAmount(raw);
    setSplitError('');
    setSaveError('');
    if (!partsEdited) {
      const value = parseAmount(raw);
      setParts(value === null ? {} : spreadOldestFirst(value, unpaidInvoices));
      setPartErrors({});
    }
  };

  const changePart = (invoiceIdToChange: string, raw: string) => {
    setParts((prev) => ({ ...prev, [invoiceIdToChange]: raw }));
    setPartsEdited(true);
    setPartErrors((prev) => ({ ...prev, [invoiceIdToChange]: '' }));
    setSplitError('');
    setSaveError('');
  };

  const respread = () => {
    const value = parseAmount(splitAmount);
    setParts(value === null ? {} : spreadOldestFirst(value, unpaidInvoices));
    setPartsEdited(false);
    setPartErrors({});
    setSplitError('');
  };

  const handleSplitSubmit = async (form: HTMLElement) => {
    if (savingRef.current || !recordSplitPayment) return;
    let nextSplitError = '';
    if (!splitAmount.trim()) nextSplitError = 'Enter the amount received.';
    else if (splitValue === null) nextSplitError = 'Enter the amount as a number, like 1500 or 1500.50.';
    else if (splitValue <= 0) nextSplitError = 'Enter an amount above zero.';
    else if (splitValue > totalDue + 0.009) nextSplitError = `That is more than the ${formatMoney(totalDue)} due in total.`;

    const nextPartErrors: Record<string, string> = {};
    for (const inv of unpaidInvoices) {
      const raw = (parts[inv.id] || '').trim();
      if (!raw) continue;
      const value = parseAmount(raw);
      if (value === null) nextPartErrors[inv.id] = 'Enter a number, like 1500 or 1500.50.';
      else if (value > inv.balance + 0.009) nextPartErrors[inv.id] = `Only ${formatMoney(inv.balance)} is due on ${inv.invoice_number}.`;
    }
    const chosen = unpaidInvoices
      .map((inv) => ({ invoiceId: inv.id, amount: parseAmount(parts[inv.id] || '') ?? 0 }))
      .filter((part) => part.amount > 0);
    if (!nextSplitError && Object.keys(nextPartErrors).length === 0) {
      if (chosen.length === 0) nextSplitError = 'Put the amount on at least one invoice.';
      else if (Math.abs(unplaced) >= 0.005) {
        nextSplitError =
          unplaced > 0
            ? `${formatMoney(unplaced)} is not on any invoice yet. Add it to an invoice, or lower the amount received.`
            : `The invoices add up to ${formatMoney(-unplaced)} more than the amount received.`;
      }
    }
    const nextNotesError = notes.length > NOTE_LIMIT ? `Keep the note under ${NOTE_LIMIT} characters.` : '';
    setSplitError(nextSplitError);
    setPartErrors(nextPartErrors);
    setNotesError(nextNotesError);
    setSaveError('');
    if (nextSplitError || nextNotesError || Object.keys(nextPartErrors).length > 0 || splitValue === null) {
      focusFirstInvalid(form);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    const result = await recordSplitPayment(patient.id, {
      parts: chosen,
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
      description: result.alreadySaved
        ? 'This payment had already been saved.'
        : `${formatMoney(splitValue)} over ${chosen.length} ${chosen.length === 1 ? 'invoice' : 'invoices'}`,
    });
    onOpenChange(false);
    await onSaved();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'split' && canSplit) {
      await handleSplitSubmit(e.currentTarget as HTMLElement);
      return;
    }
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
            {canSplit && (
              <div role="radiogroup" aria-label="How to apply the payment" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
                {(
                  [
                    ['one', 'One invoice'],
                    ['split', 'Spread over invoices'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={mode === value}
                    onClick={() => {
                      setMode(value);
                      setSaveError('');
                    }}
                    className={cn(
                      'rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      mode === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {mode === 'split' && canSplit ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-split-amount`}>Amount received (Rs.)</Label>
                  <div className="flex gap-2">
                    <Input
                      id={`${ids}-split-amount`}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={splitAmount}
                      onChange={(e) => changeSplitAmount(e.target.value)}
                      aria-invalid={!!splitError}
                      aria-describedby={splitError ? `${ids}-split-error` : `${ids}-split-hint`}
                      className={splitError ? 'border-destructive focus-visible:ring-destructive' : undefined}
                    />
                    <Button type="button" variant="outline" className="shrink-0" onClick={() => changeSplitAmount(String(Math.round(totalDue * 100) / 100))}>
                      All due
                    </Button>
                  </div>
                  {splitError ? (
                    <p id={`${ids}-split-error`} role="alert" className="text-sm font-medium text-destructive">
                      {splitError}
                    </p>
                  ) : (
                    <p id={`${ids}-split-hint`} className="text-xs text-muted-foreground">
                      It goes to the oldest invoice first. Change any part below if the patient asks.
                    </p>
                  )}
                </div>

                <fieldset className="space-y-2">
                  <legend className="flex w-full items-center justify-between gap-2 text-sm font-medium text-foreground">
                    <span>Invoices</span>
                    {partsEdited && (
                      <button type="button" onClick={respread} className="text-xs font-medium text-primary hover:underline">
                        Spread again
                      </button>
                    )}
                  </legend>
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {unpaidInvoices.map((inv) => {
                      const err = partErrors[inv.id];
                      return (
                        <li key={inv.id} className="flex items-start gap-3 p-3 text-sm">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-semibold text-foreground">{inv.invoice_number}</span>
                              <span className="text-xs text-muted-foreground">{formatMoney(inv.balance)} due</span>
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {formatDay(inv.invoice_date)} · {invoiceSummary(inv)}
                            </div>
                            {err && (
                              <p id={`${ids}-part-error-${inv.id}`} role="alert" className="mt-1 text-xs font-medium text-destructive">
                                {err}
                              </p>
                            )}
                          </div>
                          <div className="w-28 shrink-0">
                            <Label htmlFor={`${ids}-part-${inv.id}`} className="sr-only">
                              Pay on {inv.invoice_number}
                            </Label>
                            <Input
                              id={`${ids}-part-${inv.id}`}
                              type="text"
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder="0"
                              value={parts[inv.id] || ''}
                              onChange={(e) => changePart(inv.id, e.target.value)}
                              aria-invalid={!!err}
                              aria-describedby={err ? `${ids}-part-error-${inv.id}` : undefined}
                              className={cn('text-right', err && 'border-destructive focus-visible:ring-destructive')}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {splitValue !== null && splitValue > 0 && (
                    <p
                      aria-live="polite"
                      className={cn('text-xs', Math.abs(unplaced) >= 0.005 ? 'font-medium text-destructive' : 'text-muted-foreground')}
                    >
                      {Math.abs(unplaced) < 0.005
                        ? `All ${formatMoney(splitValue)} is placed.`
                        : unplaced > 0
                          ? `${formatMoney(unplaced)} still to place.`
                          : `${formatMoney(-unplaced)} more than the amount received.`}
                    </p>
                  )}
                </fieldset>
              </>
            ) : (
              <>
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
                <p className="text-xs text-muted-foreground">
                  {canSplit ? 'Pays one invoice. To pay several at once, choose Spread over invoices.' : 'A payment goes to one invoice. The oldest is chosen first.'}
                </p>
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
              </>
            )}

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
