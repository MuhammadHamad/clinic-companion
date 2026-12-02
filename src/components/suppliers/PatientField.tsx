import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePatients } from '@/hooks/api/usePatients';

interface PatientFieldProps {
  id: string;
  value: string | null;
  /** Shown when the chosen patient is not in the list (e.g. archived). */
  fallbackName?: string | null;
  onChange: (patientId: string | null) => void;
}

const MAX_SHOWN = 6;

/**
 * Optional patient for a lab bill: type to search by name, patient number or phone, then pick.
 * Drawn inside the form (not a pop-over), so it scrolls and works the same inside a dialog.
 */
export function PatientField({ id, value, fallbackName, onChange }: PatientFieldProps) {
  const { patients, isLoading } = usePatients();
  const [query, setQuery] = useState('');

  const selected = value ? patients.find((p) => p.id === value) : undefined;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const digits = q.replace(/\D/g, '');
    return patients
      .filter((p) => p.status !== 'archived')
      .filter(
        (p) =>
          `${p.first_name} ${p.last_name}`.toLowerCase().includes(q) ||
          String(p.patient_number || '').toLowerCase().includes(q) ||
          (digits.length >= 3 && String(p.phone || '').replace(/\D/g, '').includes(digits)),
      )
      .slice(0, MAX_SHOWN);
  }, [patients, query]);

  if (value) {
    const name = selected ? `${selected.first_name} ${selected.last_name}` : fallbackName || 'Patient';
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm">
        <span className="min-w-0 truncate">
          <span className="font-medium text-foreground">{name}</span>
          {selected?.patient_number && <span className="ml-2 text-muted-foreground">{selected.patient_number}</span>}
        </span>
        <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`Remove ${name}`} onClick={() => onChange(null)}>
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <Input
        id={id}
        value={query}
        autoComplete="off"
        placeholder="Search by name, number or phone"
        aria-describedby={`${id}-hint`}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() ? (
        matches.length > 0 ? (
          <ul className="divide-y divide-border overflow-hidden rounded-md border border-border" aria-label="Matching patients">
            {matches.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  onClick={() => {
                    onChange(p.id);
                    setQuery('');
                  }}
                >
                  <span className="min-w-0 truncate font-medium text-foreground">
                    {p.first_name} {p.last_name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{[p.patient_number, p.phone].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p id={`${id}-hint`} className="text-xs text-muted-foreground">
            {isLoading ? 'Loading patients…' : 'No patient matches.'}
          </p>
        )
      ) : (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          Whose work this is. Leave it empty if the bill is not for one patient.
        </p>
      )}
    </div>
  );
}
