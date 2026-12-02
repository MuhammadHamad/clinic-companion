import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useTenant } from '@/contexts/TenantContext';
import { logger } from '@/lib/logger';
import { useCachedState } from '@/lib/pageCache';
import type { Supplier, SupplierType } from '@/types';

export const SUPPLIER_TYPE_LABEL: Record<SupplierType, string> = {
  depot: 'Dental depot',
  lab: 'Lab',
  equipment: 'Equipment and service',
  other: 'Other',
};

export type SupplierInput = {
  name: string;
  supplier_type: SupplierType;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  is_active?: boolean;
};

/** success with data, or not with an error worded for staff. */
export type SupplierResult<T = undefined> = { success: boolean; data?: T; error?: string };

const clean = (value?: string | null) => {
  const v = String(value ?? '').trim();
  return v === '' ? null : v;
};

const friendlyError = (error: { code?: string; message?: string } | null | undefined) => {
  if (error?.code === '23505') return 'There is already a supplier with this name.';
  // Bills and payments (phase 28) keep the supplier: deleting one with an account would break the books.
  if (error?.code === '23503') return 'They have bills or payments on record, so they cannot be deleted. Mark them as not buying now instead.';
  if (error?.code === '42P01' || /relation .*suppliers/i.test(error?.message || '')) {
    return 'Suppliers are not switched on for this clinic yet.';
  }
  return error?.message || 'Check your connection and try again.';
};

/** The clinic's suppliers (database-migrations/phase26_suppliers.sql). Kept between visits like the other pages. */
export function useSuppliers({ autoFetch = true }: { autoFetch?: boolean } = {}) {
  const { activeClinicId } = useTenant();
  const [suppliers, setSuppliers, startedFromCache] = useCachedState<Supplier[]>(activeClinicId ? `suppliers:${activeClinicId}` : null, []);
  const [isLoading, setIsLoading] = useState(!startedFromCache);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchSuppliers = useCallback(async () => {
    if (!activeClinicId) return;
    const { data, error } = await supabase.from('suppliers').select('*').eq('clinic_id', activeClinicId).order('name', { ascending: true });
    if (error) {
      logger.error('Error loading suppliers:', error);
      setLoadError(friendlyError(error));
    } else {
      setLoadError(null);
      setSuppliers((data || []) as Supplier[]);
    }
    setIsLoading(false);
  }, [activeClinicId, setSuppliers]);

  useEffect(() => {
    if (autoFetch) void fetchSuppliers();
  }, [autoFetch, fetchSuppliers]);

  const sortByName = (list: Supplier[]) => [...list].sort((a, b) => a.name.localeCompare(b.name));

  const createSupplier = async (input: SupplierInput): Promise<SupplierResult<Supplier>> => {
    if (!activeClinicId) return { success: false, error: 'No active clinic.' };
    const { data, error } = await supabase
      .from('suppliers')
      .insert({
        clinic_id: activeClinicId,
        name: input.name.trim(),
        supplier_type: input.supplier_type,
        phone: clean(input.phone),
        email: clean(input.email),
        address: clean(input.address),
        notes: clean(input.notes),
      })
      .select('*')
      .single();
    if (error) {
      logger.error('Error adding supplier:', error);
      return { success: false, error: friendlyError(error) };
    }
    setSuppliers((prev) => sortByName([...prev, data as Supplier]));
    return { success: true, data: data as Supplier };
  };

  const updateSupplier = async (id: string, input: SupplierInput): Promise<SupplierResult<Supplier>> => {
    const { data, error } = await supabase
      .from('suppliers')
      .update({
        name: input.name.trim(),
        supplier_type: input.supplier_type,
        phone: clean(input.phone),
        email: clean(input.email),
        address: clean(input.address),
        notes: clean(input.notes),
        ...(input.is_active !== undefined ? { is_active: input.is_active } : {}),
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      logger.error('Error updating supplier:', error);
      return { success: false, error: friendlyError(error) };
    }
    setSuppliers((prev) => sortByName(prev.map((s) => (s.id === id ? (data as Supplier) : s))));
    return { success: true, data: data as Supplier };
  };

  const deleteSupplier = async (id: string): Promise<SupplierResult> => {
    const { error } = await supabase.from('suppliers').delete().eq('id', id);
    if (error) {
      logger.error('Error deleting supplier:', error);
      return { success: false, error: friendlyError(error) };
    }
    setSuppliers((prev) => prev.filter((s) => s.id !== id));
    return { success: true, data: undefined };
  };

  /** Turns the supplier names typed on this clinic's items into supplier records. Returns how many were added. */
  const importFromItems = async (): Promise<SupplierResult<number>> => {
    const { data, error } = await supabase.rpc('import_suppliers_from_items');
    if (error) {
      logger.error('Error importing suppliers:', error);
      return { success: false, error: friendlyError(error) };
    }
    await fetchSuppliers();
    return { success: true, data: Number(data) || 0 };
  };

  return { suppliers, isLoading, loadError, fetchSuppliers, createSupplier, updateSupplier, deleteSupplier, importFromItems };
}
