import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { SUPPLIER_TYPE_LABEL, type SupplierInput, type SupplierResult } from '@/hooks/api/useSuppliers';
import type { Supplier, SupplierType } from '@/types';

type Field = 'name' | 'phone' | 'email' | 'address' | 'notes';

interface SupplierFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Editing this supplier; without it, a new one is added. */
  supplier?: Supplier | null;
  /** A name to start with, e.g. typed in a picker. */
  initialName?: string;
  onSave: (input: SupplierInput) => Promise<SupplierResult<Supplier>>;
  onSaved?: (supplier: Supplier) => void;
}

const PHONE_PATTERN = /^[0-9+()\-\s/]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function SupplierFormDialog({ open, onOpenChange, supplier, initialName, onSave, onSaved }: SupplierFormDialogProps) {
  const ids = useId();
  const [name, setName] = useState('');
  const [type, setType] = useState<SupplierType>('depot');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!open) return;
    setName(supplier?.name ?? initialName ?? '');
    setType(supplier?.supplier_type ?? 'depot');
    setPhone(supplier?.phone ?? '');
    setEmail(supplier?.email ?? '');
    setAddress(supplier?.address ?? '');
    setNotes(supplier?.notes ?? '');
    setIsActive(supplier?.is_active ?? true);
    setErrors({});
    setSaveError('');
    setIsSaving(false);
    // Only when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const clearError = (field: Field) => setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const next: Partial<Record<Field, string>> = {};
    if (!name.trim()) next.name = 'Enter the supplier’s name.';
    else if (name.trim().length > 100) next.name = 'Keep the name under 100 characters.';
    if (phone.trim() && (!PHONE_PATTERN.test(phone.trim()) || phone.trim().length > 30)) next.phone = 'Use a phone number like 0300-1234567.';
    if (email.trim() && (!EMAIL_PATTERN.test(email.trim()) || email.trim().length > 120))
      next.email = 'Check the email address, like name@example.com.';
    if (address.trim().length > 200) next.address = 'Keep the address under 200 characters.';
    if (notes.trim().length > 1000) next.notes = 'Keep the notes under 1,000 characters.';
    setErrors(next);
    setSaveError('');
    if (Object.keys(next).length > 0) {
      window.setTimeout(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 0);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    const result = await onSave({
      name,
      supplier_type: type,
      phone,
      email,
      address,
      notes,
      ...(supplier ? { is_active: isActive } : {}),
    });
    savingRef.current = false;
    setIsSaving(false);
    if (!result.success || !result.data) {
      const message = result.error || 'The supplier could not be saved. Check your connection and try again.';
      if (/already a supplier/i.test(message)) {
        setErrors({ name: message });
        window.setTimeout(() => document.getElementById(`${ids}-name`)?.focus(), 0);
      } else {
        setSaveError(message);
      }
      return;
    }
    onOpenChange(false);
    onSaved?.(result.data);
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
          <DialogTitle>{supplier ? 'Edit supplier' : 'Add a supplier'}</DialogTitle>
          <DialogDescription>A dental depot, lab, equipment seller, service engineer or anyone else you buy from.</DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={submit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-name`}>Name</Label>
            <Input
              {...fieldProps('name')}
              value={name}
              maxLength={100}
              autoComplete="off"
              placeholder="e.g. City Dental Supplies"
              onChange={(e) => {
                setName(e.target.value);
                clearError('name');
              }}
            />
            {errorText('name')}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-type`}>Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as SupplierType)}>
              <SelectTrigger id={`${ids}-type`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SUPPLIER_TYPE_LABEL) as SupplierType[]).map((t) => (
                  <SelectItem key={t} value={t}>
                    {SUPPLIER_TYPE_LABEL[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-phone`}>
                Phone <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                {...fieldProps('phone')}
                value={phone}
                maxLength={30}
                inputMode="tel"
                autoComplete="off"
                placeholder="0300-1234567"
                onChange={(e) => {
                  setPhone(e.target.value);
                  clearError('phone');
                }}
              />
              {errorText('phone')}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-email`}>
                Email <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                {...fieldProps('email')}
                type="email"
                inputMode="email"
                value={email}
                maxLength={120}
                autoComplete="off"
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearError('email');
                }}
              />
              {errorText('email')}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-address`}>
              Address <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              {...fieldProps('address')}
              value={address}
              maxLength={200}
              autoComplete="off"
              onChange={(e) => {
                setAddress(e.target.value);
                clearError('address');
              }}
            />
            {errorText('address')}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-notes`}>
              Notes <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              {...fieldProps('notes')}
              rows={3}
              value={notes}
              placeholder="e.g. Delivers on Tuesdays; 30 days credit"
              onChange={(e) => {
                setNotes(e.target.value);
                clearError('notes');
              }}
            />
            {errorText('notes')}
          </div>

          {supplier && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div>
                <Label htmlFor={`${ids}-active`}>Still buying from them</Label>
                <p className="text-xs text-muted-foreground">Switch off to hide them when choosing a supplier for an item.</p>
              </div>
              <Switch id={`${ids}-active`} checked={isActive} onCheckedChange={setIsActive} />
            </div>
          )}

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
              {isSaving ? 'Saving…' : supplier ? 'Save changes' : 'Add supplier'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
