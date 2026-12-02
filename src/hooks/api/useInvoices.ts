import { useState, useEffect, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { Invoice, InvoiceItem, InvoiceStatus, Patient, PaymentMethod } from '@/types';
import { useToast } from '@/hooks';
import { useTenant } from '@/contexts/TenantContext';
import { useCachedState } from '@/lib/pageCache';

const formatLocalDate = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

type InvoiceSummary = { balance: number; lastVisit: string | null };

type UseInvoicesOptions = {
  autoFetch?: boolean;
};

export function useInvoices(options?: UseInvoicesOptions) {
  const { activeClinicId } = useTenant();
  // Remembered between visits: Billing shows at once and refreshes quietly.
  const [invoices, setInvoices, fromCache] = useCachedState<Invoice[]>(activeClinicId ? `invoices:${activeClinicId}` : null, []);
  const [isLoading, setIsLoading] = useState(!fromCache);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const hasLoadedOnceRef = useRef(fromCache);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const autoFetch = options?.autoFetch ?? true;

  const mapRowToInvoice = (inv: any): Invoice => ({
    id: inv.id,
    invoice_number: inv.invoice_number,
    patient_id: inv.patient_id,
    invoice_date: inv.invoice_date,
    due_date: inv.due_date,
    subtotal: Number(inv.subtotal),
    discount_amount: Number(inv.discount_amount),
    tax_amount: Number(inv.tax_amount),
    total_amount: Number(inv.total_amount),
    amount_paid: Number(inv.amount_paid),
    balance: Number(inv.balance),
    status: inv.status as InvoiceStatus,
    payment_terms: inv.payment_terms,
    notes: inv.notes,
    created_at: inv.created_at,
    patient: inv.patient
      ? ({
          id: inv.patient.id,
          patient_number: inv.patient.patient_number,
          first_name: inv.patient.first_name,
          last_name: inv.patient.last_name,
          phone: inv.patient.phone,
          email: inv.patient.email,
          status: inv.patient.status as 'active' | 'inactive',
          registration_date: inv.patient.registration_date,
          created_at: inv.patient.created_at,
        } as Patient)
      : undefined,
    items: (inv.items || []).map((item: any) => ({
      id: item.id,
      invoice_id: item.invoice_id,
      description: item.description,
      tooth_number: item.tooth_number ?? null,
      quantity: item.quantity,
      unit_price: Number(item.unit_price),
      total: Number(item.total),
    })),
  });

  const fetchInvoices = useCallback(async () => {
    try {
      const isInitialLoad = !hasLoadedOnceRef.current;
      if (isInitialLoad) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }

      if (!activeClinicId) {
        setInvoices([]);
        setLastUpdated(new Date());
        return;
      }

      const { data, error } = await supabase
        .from('invoices')
        .select(`
          *,
          patient:patients(*),
          items:invoice_items(*)
        `)
        .eq('clinic_id', activeClinicId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      setInvoices((data || []).map(mapRowToInvoice));
      setLastUpdated(new Date());
      hasLoadedOnceRef.current = true;
    } catch (error: any) {
      logger.error('Error fetching invoices:', error);
      toast({
        title: 'Error',
        description: 'Failed to fetch invoices',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [activeClinicId, toast]);

  const fetchInvoiceSummariesByPatientIds = useCallback(async (patientIds: string[]) => {
    try {
      const ids = (patientIds || []).filter(Boolean);
      if (ids.length === 0) return { success: true, data: {} as Record<string, InvoiceSummary> };

      if (!activeClinicId) {
        return { success: true, data: {} as Record<string, InvoiceSummary> };
      }

      const { data, error } = await supabase
        .from('invoices')
        .select('id, patient_id, balance, invoice_date, created_at')
        .eq('clinic_id', activeClinicId)
        .in('patient_id', ids)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const summary: Record<string, InvoiceSummary> = {};
      for (const inv of data || []) {
        const patientId = (inv as any).patient_id as string | undefined;
        if (!patientId) continue;

        const current = summary[patientId] || { balance: 0, lastVisit: null };
        current.balance += Number((inv as any).balance || 0);

        const visitDate = (inv as any).invoice_date || ((inv as any).created_at ? String((inv as any).created_at).split('T')[0] : null);
        if (visitDate && (!current.lastVisit || String(visitDate) > current.lastVisit)) {
          current.lastVisit = String(visitDate);
        }

        summary[patientId] = current;
      }

      return { success: true, data: summary };
    } catch (error: any) {
      logger.error('Error fetching invoice summaries:', error);
      return { success: false, error: error.message };
    }
  }, [activeClinicId]);

  const fetchInvoiceById = useCallback(async (invoiceId: string) => {
    try {
      if (!activeClinicId) return { success: false, error: 'No active clinic selected' };

      const { data, error } = await supabase
        .from('invoices')
        .select(`
          *,
          patient:patients(*),
          items:invoice_items(*)
        `)
        .eq('clinic_id', activeClinicId)
        .eq('id', invoiceId)
        .single();

      if (error) throw error;
      if (!data) throw new Error('Invoice not found');

      return { success: true, data: mapRowToInvoice(data) as Invoice };
    } catch (error: any) {
      logger.error('Error fetching invoice by id:', error);
      return { success: false, error: error.message };
    }
  }, [activeClinicId]);

  const fetchInvoicesForPatient = useCallback(async (patientId: string) => {
    try {
      if (!activeClinicId) return { success: true, data: [] };

      const { data, error } = await supabase
        .from('invoices')
        .select(`
          *,
          patient:patients(*),
          items:invoice_items(*)
        `)
        .eq('clinic_id', activeClinicId)
        .eq('patient_id', patientId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return { success: true, data: (data || []).map(mapRowToInvoice) as Invoice[] };
    } catch (error: any) {
      logger.error('Error fetching invoices for patient:', error);
      return { success: false, error: error.message };
    }
  }, [activeClinicId]);

  const createInvoice = async (invoiceData: {
    patient_id: string;
    items: Omit<InvoiceItem, 'id' | 'invoice_id'>[];
    discount_amount: number;
    tax_amount: number;
    payment_terms?: string;
    notes?: string;
  }) => {
    try {
      if (!activeClinicId) {
        return { success: false, error: 'No active clinic selected' };
      }

      // One database call saves the invoice and its items together, so an interrupted save
      // cannot leave an invoice without items. Totals and the invoice number are calculated
      // by the database (phase23_money_integrity.sql).
      const { data: invoiceId, error: createError } = await supabase.rpc('create_invoice_with_items', {
        p_patient_id: invoiceData.patient_id,
        p_items: invoiceData.items
          .filter((item) => item.description)
          .map((item) => ({
            description: item.description,
            // create_invoice_with_items (phase23) already stores this; empty means no tooth.
            tooth_number: item.tooth_number?.trim() || null,
            quantity: item.quantity,
            unit_price: item.unit_price,
          })),
        p_discount_amount: invoiceData.discount_amount,
        p_tax_amount: invoiceData.tax_amount,
        p_payment_terms: invoiceData.payment_terms || null,
        p_notes: invoiceData.notes || null,
      });

      if (createError) throw createError;

      const { data: invoiceWithJoins, error: invoiceFetchError } = await supabase
        .from('invoices')
        .select(`
          *,
          patient:patients(*),
          items:invoice_items(*)
        `)
        .eq('clinic_id', activeClinicId)
        .eq('id', invoiceId)
        .single();

      if (invoiceFetchError) throw invoiceFetchError;

      setInvoices((prev) => [mapRowToInvoice(invoiceWithJoins), ...prev]);
      return { success: true, data: invoiceWithJoins };
    } catch (error: any) {
      logger.error('Error creating invoice:', error);
      return { success: false, error: error.message };
    }
  };

  const applyInvoiceAmounts = (invoiceId: string, row: any) => {
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.id === invoiceId
          ? {
              ...inv,
              discount_amount: Number(row.discount_amount),
              total_amount: Number(row.total_amount),
              amount_paid: Number(row.amount_paid),
              balance: Number(row.balance),
              status: row.status as InvoiceStatus,
            }
          : inv,
      ),
    );
  };

  const recordPayment = async (invoiceId: string, paymentData: {
    amount: number;
    payment_method: PaymentMethod;
    reference_number?: string;
    notes?: string;
    requestId?: string;
  }) => {
    try {
      if (!activeClinicId) {
        return { success: false, error: 'No active clinic selected' };
      }

      // The database checks the amount against the balance while the invoice is locked and
      // recalculates paid/balance/status itself. requestId is generated once per payment
      // dialog, so a double click or a retry after a dropped connection cannot save it twice.
      const { error: paymentError } = await supabase
        .from('payments')
        .insert({
          clinic_id: activeClinicId,
          invoice_id: invoiceId,
          payment_date: formatLocalDate(new Date()),
          amount: paymentData.amount,
          payment_method: paymentData.payment_method,
          reference_number: paymentData.reference_number || null,
          notes: paymentData.notes || null,
          client_request_id: paymentData.requestId || null,
        });

      // 23505 here means this exact payment was already saved, which is the result we want.
      if (paymentError && paymentError.code !== '23505') throw paymentError;

      const { data: updated, error: fetchError } = await supabase
        .from('invoices')
        .select('discount_amount, total_amount, amount_paid, balance, status')
        .eq('clinic_id', activeClinicId)
        .eq('id', invoiceId)
        .single();

      if (fetchError) throw fetchError;

      applyInvoiceAmounts(invoiceId, updated);
      queryClient.invalidateQueries({ queryKey: ['dashboard', activeClinicId] });

      return { success: true };
    } catch (error: any) {
      logger.error('Error recording payment:', error);
      return { success: false, error: error.message };
    }
  };

  /**
   * One payment spread over several of a patient's invoices, saved all-or-nothing by the database
   * function record_split_payment (database-migrations/phase25_split_payment.sql). Each part goes
   * through the same checks as a single payment. requestId is made once per opening of the payment
   * panel, so a retry after a dropped connection cannot pay twice.
   */
  const recordSplitPayment = async (
    patientId: string,
    paymentData: {
      parts: { invoiceId: string; amount: number }[];
      payment_method: PaymentMethod;
      reference_number?: string;
      notes?: string;
      requestId?: string;
    },
  ): Promise<{ success: boolean; error?: string; alreadySaved?: boolean }> => {
    try {
      if (!activeClinicId) {
        return { success: false, error: 'No active clinic selected' };
      }
      const { error } = await supabase.rpc('record_split_payment', {
        p_patient_id: patientId,
        // Sent as text with two decimals: the database refuses amounts with more.
        p_allocations: paymentData.parts.map((part) => ({ invoice_id: part.invoiceId, amount: part.amount.toFixed(2) })),
        p_payment_date: formatLocalDate(new Date()),
        p_payment_method: paymentData.payment_method,
        p_reference_number: paymentData.reference_number || null,
        p_notes: paymentData.notes || null,
        p_request_id: paymentData.requestId || null,
      });
      // 23505: this same payment was saved by an earlier attempt, which is the result we want.
      const alreadySaved = error?.code === '23505';
      if (error && !alreadySaved) {
        // The function is not on this database yet.
        if (error.code === 'PGRST202' || /record_split_payment/.test(error.message || '')) {
          return { success: false, error: 'Spreading a payment over invoices is not switched on yet. Pay one invoice at a time for now.' };
        }
        throw error;
      }
      void fetchInvoices();
      queryClient.invalidateQueries({ queryKey: ['dashboard', activeClinicId] });
      return { success: true, alreadySaved };
    } catch (error: any) {
      logger.error('Error recording split payment:', error);
      return { success: false, error: error.message };
    }
  };

  const updateInvoiceDiscount = async (invoiceId: string, discountAmount: number) => {
    try {
      const safeDiscount = Math.max(0, Number.isFinite(discountAmount) ? discountAmount : 0);

      // Total, balance and status are recalculated by the database, which also rejects a
      // discount that would bring the total below what has already been paid.
      const { data, error } = await supabase
        .from('invoices')
        .update({ discount_amount: safeDiscount })
        .eq('clinic_id', activeClinicId)
        .eq('id', invoiceId)
        .select('discount_amount, total_amount, amount_paid, balance, status')
        .single();

      if (error) throw error;

      applyInvoiceAmounts(invoiceId, data);
      return { success: true };
    } catch (error: any) {
      logger.error('Error updating invoice discount:', error);
      return { success: false, error: error.message };
    }
  };

  const deleteInvoice = async (id: string) => {
    try {
      // The database refuses to delete an invoice that has payments.
      const { error } = await supabase
        .from('invoices')
        .delete()
        .eq('clinic_id', activeClinicId)
        .eq('id', id);

      if (error) throw error;

      setInvoices((prev) => prev.filter((inv) => inv.id !== id));
      return { success: true };
    } catch (error: any) {
      logger.error('Error deleting invoice:', error);
      return { success: false, error: error.message };
    }
  };

  useEffect(() => {
    if (!autoFetch) return;
    fetchInvoices();
  }, [autoFetch, fetchInvoices]);

  return {
    invoices,
    isLoading,
    isRefreshing,
    lastUpdated,
    fetchInvoices,
    fetchInvoiceSummariesByPatientIds,
    fetchInvoicesForPatient,
    fetchInvoiceById,
    createInvoice,
    recordPayment,
    recordSplitPayment,
    updateInvoiceDiscount,
    deleteInvoice,
  };
}
