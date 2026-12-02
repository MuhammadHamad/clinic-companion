import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ChoiceGroup } from '@/components/suppliers/ChoiceGroup';
import { PaymentCategoryField } from '@/components/suppliers/PaymentCategoryField';
import { METHOD_OPTIONS, defaultPaymentCategoryId, useSupplierAccountActions, type CategoryOption } from '@/hooks/api/useSupplierAccounts';
import { formatMoney, parseAmount, todayIso } from '@/lib/format';
import type { PaymentMethod, Supplier, SupplierLedgerEntry } from '@/types';

type Field = 'date' | 'amount' | 'description';

// The Expenses page allows up to this much per expense, so the payment can be edited there too.
const MAX_PAYMENT = 10_000_000;

interface SupplierPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplier: Supplier;
  /** Editing this payment; without it, a new one is recorded. */
  payment?: SupplierLedgerEntry | null;
  /** What is owed to the supplier now (negative: an advance). */
  owed: number;
  categories: CategoryOption[];
  onAddCategory: (name: string) => Promise<string | null>;
  onSaved: (message: string) => void;
}

/** Record or edit a payment to a supplier. It is saved as an expense linked to the supplier. */
export function SupplierPaymentDialog({ open, onOpenChange, supplier, payment, owed, categories, onAddCategory, onSaved }: SupplierPaymentDialogProps) {
  const ids = useId();
  const { addPayment, updatePayment } = useSupplierAccountActions();
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const defaultDescription = `Payment to ${supplier.name}`;

  useEffect(() => {
    if (!open) return;
    setDate(payment?.date ?? todayIso());
    setAmount(payment ? String(payment.amount) : '');
    setMethod(payment?.payment_method ?? 'cash');
    setCategoryId(payment?.category_id ?? defaultPaymentCategoryId(categories, supplier.supplier_type));
    setDescription(payment?.description && payment.description !== defaultDescription ? payment.description : '');
    setErrors({});
    setSaveError('');
    setIsSaving(false);
    // Only when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open && !payment && !categoryId && categories.length > 0) setCategoryId(defaultPaymentCategoryId(categories, supplier.supplier_type));
  }, [open, payment, categoryId, categories, supplier.supplier_type]);

  const clear = (field: Field) => setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  const isNew = !payment;
  const amountValue = parseAmount(amount);
  const owedNow = Math.max(0, owed);
  const extra = isNew && amountValue !== null && amountValue > owedNow + 0.004 ? amountValue - owedNow : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const next: Partial<Record<Field, string>> = {};
    if (!date) next.date = 'Choose the date you paid.';
    else if (date > todayIso()) next.date = 'The payment date cannot be in the future.';
    if (!amount.trim()) next.amount = 'Enter the amount you paid.';
    else if (amountValue === null) next.amount = 'Enter the amount as a number, like 5000 or 5000.50.';
    else if (amountValue <= 0) next.amount = 'Enter an amount above zero.';
    else if (amountValue > MAX_PAYMENT) next.amount = 'That amount is too large. Check the number, or record it in two payments.';
    if (description.trim().length > 200) next.description = 'Keep this under 200 characters.';
    setErrors(next);
    setSaveError('');
    if (Object.keys(next).length > 0 || amountValue === null) {
      window.setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    const input = {
      supplierId: supplier.id,
      supplierName: supplier.name,
      amount: amountValue,
      date,
      paymentMethod: method,
      categoryId: categoryId || null,
      description: description.trim() || defaultDescription,
    };
    const result = isNew ? await addPayment(input) : await updatePayment(payment.id, input);
    savingRef.current = false;
    setIsSaving(false);
    if (!result.success) {
      setSaveError(result.error || 'The payment could not be saved. Check your connection and try again.');
      return;
    }
    onOpenChange(false);
    onSaved(isNew ? `Payment of ${formatMoney(amountValue)} to ${supplier.name} saved. It also shows in Expenses.` : 'Payment updated.');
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

  return (
    <Dialog open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? `Pay ${supplier.name}` : 'Edit payment'}</DialogTitle>
          <DialogDescription>
            {isNew
              ? owed > 0.004
                ? `You owe them ${formatMoney(owed)}. The payment is also saved under Expenses.`
                : owed < -0.004
                  ? `You have already paid them ${formatMoney(-owed)} in advance. The payment is also saved under Expenses.`
                  : 'You owe them nothing now; a payment shows as an advance. It is also saved under Expenses.'
              : 'Changes here show under Expenses too.'}
          </DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={submit} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-amount`}>Amount paid (Rs.)</Label>
              <div className="flex gap-2">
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
                  }}
                />
                {isNew && owedNow > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0"
                    onClick={() => {
                      setAmount(String(Math.round(owedNow * 100) / 100));
                      clear('amount');
                    }}
                  >
                    All
                  </Button>
                )}
              </div>
              {errorText('amount')}
              {!errors.amount && extra > 0 && (
                <p className="text-xs text-muted-foreground">
                  {formatMoney(extra)} more than you owe. The extra shows as an advance.
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-date`}>Date paid</Label>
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
            <Label>Paid by</Label>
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

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-description`}>
              Note <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              {...fieldProps('description')}
              value={description}
              maxLength={200}
              autoComplete="off"
              placeholder="e.g. November bills"
              onChange={(e) => {
                setDescription(e.target.value);
                clear('description');
              }}
            />
            {errorText('description')}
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
              {isSaving ? 'Saving…' : isNew ? 'Save payment' : 'Save changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
