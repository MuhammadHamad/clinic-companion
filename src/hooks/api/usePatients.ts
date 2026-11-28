import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { Patient } from '@/types';
import { useToast } from '@/hooks';
import { useTenant } from '@/contexts/TenantContext';
import { useCachedState } from '@/lib/pageCache';

type PatientsPageParams = {
  page: number;
  pageSize: number;
  searchQuery?: string;
  statusFilter?: string;
};

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timeoutId: number | null = null;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error('Request timed out')), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutId != null) window.clearTimeout(timeoutId);
  }
}

export function usePatients(options?: { autoFetch?: boolean }) {
  const { activeClinicId } = useTenant();
  // Remembered between visits, so lists show at once and refresh quietly.
  const [patients, setPatients, fromCache] = useCachedState<Patient[]>(
    activeClinicId && options?.autoFetch !== false ? `patients:${activeClinicId}` : null,
    [],
  );
  const [isLoading, setIsLoading] = useState(!fromCache);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const hasLoadedOnceRef = useRef(fromCache);
  const [pagedPatients, setPagedPatients] = useCachedState<Patient[]>(activeClinicId ? `patients-page:${activeClinicId}` : null, []);
  const [pagedTotalCount, setPagedTotalCount] = useCachedState<number>(activeClinicId ? `patients-page-count:${activeClinicId}` : null, 0);
  const [isPageLoading, setIsPageLoading] = useState(false);
  const fetchPatientsPageRequestIdRef = useRef(0);
  const { toast } = useToast();

  const mapRowToPatient = (p: any): Patient => ({
    id: p.id,
    patient_number: p.patient_number,
    first_name: p.first_name,
    last_name: p.last_name,
    date_of_birth: p.date_of_birth,
    gender: p.gender as 'male' | 'female' | 'other' | undefined,
    phone: p.phone,
    email: p.email,
    address: p.address,
    city: p.city,
    emergency_contact_name: p.emergency_contact_name,
    emergency_contact_phone: p.emergency_contact_phone,
    allergies: p.allergies,
    current_medications: p.current_medications,
    medical_conditions: p.medical_conditions,
    registration_date: p.registration_date,
    last_visit_date: p.last_visit_date,
    notes: p.notes,
    status: p.status as Patient['status'],
    balance: p.balance ? Number(p.balance) : 0,
    created_at: p.created_at,
    created_by: p.created_by,
  });

  const fetchPatients = useCallback(async () => {
    try {
      const isInitialLoad = !hasLoadedOnceRef.current;
      if (isInitialLoad) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }

      if (!activeClinicId) {
        setPatients([]);
        setLastUpdated(new Date());
        return;
      }

      const { data, error } = await supabase
        .from('patients')
        .select('*')
        .eq('clinic_id', activeClinicId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      setPatients((data || []).map(mapRowToPatient));
      setLastUpdated(new Date());
      hasLoadedOnceRef.current = true;
    } catch (error: any) {
      logger.error('Error fetching patients:', error);
      toast({
        title: 'Error',
        description: 'Failed to fetch patients',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [activeClinicId, toast]);

  const fetchPatientsPage = useCallback(
    async ({ page, pageSize, searchQuery, statusFilter }: PatientsPageParams) => {
      const requestId = ++fetchPatientsPageRequestIdRef.current;
      try {
        setIsPageLoading(true);

        const safePage = Math.max(1, Number(page) || 1);
        const safePageSize = Math.max(1, Math.min(100, Number(pageSize) || 20));
        const from = (safePage - 1) * safePageSize;
        const to = from + safePageSize - 1;

        if (!activeClinicId) {
          setPagedPatients([]);
          setPagedTotalCount(0);
          return;
        }

        let query = supabase
          .from('patients')
          .select('*', { count: 'exact' })
          .eq('clinic_id', activeClinicId)
          .order('created_at', { ascending: false });

        const status = (statusFilter || 'all').trim();
        if (status === 'all') {
          query = query.neq('status', 'archived').neq('status', 'lead');
        } else {
          query = query.eq('status', status);
        }

        const qRaw = (searchQuery || '');
        const q = qRaw.toLowerCase();
        const qDigits = q.replace(/\D/g, '');

        if (q.trim().length > 0) {
          const normalized = q.trim().replace(/\s+/g, ' ');
          const tokens = normalized.split(' ').filter(Boolean);

          const parts: string[] = [];

          if (tokens.length >= 2) {
            const first = tokens[0];
            const last = tokens.slice(1).join(' ');
            parts.push(`and(first_name.ilike.%${first}%,last_name.ilike.%${last}%)`);
            parts.push(`and(first_name.ilike.%${last}%,last_name.ilike.%${first}%)`);
          }

          parts.push(`first_name.ilike.%${normalized}%`);
          parts.push(`last_name.ilike.%${normalized}%`);
          parts.push(`patient_number.ilike.%${normalized}%`);
          parts.push(`phone.ilike.%${normalized}%`);

          if (qDigits.length > 0 && qDigits !== q) {
            parts.push(`phone.ilike.%${qDigits}%`);
          }

          query = query.or(parts.join(','));
        }

        const { data, error, count } = await query.range(from, to);

        if (error) throw error;
        if (requestId !== fetchPatientsPageRequestIdRef.current) return;
        setPagedPatients((data || []).map(mapRowToPatient));
        setPagedTotalCount(count || 0);
      } catch (error: any) {
        if (requestId === fetchPatientsPageRequestIdRef.current) {
          logger.error('Error fetching patients page:', error);
          toast({
            title: 'Error',
            description: 'Failed to fetch patients',
            variant: 'destructive',
          });
        }
      } finally {
        if (requestId === fetchPatientsPageRequestIdRef.current) {
          setIsPageLoading(false);
        }
      }
    },
    [activeClinicId, toast],
  );

  const createPatient = async (patientData: Omit<Patient, 'id' | 'patient_number' | 'created_at' | 'registration_date'>) => {
    if (!activeClinicId) {
      return { success: false, error: 'No active clinic selected' };
    }

    try {
      const { error: insertError } = await withTimeout(
        supabase
          .from('patients')
          .insert({
            clinic_id: activeClinicId,
            first_name: patientData.first_name,
            last_name: patientData.last_name,
            phone: patientData.phone,
            email: patientData.email || null,
            date_of_birth: patientData.date_of_birth || null,
            gender: patientData.gender || null,
            address: patientData.address || null,
            city: patientData.city || null,
            emergency_contact_name: patientData.emergency_contact_name || null,
            emergency_contact_phone: patientData.emergency_contact_phone || null,
            allergies: patientData.allergies || null,
            current_medications: patientData.current_medications || null,
            medical_conditions: patientData.medical_conditions || null,
            notes: patientData.notes || null,
            status: patientData.status || 'active',
            balance: patientData.balance || 0,
          }),
        10_000,
      );

      if (insertError) throw insertError;

      let createdPatient: Patient | null = null;
      try {
        const { data: createdRow } = await withTimeout(
          supabase
            .from('patients')
            .select('*')
            .eq('clinic_id', activeClinicId)
            .eq('phone', patientData.phone)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          5_000,
        );

        if (createdRow) {
          createdPatient = mapRowToPatient(createdRow);
          setPatients((prev) => [createdPatient!, ...prev.filter((p) => p.id !== createdPatient!.id)]);
          setPagedPatients((prev) => [createdPatient!, ...prev.filter((p) => p.id !== createdPatient!.id)]);
          setPagedTotalCount((prev) => prev + 1);
        }
      } catch (selectError) {
        logger.warn('Patient created but post-insert fetch failed:', selectError);
      }

      return { success: true, data: createdPatient };
    } catch (error: any) {
      logger.error('Error creating patient:', error);
      return { success: false, error: String(error?.message || error) };
    }
  };

  const updatePatient = async (id: string, patientData: Partial<Patient>) => {
    try {
      const { error } = await withTimeout(
        supabase
          .from('patients')
          .update({
            first_name: patientData.first_name,
            last_name: patientData.last_name,
            phone: patientData.phone,
            email: patientData.email || null,
            date_of_birth: patientData.date_of_birth || null,
            gender: patientData.gender || null,
            address: patientData.address || null,
            city: patientData.city || null,
            emergency_contact_name: patientData.emergency_contact_name || null,
            emergency_contact_phone: patientData.emergency_contact_phone || null,
            allergies: patientData.allergies || null,
            current_medications: patientData.current_medications || null,
            medical_conditions: patientData.medical_conditions || null,
            notes: patientData.notes || null,
            status: patientData.status,
          })
          .eq('id', id),
        20_000,
      );

      if (error) throw error;

      const existing = pagedPatients.find((p) => p.id === id) || patients.find((p) => p.id === id);
      const updated: Patient = existing ? { ...existing, ...patientData } : ({ id, ...patientData } as Patient);

      setPatients((prev) => prev.map((p) => (p.id === id ? updated : p)));
      setPagedPatients((prev) => prev.map((p) => (p.id === id ? updated : p)));
      return { success: true, data: updated };
    } catch (error: any) {
      logger.error('Error updating patient:', error);
      return { success: false, error: error.message };
    }
  };

  const archivePatient = async (id: string) => {
    try {
      const { error } = await supabase
        .from('patients')
        .update({ 
          status: 'archived',
          archived_at: new Date().toISOString()
        })
        .eq('id', id);

      if (error) throw error;

      setPatients((prev) => prev.map((p) => 
        p.id === id 
          ? { ...p, status: 'archived' as const, archived_at: new Date().toISOString() }
          : p
      ));
      return { success: true };
    } catch (error: any) {
      logger.error('Error archiving patient:', error);
      toast({
        title: 'Error',
        description: 'Failed to archive patient',
        variant: 'destructive',
      });
      return { success: false, error: error.message };
    }
  };

  const restorePatient = async (id: string) => {
    try {
      const { error } = await supabase
        .from('patients')
        .update({ 
          status: 'active',
          archived_at: null
        })
        .eq('id', id);

      if (error) throw error;

      setPatients((prev) => prev.map((p) => 
        p.id === id 
          ? { ...p, status: 'active' as const, archived_at: undefined }
          : p
      ));
      return { success: true };
    } catch (error: any) {
      logger.error('Error restoring patient:', error);
      toast({
        title: 'Error',
        description: 'Failed to restore patient',
        variant: 'destructive',
      });
      return { success: false, error: error.message };
    }
  };

  const checkDuplicatePhone = async (phone: string): Promise<Patient | null> => {
    if (!activeClinicId || !phone.trim()) return null;
    const { data, error } = await withTimeout(
      supabase
        .from('patients')
        .select('*')
        .eq('clinic_id', activeClinicId)
        .eq('phone', phone.trim())
        .neq('status', 'archived')
        .limit(1)
        .maybeSingle(),
      5_000,
    );
    if (error) throw error;
    return data ? mapRowToPatient(data) : null;
  };

  useEffect(() => {
    if (options?.autoFetch === false) return;
    fetchPatients();
  }, [fetchPatients, options?.autoFetch]);

  return {
    patients,
    isLoading,
    isRefreshing,
    lastUpdated,
    pagedPatients,
    pagedTotalCount,
    isPageLoading,
    fetchPatients,
    fetchPatientsPage,
    createPatient,
    updatePatient,
    archivePatient,
    restorePatient,
    checkDuplicatePhone,
  };
}
