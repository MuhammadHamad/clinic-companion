import { useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Header } from '@/components/layout/Header';
import { Plus, Search, Eye, Pencil, Filter, ArchiveRestore, ArchiveX } from 'lucide-react';
import {
  PatientStatsCards,
  PatientFormDialog,
  ArchivePatientDialog,
  RestorePatientDialog,
  DuplicatePatientDialog,
} from '@/components/patients';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { usePatients, useInvoices } from '@/hooks';
import { Patient } from '@/types';
import { useToast } from '@/hooks';
import { cn } from '@/lib/utils';
import { logger } from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { useTenant } from '@/contexts/TenantContext';
import { Skeleton } from '@/components/ui/skeleton';
import { DataTablePagination } from '@/components/ui/data-table-pagination';
import { patientSchema } from '@/lib/validation';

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
  // Search, filter and page as they were when a customer's page was opened from this list.
  const [restoredList] = useState(readListState);
  const [searchInput, setSearchInput] = useState(restoredList?.q ?? '');
  const [searchQuery, setSearchQuery] = useState(restoredList?.q ?? '');
  const [statusFilter, setStatusFilter] = useState<string>(restoredList?.status ?? 'all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  // The customer being edited. Viewing a customer happens on their own page (PatientDetail).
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

  const [patientsStats, setPatientsStats] = useState({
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

  const [invoiceSummariesByPatientId, setInvoiceSummariesByPatientId] = useState<
    Record<string, { balance: number; lastVisit: string | null }>
  >({});
  const [totalOutstanding, setTotalOutstanding] = useState(0);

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

  const calculateAge = (dateOfBirth?: string) => {
    if (!dateOfBirth) return '-';
    const today = new Date();
    const birthDate = new Date(dateOfBirth);
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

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

  // A customer has a page of their own. Remember where the list was, so coming back lands on the same search and page.
  const openCustomerPage = (patient: Patient) => {
    try {
      sessionStorage.setItem(LIST_STATE_KEY, JSON.stringify({ q: searchInput, status: statusFilter, page: currentPage }));
    } catch {
      // ignore
    }
    navigate(`/patients/${patient.id}`);
  };

  // Old links opened the customer in a pop-up on this page (?viewPatientId=...). Send them to the customer's page.
  useEffect(() => {
    const viewPatientId = new URLSearchParams(location.search).get('viewPatientId');
    if (viewPatientId) navigate(`/patients/${viewPatientId}`, { replace: true });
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
        title: 'Customer Archived',
        description: 'The customer record has been archived successfully.',
      });
      fetchPatientsPage({ page: currentPage, pageSize, searchQuery, statusFilter });
      refreshPatientsStats();
      refreshOutstandingTotal();
      setIsDeleteOpen(false);
      setPatientToDelete(null);
    } else {
      toast({
        title: 'Error',
        description: result.error || 'Failed to archive customer',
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
        title: 'Customer Restored',
        description: 'The customer has been restored to active status.',
      });
      fetchPatientsPage({ page: currentPage, pageSize, searchQuery, statusFilter });
      refreshPatientsStats();
      refreshOutstandingTotal();
      setIsRestoreOpen(false);
      setPatientToRestore(null);
    } else {
      toast({
        title: 'Error',
        description: result.error || 'Failed to restore customer',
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
        title: 'Customer Created',
        description: `${formData.first_name} ${formData.last_name} has been registered successfully`,
      });
      fetchPatientsPage({ page: 1, pageSize, searchQuery, statusFilter });
      refreshPatientsStats();
      setCurrentPage(1);
    } else {
      toast({
        title: 'Error',
        description: result.error || 'Failed to create customer',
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
          toast({ title: 'Error', description: 'No customer selected to update', variant: 'destructive' });
          return;
        }

        const result = await updatePatient(patientIdToUpdate, {
          ...formData,
          gender: formData.gender as 'male' | 'female' | 'other' | undefined,
        });

        if (result.success) {
          setIsFormOpen(false);
          setEditingPatientId(null);
          toast({ title: 'Customer Updated', description: 'Customer information has been updated successfully' });
          if (result.data) {
            setSelectedPatient((prev) => (prev && prev.id === result.data!.id ? result.data! : prev));
          }
          fetchPatientsPage({ page: currentPage, pageSize, searchQuery, statusFilter });
        } else {
          toast({ title: 'Error', description: result.error || 'Failed to update customer', variant: 'destructive' });
        }
      }
    } catch (err: any) {
      logger.error('Error submitting patient form:', err);
      toast({ title: 'Error', description: err?.message || 'An unexpected error occurred', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!hasLoadedPageOnce && isPageLoading && currentPagePatients.length === 0) {
    return (
      <div className="min-h-screen">
        <Header title="Customers" subtitle="Manage your customer records" />
        <div className="p-6 space-y-6">
          <div className="flex gap-4 justify-between">
            <Skeleton className="h-10 w-80" />
            <Skeleton className="h-10 w-32" />
          </div>
          <div className="bg-card rounded-xl border border-border p-4 space-y-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="min-h-screen">
        <Header title="Customers" subtitle="Manage your customer records" />
      
      <div className="p-4 sm:p-6 space-y-6 animate-fade-in">
        <PatientStatsCards
          total={patientsStats.total}
          active={patientsStats.active}
          newThisMonth={patientsStats.newThisMonth}
          totalOutstanding={totalOutstanding}
        />

        {/* Actions Bar */}
        <div className="patients-actions-bar flex flex-col gap-4">
          <div className="patients-actions-row flex flex-col sm:flex-row gap-3">
            <div className="patients-search relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, phone, or customer #..."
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
              <SelectTrigger className="patients-status-trigger w-full sm:w-36">
                <Filter className="h-4 w-4 mr-2" />
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="archived">Archived</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={openCreateForm} className="w-full sm:w-auto">
            <Plus className="h-4 w-4 mr-2" />
            Add Customer
          </Button>
        </div>

        <style>{`
          @media (hover: hover) and (pointer: fine) {
            .patients-actions-bar {
              flex-direction: row;
              align-items: center;
            }
            .patients-actions-row {
              flex: 1;
              flex-direction: row;
              align-items: center;
            }
            .patients-search {
              flex: 0 1 36rem;
              max-width: 36rem;
            }
            .patients-status-trigger {
              width: 9rem;
            }
            .patients-actions-bar > button {
              width: auto !important;
              white-space: nowrap;
            }
          }
        `}</style>

        {/* Patients Table */}
        <div className="bg-card rounded-xl border border-border overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="font-semibold whitespace-nowrap">Customer #</TableHead>
                  <TableHead className="font-semibold whitespace-nowrap">Name</TableHead>
                  <TableHead className="font-semibold whitespace-nowrap">Age</TableHead>
                  <TableHead className="font-semibold whitespace-nowrap">Phone</TableHead>
                  <TableHead className="font-semibold whitespace-nowrap">Last Visit</TableHead>
                  <TableHead className="font-semibold whitespace-nowrap">Balance</TableHead>
                  <TableHead className="font-semibold whitespace-nowrap">Status</TableHead>
                  <TableHead className="font-semibold text-right whitespace-nowrap">Actions</TableHead>
                </TableRow>
              </TableHeader>
            <TableBody>
              {currentPagePatients.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-12 text-muted-foreground">
                    {totalPatients === 0 ? 'No customers found' : 'No customers on this page'}
                  </TableCell>
                </TableRow>
              ) : (
                currentPagePatients.map((patient) => {
                  const summary = invoiceSummariesByPatientId[patient.id];
                  const lastVisit = summary?.lastVisit || patient.last_visit_date || '-';
                  const balance = summary ? summary.balance : (patient.balance || 0);

                  return (
                    <TableRow key={patient.id} className="data-table-row">
                      <TableCell className="font-medium text-primary">{patient.patient_number}</TableCell>
                      <TableCell>
                        <button 
                          onClick={() => openCustomerPage(patient)}
                          className="font-medium text-primary hover:underline text-left"
                        >
                          {patient.first_name} {patient.last_name}
                        </button>
                        {patient.email && (
                          <div className="text-sm text-muted-foreground">{patient.email}</div>
                        )}
                      </TableCell>
                      <TableCell>{calculateAge(patient.date_of_birth)}</TableCell>
                      <TableCell>{patient.phone}</TableCell>
                      <TableCell>{lastVisit}</TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            'font-medium',
                            balance > 0 ? 'text-destructive' : 'text-foreground',
                          )}
                        >
                          Rs. {balance.toLocaleString()}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge 
                          variant={
                            patient.status === 'active' ? 'default' : 
                            patient.status === 'archived' ? 'destructive' : 'secondary'
                          }
                        >
                          {patient.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openCustomerPage(patient)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>View</p>
                            </TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openEditForm(patient)}
                                disabled={patient.status === 'archived'}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              <p>Edit</p>
                            </TooltipContent>
                          </Tooltip>
                          {patient.status === 'archived' ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleRestorePatient(patient)}
                                >
                                  <ArchiveRestore className="h-4 w-4 text-green-600" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>Restore</p>
                              </TooltipContent>
                            </Tooltip>
                          ) : (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => openDeleteDialog(patient)}
                                >
                                  <ArchiveX className="h-4 w-4 text-destructive" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>Archive</p>
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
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

      {/* Create/Edit Patient Dialog */}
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
      </div>
    </TooltipProvider>
  );
}
