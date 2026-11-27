import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, UserPlus } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useTenant } from '@/contexts/TenantContext';
import { logger } from '@/lib/logger';
import { useQuickActions } from '@/components/quick-actions/context';

type Hit = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  patient_number: string | null;
  status: string | null;
};

const NEW_PATIENT = '__new_patient__';

const STATUS_LABEL: Record<string, string> = { archived: 'Archived', lead: 'Temporary', inactive: 'Inactive' };

/** Characters that would break the search filter sent to the database. Names and numbers never need them. */
const cleanTerm = (raw: string) =>
  raw
    .replace(/[,()"\\%*:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Find a patient by name, number or phone from anywhere in the app, and open their page. */
export function PatientSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const { activeClinicId } = useTenant();
  const quick = useQuickActions();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  // The highlighted row. When results arrive, the first patient is highlighted, so Enter opens them.
  const [selected, setSelected] = useState('');
  const latest = useRef(0);

  useEffect(() => {
    if (open) return;
    setQuery('');
    setHits([]);
    setState('idle');
  }, [open]);

  useEffect(() => {
    const term = cleanTerm(query);
    if (!open || !activeClinicId || term.length < 2) {
      setHits([]);
      setState('idle');
      return;
    }
    const request = ++latest.current;
    setState('loading');
    const timer = window.setTimeout(async () => {
      const tokens = term.split(' ');
      const digits = term.replace(/\D/g, '');
      const parts = [`first_name.ilike.%${term}%`, `last_name.ilike.%${term}%`, `patient_number.ilike.%${term}%`, `phone.ilike.%${term}%`];
      if (digits.length >= 3 && digits !== term) parts.push(`phone.ilike.%${digits}%`);
      if (tokens.length >= 2) {
        const [first, ...rest] = tokens;
        const last = rest.join(' ');
        parts.push(`and(first_name.ilike.%${first}%,last_name.ilike.%${last}%)`);
        parts.push(`and(first_name.ilike.%${last}%,last_name.ilike.%${first}%)`);
      }
      const { data, error } = await supabase
        .from('patients')
        .select('id, first_name, last_name, phone, patient_number, status')
        .eq('clinic_id', activeClinicId)
        .or(parts.join(','))
        .order('first_name', { ascending: true })
        .limit(8);
      if (request !== latest.current) return;
      if (error) {
        logger.error('Patient search failed:', error);
        setHits([]);
        setState('error');
        return;
      }
      const found = (data || []) as Hit[];
      setHits(found);
      setSelected(found[0]?.id ?? NEW_PATIENT);
      setState('done');
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query, open, activeClinicId]);

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  const term = cleanTerm(query);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[12vh] max-w-lg translate-y-0 gap-0 overflow-hidden p-0 sm:top-[18vh]">
        <DialogTitle className="sr-only">Find a patient</DialogTitle>
        <DialogDescription className="sr-only">Type a name, patient number or phone number.</DialogDescription>
        {/* The database does the matching, so the list's own filtering is off. */}
        <Command
          shouldFilter={false}
          value={selected}
          onValueChange={setSelected}
          className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-muted-foreground"
        >
          <CommandInput value={query} onValueChange={setQuery} placeholder="Find a patient by name, number or phone…" className="h-12" />
          <CommandList className="max-h-[min(60vh,420px)]">
            {term.length < 2 && <p className="px-4 py-6 text-center text-sm text-muted-foreground">Type at least two letters or digits.</p>}
            {term.length >= 2 && state === 'loading' && hits.length === 0 && (
              <p className="flex items-center justify-center gap-2 px-4 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Searching…
              </p>
            )}
            {term.length >= 2 && state === 'error' && (
              <p className="px-4 py-6 text-center text-sm text-destructive">The search could not run. Check your connection and try again.</p>
            )}
            {term.length >= 2 && state === 'done' && <CommandEmpty>No patient matches “{term}”.</CommandEmpty>}
            {hits.length > 0 && (
              <CommandGroup heading="Patients">
                {hits.map((hit) => {
                  const name = `${hit.first_name} ${hit.last_name}`.trim();
                  const initials = `${hit.first_name?.[0] ?? ''}${hit.last_name?.[0] ?? ''}`.toUpperCase() || '?';
                  const label = hit.status ? STATUS_LABEL[hit.status] : undefined;
                  return (
                    <CommandItem key={hit.id} value={hit.id} onSelect={() => go(`/patients/${hit.id}`)} className="gap-3 py-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                      >
                        {initials}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-foreground">{name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {[hit.patient_number, hit.phone].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {label && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{label}</span>}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
            {/* Hidden while a search runs, so Enter cannot land on it before the patients arrive. */}
            {state !== 'loading' && (
              <CommandGroup heading="Actions">
                <CommandItem value={NEW_PATIENT} onSelect={() => {
                    onOpenChange(false);
                    // After the search box has closed, so the two do not fight over focus.
                    window.setTimeout(quick.addPatient, 0);
                  }} className="gap-3 py-2.5">
                  <UserPlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  Add a new patient
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
