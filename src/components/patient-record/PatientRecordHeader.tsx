import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CalendarPlus,
  ChevronRight,
  Clock,
  FilePlus2,
  FileText,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { ageInYears, formatDay, formatMoney, formatTime } from '@/lib/format';
import { medicalAlerts } from '@/lib/medical';
import { TERMS } from '@/lib/terms';
import type { PatientRecordSummary } from '@/hooks/api/usePatientRecord';
import type { Patient } from '@/types';
import { TONE, type Tone } from './helpers';

interface PatientRecordHeaderProps {
  patient: Patient;
  summary: PatientRecordSummary;
  onWhatsApp: () => void;
  onBook: () => void;
  onNewInvoice: () => void;
  onTakePayment: () => void;
  onEdit: () => void;
  onStatement: () => void;
  onArchive: () => void;
  onRestore: () => void;
}

const Dot = () => (
  <span aria-hidden="true" className="inline-block w-4 text-center">
    ·
  </span>
);

/** Where this page sits: a way back to the list. */
export function PatientBreadcrumb({ patient }: { patient: Patient }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-muted-foreground">
      <Link to="/patients" className="font-medium text-primary hover:underline">
        {TERMS.people}
      </Link>
      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="truncate text-foreground" aria-current="page">
        {`${patient.first_name} ${patient.last_name}`.trim()}
      </span>
    </nav>
  );
}

function Chip({ tone, icon: Icon, title, children }: { tone: Tone; icon?: typeof Clock; title?: string; children: React.ReactNode }) {
  return (
    <span title={title} className={cn('inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium', TONE[tone])}>
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span className="truncate">{children}</span>
    </span>
  );
}

export function PatientRecordHeader({
  patient,
  summary,
  onWhatsApp,
  onBook,
  onNewInvoice,
  onTakePayment,
  onEdit,
  onStatement,
  onArchive,
  onRestore,
}: PatientRecordHeaderProps) {
  const fullName = `${patient.first_name} ${patient.last_name}`.trim();
  const initials = `${patient.first_name?.[0] ?? ''}${patient.last_name?.[0] ?? ''}`.toUpperCase() || '?';
  const age = ageInYears(patient.date_of_birth);
  const isArchived = patient.status === 'archived';
  // "None", "N/A" or "No allergies" in the record raise no warning; the Details tab still shows what was typed.
  const alerts = medicalAlerts(patient);
  const next = summary.nextAppointment;

  const facts = [patient.patient_number, [age != null ? `${age} years` : null, patient.gender].filter(Boolean).join(', ') || null].filter(Boolean);

  return (
    <section aria-label={`${TERMS.person} summary`} className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-base font-semibold text-primary"
          aria-hidden="true"
        >
          {initials}
        </div>

        {/* On a wide screen the name gets its room first: when the row is too tight, the action buttons drop below it
            instead of squeezing it. On a phone only the More button shares the row, so the name needs less set aside. */}
        <div className="min-w-0 flex-1 basis-44 lg:basis-72">
          <h1 className="truncate font-display text-xl font-semibold leading-tight text-foreground sm:text-2xl" title={fullName}>
            {fullName}
          </h1>
          {/* One line of facts, each kept whole. Every fact starts with a dot and the row is pulled left by a dot's
              width, so the dot at the start of a line (the first one, or after a wrap) is cut off instead of dangling. */}
          <p className="overflow-x-clip text-sm text-muted-foreground">
            <span className="-ml-4 flex flex-wrap items-center">
              {facts.map((fact) => (
                <span key={fact} className="inline-flex items-center whitespace-nowrap">
                  <Dot />
                  {fact}
                </span>
              ))}
              {patient.phone && (
                <span className="inline-flex items-center whitespace-nowrap">
                  <Dot />
                  <a href={`tel:${patient.phone}`} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                    <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                    {patient.phone}
                  </a>
                </span>
              )}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden flex-wrap items-center gap-2 lg:flex">
            <Button variant="outline" onClick={onWhatsApp}>
              <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
              WhatsApp
            </Button>
            {!isArchived && (
              <>
                <Button variant="outline" onClick={onBook} aria-label="Book appointment">
                  <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Book
                  <span className="hidden 2xl:inline">&nbsp;appointment</span>
                </Button>
                <Button variant={summary.due > 0 ? 'outline' : 'default'} onClick={onNewInvoice}>
                  <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  New invoice
                </Button>
              </>
            )}
            {summary.due > 0 && <Button onClick={onTakePayment}>Take payment</Button>}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="More actions">
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {!isArchived && (
                <DropdownMenuItem onSelect={onNewInvoice} className="lg:hidden">
                  <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  New invoice
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={onEdit}>
                <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                Edit details
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onStatement}>
                <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
                Statement
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {isArchived ? (
                <DropdownMenuItem onSelect={onRestore}>
                  <ArchiveRestore className="mr-2 h-4 w-4" aria-hidden="true" />
                  Restore {TERMS.personLower}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onSelect={onArchive} className="text-destructive focus:text-destructive">
                  <Archive className="mr-2 h-4 w-4" aria-hidden="true" />
                  Archive {TERMS.personLower}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {isArchived && (
          <Chip tone="neutral" icon={Archive}>
            Archived
          </Chip>
        )}
        {alerts.allergies && (
          <Chip tone="danger" icon={AlertTriangle} title={alerts.allergies}>
            Allergy: {alerts.allergies}
          </Chip>
        )}
        {alerts.conditions && (
          <Chip tone="warning" title={alerts.conditions}>
            {alerts.conditions}
          </Chip>
        )}
        <Chip tone={summary.due > 0 ? 'danger' : 'success'}>{summary.due > 0 ? `${formatMoney(summary.due)} due` : 'No balance due'}</Chip>
        {next && (
          <Chip tone="neutral" icon={Clock}>
            Next visit: {formatDay(next.appointment_date, { weekday: true, year: false })}, {formatTime(next.start_time)}
          </Chip>
        )}
      </div>
    </section>
  );
}
