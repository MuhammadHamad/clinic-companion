import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useTenant } from '@/contexts/TenantContext';
import { logger } from '@/lib/logger';
import { useCachedState } from '@/lib/pageCache';
import type { PaymentMethod, SupplierAccountTotals, SupplierLedgerEntry } from '@/types';

/**
 * What a clinic owes each supplier (database-migrations/phase28_supplier_accounts.sql).
 * Bills add to what is owed; payments are expenses with a supplier, so Money out counts them once.
 * Until the database has phase 28, `available` is false and the app hides supplier accounts.
 */

/** success with data, or not with an error worded for staff. alreadySaved: a repeated Save that the database refused. */
export type AccountResult<T = undefined> = { success: boolean; data?: T; error?: string; alreadySaved?: boolean };

type DbError = { code?: string; message?: string; details?: string | null } | null | undefined;

// Function, table or column not there yet (phase 28 not run on this database).
const MISSING_CODES = new Set(['PGRST202', 'PGRST204', 'PGRST205', '42883', '42P01', '42703']);
export const accountsMissing = (error: DbError) => !!error && MISSING_CODES.has(String(error.code || ''));

const friendlyError = (error: DbError) => {
  const fallback = 'Check your connection and try again.';
  if (!error) return fallback;
  if (accountsMissing(error)) return 'Supplier accounts are not switched on for this clinic yet.';
  const text = `${error.message || ''} ${error.details || ''}`;
  if (error.code === '23505' && /stock_movement/i.test(text)) return 'This stock-in already has a bill.';
  if (error.code === '42501') return 'Only the clinic admin can do this.';
  if (error.code === '23514') return 'Check the amount, and keep the texts short.';
  if (/failed to fetch|networkerror|load failed/i.test(error.message || '')) return fallback;
  return error.message || fallback;
};

const num = (v: unknown) => Number(v) || 0;
const clean = (v?: string | null) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};

export const SUPPLIER_LEDGER_LIMIT = 500;

/** How a supplier is paid; the same three ways the clinic takes payments. */
export const METHOD_OPTIONS = [
  ['cash', 'Cash'],
  ['bank_transfer', 'Bank transfer'],
  ['card', 'Card'],
] as const;

/** What the clinic owes each supplier, for the list and the totals. */
export function useSupplierAccountTotals({ enabled = true }: { enabled?: boolean } = {}) {
  const { activeClinicId } = useTenant();
  const key = enabled && activeClinicId ? `supplier-account-totals:${activeClinicId}` : null;
  const [state, setState, startedFromCache] = useCachedState<{ available: boolean | null; rows: SupplierAccountTotals[] }>(key, {
    available: null,
    rows: [],
  });
  const [isLoading, setIsLoading] = useState(!startedFromCache);

  const refresh = useCallback(async () => {
    if (!enabled || !activeClinicId) return;
    const { data, error } = await supabase.rpc('supplier_account_totals', { p_clinic_id: activeClinicId });
    if (error) {
      if (accountsMissing(error)) setState({ available: false, rows: [] });
      else logger.error('Error loading supplier accounts:', error);
      setIsLoading(false);
      return;
    }
    const rows: SupplierAccountTotals[] = ((data || []) as Record<string, unknown>[]).map((r) => ({
      supplier_id: String(r.supplier_id),
      billed: num(r.billed),
      paid: num(r.paid),
      balance: num(r.balance),
      bill_count: num(r.bill_count),
      payment_count: num(r.payment_count),
      last_bill: (r.last_bill as string | null) ?? null,
      last_payment: (r.last_payment as string | null) ?? null,
    }));
    setState({ available: true, rows });
    setIsLoading(false);
  }, [enabled, activeClinicId, setState]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const bySupplier = useMemo(() => new Map(state.rows.map((r) => [r.supplier_id, r])), [state.rows]);
  const totalsFor = useCallback((supplierId: string) => bySupplier.get(supplierId) ?? null, [bySupplier]);
  /** Owed to all suppliers together (advances are not subtracted: they belong to one supplier each). */
  const totalOwed = useMemo(() => state.rows.reduce((sum, r) => sum + Math.max(0, r.balance), 0), [state.rows]);
  const owedCount = useMemo(() => state.rows.filter((r) => r.balance > 0.004).length, [state.rows]);

  return { available: state.available, isLoading, refresh, totalsFor, totalOwed, owedCount };
}

/** One supplier's bills and payments, newest first, each with what was owed after it. */
export function useSupplierLedger(supplierId: string | null) {
  const { activeClinicId } = useTenant();
  const key = activeClinicId && supplierId ? `supplier-ledger:${activeClinicId}:${supplierId}` : null;
  const [entries, setEntries, startedFromCache] = useCachedState<SupplierLedgerEntry[]>(key, []);
  const [isLoading, setIsLoading] = useState(!startedFromCache);
  const [available, setAvailable] = useState<boolean | null>(startedFromCache ? true : null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!supplierId) return;
    const { data, error } = await supabase.rpc('supplier_ledger', { p_supplier_id: supplierId, p_limit: SUPPLIER_LEDGER_LIMIT });
    if (error) {
      if (accountsMissing(error)) setAvailable(false);
      else {
        logger.error('Error loading the supplier account:', error);
        setLoadError(friendlyError(error));
      }
      setIsLoading(false);
      return;
    }
    setAvailable(true);
    setLoadError(null);
    setEntries(
      ((data || []) as Record<string, unknown>[]).map((r) => ({
        kind: r.entry_kind === 'payment' ? 'payment' : 'bill',
        id: String(r.entry_id),
        date: String(r.entry_date),
        amount: num(r.amount),
        description: (r.description as string | null) ?? null,
        reference: (r.reference as string | null) ?? null,
        payment_method: (r.payment_method as PaymentMethod | null) ?? null,
        category_id: (r.category_id as string | null) ?? null,
        patient_id: (r.patient_id as string | null) ?? null,
        patient_name: (r.patient_name as string | null) ?? null,
        stock_movement_id: (r.stock_movement_id as string | null) ?? null,
        notes: (r.notes as string | null) ?? null,
        created_at: String(r.created_at ?? ''),
        balance: num(r.balance),
      })),
    );
    setIsLoading(false);
  }, [supplierId, setEntries]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { entries, isLoading, available, loadError, refresh };
}

export type NewBillInput = {
  supplierId: string;
  amount: number;
  billDate: string;
  description?: string | null;
  reference?: string | null;
  notes?: string | null;
  patientId?: string | null;
  stockMovementId?: string | null;
  /** 0 = on credit; the bill amount = paid in full; between = paid in part. */
  paidNow?: number;
  paymentMethod?: PaymentMethod;
  categoryId?: string | null;
  /** One per opening of the form, so a double click saves once. */
  requestId: string;
};

export type BillEdit = {
  amount: number;
  billDate: string;
  description?: string | null;
  reference?: string | null;
  notes?: string | null;
  patientId?: string | null;
};

export type PaymentInput = {
  supplierId: string;
  supplierName: string;
  amount: number;
  date: string;
  paymentMethod: PaymentMethod;
  categoryId: string | null;
  description: string;
  notes?: string | null;
};

/** Saving bills and payments. Every call answers with an AccountResult; nothing throws. */
export function useSupplierAccountActions() {
  const { activeClinicId } = useTenant();

  const addBill = useCallback(async (input: NewBillInput): Promise<AccountResult<{ billId: string; expenseId: string | null }>> => {
    const { data, error } = await supabase.rpc('add_supplier_bill', {
      p_supplier_id: input.supplierId,
      p_amount: input.amount.toFixed(2),
      p_bill_date: input.billDate,
      p_description: clean(input.description),
      p_reference: clean(input.reference),
      p_notes: clean(input.notes),
      p_patient_id: input.patientId || null,
      p_stock_movement_id: input.stockMovementId || null,
      p_paid_now: (input.paidNow ?? 0).toFixed(2),
      p_payment_method: input.paymentMethod || 'cash',
      p_category_id: input.categoryId || null,
      p_request_id: input.requestId,
    });
    if (error) {
      if (error.code === '23505' && /request/i.test(`${error.message} ${error.details || ''}`)) {
        return { success: true, alreadySaved: true };
      }
      logger.error('Error adding a supplier bill:', error);
      return { success: false, error: friendlyError(error) };
    }
    const result = (data || {}) as { bill_id?: string; expense_id?: string | null };
    return { success: true, data: { billId: String(result.bill_id || ''), expenseId: result.expense_id || null } };
  }, []);

  const updateBill = useCallback(async (billId: string, edit: BillEdit): Promise<AccountResult> => {
    const { error } = await supabase
      .from('supplier_bills')
      .update({
        amount: edit.amount.toFixed(2),
        bill_date: edit.billDate,
        description: clean(edit.description),
        reference: clean(edit.reference),
        notes: clean(edit.notes),
        ...(edit.patientId !== undefined ? { patient_id: edit.patientId || null } : {}),
      })
      .eq('id', billId);
    if (error) {
      logger.error('Error updating a supplier bill:', error);
      return { success: false, error: friendlyError(error) };
    }
    return { success: true };
  }, []);

  const deleteBill = useCallback(async (billId: string): Promise<AccountResult> => {
    const { error } = await supabase.from('supplier_bills').delete().eq('id', billId);
    if (error) {
      logger.error('Error deleting a supplier bill:', error);
      return { success: false, error: friendlyError(error) };
    }
    return { success: true };
  }, []);

  const addPayment = useCallback(
    async (input: PaymentInput): Promise<AccountResult<{ expenseId: string }>> => {
      if (!activeClinicId) return { success: false, error: 'No active clinic.' };
      const { data, error } = await supabase
        .from('expenses')
        .insert({
          clinic_id: activeClinicId,
          expense_date: input.date,
          amount: input.amount,
          expense_type: 'ad_hoc',
          is_recurring: false,
          category_id: input.categoryId || null,
          vendor_name: input.supplierName,
          payment_method: input.paymentMethod,
          description: input.description.trim() || `Payment to ${input.supplierName}`,
          notes: clean(input.notes),
          supplier_id: input.supplierId,
        })
        .select('id')
        .single();
      if (error) {
        logger.error('Error recording a supplier payment:', error);
        return { success: false, error: friendlyError(error) };
      }
      return { success: true, data: { expenseId: String((data as { id: string }).id) } };
    },
    [activeClinicId],
  );

  const updatePayment = useCallback(async (expenseId: string, input: PaymentInput): Promise<AccountResult> => {
    const { error } = await supabase
      .from('expenses')
      .update({
        expense_date: input.date,
        amount: input.amount,
        category_id: input.categoryId || null,
        payment_method: input.paymentMethod,
        description: input.description.trim() || `Payment to ${input.supplierName}`,
        notes: clean(input.notes),
      })
      .eq('id', expenseId);
    if (error) {
      logger.error('Error updating a supplier payment:', error);
      return { success: false, error: friendlyError(error) };
    }
    return { success: true };
  }, []);

  const deletePayment = useCallback(async (expenseId: string): Promise<AccountResult> => {
    const { error } = await supabase.from('expenses').delete().eq('id', expenseId);
    if (error) {
      logger.error('Error deleting a supplier payment:', error);
      return { success: false, error: friendlyError(error) };
    }
    return { success: true };
  }, []);

  return { addBill, updateBill, deleteBill, addPayment, updatePayment, deletePayment };
}

/** "You owe Rs. 6,000", "Advance Rs. 2,500" or "Settled", for a balance. */
export const balanceWords = (balance: number) => {
  if (balance > 0.004) return { label: 'You owe', tone: 'owe' as const };
  if (balance < -0.004) return { label: 'Advance paid', tone: 'advance' as const };
  return { label: 'Settled', tone: 'settled' as const };
};

export type CategoryOption = { id: string; name: string };

/** The clinic's expense categories (admin-only, like expenses), for the payment forms. */
export function useExpenseCategoryOptions({ enabled = true }: { enabled?: boolean } = {}) {
  const { activeClinicId } = useTenant();
  const key = enabled && activeClinicId ? `expense-category-options:${activeClinicId}` : null;
  const [options, setOptions] = useCachedState<CategoryOption[]>(key, []);

  const refresh = useCallback(async () => {
    if (!enabled || !activeClinicId) return;
    const { data, error } = await supabase.from('expense_categories').select('id, name').eq('clinic_id', activeClinicId).order('name');
    if (error) {
      logger.error('Error loading expense categories:', error);
      return;
    }
    setOptions(((data || []) as { id: string; name: string }[]).map((c) => ({ id: String(c.id), name: String(c.name) })));
  }, [enabled, activeClinicId, setOptions]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Adds a category (e.g. "Lab fees") at the admin's request. Returns its id, or null when it failed. */
  const addCategory = useCallback(
    async (name: string): Promise<string | null> => {
      if (!activeClinicId) return null;
      const { data, error } = await supabase
        .from('expense_categories')
        .insert({ clinic_id: activeClinicId, name: name.trim(), is_system: false })
        .select('id')
        .single();
      if (error) {
        logger.error('Error adding an expense category:', error);
        await refresh();
        // Already there (added elsewhere meanwhile): use it.
        const { data: existing } = await supabase
          .from('expense_categories')
          .select('id')
          .eq('clinic_id', activeClinicId)
          .ilike('name', name.trim())
          .maybeSingle();
        return existing ? String((existing as { id: string }).id) : null;
      }
      await refresh();
      return String((data as { id: string }).id);
    },
    [activeClinicId, refresh],
  );

  return { options, refresh, addCategory };
}

/** The category a payment to this kind of supplier usually goes under: Lab fees for a lab (if the clinic has it), else Supplies. */
export const defaultPaymentCategoryId = (options: CategoryOption[], supplierType: string) => {
  const find = (name: string) => options.find((c) => c.name.trim().toLowerCase() === name)?.id;
  return (supplierType === 'lab' ? find('lab fees') : undefined) ?? find('supplies') ?? '';
};
