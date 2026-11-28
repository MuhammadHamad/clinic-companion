import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useTenant } from '@/contexts/TenantContext';
import { todayIso } from '@/lib/format';
import type { Appointment, Invoice, InvoiceStatus, Patient, Payment, PaymentMethod } from '@/types';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PatientRecord = {
  patient: Patient;
  /** Newest first. */
  invoices: Invoice[];
  /** Newest first. */
  payments: Payment[];
  /** Newest first. */
  appointments: Appointment[];
};

export type PatientRecordSummary = {
  billed: number;
  paid: number;
  due: number;
  /** Invoices with money still owed, oldest first: the order payments should be taken in. */
  unpaidInvoices: Invoice[];
  /** The soonest appointment from today onwards that is still going ahead. */
  nextAppointment: Appointment | null;
  upcomingAppointments: Appointment[];
  pastAppointments: Appointment[];
};

/* eslint-disable @typescript-eslint/no-explicit-any -- rows come straight from Supabase, untyped in this project */
const mapPatient = (row: any): Patient => ({
  id: row.id,
  patient_number: row.patient_number,
  first_name: row.first_name,
  last_name: row.last_name,
  date_of_birth: row.date_of_birth || undefined,
  gender: row.gender || undefined,
  phone: row.phone,
  email: row.email || undefined,
  address: row.address || undefined,
  city: row.city || undefined,
  emergency_contact_name: row.emergency_contact_name || undefined,
  emergency_contact_phone: row.emergency_contact_phone || undefined,
  allergies: row.allergies || undefined,
  current_medications: row.current_medications || undefined,
  medical_conditions: row.medical_conditions || undefined,
  registration_date: row.registration_date,
  last_visit_date: row.last_visit_date || undefined,
  notes: row.notes || undefined,
  status: row.status,
  created_at: row.created_at,
  created_by: row.created_by || undefined,
  balance: row.balance != null ? Number(row.balance) : undefined,
  archived_at: row.archived_at || undefined,
});

const mapInvoice = (row: any, patient: Patient): Invoice => ({
  id: row.id,
  invoice_number: row.invoice_number,
  patient_id: row.patient_id,
  is_void: !!row.is_void,
  invoice_date: row.invoice_date,
  due_date: row.due_date || undefined,
  subtotal: Number(row.subtotal) || 0,
  discount_amount: Number(row.discount_amount) || 0,
  tax_amount: Number(row.tax_amount) || 0,
  total_amount: Number(row.total_amount) || 0,
  amount_paid: Number(row.amount_paid) || 0,
  balance: Number(row.balance) || 0,
  status: row.status as InvoiceStatus,
  payment_terms: row.payment_terms || undefined,
  notes: row.notes || undefined,
  created_at: row.created_at,
  patient,
  items: (row.items || []).map((item: any) => ({
    id: item.id,
    invoice_id: item.invoice_id,
    description: item.description,
    tooth_number: item.tooth_number ?? null,
    quantity: Number(item.quantity) || 0,
    unit_price: Number(item.unit_price) || 0,
    total: Number(item.total) || 0,
  })),
});

const mapPayment = (row: any): Payment => ({
  id: row.id,
  invoice_id: row.invoice_id,
  patient_id: row.patient_id,
  payment_date: row.payment_date,
  amount: Number(row.amount) || 0,
  payment_method: row.payment_method as PaymentMethod,
  reference_number: row.reference_number || undefined,
  notes: row.notes || undefined,
  created_at: row.created_at,
});

const mapAppointment = (row: any): Appointment => ({
  id: row.id,
  patient_id: row.patient_id,
  dentist_id: row.dentist_id,
  appointment_date: row.appointment_date,
  start_time: row.start_time,
  end_time: row.end_time,
  appointment_type: row.appointment_type,
  status: row.status,
  reason_for_visit: row.reason_for_visit || undefined,
  notes: row.notes || undefined,
  created_at: row.created_at,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Everything one patient page shows, loaded together. `data` is null when the patient does not exist in this clinic. */
export function usePatientRecord(patientId: string | undefined) {
  const { activeClinicId } = useTenant();
  const queryClient = useQueryClient();
  const validId = !!patientId && UUID_PATTERN.test(patientId);
  const queryKey = useMemo(() => ['patient-record', activeClinicId, patientId], [activeClinicId, patientId]);

  const query = useQuery({
    queryKey,
    enabled: !!activeClinicId && validId,
    // Always reload when the page is opened: an appointment or payment may have been added on another screen.
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async (): Promise<PatientRecord | null> => {
      const [patientResult, invoicesResult, paymentsResult, appointmentsResult] = await Promise.all([
        supabase.from('patients').select('*').eq('clinic_id', activeClinicId).eq('id', patientId).maybeSingle(),
        supabase
          .from('invoices')
          .select('*, items:invoice_items(*)')
          .eq('clinic_id', activeClinicId)
          .eq('patient_id', patientId)
          .order('invoice_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('payments')
          .select('*')
          .eq('patient_id', patientId)
          .order('payment_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('appointments')
          .select('*')
          .eq('clinic_id', activeClinicId)
          .eq('patient_id', patientId)
          .order('appointment_date', { ascending: false })
          .order('start_time', { ascending: false }),
      ]);

      if (patientResult.error) throw patientResult.error;
      if (!patientResult.data) return null;
      if (invoicesResult.error) throw invoicesResult.error;
      if (paymentsResult.error) throw paymentsResult.error;
      if (appointmentsResult.error) throw appointmentsResult.error;

      const patient = mapPatient(patientResult.data);
      return {
        patient,
        invoices: (invoicesResult.data || []).map((row) => mapInvoice(row, patient)),
        payments: (paymentsResult.data || []).map(mapPayment),
        appointments: (appointmentsResult.data || []).map(mapAppointment),
      };
    },
  });

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey });
    // Money and patient details also show on the dashboard and in the list.
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  }, [queryClient, queryKey]);

  const record = query.data ?? null;

  const summary = useMemo<PatientRecordSummary | null>(() => {
    if (!record) return null;
    const live = record.invoices.filter((inv) => !inv.is_void);
    const today = todayIso();
    const goingAhead = (a: Appointment) => a.status === 'scheduled' || a.status === 'confirmed';
    const upcoming = record.appointments
      .filter((a) => a.appointment_date >= today && goingAhead(a))
      .sort((a, b) => `${a.appointment_date} ${a.start_time}`.localeCompare(`${b.appointment_date} ${b.start_time}`));
    const upcomingIds = new Set(upcoming.map((a) => a.id));
    return {
      billed: live.reduce((sum, inv) => sum + inv.total_amount, 0),
      paid: live.reduce((sum, inv) => sum + inv.amount_paid, 0),
      due: live.reduce((sum, inv) => sum + inv.balance, 0),
      unpaidInvoices: live
        .filter((inv) => inv.balance > 0.009)
        .sort((a, b) => `${a.invoice_date} ${a.created_at}`.localeCompare(`${b.invoice_date} ${b.created_at}`)),
      nextAppointment: upcoming[0] || null,
      upcomingAppointments: upcoming,
      pastAppointments: record.appointments.filter((a) => !upcomingIds.has(a.id)),
    };
  }, [record]);

  return {
    record,
    summary,
    /** True only while the first load is running. */
    isLoading: validId && (query.isLoading || !activeClinicId),
    /** The address does not point at a patient of this clinic. */
    notFound: !validId || (query.isSuccess && record === null),
    error: query.error as Error | null,
    refresh,
  };
}
