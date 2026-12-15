import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, Check, CheckCheck, Loader2, MessageCircle, Trash2, Undo2, UserX, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { AppointmentStatusBadge } from '@/components/patient-record/status';
import { useToast } from '@/hooks';
import { formatDay, formatTime } from '@/lib/format';
import { medicalAlerts } from '@/lib/medical';
import { toWhatsAppNumber } from '@/lib/phone';
import type { Appointment, AppointmentStatus, Patient } from '@/types';
import { DURATIONS, HALF_HOURS, addMinutes, findClash, isFuture, isoDay, toMinutes } from './helpers';

type Result = { success: boolean; error?: string };

interface AppointmentSheetProps {
  appointment: Appointment | null;
  patient?: Patient;
  onOpenChange: (open: boolean) => void;
  appointments: Appointment[];
  patientName: (appointment: Appointment) => string;
  onStatus: (id: string, status: AppointmentStatus) => Promise<Result>;
  onReschedule: (id: string, next: { appointment_date: string; start_time: string; end_time: string }) => Promise<Result>;
  onDelete: (id: string) => Promise<Result>;
}

const DONE_WORD: Partial<Record<AppointmentStatus, string>> = {
  confirmed: 'Confirmed',
  completed: 'Marked completed',
  cancelled: 'Cancelled',
  no_show: 'Marked as no-show',
  scheduled: 'Set back to scheduled',
};

/** One appointment: its details and everything that can be done with it, in a side panel. */
export function AppointmentSheet({ appointment, patient, onOpenChange, appointments, patientName, onStatus, onReschedule, onDelete }: AppointmentSheetProps) {
  const { toast } = useToast();
  const ids = useId();
  const busyRef = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Cancel and delete each ask once more before they act, in place of their buttons.
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveDay, setMoveDay] = useState('');
  const [moveTime, setMoveTime] = useState('');
  const [moveLength, setMoveLength] = useState(30);
  const [moveError, setMoveError] = useState('');

  const open = !!appointment;
  useEffect(() => {
    if (!appointment) return;
    setConfirm(null);
    setMoving(false);
    setMoveDay(appointment.appointment_date);
    setMoveTime('');
    const length = toMinutes(appointment.end_time) - toMinutes(appointment.start_time);
    setMoveLength(DURATIONS.some((d) => d.value === length) ? length : 30);
    setMoveError('');
    // Only when another appointment is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointment?.id]);

  const freeTimes = useMemo(() => {
    if (!appointment || !moveDay) return [];
    return HALF_HOURS.filter((t) => {
      const end = addMinutes(t, moveLength);
      return end <= '24:00' && isFuture(moveDay, t) && !findClash(appointments, moveDay, t, end, appointment.id);
    });
  }, [appointment, appointments, moveDay, moveLength]);

  if (!appointment) {
    return (
      <Sheet open={false} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="sm:max-w-md" />
      </Sheet>
    );
  }

  const name = patientName(appointment);
  const today = isoDay(new Date());
  const endedAlready =
    appointment.appointment_date < today || (appointment.appointment_date === today && !isFuture(appointment.appointment_date, appointment.end_time));
  const isOpenStatus = appointment.status === 'scheduled' || appointment.status === 'confirmed';
  const unmarked = isOpenStatus && endedAlready;
  const started = !isFuture(appointment.appointment_date, appointment.start_time);
  const phone = patient?.phone || appointment.patient?.phone;
  const alerts = medicalAlerts(patient ?? appointment.patient);

  const setStatus = async (status: AppointmentStatus) => {
    if (busyRef.current) return;
    if (status === 'scheduled' && appointment.status === 'cancelled') {
      const clash = findClash(appointments, appointment.appointment_date, appointment.start_time, appointment.end_time, appointment.id);
      if (clash) {
        toast({
          title: 'That time is taken now',
          description: `${patientName(clash)} is booked ${formatTime(clash.start_time)} to ${formatTime(clash.end_time)}. Move this appointment to another time instead.`,
          variant: 'destructive',
        });
        return;
      }
    }
    busyRef.current = true;
    setBusy(status);
    const result = await onStatus(appointment.id, status);
    busyRef.current = false;
    setBusy(null);
    setConfirm(null);
    if (!result.success) {
      toast({
        title: 'Could not update the appointment',
        description: result.error || 'Check your connection and try again.',
        variant: 'destructive',
      });
      return;
    }
    toast({ title: DONE_WORD[status] || 'Updated', description: `${name}, ${formatTime(appointment.start_time)}` });
    onOpenChange(false);
  };

  const move = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    if (!moveDay || moveDay < today) return setMoveError('Choose today or a later date.');
    if (!moveTime) return setMoveError('Choose a new start time.');
    const end = addMinutes(moveTime, moveLength);
    if (!isFuture(moveDay, moveTime)) return setMoveError('That time has passed. Choose a later one.');
    if (end > '24:00') return setMoveError('The visit would run past midnight. Choose an earlier time.');
    const clash = findClash(appointments, moveDay, moveTime, end, appointment.id);
    if (clash) return setMoveError(`${patientName(clash)} is booked ${formatTime(clash.start_time)} to ${formatTime(clash.end_time)}.`);
    busyRef.current = true;
    setBusy('move');
    const result = await onReschedule(appointment.id, { appointment_date: moveDay, start_time: moveTime, end_time: end });
    busyRef.current = false;
    setBusy(null);
    if (!result.success) {
      setMoveError(result.error || 'The appointment could not be moved. Try again.');
      return;
    }
    toast({ title: 'Appointment moved', description: `${name}, ${formatDay(moveDay, { weekday: true })} at ${formatTime(moveTime)}` });
    onOpenChange(false);
  };

  const remove = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy('delete');
    const result = await onDelete(appointment.id);
    busyRef.current = false;
    setBusy(null);
    if (!result.success) {
      toast({
        title: 'Could not delete the appointment',
        description: result.error || 'Check your connection and try again.',
        variant: 'destructive',
      });
      return;
    }
    toast({ title: 'Appointment deleted', description: `${name}, ${formatDay(appointment.appointment_date)} at ${formatTime(appointment.start_time)}` });
    onOpenChange(false);
  };

  const sendReminder = () => {
    const number = toWhatsAppNumber(phone);
    if (!number) {
      toast({ title: 'No WhatsApp number', description: 'This patient does not have a valid phone number.', variant: 'destructive' });
      return;
    }
    const message =
      `Hi ${name},\n\n` +
      `This is a reminder of your appointment on ${formatDay(appointment.appointment_date, { weekday: true })} ` +
      `at ${formatTime(appointment.start_time)} (${appointment.appointment_type}).\n\n` +
      `Please reply "OK" to confirm. Thank you.`;
    // 'noopener' in the features would make window.open return null, which looks like a blocked pop-up.
    const win = window.open(`https://wa.me/${number}?text=${encodeURIComponent(message)}`, '_blank');
    if (win) win.opener = null;
    else toast({ title: 'Pop-up blocked', description: 'Allow pop-ups for this site to open WhatsApp.', variant: 'destructive' });
  };

  return (
    <Sheet open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader className="text-left">
          <SheetTitle className="pr-6">{name}</SheetTitle>
          <SheetDescription>
            {formatDay(appointment.appointment_date, { weekday: true })} · {formatTime(appointment.start_time)} to {formatTime(appointment.end_time)}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <AppointmentStatusBadge status={appointment.status} unmarked={unmarked} />
            <span className="text-sm text-muted-foreground">{appointment.appointment_type}</span>
          </div>

          {alerts.any && (
            <div className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <p className="flex items-center gap-1.5 font-semibold text-destructive">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Medical alert
              </p>
              {alerts.allergies && (
                <p className="whitespace-pre-line break-words text-foreground">
                  <span className="text-muted-foreground">Allergies: </span>
                  {alerts.allergies}
                </p>
              )}
              {alerts.conditions && (
                <p className="whitespace-pre-line break-words text-foreground">
                  <span className="text-muted-foreground">Conditions: </span>
                  {alerts.conditions}
                </p>
              )}
              {alerts.medications && (
                <p className="whitespace-pre-line break-words text-foreground">
                  <span className="text-muted-foreground">Medicines: </span>
                  {alerts.medications}
                </p>
              )}
            </div>
          )}

          <dl className="space-y-2 rounded-lg border border-border p-3 text-sm">
            {appointment.reason_for_visit && (
              <div>
                <dt className="text-muted-foreground">Reason</dt>
                <dd className="whitespace-pre-line break-words text-foreground">{appointment.reason_for_visit}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Phone</dt>
              <dd className="text-foreground">
                {phone ? (
                  <a href={`tel:${phone}`} className="hover:underline">
                    {phone}
                  </a>
                ) : (
                  'Not given'
                )}
              </dd>
            </div>
            {appointment.patient_id && (
              <div className="pt-1">
                <Link to={`/patients/${appointment.patient_id}`} className="text-sm font-medium text-primary hover:underline">
                  Open patient page
                </Link>
              </div>
            )}
          </dl>

          {unmarked && (
            <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm text-foreground">
              This visit's time has passed. Mark how it went so the patient's history is right.
            </p>
          )}

          {isOpenStatus && (
            <div className="space-y-2">
              {started ? (
                // Under way or over: record how it went.
                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={() => setStatus('completed')} disabled={!!busy}>
                    {busy === 'completed' ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCheck className="mr-2 h-4 w-4" aria-hidden="true" />
                    )}
                    Completed
                  </Button>
                  <Button variant="outline" onClick={() => setStatus('no_show')} disabled={!!busy}>
                    {busy === 'no_show' ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <UserX className="mr-2 h-4 w-4" aria-hidden="true" />
                    )}
                    No show
                  </Button>
                </div>
              ) : (
                appointment.status === 'scheduled' && (
                  <Button className="w-full" onClick={() => setStatus('confirmed')} disabled={!!busy}>
                    {busy === 'confirmed' ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                    )}
                    Patient confirmed
                  </Button>
                )
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={sendReminder} disabled={!!busy}>
                  <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
                  WhatsApp
                </Button>
                <Button variant="outline" onClick={() => setMoving((v) => !v)} disabled={!!busy} aria-expanded={moving}>
                  <CalendarClock className="mr-2 h-4 w-4" aria-hidden="true" />
                  Move
                </Button>
              </div>
            </div>
          )}

          {moving && isOpenStatus && (
            <form onSubmit={move} noValidate className="space-y-3 rounded-lg border border-border p-3">
              <h3 className="text-sm font-semibold text-foreground">Move to another time</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-mday`}>Date</Label>
                  <Input
                    id={`${ids}-mday`}
                    type="date"
                    min={today}
                    value={moveDay}
                    onChange={(e) => {
                      setMoveDay(e.target.value);
                      setMoveTime('');
                      setMoveError('');
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`${ids}-mlen`}>Length</Label>
                  <Select
                    value={String(moveLength)}
                    onValueChange={(v) => {
                      setMoveLength(Number(v));
                      setMoveTime('');
                      setMoveError('');
                    }}
                  >
                    <SelectTrigger id={`${ids}-mlen`}>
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
                <Label htmlFor={`${ids}-mtime`}>New start time</Label>
                <Select
                  value={moveTime}
                  onValueChange={(v) => {
                    setMoveTime(v);
                    setMoveError('');
                  }}
                >
                  <SelectTrigger id={`${ids}-mtime`} aria-invalid={!!moveError} aria-describedby={moveError ? `${ids}-merror` : undefined}>
                    <SelectValue placeholder={freeTimes.length === 0 ? 'No free time on this date' : 'Choose a time'} />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {freeTimes.map((t) => (
                      <SelectItem key={t} value={t}>
                        {formatTime(t)} to {formatTime(addMinutes(t, moveLength))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {moveError && (
                  <p id={`${ids}-merror`} role="alert" className="text-sm font-medium text-destructive">
                    {moveError}
                  </p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setMoving(false)} disabled={busy === 'move'}>
                  Keep the time
                </Button>
                <Button type="submit" size="sm" disabled={busy === 'move'}>
                  {busy === 'move' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                  Move appointment
                </Button>
              </div>
            </form>
          )}

          {!isOpenStatus && (
            <div className="space-y-2">
              <Button variant="outline" className="w-full" onClick={() => setStatus('scheduled')} disabled={!!busy}>
                {busy === 'scheduled' ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Undo2 className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                Set back to scheduled
              </Button>
              <p className="text-xs text-muted-foreground">For a status chosen by mistake.</p>
            </div>
          )}

          <div className="space-y-1 border-t border-border pt-4">
            {confirm === 'cancel' ? (
              <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                <p className="text-sm text-foreground">Cancel this appointment? Its time becomes free for others.</p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setConfirm(null)} disabled={!!busy} autoFocus>
                    Keep it
                  </Button>
                  <Button variant="destructive" size="sm" onClick={() => setStatus('cancelled')} disabled={!!busy}>
                    {busy === 'cancelled' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                    Cancel appointment
                  </Button>
                </div>
              </div>
            ) : confirm === 'delete' ? (
              <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                <p className="text-sm text-foreground">
                  Delete this appointment for good? It goes from the schedule and from the patient's page, and cannot be brought back.
                  {isOpenStatus && ' To keep a record that the visit was called off, cancel it instead.'}
                </p>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" size="sm" onClick={() => setConfirm(null)} disabled={!!busy} autoFocus>
                    Keep it
                  </Button>
                  <Button variant="destructive" size="sm" onClick={remove} disabled={!!busy}>
                    {busy === 'delete' && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
                    Delete appointment
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {isOpenStatus && (
                  <Button
                    variant="ghost"
                    className="w-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setConfirm('cancel')}
                    disabled={!!busy}
                  >
                    <X className="mr-2 h-4 w-4" aria-hidden="true" />
                    Cancel appointment
                  </Button>
                )}
                {/* Rarer than cancelling (a booking made by mistake), so it is the quieter of the two. */}
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setConfirm('delete')}
                  disabled={!!busy}
                >
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  Delete appointment
                </Button>
              </>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
