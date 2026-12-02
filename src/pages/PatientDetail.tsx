import { useCallback, useEffect, useRef, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArchiveRestore, CalendarPlus, FilePlus2, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { InvoiceViewDialog } from '@/components/invoices/InvoiceViewDialog';
import { ArchivePatientDialog } from '@/components/patients/ArchivePatientDialog';
import { PatientFormDialog, type PatientFormData } from '@/components/patients/PatientFormDialog';
import { RestorePatientDialog } from '@/components/patients/RestorePatientDialog';
import { AppointmentsTab } from '@/components/patient-record/AppointmentsTab';
import { BillingTab } from '@/components/patient-record/BillingTab';
import { DetailsTab } from '@/components/patient-record/DetailsTab';
import { NewInvoiceSheet } from '@/components/patient-record/NewInvoiceSheet';
import { OverviewTab } from '@/components/patient-record/OverviewTab';
import { PatientBreadcrumb, PatientRecordHeader } from '@/components/patient-record/PatientRecordHeader';
import { PatientStatementDialog } from '@/components/patient-record/PatientStatementDialog';
import { TakePaymentSheet } from '@/components/patient-record/TakePaymentSheet';
import { useInvoices, usePatientRecord, usePatients, useToast } from '@/hooks';
import { toWhatsAppNumber } from '@/lib/phone';
import { TERMS } from '@/lib/terms';
import { useQuickActions } from '@/components/quick-actions/context';
import { patientSchema } from '@/lib/validation';
import type { Invoice, Patient } from '@/types';

// Spreading one payment over several invoices needs database-migrations/phase25_split_payment.sql.
// On in local development; the live build turns it on with VITE_ENABLE_SPLIT_PAYMENTS=true once that is applied.
const splitPaymentsEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_SPLIT_PAYMENTS === 'true';

const TABS = ['overview', 'appointments', 'billing', 'details'] as const;
type TabKey = (typeof TABS)[number];

// Plain underline tabs. The app's themed tab component draws a boxed pill, which reads as a button here.
const tabTriggerClass =
  'inline-flex shrink-0 items-center whitespace-nowrap border-b-2 border-transparent px-3 py-2.5 text-sm font-medium text-muted-foreground ' +
  'transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ' +
  'data-[state=active]:border-primary data-[state=active]:text-foreground';
const tabPanelClass = 'focus-visible:outline-none';

const toFormData = (patient: Patient): PatientFormData => ({
  first_name: patient.first_name || '',
  last_name: patient.last_name || '',
  phone: patient.phone || '',
  email: patient.email || '',
  date_of_birth: patient.date_of_birth || '',
  gender: patient.gender || '',
  address: patient.address || '',
  city: patient.city || '',
  emergency_contact_name: patient.emergency_contact_name || '',
  emergency_contact_phone: patient.emergency_contact_phone || '',
  allergies: patient.allergies || '',
  current_medications: patient.current_medications || '',
  medical_conditions: patient.medical_conditions || '',
  notes: patient.notes || '',
});

function PageShell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-6xl p-4 sm:p-6">{children}</div>;
}

export default function PatientDetail() {
  const { patientId } = useParams<{ patientId: string }>();
  const { toast } = useToast();
  const quick = useQuickActions();
  const [searchParams, setSearchParams] = useSearchParams();
  const { record, summary, isLoading, notFound, error, refresh } = usePatientRecord(patientId);
  const { createInvoice, recordPayment, recordSplitPayment, updateInvoiceDiscount } = useInvoices({
    autoFetch: false,
  });
  const { updatePatient, archivePatient, restorePatient } = usePatients({
    autoFetch: false,
  });

  const requestedTab = searchParams.get('tab');
  const tab: TabKey = TABS.includes(requestedTab as TabKey) ? (requestedTab as TabKey) : 'overview';
  const setTab = useCallback(
    (next: string) => {
      setSearchParams(next === 'overview' ? {} : { tab: next }, {
        replace: true,
      });
    },
    [setSearchParams],
  );

  const [payment, setPayment] = useState<{
    open: boolean;
    invoiceId: string | null;
  }>({ open: false, invoiceId: null });
  const [isInvoiceFormOpen, setIsInvoiceFormOpen] = useState(false);
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);
  const [isStatementOpen, setIsStatementOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<PatientFormData | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [isRestoreOpen, setIsRestoreOpen] = useState(false);
  const [isChangingArchive, setIsChangingArchive] = useState(false);
  // Set the moment a save starts; state alone lets a double click through.
  const busyRef = useRef(false);

  // On a narrow screen the tab strip slides sideways: keep the chosen tab in view, also when the page opens on a later tab.
  const tabListRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabListRef.current?.querySelector<HTMLElement>('[data-state="active"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab, isLoading]);

  if (isLoading) {
    return (
      <PageShell>
        <div className="space-y-4" aria-busy="true" aria-label={`Loading ${TERMS.personLower}`}>
          <Skeleton className="h-4 w-40" />
          <div className="flex items-center gap-4">
            <Skeleton className="h-12 w-12 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-7 w-56" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </div>
          <Skeleton className="h-10 w-full max-w-md" />
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-64 lg:col-span-2" />
            <Skeleton className="h-64" />
          </div>
        </div>
      </PageShell>
    );
  }

  if (notFound || error || !record || !summary) {
    return (
      <PageShell>
        <div className="mx-auto max-w-md rounded-xl border border-border bg-card p-6 text-center">
          <h1 className="font-display text-lg font-semibold text-foreground">
            {notFound ? `${TERMS.person} not found` : `This ${TERMS.personLower} could not be loaded`}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {notFound
              ? `There is no ${TERMS.personLower} at this address in your clinic. They may have been removed, or the link may be wrong.`
              : 'Check your connection and try again.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {!notFound && <Button onClick={() => refresh()}>Try again</Button>}
            <Button variant="outline" asChild>
              <Link to="/patients">Back to {TERMS.peopleLower}</Link>
            </Button>
          </div>
        </div>
      </PageShell>
    );
  }

  const { patient } = record;
  const isArchived = patient.status === 'archived';
  const viewedInvoice = viewInvoiceId ? record.invoices.find((inv) => inv.id === viewInvoiceId) || null : null;
  // The statement counts the same invoices as the totals on this page: a void invoice, and money recorded against it, is left out.
  const statementInvoices = record.invoices.filter((inv) => !inv.is_void);
  const statementInvoiceIds = new Set(statementInvoices.map((inv) => inv.id));
  const statementPayments = record.payments.filter((p) => statementInvoiceIds.has(p.invoice_id));

  const openPayment = (invoice?: Invoice) => setPayment({ open: true, invoiceId: invoice?.id ?? null });

  const openWhatsApp = () => {
    const number = toWhatsAppNumber(patient.phone);
    if (!number) {
      toast({
        title: 'No WhatsApp number',
        description: `This ${TERMS.personLower} does not have a valid phone number for WhatsApp.`,
        variant: 'destructive',
      });
      return;
    }
    // 'noopener' in window.open's features makes it return null, which looks like a blocked pop-up.
    const win = window.open(`https://wa.me/${number}`, '_blank');
    if (win) win.opener = null;
    else
      toast({
        title: 'Pop-up blocked',
        description: 'Allow pop-ups for this site to open WhatsApp.',
        variant: 'destructive',
      });
  };

  const bookAppointment = () => quick.bookAppointment({ patientId: patient.id });

  const startEdit = () => {
    setEditForm(toFormData(patient));
    setIsEditOpen(true);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current || !editForm) return;
    const parsed = patientSchema.safeParse(editForm);
    if (!parsed.success) {
      toast({
        title: 'Check the details',
        description: parsed.error.errors.map((err) => err.message).join('. '),
        variant: 'destructive',
      });
      return;
    }
    busyRef.current = true;
    setIsSavingEdit(true);
    const result = await updatePatient(patient.id, {
      ...editForm,
      gender: (editForm.gender || undefined) as Patient['gender'],
    });
    busyRef.current = false;
    setIsSavingEdit(false);
    if (!result.success) {
      toast({
        title: 'Could not save the details',
        description: result.error,
        variant: 'destructive',
      });
      return;
    }
    setIsEditOpen(false);
    toast({ title: 'Details saved' });
    await refresh();
  };

  const saveDiscount = async (invoice: Invoice, discountAmount: number) => {
    const result = await updateInvoiceDiscount(invoice.id, discountAmount);
    if (!result.success) {
      toast({
        title: 'Could not save the discount',
        description: result.error,
        variant: 'destructive',
      });
      return false;
    }
    toast({ title: 'Discount saved' });
    await refresh();
    return true;
  };

  const changeArchive = async (archive: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setIsChangingArchive(true);
    const result = archive ? await archivePatient(patient.id) : await restorePatient(patient.id);
    busyRef.current = false;
    setIsChangingArchive(false);
    if (!result.success) return;
    setIsArchiveOpen(false);
    setIsRestoreOpen(false);
    toast({
      title: archive ? `${TERMS.person} archived` : `${TERMS.person} restored`,
    });
    await refresh();
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-0">
      <Tabs.Root value={tab} onValueChange={setTab}>
        {/* The way back scrolls away; the name, alerts, actions and tabs below it stay on screen. */}
        <div className="px-4 pt-4 sm:px-6">
          <div className="mx-auto w-full max-w-6xl">
            <PatientBreadcrumb patient={patient} />
          </div>
        </div>
        <div className="z-20 border-b border-border bg-background/95 px-4 pt-3 backdrop-blur sm:px-6 lg:sticky lg:top-0">
          <div className="mx-auto w-full max-w-6xl space-y-3">
            <PatientRecordHeader
              patient={patient}
              summary={summary}
              onWhatsApp={openWhatsApp}
              onBook={bookAppointment}
              onNewInvoice={() => setIsInvoiceFormOpen(true)}
              onTakePayment={() => openPayment()}
              onEdit={startEdit}
              onStatement={() => setIsStatementOpen(true)}
              onArchive={() => setIsArchiveOpen(true)}
              onRestore={() => setIsRestoreOpen(true)}
            />
            {/* On a narrow screen the tabs slide sideways. The bar itself is hidden: the cut-off tab shows there is more. */}
            <Tabs.List
              ref={tabListRef}
              aria-label={`${TERMS.person} sections`}
              className="flex w-full gap-1 overflow-x-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <Tabs.Trigger value="overview" className={tabTriggerClass}>
                Overview
              </Tabs.Trigger>
              <Tabs.Trigger value="appointments" className={tabTriggerClass}>
                Appointments
                {summary.upcomingAppointments.length > 0 && (
                  <span className="ml-1.5 rounded-full bg-muted px-1.5 text-xs text-muted-foreground">{summary.upcomingAppointments.length}</span>
                )}
              </Tabs.Trigger>
              <Tabs.Trigger value="billing" className={tabTriggerClass}>
                Billing
                {summary.unpaidInvoices.length > 0 && (
                  <span className="ml-1.5 rounded-full bg-destructive/10 px-1.5 text-xs text-destructive">{summary.unpaidInvoices.length}</span>
                )}
              </Tabs.Trigger>
              <Tabs.Trigger value="details" className={tabTriggerClass}>
                Details
              </Tabs.Trigger>
            </Tabs.List>
          </div>
        </div>

        <PageShell>
          {isArchived && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm">
              <span className="text-foreground">This {TERMS.personLower} is archived. Restore them to book appointments or create invoices.</span>
              <Button variant="outline" size="sm" onClick={() => setIsRestoreOpen(true)}>
                <ArchiveRestore className="mr-2 h-4 w-4" aria-hidden="true" />
                Restore
              </Button>
            </div>
          )}

          <Tabs.Content value="overview" className={tabPanelClass}>
            <OverviewTab
              record={record}
              summary={summary}
              onOpenInvoice={(inv) => setViewInvoiceId(inv.id)}
              onPayInvoice={openPayment}
              onShowBilling={() => setTab('billing')}
              onBook={bookAppointment}
              onEditDetails={startEdit}
            />
          </Tabs.Content>
          <Tabs.Content value="appointments" className={tabPanelClass}>
            <AppointmentsTab summary={summary} canBook={!isArchived} onBook={bookAppointment} />
          </Tabs.Content>
          <Tabs.Content value="billing" className={tabPanelClass}>
            <BillingTab
              record={record}
              summary={summary}
              canBill={!isArchived}
              onOpenInvoice={(inv) => setViewInvoiceId(inv.id)}
              onPayInvoice={openPayment}
              onNewInvoice={() => setIsInvoiceFormOpen(true)}
              onStatement={() => setIsStatementOpen(true)}
            />
          </Tabs.Content>
          <Tabs.Content value="details" className={tabPanelClass}>
            <DetailsTab patient={patient} onEdit={startEdit} />
          </Tabs.Content>
        </PageShell>
      </Tabs.Root>

      {/* Phones and small tablets: the main actions stay within reach of a thumb. */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-border bg-background p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <Button variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="WhatsApp" onClick={openWhatsApp}>
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
        </Button>
        {!isArchived && (
          <Button variant="outline" className="h-11 flex-1" onClick={bookAppointment}>
            <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
            Book
          </Button>
        )}
        {summary.due > 0 ? (
          <Button className="h-11 flex-[1.4]" onClick={() => openPayment()}>
            Take payment
          </Button>
        ) : (
          !isArchived && (
            <Button className="h-11 flex-[1.4]" onClick={() => setIsInvoiceFormOpen(true)}>
              <FilePlus2 className="mr-2 h-4 w-4" aria-hidden="true" />
              New invoice
            </Button>
          )
        )}
      </div>

      <TakePaymentSheet
        open={payment.open}
        onOpenChange={(open) => setPayment((prev) => ({ ...prev, open }))}
        patient={patient}
        unpaidInvoices={summary.unpaidInvoices}
        initialInvoiceId={payment.invoiceId}
        recordPayment={recordPayment}
        recordSplitPayment={splitPaymentsEnabled ? recordSplitPayment : undefined}
        onSaved={refresh}
      />

      <NewInvoiceSheet
        open={isInvoiceFormOpen}
        onOpenChange={setIsInvoiceFormOpen}
        patient={patient}
        createInvoice={createInvoice}
        onSaved={async (invoiceId, takePayment) => {
          await refresh();
          if (takePayment && invoiceId) setPayment({ open: true, invoiceId });
        }}
      />

      <InvoiceViewDialog
        presentation="panel"
        paymentLabel="Take payment"
        open={!!viewedInvoice}
        onOpenChange={(open) => {
          if (!open) setViewInvoiceId(null);
        }}
        invoice={viewedInvoice}
        onUpdatePayment={(inv) => {
          setViewInvoiceId(null);
          openPayment(inv);
        }}
        onUpdateDiscount={saveDiscount}
      />

      <PatientStatementDialog
        open={isStatementOpen}
        onOpenChange={setIsStatementOpen}
        patient={patient}
        invoices={statementInvoices}
        payments={statementPayments}
      />

      {editForm && (
        <PatientFormDialog
          open={isEditOpen}
          onOpenChange={setIsEditOpen}
          mode="edit"
          formData={editForm}
          onFormDataChange={setEditForm}
          onSubmit={saveEdit}
          isSubmitting={isSavingEdit}
          duplicateWarning={null}
          selectedPatient={patient}
        />
      )}

      <ArchivePatientDialog
        open={isArchiveOpen}
        onOpenChange={setIsArchiveOpen}
        patient={patient}
        isArchiving={isChangingArchive}
        onConfirm={() => changeArchive(true)}
      />
      <RestorePatientDialog
        open={isRestoreOpen}
        onOpenChange={setIsRestoreOpen}
        patient={patient}
        isRestoring={isChangingArchive}
        onConfirm={() => changeArchive(false)}
      />
    </div>
  );
}
