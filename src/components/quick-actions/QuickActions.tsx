import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PatientFormDialog, type PatientFormData } from '@/components/patients/PatientFormDialog';
import { BookingSheet, type BookingStart } from '@/components/schedule/BookingSheet';
import { isoDay } from '@/components/schedule/helpers';
import { ToastAction } from '@/components/ui/toast';
import { useAppointments, usePatients, useToast } from '@/hooks';
import { useTenant } from '@/contexts/TenantContext';
import { supabase } from '@/integrations/supabase/client';
import { formatDay, formatTime } from '@/lib/format';
import { logger } from '@/lib/logger';
import type { Appointment, Patient } from '@/types';
import { PATIENTS_CHANGED_EVENT, QuickActionsContext } from './context';


export function QuickActionsProvider({ children }: { children: React.ReactNode }) {
  // Each panel is mounted the first time it is used (so its data loads only when needed) and stays mounted,
  // which lets it play its closing animation.
  const [patientPanel, setPatientPanel] = useState({ mounted: false, open: false });
  const [booking, setBooking] = useState<{ mounted: boolean; open: boolean; start: BookingStart }>({
    mounted: false,
    open: false,
    start: { day: isoDay(new Date()) },
  });

  const addPatient = useCallback(() => setPatientPanel({ mounted: true, open: true }), []);
  const bookAppointment = useCallback(
    (start?: Partial<BookingStart>) => setBooking({ mounted: true, open: true, start: { day: start?.day || isoDay(new Date()), time: start?.time, patientId: start?.patientId } }),
    [],
  );
  const api = useMemo(() => ({ addPatient, bookAppointment }), [addPatient, bookAppointment]);

  return (
    <QuickActionsContext.Provider value={api}>
      {children}
      {patientPanel.mounted && <AddPatientPanel open={patientPanel.open} onOpenChange={(open) => setPatientPanel((p) => ({ ...p, open }))} />}
      {booking.mounted && <BookingPanel open={booking.open} start={booking.start} onOpenChange={(open) => setBooking((b) => ({ ...b, open }))} />}
    </QuickActionsContext.Provider>
  );
}

const EMPTY_PATIENT: PatientFormData = {
  first_name: '',
  last_name: '',
  phone: '',
  email: '',
  date_of_birth: '',
  gender: '',
  address: '',
  city: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  allergies: '',
  current_medications: '',
  medical_conditions: '',
  notes: '',
};

/** The last 10 digits, so 0300-1112233, 03001112233 and +92 300 1112233 count as the same number. */
const phoneKey = (phone: string | null | undefined) => String(phone || '').replace(/\D/g, '').slice(-10);

function AddPatientPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { activeClinicId } = useTenant();
  const { createPatient } = usePatients({ autoFetch: false });
  const [form, setForm] = useState<PatientFormData>(EMPTY_PATIENT);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  // The phone number already confirmed as a different person, and the warning shown for it.
  const [acceptedDuplicate, setAcceptedDuplicate] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(EMPTY_PATIENT);
    setAcceptedDuplicate(null);
    setDuplicateWarning(null);
  }, [open]);

  const findSamePhone = async (phone: string) => {
    const key = phoneKey(phone);
    if (!activeClinicId || key.length < 7) return null;
    const { data, error } = await supabase
      .from('patients')
      .select('id, first_name, last_name, patient_number, phone')
      .eq('clinic_id', activeClinicId)
      .neq('status', 'archived')
      .ilike('phone', `%${key.slice(-4)}%`)
      .limit(50);
    if (error) {
      logger.error('Duplicate phone check failed:', error);
      return null;
    }
    return (data || []).find((p) => phoneKey(p.phone) === key) || null;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setIsSaving(true);
    try {
      const key = phoneKey(form.phone);
      if (acceptedDuplicate !== key) {
        const same = await findSamePhone(form.phone);
        if (same) {
          setAcceptedDuplicate(key);
          setDuplicateWarning(
            `${same.first_name} ${same.last_name} (${same.patient_number}) already has this number. Check it is not the same person; press Add patient again to add them anyway.`,
          );
          return;
        }
      }
      const result = await createPatient({ ...form, gender: (form.gender || undefined) as Patient['gender'], status: 'active', balance: 0 });
      if (!result.success) {
        toast({ title: 'Could not add the patient', description: result.error || 'Check your connection and try again.', variant: 'destructive' });
        return;
      }
      const created = result.data;
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      window.dispatchEvent(new Event(PATIENTS_CHANGED_EVENT));
      toast({
        title: 'Patient added',
        // Long enough to reach the shortcut; hovering keeps it open.
        duration: 8000,
        description: `${form.first_name.trim()} ${form.last_name.trim()}`,
        action: created?.id ? (
          <ToastAction altText="Open the new patient's page" onClick={() => navigate(`/patients/${created.id}`)}>
            Open
          </ToastAction>
        ) : undefined,
      });
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <PatientFormDialog
      open={open}
      onOpenChange={(next) => !isSaving && onOpenChange(next)}
      mode="create"
      formData={form}
      onFormDataChange={(next) => {
        if (phoneKey(next.phone) !== phoneKey(form.phone)) setDuplicateWarning(null);
        setForm(next);
      }}
      onSubmit={submit}
      isSubmitting={isSaving}
      duplicateWarning={duplicateWarning}
      selectedPatient={null}
    />
  );
}

function BookingPanel({ open, start, onOpenChange }: { open: boolean; start: BookingStart; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { appointments, isLoading, fetchAppointments, createAppointment } = useAppointments();
  const { patients, fetchPatients, createPatient } = usePatients();
  const firstOpen = useRef(true);

  // The panel stays mounted between uses: reload the schedule and patients each time it opens,
  // so free times reflect bookings made since.
  useEffect(() => {
    if (!open) return;
    if (firstOpen.current) {
      firstOpen.current = false;
      return;
    }
    void fetchAppointments();
    void fetchPatients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const patientById = useMemo(() => new Map(patients.map((p) => [p.id, p] as const)), [patients]);
  const patientName = (a: Appointment) => {
    const p = a.patient || patientById.get(a.patient_id);
    return p ? `${p.first_name} ${p.last_name}`.trim() : 'Unknown patient';
  };

  return (
    <BookingSheet
      open={open}
      onOpenChange={onOpenChange}
      start={start}
      appointments={appointments}
      isLoadingSchedule={isLoading}
      patients={patients}
      patientName={patientName}
      createPatient={createPatient}
      createAppointment={async (data) => {
        const result = await createAppointment(data);
        if (result.success) queryClient.invalidateQueries({ queryKey: ['patient-record'] });
        return result;
      }}
      onBooked={({ day, time, name }) =>
        toast({
          title: 'Appointment booked',
          duration: 8000,
          description: `${name}, ${formatDay(day, { weekday: true })} at ${formatTime(time)}`,
          action: (
            <ToastAction altText="Open this day in the schedule" onClick={() => navigate(`/appointments?date=${day}`)}>
              View
            </ToastAction>
          ),
        })
      }
    />
  );
}
