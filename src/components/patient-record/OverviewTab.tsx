import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarX, CheckCircle2, FileText, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDay, formatMoney, formatTime } from '@/lib/format';
import { medicalAlerts } from '@/lib/medical';
import { TERMS } from '@/lib/terms';
import type { PatientRecord, PatientRecordSummary } from '@/hooks/api/usePatientRecord';
import type { Invoice } from '@/types';
import { CARD_TEXT_ACTION, PAYMENT_METHOD_LABEL, invoiceSummary } from './helpers';
import { AppointmentStatusBadge } from './status';

interface OverviewTabProps {
  record: PatientRecord;
  summary: PatientRecordSummary;
  onOpenInvoice: (invoice: Invoice) => void;
  onPayInvoice: (invoice: Invoice) => void;
  onShowBilling: () => void;
  onBook: () => void;
  onEditDetails: () => void;
}

type Activity = {
  key: string;
  date: string;
  order: string;
  icon: typeof FileText;
  text: string;
};

const ACTIVITY_LIMIT = 8;

function buildActivity(record: PatientRecord): Activity[] {
  const numberById = new Map(record.invoices.map((inv) => [inv.id, inv.invoice_number] as const));
  const items: Activity[] = [];

  for (const inv of record.invoices) {
    items.push({
      key: `invoice-${inv.id}`,
      date: inv.invoice_date,
      order: `${inv.invoice_date} ${inv.created_at}`,
      icon: FileText,
      text: `Invoice ${inv.invoice_number} created: ${formatMoney(inv.total_amount)}`,
    });
  }
  for (const p of record.payments) {
    const method = (PAYMENT_METHOD_LABEL[p.payment_method] || p.payment_method || '').toLowerCase();
    const invoiceNumber = numberById.get(p.invoice_id);
    items.push({
      key: `payment-${p.id}`,
      date: p.payment_date,
      order: `${p.payment_date} ${p.created_at}`,
      icon: Wallet,
      text: `Payment received: ${formatMoney(p.amount)}${method ? ` by ${method}` : ''}${invoiceNumber ? ` for ${invoiceNumber}` : ''}`,
    });
  }
  for (const a of record.appointments) {
    if (a.status !== 'completed' && a.status !== 'no_show' && a.status !== 'cancelled') continue;
    const what = a.status === 'completed' ? 'Appointment completed' : a.status === 'no_show' ? 'Missed appointment' : 'Appointment cancelled';
    items.push({
      key: `appointment-${a.id}`,
      date: a.appointment_date,
      order: `${a.appointment_date} ${a.start_time}`,
      icon: a.status === 'completed' ? CalendarCheck : CalendarX,
      text: `${what}: ${a.appointment_type}`,
    });
  }
  return items.sort((x, y) => y.order.localeCompare(x.order));
}

const cardClass = 'rounded-xl border border-border bg-card p-4 sm:p-5';
const cardTitleClass = 'font-display text-base font-semibold text-foreground';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words text-right text-foreground">{children}</span>
    </div>
  );
}

export function OverviewTab({ record, summary, onOpenInvoice, onPayInvoice, onShowBilling, onBook, onEditDetails }: OverviewTabProps) {
  const { patient } = record;
  const activity = buildActivity(record);
  const shownActivity = activity.slice(0, ACTIVITY_LIMIT);
  const next = summary.nextAppointment;
  // What the dentist must know; "None", "N/A" or "No allergies" count as nothing recorded (Details shows the text as typed).
  const medical = medicalAlerts(patient);
  const emergency = [patient.emergency_contact_name, patient.emergency_contact_phone].filter(Boolean).join(', ');
  const address = [patient.address, patient.city].filter(Boolean).join(', ');

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <section className={cardClass} aria-labelledby="unpaid-heading">
          <div className="flex items-center justify-between gap-3">
            <h2 id="unpaid-heading" className={cardTitleClass}>
              Unpaid invoices
            </h2>
            <Button variant="link" size="sm" className={CARD_TEXT_ACTION} onClick={onShowBilling}>
              View all billing
            </Button>
          </div>
          {summary.unpaidInvoices.length === 0 ? (
            <p className="mt-2 flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {record.invoices.length === 0 ? 'No invoices yet.' : 'No unpaid invoices. Everything is paid up.'}
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {summary.unpaidInvoices.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5">
                  <div className="min-w-0 flex-1 basis-56 text-sm">
                    <button
                      type="button"
                      onClick={() => onOpenInvoice(inv)}
                      className="font-semibold text-primary underline-offset-2 hover:underline"
                    >
                      {inv.invoice_number}
                    </button>
                    <span className="text-muted-foreground">
                      {' '}
                      · {formatDay(inv.invoice_date)} · {invoiceSummary(inv)}
                    </span>
                  </div>
                  <span className="text-sm font-semibold text-destructive">{formatMoney(inv.balance)} due</span>
                  <Button variant="outline" size="sm" onClick={() => onPayInvoice(inv)}>
                    Take payment
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={cardClass} aria-labelledby="activity-heading">
          <h2 id="activity-heading" className={cardTitleClass}>
            Recent activity
          </h2>
          {shownActivity.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nothing recorded for this {TERMS.personLower} yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border">
              {shownActivity.map((item) => (
                <li key={item.key} className="flex items-start gap-3 py-2.5 text-sm">
                  <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="w-24 shrink-0 text-muted-foreground">{formatDay(item.date)}</span>
                  <span className="min-w-0 flex-1 text-foreground">{item.text}</span>
                </li>
              ))}
            </ul>
          )}
          {activity.length > ACTIVITY_LIMIT && (
            <p className="mt-2 text-xs text-muted-foreground">
              Showing the latest {ACTIVITY_LIMIT} of {activity.length}. The Appointments and Billing tabs have the full history.
            </p>
          )}
        </section>
      </div>

      <div className="space-y-4">
        <section className={cardClass} aria-labelledby="next-heading">
          <h2 id="next-heading" className="text-sm text-muted-foreground">
            Next appointment
          </h2>
          {next ? (
            <>
              <p className="font-display text-base font-semibold text-foreground">
                {formatDay(next.appointment_date, { weekday: true })}, {formatTime(next.start_time)} to {formatTime(next.end_time)}
              </p>
              <p className="text-sm text-foreground">
                {next.appointment_type}
                {next.reason_for_visit ? `: ${next.reason_for_visit}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <AppointmentStatusBadge status={next.status} />
                <Link to="/appointments" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                  Open schedule
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-sm text-foreground">Nothing booked.</p>
              {patient.status !== 'archived' && (
                <Button variant="outline" size="sm" className="mt-3" onClick={onBook}>
                  Book appointment
                </Button>
              )}
            </>
          )}
        </section>

        <section className={cardClass} aria-labelledby="medical-heading">
          <div className="flex items-center justify-between gap-3">
            <h2 id="medical-heading" className={cardTitleClass}>
              Medical
            </h2>
            <Button variant="link" size="sm" className={CARD_TEXT_ACTION} onClick={onEditDetails}>
              Edit
            </Button>
          </div>
          {medical.any ? (
            <dl className="mt-1 space-y-2 text-sm">
              {medical.allergies && (
                <div>
                  <dt className="text-muted-foreground">Allergies</dt>
                  <dd className="break-words font-medium text-destructive">{medical.allergies}</dd>
                </div>
              )}
              {medical.conditions && (
                <div>
                  <dt className="text-muted-foreground">Conditions</dt>
                  <dd className="break-words text-foreground">{medical.conditions}</dd>
                </div>
              )}
              {medical.medications && (
                <div>
                  <dt className="text-muted-foreground">Medication</dt>
                  <dd className="break-words text-foreground">{medical.medications}</dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">No allergies, conditions or medication recorded.</p>
          )}
        </section>

        <section className={cardClass} aria-labelledby="contact-heading">
          <h2 id="contact-heading" className={cardTitleClass}>
            Contact
          </h2>
          <div className="mt-1 divide-y divide-border">
            <Field label="Phone">{patient.phone || 'Not given'}</Field>
            <Field label="Email">{patient.email || 'Not given'}</Field>
            <Field label="Address">{address || 'Not given'}</Field>
            <Field label="Emergency">{emergency || 'Not given'}</Field>
          </div>
        </section>

        {patient.notes && (
          <section className={cardClass} aria-labelledby="note-heading">
            <h2 id="note-heading" className={cardTitleClass}>
              Note
            </h2>
            <p className="mt-1 whitespace-pre-line break-words text-sm text-foreground">{patient.notes}</p>
          </section>
        )}
      </div>
    </div>
  );
}
