import { useEffect, useId, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks';
import { formatMoney, parseAmount } from '@/lib/format';
import type { TreatmentType } from '@/types';
import { focusFirstInvalid } from './helpers';

type SaveResult = { success: boolean; error?: string };

interface ManageServicesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  services: TreatmentType[];
  createService: (data: Omit<TreatmentType, 'id'>) => Promise<SaveResult>;
  updateService: (id: string, data: Partial<Omit<TreatmentType, 'id'>>) => Promise<SaveResult>;
  deleteService: (id: string) => Promise<SaveResult>;
}

const EMPTY = { name: '', code: '', price: '', duration: '30', category: '' };

/** The list of services that can be put on an invoice: add, edit and remove. */
export function ManageServicesDialog({ open, onOpenChange, services, createService, updateService, deleteService }: ManageServicesDialogProps) {
  const { toast } = useToast();
  const ids = useId();
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<TreatmentType | null>(null);
  const [errors, setErrors] = useState<{
    name?: string;
    price?: string;
    duration?: string;
    save?: string;
  }>({});
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const reset = () => {
    setForm(EMPTY);
    setEditing(null);
    setErrors({});
  };

  useEffect(() => {
    if (!open) return;
    reset();
    setConfirmDeleteId(null);
  }, [open]);

  const startEdit = (service: TreatmentType) => {
    setEditing(service);
    setErrors({});
    setForm({
      name: service.name,
      code: service.code || '',
      price: String(service.default_price ?? ''),
      duration: String(service.duration_minutes ?? ''),
      category: service.category || '',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;

    const name = form.name.trim();
    const price = form.price.trim() === '' ? 0 : parseAmount(form.price);
    const duration = form.duration.trim() === '' ? 0 : Number(form.duration);
    const next: typeof errors = {};
    if (!name) next.name = 'Enter the service name.';
    else if (name.length > 200) next.name = 'Keep the name under 200 characters.';
    else if (services.some((s) => s.id !== editing?.id && s.name.trim().toLowerCase() === name.toLowerCase())) {
      next.name = 'A service with this name already exists.';
    }
    if (price === null || price > 999999) next.price = 'Enter the price as a number up to 999,999.';
    if (!Number.isInteger(duration) || duration < 0 || duration > 600) next.duration = 'Enter minutes as a whole number up to 600.';
    setErrors(next);
    if (Object.keys(next).length > 0 || price === null) {
      focusFirstInvalid(e.currentTarget as HTMLElement);
      return;
    }

    const data = {
      name,
      code: form.code.trim() || undefined,
      default_price: price,
      duration_minutes: duration,
      category: form.category.trim() || 'General',
      is_active: true,
    };
    savingRef.current = true;
    setIsSaving(true);
    const result = editing ? await updateService(editing.id, data) : await createService(data);
    savingRef.current = false;
    setIsSaving(false);
    if (!result.success) {
      setErrors({
        save: result.error || 'The service could not be saved. Try again.',
      });
      return;
    }
    toast({
      title: editing ? 'Service updated' : 'Service added',
      description: name,
    });
    reset();
  };

  const handleDelete = async (service: TreatmentType) => {
    setConfirmDeleteId(null);
    const result = await deleteService(service.id);
    if (!result.success) {
      toast({
        title: 'Could not remove the service',
        description: result.error,
        variant: 'destructive',
      });
      return;
    }
    if (editing?.id === service.id) reset();
    toast({ title: 'Service removed', description: service.name });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Services</DialogTitle>
          <DialogDescription>The services that can be put on an invoice, with their usual price.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-3 rounded-lg border border-border p-4">
          <h3 className="text-sm font-semibold text-foreground">{editing ? `Edit ${editing.name}` : 'Add a service'}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={`${ids}-name`}>Name</Label>
              <Input
                id={`${ids}-name`}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Consultation"
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? `${ids}-name-error` : undefined}
              />
              {errors.name && (
                <p id={`${ids}-name-error`} role="alert" className="text-sm font-medium text-destructive">
                  {errors.name}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-price`}>Usual price (Rs.)</Label>
              <Input
                id={`${ids}-price`}
                inputMode="decimal"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                placeholder="1500"
                aria-invalid={!!errors.price}
                aria-describedby={errors.price ? `${ids}-price-error` : undefined}
              />
              {errors.price && (
                <p id={`${ids}-price-error`} role="alert" className="text-sm font-medium text-destructive">
                  {errors.price}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-duration`}>Usual length (minutes)</Label>
              <Input
                id={`${ids}-duration`}
                inputMode="numeric"
                value={form.duration}
                onChange={(e) => setForm({ ...form, duration: e.target.value })}
                placeholder="30"
                aria-invalid={!!errors.duration}
                aria-describedby={errors.duration ? `${ids}-duration-error` : undefined}
              />
              {errors.duration && (
                <p id={`${ids}-duration-error`} role="alert" className="text-sm font-medium text-destructive">
                  {errors.duration}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-code`}>
                Code <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={`${ids}-code`}
                value={form.code}
                maxLength={40}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="CONS-001"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-category`}>
                Category <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={`${ids}-category`}
                value={form.category}
                maxLength={60}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="General"
              />
            </div>
          </div>
          {errors.save && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {errors.save}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={isSaving}>
              {isSaving ? 'Saving…' : editing ? 'Save changes' : 'Add service'}
            </Button>
            {editing && (
              <Button type="button" size="sm" variant="outline" onClick={reset} disabled={isSaving}>
                Cancel edit
              </Button>
            )}
          </div>
        </form>

        {services.length === 0 ? (
          <p className="text-sm text-muted-foreground">No services yet. Add the first one above.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table aria-label="Services" className="min-w-[480px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Service</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {services.map((service) => (
                  <TableRow key={service.id}>
                    <TableCell>
                      <div className="font-medium text-foreground">{service.name}</div>
                      {service.code && <div className="text-xs text-muted-foreground">{service.code}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">{formatMoney(service.default_price)}</TableCell>
                    <TableCell>{service.category || '-'}</TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {confirmDeleteId === service.id ? (
                        <span className="inline-flex items-center gap-2">
                          <Button size="sm" variant="destructive" onClick={() => handleDelete(service)}>
                            Remove
                          </Button>
                          {/* Focus lands on the safe choice, so a keyboard user is not left with nothing focused. */}
                          <Button size="sm" variant="outline" autoFocus onClick={() => setConfirmDeleteId(null)}>
                            Keep
                          </Button>
                        </span>
                      ) : (
                        <>
                          <Button size="icon" variant="ghost" aria-label={`Edit ${service.name}`} onClick={() => startEdit(service)}>
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button size="icon" variant="ghost" aria-label={`Remove ${service.name}`} onClick={() => setConfirmDeleteId(service.id)}>
                            <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                          </Button>
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
