import { Link } from 'react-router-dom';
import { CalendarPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDay, formatTime } from '@/lib/format';
import type { PatientRecordSummary } from '@/hooks/api/usePatientRecord';
import type { Appointment } from '@/types';
import { CARD_TEXT_ACTION, ON_CARD_BUTTON, isUnmarked } from './helpers';
import { AppointmentStatusBadge } from './status';

interface AppointmentsTabProps {
  summary: PatientRecordSummary;
  canBook: boolean;
  onBook: () => void;
}

function AppointmentsTable({ appointments, label, past = false }: { appointments: Appointment[]; label: string; past?: boolean }) {
  return (
    <>
      {/* Phones: one block per visit, so the status is not off to the side. */}
      <ul aria-label={label} className="divide-y divide-border md:hidden">
        {appointments.map((a) => (
          <li key={a.id} className="flex items-start justify-between gap-3 py-3 text-sm">
            <div className="min-w-0">
              <div className="font-medium text-foreground">
                {formatDay(a.appointment_date, { weekday: true })}, {formatTime(a.start_time)}
              </div>
              <div className="break-words text-muted-foreground">
                {a.appointment_type}
                {a.reason_for_visit ? `: ${a.reason_for_visit}` : ''}
              </div>
            </div>
            <AppointmentStatusBadge status={a.status} unmarked={past && isUnmarked(a.status)} />
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto md:block">
        <Table aria-label={label} className="min-w-[560px]">
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Visit</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {appointments.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="whitespace-nowrap font-medium">
                  {formatDay(a.appointment_date, { weekday: true })}, {formatTime(a.start_time)}
                </TableCell>
                <TableCell>
                  <div className="text-foreground">{a.appointment_type}</div>
                  {a.reason_for_visit && <div className="text-xs text-muted-foreground">{a.reason_for_visit}</div>}
                </TableCell>
                <TableCell>
                  <AppointmentStatusBadge status={a.status} unmarked={past && isUnmarked(a.status)} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

export function AppointmentsTab({ summary, canBook, onBook }: AppointmentsTabProps) {
  const { upcomingAppointments: upcoming, pastAppointments: past } = summary;
  const missed = past.filter((a) => a.status === 'no_show').length;
  const unmarked = past.filter((a) => isUnmarked(a.status)).length;

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-labelledby="upcoming-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="upcoming-heading" className="font-display text-base font-semibold text-foreground">
            Upcoming
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="link" size="sm" className={CARD_TEXT_ACTION} asChild>
              <Link to="/appointments">Open schedule</Link>
            </Button>
            {canBook && (
              <Button variant="ghost" size="sm" className={ON_CARD_BUTTON} onClick={onBook}>
                <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                Book appointment
              </Button>
            )}
          </div>
        </div>
        {upcoming.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing booked.</p>
        ) : (
          <div className="mt-2">
            <AppointmentsTable appointments={upcoming} label="Upcoming appointments" />
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">To confirm, cancel or complete an appointment, open it in the schedule.</p>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 sm:p-5" aria-labelledby="past-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="past-heading" className="font-display text-base font-semibold text-foreground">
            Past
          </h2>
          {past.length > 0 && (
            <span className="text-sm text-muted-foreground">
              {past.length} {past.length === 1 ? 'appointment' : 'appointments'}
              {missed > 0 ? `, ${missed} missed` : ''}
            </span>
          )}
        </div>
        {past.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No past appointments.</p>
        ) : (
          <div className="mt-2">
            <AppointmentsTable appointments={past} label="Past appointments" past />
          </div>
        )}
        {unmarked > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            {unmarked === 1 ? 'One past appointment was' : `${unmarked} past appointments were`} never marked as completed, cancelled or missed. Mark{' '}
            {unmarked === 1 ? 'it' : 'them'} in the schedule so this history is right.
          </p>
        )}
      </section>
    </div>
  );
}
