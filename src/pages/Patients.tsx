import { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Header } from '@/components/layout/Header';
import { Archive, ArchiveRestore, ExternalLink, Loader2, MoreHorizontal, Pencil, Search, UserPlus } from 'lucide-react';
import { PatientFormDialog, ArchivePatientDialog, RestorePatientDialog, DuplicatePatientDialog } from '@/components/patients';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { usePatients, useInvoices } from '@/hooks';
import { Patient } from '@/types';
import { useToast } from '@/hooks';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { useTenant } from '@/contexts/TenantContext';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTablePagination } from '@/components/ui/data-table-pagination';
import { ageInYears, formatDay, formatMoney } from '@/lib/format';
import { patientSchema } from '@/lib/validation';
import { PATIENTS_CHANGED_EVENT } from '@/components/quick-actions/context';
import { useCachedState } from '@/lib/pageCache';

const LIST_STATE_KEY = 'cc.customers.listState';

const readListState = (): { q: string; status: string; page: number } | null => {
  try {
    const raw = sessionStorage.getItem(LIST_STATE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    const page = Number(saved?.page);
    return {
      q: typeof saved?.q === 'string' ? saved.q : '',
      status: typeof saved?.status === 'string' ? saved.status : 'all',
      page: Number.isInteger(page) && page > 0 ? page : 1,
    };
  } catch {
    return null;
  }
};

export default function Patients() {
  const {
    pagedPatients,
    pagedTotalCount,
    isPageLoading,
    fetchPatientsPage,
    createPatient,
    updatePatient,
    archivePatient,
    restorePatient,
  } = usePatients({ autoFetch: false });
  const { fetchInvoiceSummariesByPatientIds } = useInvoices({ autoFetch: false });
  const { activeClinicId } = useTenant();
  const location = useLocation();
  const navigate = useNavigate();
  // Search, filter and page as they were when a patient's page was opened from this list.
  const [restoredList] = useState(readListState);
  const [searchInput, setSearchInput] = useState(restoredList?.q ?? '');
  const [searchQuery, setSearchQuery] = useState(restoredList?.q ?? '');
  const [statusFilter, setStatusFilter] = useState<string>(restoredList?.status ?? 'all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  // The patient being edited. Viewing a patient happens on their own page (PatientDetail).
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [editingPatientId, setEditingPatientId] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedDuplicatePhone, setConfirmedDuplicatePhone] = useState<string | null>(null);
  const { toast } = useToast();

  // Pagination state
  const [currentPage, setCurrentPage] = useState(restoredList?.page ?? 1);
  const pageSize = 20;

  // The saved list state is for one return trip only.
  useEffect(() => {
    try {
      sessionStorage.removeItem(LIST_STATE_KEY);
    } catch {
      // ignore
    }
  }, []);
  const [hasLoadedPageOnce, setHasLoadedPageOnce] = useState(false);

  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [patientToDelete, setPatientToDelete] = useState<Patient | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [duplicatePatientInfo, setDuplicatePatientInfo] = useState<Patient | null>(null);

  const [patientsStats, setPatientsStats] = useCachedState(activeClinicId ? `patients-stats:${activeClinicId}` : null, {
    total: 0,
    active: 0,
    newThisMonth: 0,
  });

  const refreshPatientsStats = useCallback(async () => {
    if (!activeClinicId) return;
    try {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const startIso = start.toISOString();
      const nextIso = next.toISOString();

      const [totalRes, activeRes, newRes] = await Promise.all([
        supabase
          .from('patients')
          .select('id', { count: 'exact', head: true })
          .eq('clinic_id', activeClinicId)
          .neq('status', 'archived')
          .neq('status', 'lead'),
        supabase
          .from('patients')
          .select('id', { count: 'exact', head: true })
          .eq('clinic_id', activeClinicId)
          .eq('status', 'active'),
        supabase
          .from('patients')
          .select('id', { count: 'exact', head: true })
          .eq('clinic_id', activeClinicId)
          .gte('created_at', startIso)
          .lt('created_at', nextIso)
          .neq('status', 'archived')
          .neq('status', 'lead'),
      ]);

      setPatientsStats({
        total: totalRes.count || 0,
        active: activeRes.count || 0,
        newThisMonth: newRes.count || 0,
      });
    } catch (e) {
      logger.error('Error fetching patient stats:', e);
    }
  }, [activeClinicId]);

  const [invoiceSummariesByPatientId, setInvoiceSummariesByPatientId] = useCachedState<
    Record<string, { balance: number; lastVisit: string | null }>
  >(activeClinicId ? `patients-summaries:${activeClinicId}` : null, {});
  const [totalOutstanding, setTotalOutstanding] = useCachedState(activeClinicId ? `patients-owed:${activeClinicId}` : null, 0);

  const [isRestoreOpen, setIsRestoreOpen] = useState(false);
  const [patientToRestore, setPatientToRestore] = useState<Patient | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  const [formData, setFormData] = useState({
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
  });

  const currentPagePatients = pagedPatients;

  const refreshCurrentPageInvoiceSummaries = useCallback(async () => {
    const ids = currentPagePatients.map((p) => p.id);
    const res = await fetchInvoiceSummariesByPatientIds(ids);
    if (!res.success) return;
    setInvoiceSummariesByPatientId(res.data);
  }, [currentPagePatients, fetchInvoiceSummariesByPatientIds]);

  const normalizeSearchQuery = useCallback((value: string) => {
    return value.replace(/\s+/g, ' ').trim();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.has('q')) return;
    const q = params.get('q') ?? '';
    setSearchInput((prev) => {
      if (prev !== q) {
        setCurrentPage(1);
      }
      return prev === q ? prev : q;
    });
    setSearchQuery((prev) => (prev === q ? prev : q));
  }, [location.search]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const next = normalizeSearchQuery(searchInput);
      setSearchQuery((prev) => {
        if (prev === next) return prev;
        setCurrentPage(1);
        return next;
      });
    }, 300);

    return () => {
      window.clearTimeout(handle);
    };
  }, [normalizeSearchQuery, searchInput]);

  useEffect(() => {
    fetchPatientsPage({
      page: currentPage,
      pageSize,
      searchQuery,
      statusFilter,
    });
  }, [fetchPatientsPage, currentPage, pageSize, searchQuery, statusFilter]);

  useEffect(() => {
    if (!isPageLoading) {
      setHasLoadedPageOnce(true);
    }
  }, [isPageLoading]);

  useEffect(() => {
    refreshPatientsStats();
  }, [refreshPatientsStats]);

  // A patient added from a quick action (the search box) while this list is open: show them.
  useEffect(() => {
    const reload = () => {
      fetchPatientsPage({ page: currentPage, pageSize, searchQuery, statusFilter });
      refreshPatientsStats();
    };
    window.addEventListener(PATIENTS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(PATIENTS_CHANGED_EVENT, reload);
  }, [fetchPatientsPage, currentPage, pageSize, searchQuery, statusFilter, refreshPatientsStats]);

  const refreshOutstandingTotal = useCallback(async () => {
    if (!activeClinicId) return;
    try {
      const { data: archivedData } = await supabase
        .from('patients')
        .select('id')
        .eq('clinic_id', activeClinicId)
        .eq('status', 'archived');

      const archivedIds = (archivedData || []).map((p: any) => p.id as string);

      let query = supabase
        .from('invoices')
        .select('balance')
        .eq('clinic_id', activeClinicId)
        .gt('balance', 0);

      if (archivedIds.length > 0) {
        query = query.not('patient_id', 'in', `(${archivedIds.join(',')})`);
      }

      const { data, error } = await query;
      if (error) throw error;

      const sum = (data || []).reduce((acc: number, row: any) => acc + Number(row.balance || 0), 0);
      setTotalOutstanding(sum);
    } catch (e) {
      logger.error('Error fetching outstanding total:', e);
    }
  }, [activeClinicId]);

  useEffect(() => {
    refreshOutstandingTotal();
  }, [refreshOutstandingTotal]);

  useEffect(() => {
    refreshCurrentPageInvoiceSummaries();
  }, [refreshCurrentPageInvoiceSummaries]);

  // Pagination calculations (server-side)
  const totalPatients = pagedTotalCount;
  const totalPages = Math.max(1, Math.ceil(totalPatients / pageSize));
  const startIndex = totalPatients === 0 ? -1 : (currentPage - 1) * pageSize;
  const endIndex =
    totalPatients === 0
      ? 0
      : Math.min(startIndex + currentPagePatients.length, totalPatients);

  const openCreateForm = () => {
    setFormMode('create');
    setEditingPatientId(null);
    setFormData({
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
    });
    setConfirmedDuplicatePhone(null);
    setDuplicatePatientInfo(null);
    setDuplicateModalOpen(false);
    setIsFormOpen(true);
  };

  const openEditForm = (patient: Patient) => {
    setFormMode('edit');
    setEditingPatientId(patient.id);
    setSelectedPatient(patient);
    const newFormData = {
      first_name: patient.first_name,
      last_name: patient.last_name,
      phone: patient.phone,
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
    };
    setFormData(newFormData);
    setConfirmedDuplicatePhone(null);
    setIsFormOpen(true);
  };

  // A patient has a page of their own. Remember where the list was, so coming back lands on the same search and page.
  const openPatientPage = (patient: Patient) => {
    try {
      sessionStorage.setItem(LIST_STATE_KEY, JSON.stringify({ q: searchInput, status: statusFilter, page: currentPage }));
    } catch {
      // ignore
    }
    navigate(`/patients/${patient.id}`);
  };

  // Old links opened the patient in a pop-up on this page (?viewPatientId=...). Send them to the patient's page.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const viewPatientId = params.get('viewPatientId');
    if (viewPatientId) {
      navigate(`/patients/${viewPatientId}`, { replace: true });
      return;
    }
    // "Add a new patient" from the search box lands here as /patients?new=1.
    if (params.get('new') === '1') {
      params.delete('new');
      navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
      openCreateForm();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, navigate]);

  const openDeleteDialog = (patient: Patient) => {
    setPatientToDelete(patient);
    setIsDeleteOpen(true);
  };

  const confirmArchivePatient = async () => {
    if (!patientToDelete) return;
    setIsDeleting(true);

    const result = await archivePatient(patientToDelete.id);

    if (result.success) {
      toast({
        title: 'Patient Archived',
        description: 'The patient record has been archived successfully.',
      });
      fetchPatientsPage({ page: currentPage, pageSize, searchQuery, statusFilter });
      refreshPatientsStats();
      refreshOutstandingTotal();
      setIsDeleteOpen(false);
      setPatientToDelete(null);
    } else {
      toast({
        title: 'Error',
        description: result.error || 'Failed to archive patient',
        variant: 'destructive',
      });
    }

    setIsDeleting(false);
  };

  const handleRestorePatient = async (patient: Patient) => {
    setPatientToRestore(patient);
    setIsRestoreOpen(true);
  };

  const confirmRestorePatient = async () => {
    if (!patientToRestore) return;
    setIsRestoring(true);

    const result = await restorePatient(patientToRestore.id);
    
    if (result.success) {
      toast({
        title: 'Patient Restored',
        description: 'The patient has been restored to active status.',
      });
      fetchPatientsPage({ page: currentPage, pageSize, searchQuery, statusFilter });
      refreshPatientsStats();
      refreshOutstandingTotal();
      setIsRestoreOpen(false);
      setPatientToRestore(null);
    } else {
      toast({
        title: 'Error',
        description: result.error || 'Failed to restore patient',
        variant: 'destructive',
      });
    }

    setIsRestoring(false);
  };

  const doCreatePatient = async () => {
    const result = await createPatient({
      ...formData,
      gender: formData.gender as 'male' | 'female' | 'other' | undefined,
      status: 'active',
      balance: 0,
    });

    if (result.success) {
      setIsFormOpen(false);
      toast({
        title: 'Patient Created',
        description: `${formData.first_name} ${formData.last_name} has been registered successfully`,
      });
      fetchPatientsPage({ page: 1, pageSize, searchQuery, statusFilter });
      refreshPatientsStats();
      setCurrentPage(1);
    } else {
      toast({
        title: 'Error',
        description: result.error || 'Failed to create patient',
        variant: 'destructive',
      });
    }
  };

  const handleDuplicateConfirm = async () => {
    setDuplicateModalOpen(false);
    setDuplicatePatientInfo(null);
    setConfirmedDuplicatePhone(null);
    setIsSubmitting(true);
    try {
      await doCreatePatient();
    } catch (err: any) {
      toast({ title: 'Error', description: err?.message || 'An unexpected error occurred', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDuplicateCancel = () => {
    setDuplicateModalOpen(false);
    setDuplicatePatientInfo(null);
    setIsFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const validationResult = patientSchema.safeParse(formData);
    if (!validationResult.success) {
      const errorMessages = validationResult.error.errors.map(err => err.message).join('. ');
      toast({ title: 'Validation Error', description: errorMessages, variant: 'destructive' });
      return;
    }

    setIsSubmitting(true);

    try {
      if (formMode === 'create') {
        const normalizedPhone = formData.phone.trim();

        // Local-only duplicate check — instant, no network call
        if (normalizedPhone && confirmedDuplicatePhone !== normalizedPhone) {
          const duplicate = pagedPatients.find(
            (p) => p.phone?.trim() === normalizedPhone && p.status !== 'archived'
          );
          if (duplicate) {
            setIsFormOpen(false);
            setConfirmedDuplicatePhone(normalizedPhone);
            setDuplicatePatientInfo(duplicate);
            setDuplicateModalOpen(true);
            return;
          }
        }

        await doCreatePatient();
      } else {
        const patientIdToUpdate = editingPatientId || selectedPatient?.id;
        if (!patientIdToUpdate) {
          toast({ title: 'Error', description: 'No patient selected to update', variant: 'destructive' });
          return;
        }

        const result = await updatePatient(patientIdToUpdate, {
          ...formData,
          gender: formData.gender as 'male' | 'female' | 'other' | undefined,
        });

        if (result.success) {
          setIsFormOpen(false);
          setEditingPatientId(null);
          toast({ title: 'Patient Updated', description: 'Patient information has been updated successfully' });
          if (result.data) {
            setSelectedPatient((prev) => (prev && prev.id === result.data!.id ? result.data! : prev));
          }
          fetchPatientsPage({ page: currentPage, pageSize, searchQuery, statusFilter });
        } else {
          toast({ title: 'Error', description: result.error || 'Failed to update patient', variant: 'destructive' });
        }
      }
    } catch (err: any) {
      logger.error('Error submitting patient form:', err);
      toast({ title: 'Error', description: err?.message || 'An unexpected error occurred', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const STATUS_LABEL: Record<string, string> = { active: 'Active', inactive: 'Inactive', archived: 'Archived', lead: 'Temporary' };
  const isSearching = searchQuery.trim().length > 0;
  const lastVisitOf = (patient: Patient) => {
    const summary = invoiceSummariesByPatientId[patient.id];
    const value = summary?.lastVisit || patient.last_visit_date;
    return value ? formatDay(value) : '-';
  };
  const balanceOf = (patient: Patient) => {
    const summary = invoiceSummariesByPatientId[patient.id];
    return summary ? summary.balance : patient.balance || 0;
  };

  const rowMenu = (patient: Patient) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`More for ${patient.first_name} ${patient.last_name}`} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => openPatientPage(patient)}>
          <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
          Open
        </DropdownMenuItem>
        {patient.status !== 'archived' && (
          <DropdownMenuItem onSelect={() => openEditForm(patient)}>
            <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
            Edit details
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {patient.status === 'archived' ? (
          <DropdownMenuItem onSelect={() => handleRestorePatient(patient)}>
            <ArchiveRestore className="mr-2 h-4 w-4" aria-hidden="true" />
            Restore
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => openDeleteDialog(patient)} className="text-destructive focus:text-destructive">
            <Archive className="mr-2 h-4 w-4" aria-hidden="true" />
            Archive
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const summaryLine = [
    `${patientsStats.total} ${patientsStats.total === 1 ? 'patient' : 'patients'}`,
    `${patientsStats.newThisMonth} new this month`,
    totalOutstanding > 0 ? `${formatMoney(totalOutstanding)} owed` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const header = (
    <Header
      title="Patients"
      subtitle={summaryLine}
      actions={
        <Button onClick={openCreateForm}>
          <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
          Add patient
        </Button>
      }
    />
  );

  if (!hasLoadedPageOnce && isPageLoading && currentPagePatients.length === 0) {
    return (
      <div className="min-h-screen">
        {header}
        <div className="space-y-4 p-4 sm:p-6" aria-busy="true" aria-label="Loading patients">
          <Skeleton className="h-10 w-full max-w-xl" />
          <Skeleton className="h-96 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {header}

      <div className="space-y-4 p-4 sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:max-w-xl">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              type="search"
              aria-label="Search patients"
              placeholder="Search by name, phone or patient number"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-44" aria-label="Show">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Current patients</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
              <SelectItem value="lead">Temporary</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
          {isPageLoading && hasLoadedPageOnce && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading" />}
        </div>

        {currentPagePatients.length === 0 ? (
          <div className="rounded-xl border border-border bg-card px-6 py-12 text-center">
            {isSearching ? (
              <>
                <p className="font-medium text-foreground">No patient matches “{searchQuery}”.</p>
                <p className="mt-1 text-sm text-muted-foreground">Check the spelling, or search by phone number.</p>
                <Button variant="outline" className="mt-4" onClick={() => setSearchInput('')}>
                  Clear search
                </Button>
              </>
            ) : (
              <>
                <p className="font-medium text-foreground">{statusFilter === 'all' ? 'No patients yet.' : `No ${STATUS_LABEL[statusFilter]?.toLowerCase() || ''} patients.`}</p>
                {statusFilter === 'all' && (
                  <Button className="mt-4" onClick={openCreateForm}>
                    <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                    Add the first patient
                  </Button>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {/* Phones: one block per patient. */}
            <ul className="divide-y divide-border md:hidden">
              {currentPagePatients.map((patient) => {
                const balance = balanceOf(patient);
                return (
                  <li key={patient.id} className="flex items-center gap-3 px-4 py-3">
                    <button type="button" onClick={() => openPatientPage(patient)} className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="block truncate font-medium text-foreground">
                        {patient.first_name} {patient.last_name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[patient.patient_number, patient.phone].filter(Boolean).join(' · ')}
                        {patient.status !== 'active' && ` · ${STATUS_LABEL[patient.status] || patient.status}`}
                      </span>
                    </button>
                    {balance > 0 && <span className="shrink-0 text-sm font-semibold text-destructive">{formatMoney(balance)}</span>}
                    {rowMenu(patient)}
                  </li>
                );
              })}
            </ul>

            <Table className="hidden md:table">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Patient</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Age</TableHead>
                  <TableHead>Last visit</TableHead>
                  <TableHead className="text-right">Owes</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {currentPagePatients.map((patient) => {
                  const balance = balanceOf(patient);
                  const age = ageInYears(patient.date_of_birth);
                  const initials = `${patient.first_name?.[0] ?? ''}${patient.last_name?.[0] ?? ''}`.toUpperCase() || '?';
                  return (
                    <TableRow key={patient.id} className="cursor-pointer" onClick={() => openPatientPage(patient)}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                            {initials}
                          </span>
                          <span className="min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openPatientPage(patient);
                              }}
                              className="block truncate text-left font-medium text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {patient.first_name} {patient.last_name}
                            </button>
                            <span className="block text-xs text-muted-foreground">{patient.patient_number}</span>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{patient.phone || '-'}</TableCell>
                      <TableCell>{age ?? '-'}</TableCell>
                      <TableCell className="whitespace-nowrap">{lastVisitOf(patient)}</TableCell>
                      <TableCell className={cn('whitespace-nowrap text-right', balance > 0 ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
                        {balance > 0 ? formatMoney(balance) : '-'}
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'inline-flex rounded-full border px-2 py-0.5 text-xs font-medium',
                            patient.status === 'active' ? 'border-transparent text-muted-foreground' : 'border-border bg-muted text-muted-foreground',
                          )}
                        >
                          {STATUS_LABEL[patient.status] || patient.status}
                        </span>
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>{rowMenu(patient)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {totalPatients > 0 && (
          <DataTablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            startIndex={startIndex}
            endIndex={endIndex}
            totalItems={totalPatients}
            onPageChange={setCurrentPage}
          />
        )}
      </div>

      <PatientFormDialog
        open={isFormOpen}
        onOpenChange={(open) => {
          setIsFormOpen(open);
          if (!open) {
            setEditingPatientId(null);
          }
        }}
        mode={formMode}
        formData={formData}
        onFormDataChange={setFormData}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        duplicateWarning={confirmedDuplicatePhone}
        selectedPatient={selectedPatient}
      />

      <ArchivePatientDialog
        open={isDeleteOpen}
        onOpenChange={(open) => {
          if (isDeleting) return;
          setIsDeleteOpen(open);
          if (!open) setPatientToDelete(null);
        }}
        patient={patientToDelete}
        isArchiving={isDeleting}
        onConfirm={confirmArchivePatient}
      />

      <DuplicatePatientDialog
        open={duplicateModalOpen}
        onOpenChange={(open) => {
          setDuplicateModalOpen(open);
          if (!open) {
            setDuplicatePatientInfo(null);
          }
        }}
        duplicatePatient={duplicatePatientInfo}
        onViewExisting={handleDuplicateCancel}
        onCreateAnyway={handleDuplicateConfirm}
      />

      <RestorePatientDialog
        open={isRestoreOpen}
        onOpenChange={(open) => {
          if (isRestoring) return;
          setIsRestoreOpen(open);
          if (!open) setPatientToRestore(null);
        }}
        patient={patientToRestore}
        isRestoring={isRestoring}
        onConfirm={confirmRestorePatient}
      />
    </div>
  );
}
