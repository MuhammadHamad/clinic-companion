import { useEffect, useId, useRef, useState } from 'react';
import { Plus, Settings2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useToast, useTreatmentTypes, useUserRole } from '@/hooks';
import { formatMoney, parseAmount } from '@/lib/format';
import { invoiceSchema } from '@/lib/validation';
import type { InvoiceItem, Patient } from '@/types';
import { focusFirstInvalid } from './helpers';
import { ManageServicesDialog } from './ManageServicesDialog';

export type CreateInvoice = (invoice: {
  patient_id: string;
  items: Omit<InvoiceItem, 'id' | 'invoice_id'>[];
  discount_amount: number;
  tax_amount: number;
  payment_terms?: string;
  notes?: string;
}) => Promise<{
  success: boolean;
  error?: string;
  data?: { id?: string } | null;
}>;

interface NewInvoiceSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: Patient;
  createInvoice: CreateInvoice;
  /** Runs after the invoice is saved. `takePayment` is true when the person asked to take a payment straight away. */
  onSaved: (invoiceId: string | null, takePayment: boolean) => void | Promise<void>;
}

type Line = {
  key: number;
  serviceId: string;
  description: string;
  tooth: string;
  quantity: string;
  price: string;
};
type LineError = { service?: string; tooth?: string; quantity?: string; price?: string };

/** Tooth numbers as dentists write them: FDI ("36", "36, 37", "11-13") or Palmer ("UR6"). Optional. */
const TOOTH_PATTERN = /^[A-Za-z0-9 ,/-]+$/;
const TOOTH_LIMIT = 30;

const NOTES_LIMIT = 500;
const MAX_LINES = 50;

export function NewInvoiceSheet({ open, onOpenChange, patient, createInvoice, onSaved }: NewInvoiceSheetProps) {
  const { toast } = useToast();
  const { treatmentTypes, isLoading: isLoadingServices, createTreatmentType, updateTreatmentType, deleteTreatmentType } = useTreatmentTypes();
  // Only an admin may change the price list (database rule); others choose from it.
  const { isAdmin, isSuperAdmin } = useUserRole();
  const canEditServices = isAdmin || isSuperAdmin;
  const ids = useId();
  const nextKey = useRef(1);
  const newLine = (): Line => ({
    key: nextKey.current++,
    serviceId: '',
    description: '',
    tooth: '',
    quantity: '1',
    price: '',
  });

  const [lines, setLines] = useState<Line[]>(() => [newLine()]);
  const [discount, setDiscount] = useState('');
  const [tax, setTax] = useState('');
  const [notes, setNotes] = useState('');
  const [lineErrors, setLineErrors] = useState<Record<number, LineError>>({});
  const [errors, setErrors] = useState<{
    discount?: string;
    tax?: string;
    notes?: string;
    save?: string;
  }>({});
  const [isSaving, setIsSaving] = useState(false);
  // Set the moment a save starts, so a double click cannot create the invoice twice.
  const savingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const [isServicesOpen, setIsServicesOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLines([newLine()]);
    setDiscount('');
    setTax('');
    setNotes('');
    setLineErrors({});
    setErrors({});
    setIsSaving(false);
    // Only when the panel opens.
  }, [open]);

  const updateLine = (key: number, patch: Partial<Line>) => {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
    setLineErrors((prev) => ({ ...prev, [key]: {} }));
    setErrors((prev) => ({ ...prev, save: undefined }));
  };

  const chooseService = (key: number, serviceId: string) => {
    const service = treatmentTypes.find((t) => t.id === serviceId);
    updateLine(key, {
      serviceId,
      description: service?.name || '',
      price: service ? String(service.default_price) : '',
    });
  };

  const lineTotal = (line: Line) => {
    const qty = /^\d+$/.test(line.quantity.trim()) ? Number(line.quantity) : 0;
    return qty * (parseAmount(line.price) ?? 0);
  };
  const subtotal = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const discountValue = discount.trim() === '' ? 0 : parseAmount(discount);
  const taxValue = tax.trim() === '' ? 0 : parseAmount(tax);
  const total = subtotal - (discountValue ?? 0) + (taxValue ?? 0);

  const submit = async (takePayment: boolean) => {
    if (savingRef.current) return;

    const nextLineErrors: Record<number, LineError> = {};
    for (const line of lines) {
      const err: LineError = {};
      const qty = line.quantity.trim();
      const price = parseAmount(line.price);
      if (!line.description) err.service = 'Choose a service.';
      const tooth = line.tooth.trim();
      if (tooth && (tooth.length > TOOTH_LIMIT || !TOOTH_PATTERN.test(tooth))) err.tooth = 'Use tooth numbers like 36, or 36, 37, or UR6.';
      if (!/^\d+$/.test(qty) || Number(qty) < 1 || Number(qty) > 9999) err.quantity = 'Enter a whole number from 1 to 9,999.';
      if (line.price.trim() === '') err.price = 'Enter a price.';
      else if (price === null || price > 999999) err.price = 'Enter the price as a number up to 999,999.';
      if (Object.keys(err).length > 0) nextLineErrors[line.key] = err;
    }
    const nextErrors: typeof errors = {};
    if (discountValue === null || discountValue > 999999) nextErrors.discount = 'Enter the discount as a number.';
    else if (discountValue > subtotal + (taxValue ?? 0) + 0.009) nextErrors.discount = 'The discount cannot be more than the invoice total.';
    if (taxValue === null || taxValue > 999999) nextErrors.tax = 'Enter the tax as a number.';
    if (notes.length > NOTES_LIMIT) nextErrors.notes = `Keep the note under ${NOTES_LIMIT} characters.`;

    setLineErrors(nextLineErrors);
    setErrors(nextErrors);
    if (Object.keys(nextLineErrors).length > 0 || Object.keys(nextErrors).length > 0) {
      focusFirstInvalid(formRef.current);
      return;
    }
    if (discountValue === null || taxValue === null) return;

    const items = lines.map((line) => {
      const quantity = Number(line.quantity);
      const unit_price = parseAmount(line.price) ?? 0;
      return {
        description: line.description,
        tooth_number: line.tooth.trim() || null,
        quantity,
        unit_price,
        total: quantity * unit_price,
      };
    });
    const payload = {
      patient_id: patient.id,
      items,
      discount_amount: discountValue,
      tax_amount: taxValue,
      notes: notes.trim() || undefined,
    };
    // The same rules every other invoice form in the app uses, as a last check.
    const parsed = invoiceSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors({ save: parsed.error.errors.map((e) => e.message).join('. ') });
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    const result = await createInvoice(payload);
    savingRef.current = false;
    setIsSaving(false);
    if (!result.success) {
      setErrors({
        save: result.error || 'The invoice could not be saved. Check your connection and try again.',
      });
      return;
    }
    // When a payment follows straight away, the payment panel opens on the new invoice and that is the confirmation.
    // A message here would sit on top of its Save button.
    if (!takePayment) {
      toast({
        title: 'Invoice created',
        description: `${formatMoney(total)} for ${patient.first_name} ${patient.last_name}`,
      });
    }
    onOpenChange(false);
    await onSaved(result.data?.id ?? null, takePayment);
  };

  return (
    <>
      <Sheet open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader className="text-left">
            <SheetTitle>New invoice</SheetTitle>
            <SheetDescription>
              {patient.first_name} {patient.last_name} · {patient.patient_number}
            </SheetDescription>
          </SheetHeader>

          <form
            ref={formRef}
            noValidate
            className="mt-6 space-y-5"
            onSubmit={(e) => {
              e.preventDefault();
              submit(false);
            }}
          >
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-foreground">Items</h3>
                {canEditServices && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setIsServicesOpen(true)}>
                    <Settings2 className="mr-2 h-4 w-4" aria-hidden="true" />
                    Manage services
                  </Button>
                )}
              </div>

              {!isLoadingServices && treatmentTypes.length === 0 && (
                <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground">
                  {canEditServices
                    ? 'There are no services to choose from yet. Add them with Manage services.'
                    : 'There are no services to choose from yet. Ask the clinic admin to add them.'}
                </p>
              )}

              {lines.map((line, index) => {
                const err = lineErrors[line.key] || {};
                return (
                  <fieldset key={line.key} className="space-y-3 rounded-lg border border-border p-3">
                    <legend className="sr-only">Item {index + 1}</legend>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${ids}-service-${line.key}`}>Service</Label>
                      <Select value={line.serviceId} onValueChange={(v) => chooseService(line.key, v)}>
                        <SelectTrigger
                          id={`${ids}-service-${line.key}`}
                          aria-invalid={!!err.service}
                          className={err.service ? 'border-destructive' : undefined}
                        >
                          <SelectValue placeholder="Choose a service" />
                        </SelectTrigger>
                        <SelectContent>
                          {treatmentTypes.map((type) => (
                            <SelectItem key={type.id} value={type.id}>
                              {type.name} · {formatMoney(type.default_price)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {err.service && (
                        <p role="alert" className="text-sm font-medium text-destructive">
                          {err.service}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="w-24 space-y-1.5">
                        <Label htmlFor={`${ids}-tooth-${line.key}`}>Tooth</Label>
                        <Input
                          id={`${ids}-tooth-${line.key}`}
                          autoComplete="off"
                          placeholder="e.g. 36"
                          maxLength={TOOTH_LIMIT}
                          value={line.tooth}
                          onChange={(e) => updateLine(line.key, { tooth: e.target.value })}
                          aria-invalid={!!err.tooth}
                          aria-describedby={err.tooth ? `${ids}-line-error-${line.key}` : undefined}
                          className={err.tooth ? 'border-destructive' : undefined}
                        />
                      </div>
                      <div className="w-20 space-y-1.5">
                        <Label htmlFor={`${ids}-qty-${line.key}`}>Qty</Label>
                        <Input
                          id={`${ids}-qty-${line.key}`}
                          inputMode="numeric"
                          autoComplete="off"
                          value={line.quantity}
                          onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                          aria-invalid={!!err.quantity}
                          aria-describedby={err.quantity ? `${ids}-line-error-${line.key}` : undefined}
                          className={err.quantity ? 'border-destructive' : undefined}
                        />
                      </div>
                      <div className="min-w-[7rem] flex-1 space-y-1.5">
                        <Label htmlFor={`${ids}-price-${line.key}`}>Price (Rs.)</Label>
                        <Input
                          id={`${ids}-price-${line.key}`}
                          inputMode="decimal"
                          autoComplete="off"
                          value={line.price}
                          onChange={(e) => updateLine(line.key, { price: e.target.value })}
                          aria-invalid={!!err.price}
                          aria-describedby={err.price ? `${ids}-line-error-${line.key}` : undefined}
                          className={err.price ? 'border-destructive' : undefined}
                        />
                      </div>
                      <div className="min-w-[6rem] pb-2 text-right text-sm font-semibold text-foreground">{formatMoney(lineTotal(line))}</div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove item ${index + 1}`}
                        disabled={lines.length === 1}
                        onClick={() => setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== line.key) : prev))}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                    {(err.tooth || err.quantity || err.price) && (
                      <p id={`${ids}-line-error-${line.key}`} role="alert" className="text-sm font-medium text-destructive">
                        {[err.tooth && `Tooth: ${err.tooth}`, err.quantity && `Qty: ${err.quantity}`, err.price && `Price: ${err.price}`].filter(Boolean).join(' ')}
                      </p>
                    )}
                  </fieldset>
                );
              })}

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={lines.length >= MAX_LINES}
                onClick={() => setLines((prev) => [...prev, newLine()])}
              >
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Add item
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`${ids}-discount`}>
                  Discount (Rs.) <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id={`${ids}-discount`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={discount}
                  onChange={(e) => {
                    setDiscount(e.target.value);
                    setErrors((prev) => ({
                      ...prev,
                      discount: undefined,
                      save: undefined,
                    }));
                  }}
                  aria-invalid={!!errors.discount}
                  aria-describedby={errors.discount ? `${ids}-discount-error` : undefined}
                  className={errors.discount ? 'border-destructive' : undefined}
                />
                {errors.discount && (
                  <p id={`${ids}-discount-error`} role="alert" className="text-sm font-medium text-destructive">
                    {errors.discount}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${ids}-tax`}>
                  Tax (Rs.) <span className="font-normal text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id={`${ids}-tax`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={tax}
                  onChange={(e) => {
                    setTax(e.target.value);
                    setErrors((prev) => ({
                      ...prev,
                      tax: undefined,
                      save: undefined,
                    }));
                  }}
                  aria-invalid={!!errors.tax}
                  aria-describedby={errors.tax ? `${ids}-tax-error` : undefined}
                  className={errors.tax ? 'border-destructive' : undefined}
                />
                {errors.tax && (
                  <p id={`${ids}-tax-error`} role="alert" className="text-sm font-medium text-destructive">
                    {errors.tax}
                  </p>
                )}
              </div>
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
                  setErrors((prev) => ({ ...prev, notes: undefined }));
                }}
                aria-invalid={!!errors.notes}
                aria-describedby={errors.notes ? `${ids}-notes-error` : undefined}
              />
              {errors.notes && (
                <p id={`${ids}-notes-error`} role="alert" className="text-sm font-medium text-destructive">
                  {errors.notes}
                </p>
              )}
            </div>

            <dl className="space-y-1 rounded-lg border border-border p-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="text-foreground">{formatMoney(subtotal)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Discount</dt>
                <dd className="text-foreground">{formatMoney(discountValue ?? 0)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Tax</dt>
                <dd className="text-foreground">{formatMoney(taxValue ?? 0)}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-border pt-1 font-semibold">
                <dt className="text-foreground">Total</dt>
                <dd className="text-foreground">{formatMoney(Math.max(0, total))}</dd>
              </div>
            </dl>

            {errors.save && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive">
                {errors.save}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" variant="outline" className="flex-1" disabled={isSaving}>
                {isSaving ? 'Saving…' : 'Create invoice'}
              </Button>
              <Button type="button" className="flex-1" disabled={isSaving} onClick={() => submit(true)}>
                Create and take payment
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <ManageServicesDialog
        open={isServicesOpen}
        onOpenChange={setIsServicesOpen}
        services={treatmentTypes}
        createService={createTreatmentType}
        updateService={updateTreatmentType}
        deleteService={deleteTreatmentType}
      />
    </>
  );
}
