import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { AppointmentStatus, Invoice } from '@/types';
import { TONE, type Tone } from './helpers';

const invoiceStatusMeta = (invoice: Pick<Invoice, 'status' | 'is_void'>): { label: string; tone: Tone } => {
  if (invoice.is_void) return { label: 'Void', tone: 'neutral' };
  switch (invoice.status) {
    case 'paid':
      return { label: 'Paid', tone: 'success' };
    case 'partial':
      return { label: 'Partly paid', tone: 'warning' };
    case 'overdue':
      return { label: 'Overdue', tone: 'danger' };
    case 'draft':
      return { label: 'Draft', tone: 'neutral' };
    default:
      return { label: 'Unpaid', tone: 'danger' };
  }
};

export function InvoiceStatusBadge({ invoice }: { invoice: Pick<Invoice, 'status' | 'is_void'> }) {
  const meta = invoiceStatusMeta(invoice);
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap font-medium', TONE[meta.tone])}>
      {meta.label}
    </Badge>
  );
}

// Same colours as the Appointments page, so a status looks the same everywhere.
const APPOINTMENT_STATUS: Record<AppointmentStatus, { label: string; className: string }> = {
  scheduled: {
    label: 'Scheduled',
    className: 'bg-status-scheduled/10 text-status-scheduled border-status-scheduled/20',
  },
  confirmed: {
    label: 'Confirmed',
    className: 'bg-status-confirmed/10 text-status-confirmed border-status-confirmed/20',
  },
  completed: {
    label: 'Completed',
    className: 'bg-status-completed/10 text-status-completed border-status-completed/20',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-status-cancelled/10 text-status-cancelled border-status-cancelled/20',
  },
  no_show: {
    label: 'No show',
    className: 'bg-muted text-muted-foreground border-border',
  },
};

/**
 * `unmarked` is for a visit whose day has passed without anyone marking it completed, cancelled or missed.
 * Calling that "Scheduled" would be wrong, so it gets its own label.
 */
export function AppointmentStatusBadge({ status, unmarked = false }: { status: AppointmentStatus; unmarked?: boolean }) {
  const meta = unmarked
    ? { label: 'Not marked', className: TONE.warning }
    : (APPOINTMENT_STATUS[status] ?? {
        label: status,
        className: TONE.neutral,
      });
  return (
    <Badge variant="outline" className={cn('whitespace-nowrap font-medium', meta.className)}>
      {meta.label}
    </Badge>
  );
}
