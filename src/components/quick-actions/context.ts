import { createContext, useContext } from 'react';
import type { BookingStart } from '@/components/schedule/BookingSheet';

/**
 * Quick actions that open over whatever page you are on: add a patient, book an appointment.
 * Closing one leaves you exactly where you were; saving keeps you there too, with a shortcut to the result.
 */
type QuickActionsApi = {
  addPatient: () => void;
  bookAppointment: (start?: Partial<BookingStart>) => void;
};

export const QuickActionsContext = createContext<QuickActionsApi | null>(null);

export function useQuickActions() {
  const api = useContext(QuickActionsContext);
  if (!api) throw new Error('useQuickActions must be used inside QuickActionsProvider');
  return api;
}

/** Pages that list patients listen for this to reload after a patient is added from a quick action. */
export const PATIENTS_CHANGED_EVENT = 'cc:patients-changed';
