import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ChoiceGroup } from '@/components/suppliers/ChoiceGroup';
import { PatientField } from '@/components/suppliers/PatientField';
import { PaymentCategoryField } from '@/components/suppliers/PaymentCategoryField';
import { METHOD_OPTIONS, defaultPaymentCategoryId, useSupplierAccountActions, type CategoryOption } from '@/hooks/api/useSupplierAccounts';
import { formatMoney, parseAmount, todayIso } from '@/lib/format';
import type { PaymentMethod, Supplier, SupplierLedgerEntry } from '@/types';

type Paid = 'none' | 'full' | 'part';
type Field = 'date' | 'amount' | 'description' | 'reference' | 'paid' | 'paidAmount' | 'notes';

const MAX_BILL = 100_000_000;
const OPENING_BALANCE = 'Opening balance';

interface SupplierBillDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplier: Supplier;
  /** Editing this bill; without it, a new one is added. */
  bill?: SupplierLedgerEntry | null;
  /** A new opening balance: what was already owed before bills were recorded here. */
  opening?: boolean;
  categories: CategoryOption[];
  onAddCategory: (name: string) => Promise<string | null>;
  onSaved: (message: string) => void;
}

/** Add or edit what a supplier billed the clinic, and (when adding) what was paid at the time. */
export function SupplierBillDialog({ open, onOpenChange, supplier, bill, opening, categories, onAddCategory, onSaved }: SupplierBillDialogProps) {
  const ids = useId();
  const { addBill, updateBill } = useSupplierAccountActions();
  const isLab = supplier.supplier_type === 'lab';
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [patientId, setPatientId] = useState<string | null>(null);
  const [paid, setPaid] = useState<Paid | ''>('');
  const [paidAmount, setPaidAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [categoryId, setCategoryId] = useState('');
  const [requestId, setRequestId] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!open) return;
    setDate(bill?.date ?? todayIso());
    setAmount(bill ? String(bill.amount) : '');
    setDescription(bill?.description ?? (opening ? OPENING_BALANCE : ''));
    setReference(bill?.reference ?? '');
    setNotes(bill?.notes ?? '');
    setPatientId(bill?.patient_id ?? null);
    setPaid(opening ? 'none' : '');
    setPaidAmount('');
    setMethod('cash');
    setCategoryId(defaultPaymentCategoryId(categories, supplier.supplier_type));
    setRequestId(crypto.randomUUID());
    setErrors({});
    setSaveError('');
    setIsSaving(false);
    // Only when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Categories can arrive after the form opened.
  useEffect(() => {
    if (open && !categoryId && categories.length > 0) setCategoryId(defaultPaymentCategoryId(categories, supplier.supplier_type));
  }, [open, categoryId, categories, supplier.supplier_type]);

  const clear = (field: Field) => setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  const isNew = !bill;
  const amountValue = parseAmount(amount);
  const paidValue = paid === 'full' ? amountValue ?? 0 : paid === 'part' ? parseAmount(paidAmount) ?? 0 : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const next: Partial<Record<Field, string>> = {};
    // An opening balance has no bill of its own, so its messages say "the date" and "the amount you owe".
    if (!date) next.date = opening ? 'Choose the date.' : 'Choose the date on the bill.';
    else if (date > todayIso()) next.date = opening ? 'The date cannot be in the future.' : 'The bill date cannot be in the future.';
    if (!amount.trim()) next.amount = opening ? 'Enter the amount you owe them.' : 'Enter the bill amount.';
    else if (amountValue === null) next.amount = 'Enter the amount as a number, like 6000 or 6000.50.';
    else if (amountValue <= 0) next.amount = 'Enter an amount above zero.';
    else if (amountValue > MAX_BILL) next.amount = 'That amount is too large. Check the number.';
    if (description.trim().length > 200) next.description = 'Keep this under 200 characters.';
    if (reference.trim().length > 60) next.reference = 'Keep the bill number under 60 characters.';
    if (notes.trim().length > 500) next.notes = 'Keep the notes under 500 characters.';
    if (isNew && !opening) {
      if (!paid) next.paid = 'Choose whether you paid any of it at the time.';
      else if (paid === 'part') {
        const part = parseAmount(paidAmount);
        if (!paidAmount.trim()) next.paidAmount = 'Enter how much you paid.';
        else if (part === null) next.paidAmount = 'Enter the amount as a number, like 2000.';
        else if (part <= 0) next.paidAmount = 'Enter an amount above zero, or choose Not paid yet.';
        else if (amountValue !== null && part > amountValue + 0.004)
          next.paidAmount = 'That is more than the bill. Choose Paid in full, and record anything extra as a payment.';
        else if (amountValue !== null && part >= amountValue - 0.004) next.paidAmount = 'That is the whole bill. Choose Paid in full instead.';
      }
    }
    setErrors(next);
    setSaveError('');
    if (Object.keys(next).length > 0 || amountValue === null) {
      window.setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    if (isNew) {
      const result = await addBill({
        supplierId: supplier.id,
        amount: amountValue,
        billDate: date,
        description,
        reference,
        notes,
        patientId: isLab ? patientId : null,
        paidNow: paidValue,
        paymentMethod: method,
        categoryId: categoryId || null,
        requestId,
      });
      savingRef.current = false;
      setIsSaving(false);
      if (!result.success) {
        setSaveError(result.error || 'The bill could not be saved. Check your connection and try again.');
        return;
      }
      onOpenChange(false);
      if (result.alreadySaved) onSaved('That bill was already saved.');
      else if (paidValue <= 0) onSaved(`${formatMoney(amountValue)} added to what you owe ${supplier.name}.`);
      else if (paidValue >= amountValue) onSaved(`Bill and payment of ${formatMoney(amountValue)} saved. The payment also shows in Expenses.`);
      else onSaved(`Bill saved: ${formatMoney(paidValue)} paid, ${formatMoney(amountValue - paidValue)} still owed. The payment also shows in Expenses.`);
      return;
    }

    const result = await updateBill(bill.id, {
      amount: amountValue,
      billDate: date,
      description,
      reference,
      notes,
      ...(isLab ? { patientId } : {}),
    });
    savingRef.current = false;
    setIsSaving(false);
    if (!result.success) {
      setSaveError(result.error || 'The bill could not be saved. Check your connection and try again.');
      return;
    }
    onOpenChange(false);
    onSaved('Bill updated.');
  };

  const errorText = (field: Field) =>
    errors[field] ? (
      <p id={`${ids}-${field}-error`} role="alert" className="text-sm font-medium text-destructive">
        {errors[field]}
      </p>
    ) : null;
  const fieldProps = (field: Field) => ({
    id: `${ids}-${field}`,
    'aria-invalid': !!errors[field],
    'aria-describedby': errors[field] ? `${ids}-${field}-error` : undefined,
  });

  const title = !isNew ? 'Edit bill' : opening ? `What you already owe ${supplier.name}` : `Add a bill from ${supplier.name}`;
  const subtitle = !isNew
    ? 'Changing the amount changes what you owe them.'
    : opening
      ? 'What you owed them before you started recording bills here. Later bills and payments count from this.'
      : 'What they billed you. It adds to what you owe them, minus anything you paid at the time.';

  return (
    <Dialog open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={submit} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-amount`}>{opening ? 'Amount owed (Rs.)' : 'Bill amount (Rs.)'}</Label>
              <Input
                {...fieldProps('amount')}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                placeholder="0"
                onChange={(e) => {
                  setAmount(e.target.value);
                  clear('amount');
                  clear('paidAmount');
                }}
              />
              {errorText('amount')}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-date`}>{opening ? 'As of' : 'Bill date'}</Label>
              <Input
                {...fieldProps('date')}
                type="date"
                max={todayIso()}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  clear('date');
                }}
              />
              {errorText('date')}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-description`}>
              What for <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              {...fieldProps('description')}
              value={description}
              maxLength={200}
              autoComplete="off"
              placeholder={isLab ? 'e.g. PFM crown, upper right 6' : 'e.g. Composite, bond and gloves'}
              onChange={(e) => {
                setDescription(e.target.value);
                clear('description');
              }}
            />
            {errorText('description')}
          </div>

          {!opening && (
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-reference`}>
                Their bill number <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                {...fieldProps('reference')}
                value={reference}
                maxLength={60}
                autoComplete="off"
                onChange={(e) => {
                  setReference(e.target.value);
                  clear('reference');
                }}
              />
              {errorText('reference')}
            </div>
          )}

          {isLab && !opening && (
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-patient`}>
                Patient <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <PatientField id={`${ids}-patient`} value={patientId} fallbackName={bill?.patient_name} onChange={setPatientId} />
            </div>
          )}

          {isNew && !opening && (
            <fieldset className="space-y-3 rounded-lg border border-border p-3">
              <legend className="px-1 text-sm font-medium text-foreground">Paid at the time?</legend>
              <ChoiceGroup
                id={`${ids}-paid`}
                label="Paid at the time?"
                value={paid}
                options={[
                  ['none', 'Not paid yet'],
                  ['full', 'Paid in full'],
                  ['part', 'Paid part'],
                ]}
                invalid={!!errors.paid}
                describedBy={errors.paid ? `${ids}-paid-error` : undefined}
                onChange={(v) => {
                  setPaid(v);
                  clear('paid');
                  clear('paidAmount');
                }}
              />
              {errorText('paid')}

              {paid === 'part' && (
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-paidAmount`}>Paid now (Rs.)</Label>
                  <Input
                    {...fieldProps('paidAmount')}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={paidAmount}
                    placeholder="0"
                    onChange={(e) => {
                      setPaidAmount(e.target.value);
                      clear('paidAmount');
                    }}
                  />
                  {errorText('paidAmount')}
                </div>
              )}

              {(paid === 'full' || paid === 'part') && (
                <>
                  <div className="space-y-1.5">
                    <Label id={`${ids}-method-label`}>Paid by</Label>
                    <ChoiceGroup<PaymentMethod> label="Paid by" value={method} options={METHOD_OPTIONS} onChange={setMethod} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`${ids}-category`}>Expense category</Label>
                    <PaymentCategoryField
                      id={`${ids}-category`}
                      value={categoryId}
                      options={categories}
                      supplierType={supplier.supplier_type}
                      onChange={setCategoryId}
                      onAddCategory={onAddCategory}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {amountValue && paidValue > 0
                      ? paidValue >= amountValue
                        ? `${formatMoney(paidValue)} is saved as an expense too, so Money out counts it once.`
                        : `${formatMoney(paidValue)} is saved as an expense; ${formatMoney(Math.max(0, amountValue - paidValue))} stays owed.`
                      : 'What you paid is saved as an expense too, so Money out counts it once.'}
                  </p>
                </>
              )}
            </fieldset>
          )}

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-notes`}>
              Notes <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              {...fieldProps('notes')}
              rows={2}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                clear('notes');
              }}
            />
            {errorText('notes')}
          </div>

          {saveError && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive">
              {saveError}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Saving…' : isNew ? (opening ? 'Save opening balance' : 'Save bill') : 'Save changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
