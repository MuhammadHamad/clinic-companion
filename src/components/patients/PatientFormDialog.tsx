import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Patient } from '@/types';
import { patientSchema } from '@/lib/validation';
import { cn } from '@/lib/utils';

export interface PatientFormData {
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  date_of_birth: string;
  gender: string;
  address: string;
  city: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  allergies: string;
  current_medications: string;
  medical_conditions: string;
  notes: string;
}

interface PatientFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  formData: PatientFormData;
  onFormDataChange: (data: PatientFormData) => void;
  onSubmit: (e: React.FormEvent) => Promise<void>;
  isSubmitting: boolean;
  duplicateWarning: string | null;
  selectedPatient: Patient | null;
}

export function PatientFormDialog({
  open,
  onOpenChange,
  mode,
  formData,
  onFormDataChange,
  onSubmit,
  isSubmitting,
  duplicateWarning,
  selectedPatient,
}: PatientFormDialogProps) {
  // Problems are shown under the field they belong to, and the first one gets the cursor.
  const [errors, setErrors] = useState<Partial<Record<keyof PatientFormData, string>>>({});

  useEffect(() => {
    if (open) setErrors({});
  }, [open]);

  const handleChange = (field: keyof PatientFormData, value: string) => {
    onFormDataChange({ ...formData, [field]: value });
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = patientSchema.safeParse(formData);
    if (!parsed.success) {
      const next: Partial<Record<keyof PatientFormData, string>> = {};
      for (const issue of parsed.error.errors) {
        const field = issue.path[0] as keyof PatientFormData;
        if (field && !next[field]) next[field] = issue.message.endsWith('.') ? issue.message : `${issue.message}.`;
      }
      setErrors(next);
      const first = (Object.keys(formData) as (keyof PatientFormData)[]).find((key) => next[key]);
      if (first) window.setTimeout(() => document.getElementById(first)?.focus(), 0);
      return;
    }
    setErrors({});
    void onSubmit(e);
  };

  const invalid = (field: keyof PatientFormData) => ({
    'aria-invalid': !!errors[field],
    'aria-describedby': errors[field] ? `${field}-error` : undefined,
  });

  const fieldError = (field: keyof PatientFormData) =>
    errors[field] ? (
      <p id={`${field}-error`} role="alert" className="mt-1 text-sm font-medium text-destructive">
        {errors[field]}
      </p>
    ) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent overlayClassName="z-[60]" className="max-w-2xl max-h-[90vh] overflow-y-auto z-[70]">
        <DialogHeader>
          <DialogTitle>
            {mode === 'create' ? 'Add a patient' : 'Edit patient'}
          </DialogTitle>
          <DialogDescription>
            {mode === 'create'
              ? 'Name and phone are needed. Everything else can be added later.'
              : `Editing ${selectedPatient?.first_name} ${selectedPatient?.last_name}`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="first_name">First name</Label>
              <Input
                id="first_name"
                value={formData.first_name}
                onChange={(e) => handleChange('first_name', e.target.value)}
                {...invalid('first_name')}
                className={errors.first_name ? 'border-destructive' : undefined}
              />
              {fieldError('first_name')}
            </div>
            <div>
              <Label htmlFor="last_name">Last name</Label>
              <Input
                id="last_name"
                value={formData.last_name}
                onChange={(e) => handleChange('last_name', e.target.value)}
                {...invalid('last_name')}
                className={errors.last_name ? 'border-destructive' : undefined}
              />
              {fieldError('last_name')}
            </div>
            <div>
              <Label htmlFor="phone">Phone</Label>
              <Input
                id="phone"
                value={formData.phone}
                onChange={(e) => handleChange('phone', e.target.value)}
                {...invalid('phone')}
                className={errors.phone ? 'border-destructive' : undefined}
              />
              {fieldError('phone')}
              {duplicateWarning && (
                <p className="mt-1 text-xs font-medium text-warning">{duplicateWarning}</p>
              )}
            </div>
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => handleChange('email', e.target.value)}
                {...invalid('email')}
                className={errors.email ? 'border-destructive' : undefined}
              />
              {fieldError('email')}
            </div>
            <div>
              <Label htmlFor="date_of_birth">Date of Birth</Label>
              <Input
                id="date_of_birth"
                type="date"
                value={formData.date_of_birth}
                onChange={(e) => handleChange('date_of_birth', e.target.value)}
                className={cn('dark:[color-scheme:dark]', errors.date_of_birth && 'border-destructive')}
                {...invalid('date_of_birth')}
              />
              {fieldError('date_of_birth')}
            </div>
            <div>
              <Label htmlFor="gender">Gender</Label>
              <Select
                value={formData.gender}
                onValueChange={(v) => handleChange('gender', v)}
              >
                <SelectTrigger id="gender">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">Male</SelectItem>
                  <SelectItem value="female">Female</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="address">Address</Label>
              <Input
                id="address"
                value={formData.address}
                onChange={(e) => handleChange('address', e.target.value)}
                {...invalid('address')}
                className={errors.address ? 'border-destructive' : undefined}
              />
              {fieldError('address')}
            </div>
            <div>
              <Label htmlFor="city">City</Label>
              <Input
                id="city"
                value={formData.city}
                onChange={(e) => handleChange('city', e.target.value)}
                {...invalid('city')}
                className={errors.city ? 'border-destructive' : undefined}
              />
              {fieldError('city')}
            </div>
            <div>
              <Label htmlFor="emergency_contact_name">Emergency Contact Name</Label>
              <Input
                id="emergency_contact_name"
                value={formData.emergency_contact_name}
                onChange={(e) => handleChange('emergency_contact_name', e.target.value)}
                {...invalid('emergency_contact_name')}
                className={errors.emergency_contact_name ? 'border-destructive' : undefined}
              />
              {fieldError('emergency_contact_name')}
            </div>
            <div>
              <Label htmlFor="emergency_contact_phone">Emergency Contact Phone</Label>
              <Input
                id="emergency_contact_phone"
                value={formData.emergency_contact_phone}
                onChange={(e) => handleChange('emergency_contact_phone', e.target.value)}
                {...invalid('emergency_contact_phone')}
                className={errors.emergency_contact_phone ? 'border-destructive' : undefined}
              />
              {fieldError('emergency_contact_phone')}
            </div>
          </div>

          <div>
            <Label htmlFor="allergies">Allergies</Label>
            <Textarea
              id="allergies"
              value={formData.allergies}
              onChange={(e) => handleChange('allergies', e.target.value)}
              placeholder="List any known allergies"
              rows={2}
              {...invalid('allergies')}
              className={errors.allergies ? 'border-destructive' : undefined}
            />
            {fieldError('allergies')}
          </div>

          <div>
            <Label htmlFor="current_medications">Current Medications</Label>
            <Textarea
              id="current_medications"
              value={formData.current_medications}
              onChange={(e) => handleChange('current_medications', e.target.value)}
              placeholder="List current medications"
              rows={2}
              {...invalid('current_medications')}
              className={errors.current_medications ? 'border-destructive' : undefined}
            />
            {fieldError('current_medications')}
          </div>

          <div>
            <Label htmlFor="medical_conditions">Medical Conditions</Label>
            <Textarea
              id="medical_conditions"
              value={formData.medical_conditions}
              onChange={(e) => handleChange('medical_conditions', e.target.value)}
              placeholder="List any medical conditions"
              rows={2}
              {...invalid('medical_conditions')}
              className={errors.medical_conditions ? 'border-destructive' : undefined}
            />
            {fieldError('medical_conditions')}
          </div>

          <div>
            <Label htmlFor="notes">Notes</Label>
            <Textarea
              id="notes"
              value={formData.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
              placeholder="Additional notes"
              rows={2}
              {...invalid('notes')}
              className={errors.notes ? 'border-destructive' : undefined}
            />
            {fieldError('notes')}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {mode === 'create' ? 'Adding…' : 'Saving…'}
                </>
              ) : mode === 'create' ? (
                'Add patient'
              ) : (
                'Save changes'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
