import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { CategoryOption } from '@/hooks/api/useSupplierAccounts';
import type { SupplierType } from '@/types';

interface PaymentCategoryFieldProps {
  id: string;
  value: string;
  options: CategoryOption[];
  supplierType: SupplierType;
  onChange: (categoryId: string) => void;
  /** Adds a category at the admin's request; returns its id. */
  onAddCategory: (name: string) => Promise<string | null>;
}

const LAB_FEES = 'Lab fees';

/** Which expense category the payment goes under, with a one-click "Lab fees" for labs when the clinic has none yet. */
export function PaymentCategoryField({ id, value, options, supplierType, onChange, onAddCategory }: PaymentCategoryFieldProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const hasLabFees = options.some((c) => c.name.trim().toLowerCase() === LAB_FEES.toLowerCase());
  const current = options.find((c) => c.id === value);

  const addLabFees = async () => {
    if (isAdding) return;
    setIsAdding(true);
    setAddError('');
    const newId = await onAddCategory(LAB_FEES);
    setIsAdding(false);
    if (newId) onChange(newId);
    else setAddError('“Lab fees” could not be added. Try again, or add it under Expenses.');
  };

  return (
    <div className="space-y-1.5">
      <Select
        value={value || undefined}
        onValueChange={(v) => {
          // Radix reports '' while the list is still loading; keep the choice.
          if (v) onChange(v);
        }}
      >
        <SelectTrigger id={id}>
          <SelectValue placeholder="Choose a category">{current?.name}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {supplierType === 'lab' && !hasLabFees && options.length > 0 && (
        <p className="text-xs text-muted-foreground">
          No “Lab fees” category yet.{' '}
          <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={addLabFees} disabled={isAdding}>
            {isAdding ? 'Adding…' : 'Add it'}
          </Button>
        </p>
      )}
      {addError && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {addError}
        </p>
      )}
    </div>
  );
}
