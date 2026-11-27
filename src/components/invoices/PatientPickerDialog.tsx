import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { Patient } from '@/types';

interface PatientPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patients: Patient[];
  title: string;
  onPick: (patient: Patient) => void;
}

/** Choose who an invoice is for. Archived patients are left out: restore them first. */
export function PatientPickerDialog({ open, onOpenChange, patients, title, onPick }: PatientPickerDialogProps) {
  const choosable = patients.filter((p) => p.status !== 'archived');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[12vh] max-w-lg translate-y-0 gap-0 overflow-hidden p-0 sm:top-[18vh]">
        <DialogTitle className="px-4 pt-4 text-base">{title}</DialogTitle>
        <DialogDescription className="px-4 pb-2 text-sm text-muted-foreground">Search by name, patient number or phone.</DialogDescription>
        <Command>
          <CommandInput placeholder="Find a patient…" className="h-11" />
          <CommandList className="max-h-[min(55vh,380px)]">
            <CommandEmpty>No patient matches.</CommandEmpty>
            <CommandGroup>
              {choosable.map((p) => (
                <CommandItem
                  key={p.id}
                  value={`${p.first_name} ${p.last_name} ${p.patient_number} ${p.phone || ''} ${p.id}`}
                  onSelect={() => onPick(p)}
                  className="gap-3 py-2"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary" aria-hidden="true">
                    {`${p.first_name?.[0] ?? ''}${p.last_name?.[0] ?? ''}`.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {p.first_name} {p.last_name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{[p.patient_number, p.phone].filter(Boolean).join(' · ')}</span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
