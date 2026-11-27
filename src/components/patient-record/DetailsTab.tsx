import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ageInYears, formatDay } from '@/lib/format';
import { TERMS } from '@/lib/terms';
import type { Patient } from '@/types';

interface DetailsTabProps {
  patient: Patient;
  onEdit: () => void;
}

const NOT_GIVEN = 'Not given';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 className="font-display text-base font-semibold text-foreground">{title}</h2>
      <dl className="mt-1 divide-y divide-border">{children}</dl>
    </section>
  );
}

function Row({ label, value, emphasis }: { label: string; value?: string | null; emphasis?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd
        className={
          value
            ? `min-w-0 whitespace-pre-line break-words text-right ${emphasis ? 'font-medium text-destructive' : 'text-foreground'}`
            : 'text-right text-muted-foreground'
        }
      >
        {value || NOT_GIVEN}
      </dd>
    </div>
  );
}

export function DetailsTab({ patient, onEdit }: DetailsTabProps) {
  const age = ageInYears(patient.date_of_birth);
  const birth = patient.date_of_birth ? `${formatDay(patient.date_of_birth)}${age != null ? ` (${age} years)` : ''}` : null;
  const gender = patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : null;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="outline" onClick={onEdit}>
          <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
          Edit details
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Personal">
          <Row label="Name" value={`${patient.first_name} ${patient.last_name}`.trim()} />
          <Row label="Date of birth" value={birth} />
          <Row label="Gender" value={gender} />
          <Row label={`${TERMS.person} number`} value={patient.patient_number} />
          <Row label="Registered" value={patient.registration_date ? formatDay(patient.registration_date) : null} />
        </Card>
        <Card title="Contact">
          <Row label="Phone" value={patient.phone} />
          <Row label="Email" value={patient.email} />
          <Row label="Address" value={patient.address} />
          <Row label="City" value={patient.city} />
        </Card>
        <Card title="Medical">
          <Row label="Allergies" value={patient.allergies} emphasis />
          <Row label="Conditions" value={patient.medical_conditions} />
          <Row label="Medication" value={patient.current_medications} />
        </Card>
        <Card title="Emergency contact">
          <Row label="Name" value={patient.emergency_contact_name} />
          <Row label="Phone" value={patient.emergency_contact_phone} />
        </Card>
      </div>
      {patient.notes && (
        <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
          <h2 className="font-display text-base font-semibold text-foreground">Note</h2>
          <p className="mt-1 whitespace-pre-line break-words text-sm text-foreground">{patient.notes}</p>
        </section>
      )}
    </div>
  );
}
