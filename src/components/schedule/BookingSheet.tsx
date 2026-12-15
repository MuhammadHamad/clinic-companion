import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Loader2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks';
import { cn } from '@/lib/utils';
import { formatDay, formatTime } from '@/lib/format';
import { focusFirstInvalid } from '@/components/patient-record/helpers';
import type { Appointment, AppointmentType, Patient } from '@/types';
import { APPOINTMENT_TYPES, DURATIONS, HALF_HOURS, addMinutes, findClash, isFuture, isoDay } from './helpers';

type CreateResult = { success: boolean; error?: string; data?: unknown };

export interface BookingStart {
  day: string;
  time?: string;
  patientId?: string;
}

interface BookingSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  start: BookingStart;
  appointments: Appointment[];
  patients: Patient[];
  patientName: (appointment: Appointment) => string;
  createPatient: (
    patient: Omit<Patient, 'id' | 'patient_number' | 'registration_date' | 'created_at'>,
  ) => Promise<{ success: boolean; error?: string; data?: Patient | null }>;
  createAppointment: (data: {
    patient_id: string;
    appointment_date: string;
    start_time: string;
    end_time: string;
    appointment_type: AppointmentType;
    reason_for_visit?: string;
  }) => Promise<CreateResult>;
  /** True while the day's bookings are still loading: times cannot be offered or checked yet. */
  isLoadingSchedule?: boolean;
  /** Replaces the usual "booked" message, e.g. to add a link to the schedule. */
  onBooked?: (booked: { day: string; time: string; name: string }) => void;
}

type Errors = { patient?: string; day?: string; time?: string; type?: string; reason?: string; save?: string; temp?: string };

const REASON_LIMIT = 300;

/** Book an appointment from the schedule: a side panel, so the day stays in view. */
export function BookingSheet({
  open,
  onOpenChange,
  start,
  appointments,
  patients,
  patientName,
  createPatient,
  createAppointment,
  isLoadingSchedule = false,
  onBooked,
}: BookingSheetProps) {
  const { toast } = useToast();
  const ids = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const savingRef = useRef(false);
  const [patientId, setPatientId] = useState('');
  const [day, setDay] = useState('');
  const [time, setTime] = useState('');
  const [duration, setDuration] = useState(30);
  const [type, setType] = useState<AppointmentType | ''>('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [tempOpen, setTempOpen] = useState(false);
  const [temp, setTemp] = useState({ first_name: '', last_name: '', phone: '' });
  const [isAddingTemp, setIsAddingTemp] = useState(false);
  // Counts openings, so each one gets a fresh time picker (see the picker below).
  const [opening, setOpening] = useState(0);

  useEffect(() => {
    if (!open) return;
    setOpening((n) => n + 1);
    setPatientId(start.patientId || '');
    // Late in the evening today has no bookable time left: start on tomorrow instead.
    const todayIso = isoDay(new Date());
    const todayIsOver = !start.time && start.day === todayIso && !HALF_HOURS.some((t) => isFuture(todayIso, t));
    setDay(todayIsOver ? isoDay(new Date(Date.now() + 24 * 60 * 60 * 1000)) : start.day);
    setTime(start.time || '');
    setDuration(30);
    setType('');
    setReason('');
    setErrors({});
    setIsSaving(false);
    setTempOpen(false);
    setTemp({ first_name: '', last_name: '', phone: '' });
    // Only when the panel opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const today = isoDay(new Date());
  const selectable = useMemo(() => patients.filter((p) => p.status === 'active' || p.status === 'lead' || p.id === patientId), [patients, patientId]);
  const selected = patients.find((p) => p.id === patientId);

  // Start times that are ahead of now and free for the whole visit.
  const freeTimes = useMemo(() => {
    if (!day) return [];
    return HALF_HOURS.filter((t) => {
      const end = addMinutes(t, duration);
      return end <= '24:00' && isFuture(day, t) && !findClash(appointments, day, t, end);
    });
  }, [appointments, day, duration]);

  const clear = (key: keyof Errors) => setErrors((prev) => ({ ...prev, [key]: undefined, save: undefined }));

  const addTemporaryPatient = async () => {
    const first_name = temp.first_name.trim();
    const last_name = temp.last_name.trim();
    const phone = temp.phone.trim();
    if (!first_name || !last_name || phone.replace(/\D/g, '').length < 10) {
      setErrors((prev) => ({ ...prev, temp: 'Enter a first name, a last name and a phone number of at least 10 digits.' }));
      return;
    }
    setIsAddingTemp(true);
    const created = await createPatient({
      first_name,
      last_name,
      phone,
      email: '',
      address: '',
      city: '',
      emergency_contact_name: '',
      emergency_contact_phone: '',
      allergies: '',
      current_medications: '',
      medical_conditions: '',
      notes: '',
      status: 'lead',
      balance: 0,
    } as Omit<Patient, 'id' | 'patient_number' | 'registration_date' | 'created_at'>);
    setIsAddingTemp(false);
    if (!created.success || !created.data?.id) {
      setErrors((prev) => ({ ...prev, temp: created.error || 'The patient could not be added. Try again.' }));
      return;
    }
    setPatientId(created.data.id);
    setTempOpen(false);
    setTemp({ first_name: '', last_name: '', phone: '' });
    setErrors((prev) => ({ ...prev, temp: undefined, patient: undefined }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || isLoadingSchedule) return;
    const next: Errors = {};
    if (!patientId) next.patient = 'Choose a patient, or add a temporary one.';
    if (!day) next.day = 'Choose a date.';
    else if (day < today) next.day = 'Choose today or a later date.';
    if (!time) next.time = 'Choose a start time.';
    if (!type) next.type = 'Choose the type of visit.';
    if (reason.length > REASON_LIMIT) next.reason = `Keep the reason under ${REASON_LIMIT} characters.`;
    const end = time ? addMinutes(time, duration) : '';
    if (!next.day && time) {
      if (!isFuture(day, time)) next.time = 'That time has passed. Choose a later one.';
      else if (end > '24:00') next.time = 'The visit would run past midnight. Choose an earlier time or a shorter visit.';
      else {
        const clash = findClash(appointments, day, time, end);
        if (clash)
          next.time = `${patientName(clash)} is booked ${formatTime(clash.start_time)} to ${formatTime(clash.end_time)}. Choose another time.`;
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalid(formRef.current);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    const result = await createAppointment({
      patient_id: patientId,
      appointment_date: day,
      start_time: time,
      end_time: end,
      appointment_type: type as AppointmentType,
      reason_for_visit: reason.trim() || undefined,
    });
    savingRef.current = false;
    setIsSaving(false);
    if (!result.success) {
      const raw = result.error || '';
      setErrors({
        save:
          /enum/i.test(raw) && /appointment_type/i.test(raw)
            ? 'The database does not accept this type of visit. Choose another type.'
            : raw || 'The appointment could not be booked. Check your connection and try again.',
      });
      return;
    }
    const name = selected ? `${selected.first_name} ${selected.last_name}` : 'Patient';
    if (onBooked) onBooked({ day, time, name });
    else toast({ title: 'Appointment booked', description: `${name}, ${formatDay(day, { weekday: true })} at ${formatTime(time)}` });
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="text-left">
          <SheetTitle>New appointment</SheetTitle>
          <SheetDescription>{day ? formatDay(day, { weekday: true }) : 'Choose a date'}</SheetDescription>
        </SheetHeader>

        <form ref={formRef} onSubmit={submit} noValidate className="mt-6 space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-patient`}>Patient</Label>
            {/* modal: the side panel blocks wheel and touch scrolling outside itself, and this list opens outside it.
                A modal popover takes over the scroll lock, so the patient list scrolls. */}
            <Popover modal open={isPickerOpen} onOpenChange={setIsPickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  id={`${ids}-patient`}
                  type="button"
                  variant="outline"
                  role="combobox"
                  aria-expanded={isPickerOpen}
                  aria-invalid={!!errors.patient}
                  aria-describedby={errors.patient ? `${ids}-patient-error` : undefined}
                  className={cn('w-full justify-between font-normal', errors.patient && 'border-destructive')}
                >
                  {selected ? (
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate">
                        {selected.first_name} {selected.last_name}
                      </span>
                      <span className="shrink-0 text-muted-foreground">{selected.patient_number}</span>
                      {selected.status === 'lead' && (
                        <span className="shrink-0 rounded bg-muted px-1.5 text-xs text-muted-foreground">Temporary</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Choose a patient</span>
                  )}
                  <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-[--radix-popover-trigger-width] p-0">
                <Command>
                  <CommandInput placeholder="Name, number or phone…" />
                  <CommandList className="max-h-72">
                    <CommandEmpty>No patient matches.</CommandEmpty>
                    <CommandGroup>
                      <CommandItem
                        value="__add_temporary__"
                        onSelect={() => {
                          setTempOpen(true);
                          setIsPickerOpen(false);
                        }}
                      >
                        <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                        Add a temporary patient
                      </CommandItem>
                    </CommandGroup>
                    <CommandGroup heading="Patients">
                      {selectable.map((p) => (
                        <CommandItem
                          key={p.id}
                          value={`${p.first_name} ${p.last_name} ${p.patient_number} ${p.phone || ''} ${p.id}`}
                          onSelect={() => {
                            setPatientId(p.id);
                            setTempOpen(false);
                            clear('patient');
                            setIsPickerOpen(false);
                          }}
                        >
                          <Check className={cn('mr-2 h-4 w-4', p.id === patientId ? 'opacity-100' : 'opacity-0')} aria-hidden="true" />
                          <span className="min-w-0 flex-1 truncate">
                            {p.first_name} {p.last_name}
                          </span>
                          <span className="ml-2 shrink-0 text-xs text-muted-foreground">{p.status === 'lead' ? 'Temporary' : p.patient_number}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
            {errors.patient && (
              <p id={`${ids}-patient-error`} role="alert" className="text-sm font-medium text-destructive">
                {errors.patient}
              </p>
            )}
          </div>

          {tempOpen && (
            <fieldset className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
              <legend className="px-1 text-sm font-medium text-foreground">Temporary patient</legend>
              <p className="text-xs text-muted-foreground">
                For someone booking before registering. They become a full patient when their visit is marked completed.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-tfirst`}>First name</Label>
                  <Input
                    id={`${ids}-tfirst`}
                    value={temp.first_name}
                    onChange={(e) => setTemp({ ...temp, first_name: e.target.value })}
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-tlast`}>Last name</Label>
                  <Input
                    id={`${ids}-tlast`}
                    value={temp.last_name}
                    onChange={(e) => setTemp({ ...temp, last_name: e.target.value })}
                    autoComplete="off"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${ids}-tphone`}>Phone</Label>
                <Input
                  id={`${ids}-tphone`}
                  inputMode="tel"
                  value={temp.phone}
                  onChange={(e) => setTemp({ ...temp, phone: e.target.value })}
                  placeholder="0300-1234567"
                  autoComplete="off"
                />
              </div>
              {errors.temp && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {errors.temp}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setTempOpen(false)} disabled={isAddingTemp}>
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={addTemporaryPatient} disabled={isAddingTemp}>
                  {isAddingTemp && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  Add patient
                </Button>
              </div>
            </fieldset>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-day`}>Date</Label>
              <Input
                id={`${ids}-day`}
                type="date"
                min={today}
                value={day}
                onChange={(e) => {
                  setDay(e.target.value);
                  setTime('');
                  clear('day');
                }}
                aria-invalid={!!errors.day}
                aria-describedby={errors.day ? `${ids}-day-error` : undefined}
                className={errors.day ? 'border-destructive' : undefined}
              />
              {errors.day && (
                <p id={`${ids}-day-error`} role="alert" className="text-sm font-medium text-destructive">
                  {errors.day}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-duration`}>Length</Label>
              <Select
                value={String(duration)}
                onValueChange={(v) => {
                  setDuration(Number(v));
                  clear('time');
                }}
              >
                <SelectTrigger id={`${ids}-duration`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DURATIONS.map((d) => (
                    <SelectItem key={d.value} value={String(d.value)}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-time`}>Start time</Label>
            {/* Radix's hidden form <select> drops a preset time whose option first appears in the same render, as it
                does while the day's free times are still loading. A picker made fresh on each opening starts with it. */}
            <Select
              key={opening}
              value={time}
              onValueChange={(v) => {
                setTime(v);
                clear('time');
              }}
            >
              <SelectTrigger
                id={`${ids}-time`}
                disabled={isLoadingSchedule}
                aria-invalid={!!errors.time}
                aria-describedby={errors.time ? `${ids}-time-error` : undefined}
                className={errors.time ? 'border-destructive' : undefined}
              >
                <SelectValue
                  placeholder={isLoadingSchedule ? 'Loading free times…' : freeTimes.length === 0 ? 'No free time on this date' : 'Choose a time'}
                />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {/* A time picked from the grid stays listed even if the length now makes it clash; the check below explains why. */}
                {time && !freeTimes.includes(time) && <SelectItem value={time}>{formatTime(time)}</SelectItem>}
                {freeTimes.map((t) => (
                  <SelectItem key={t} value={t}>
                    {formatTime(t)} to {formatTime(addMinutes(t, duration))}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.time ? (
              <p id={`${ids}-time-error`} role="alert" className="text-sm font-medium text-destructive">
                {errors.time}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Only times that are free for the whole visit are listed.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-type`}>Type of visit</Label>
            <Select
              value={type}
              onValueChange={(v) => {
                setType(v as AppointmentType);
                clear('type');
              }}
            >
              <SelectTrigger
                id={`${ids}-type`}
                aria-invalid={!!errors.type}
                aria-describedby={errors.type ? `${ids}-type-error` : undefined}
                className={errors.type ? 'border-destructive' : undefined}
              >
                <SelectValue placeholder="Choose a type" />
              </SelectTrigger>
              <SelectContent>
                {APPOINTMENT_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.type && (
              <p id={`${ids}-type-error`} role="alert" className="text-sm font-medium text-destructive">
                {errors.type}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${ids}-reason`}>
              Reason <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id={`${ids}-reason`}
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                clear('reason');
              }}
              placeholder="Pain in a lower molar"
              aria-invalid={!!errors.reason}
              aria-describedby={errors.reason ? `${ids}-reason-error` : undefined}
            />
            {errors.reason && (
              <p id={`${ids}-reason-error`} role="alert" className="text-sm font-medium text-destructive">
                {errors.reason}
              </p>
            )}
          </div>

          {errors.save && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive">
              {errors.save}
            </p>
          )}

          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => onOpenChange(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" className="flex-[2]" disabled={isSaving || isLoadingSchedule}>
              {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {isSaving ? 'Booking…' : 'Book appointment'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
