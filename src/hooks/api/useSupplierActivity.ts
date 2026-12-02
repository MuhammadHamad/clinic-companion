import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useTenant } from '@/contexts/TenantContext';
import { logger } from '@/lib/logger';
import { useCachedState } from '@/lib/pageCache';

export type SupplierItem = {
  id: string;
  item_name: string;
  unit_of_measure: string;
  current_quantity: number;
  unit_cost: number;
  status: string;
  supplier_id: string | null;
  supplier_name: string | null;
  supplier_contact: string | null;
  category_name: string | null;
};

export type SupplierPurchase = {
  id: string;
  inventory_item_id: string;
  quantity: number;
  unit_cost: number;
  date: string;
  notes: string | null;
};

export type SupplierSummary = {
  items: SupplierItem[];
  purchases: SupplierPurchase[];
  stockValue: number;
  bought: number;
  lastPurchase: string | null;
};

type Activity = { items: SupplierItem[]; purchases: SupplierPurchase[] };

const EMPTY: SupplierSummary = { items: [], purchases: [], stockValue: 0, bought: 0, lastPurchase: null };

/** Items and stock-ins of the clinic, grouped by supplier: what each supplier provides and what was bought. */
export function useSupplierActivity() {
  const { activeClinicId } = useTenant();
  const [activity, setActivity, startedFromCache] = useCachedState<Activity>(activeClinicId ? `supplier-activity:${activeClinicId}` : null, {
    items: [],
    purchases: [],
  });
  const [isLoading, setIsLoading] = useState(!startedFromCache);

  const fetchActivity = useCallback(async () => {
    if (!activeClinicId) return;
    const [itemsRes, movesRes] = await Promise.all([
      supabase
        .from('inventory_items')
        .select(
          'id, item_name, unit_of_measure, current_quantity, unit_cost, status, supplier_id, supplier_name, supplier_contact, category:inventory_categories(name)',
        )
        .eq('clinic_id', activeClinicId),
      supabase.from('stock_movements').select('*').eq('clinic_id', activeClinicId).eq('movement_type', 'stock_in'),
    ]);
    if (itemsRes.error || movesRes.error) {
      logger.error('Error loading supplier activity:', itemsRes.error || movesRes.error);
      setIsLoading(false);
      return;
    }
    const items: SupplierItem[] = (itemsRes.data || []).map((i: Record<string, unknown>) => {
      const cat = i.category as { name?: string } | { name?: string }[] | null;
      const category = Array.isArray(cat) ? cat[0] : cat;
      return {
        id: String(i.id),
        item_name: String(i.item_name ?? ''),
        unit_of_measure: String(i.unit_of_measure ?? ''),
        current_quantity: Number(i.current_quantity) || 0,
        unit_cost: Number(i.unit_cost) || 0,
        status: String(i.status ?? ''),
        supplier_id: (i.supplier_id as string | null) ?? null,
        supplier_name: (i.supplier_name as string | null) ?? null,
        supplier_contact: (i.supplier_contact as string | null) ?? null,
        category_name: category?.name ?? null,
      };
    });
    const costById = new Map(items.map((i) => [i.id, i.unit_cost]));
    const purchases: SupplierPurchase[] = (movesRes.data || []).map((m: Record<string, unknown>) => ({
      id: String(m.id),
      inventory_item_id: String(m.inventory_item_id),
      quantity: Number(m.quantity) || 0,
      unit_cost: m.unit_cost != null ? Number(m.unit_cost) || 0 : costById.get(String(m.inventory_item_id)) || 0,
      date: String(m.movement_date || String(m.created_at || '').slice(0, 10)),
      notes: (m.notes as string | null) ?? null,
    }));
    purchases.sort((a, b) => b.date.localeCompare(a.date));
    setActivity({ items, purchases });
    setIsLoading(false);
  }, [activeClinicId, setActivity]);

  useEffect(() => {
    void fetchActivity();
  }, [fetchActivity]);

  const bySupplier = useMemo(() => {
    const map = new Map<string, SupplierSummary>();
    const supplierOfItem = new Map<string, string>();
    for (const item of activity.items) {
      if (!item.supplier_id) continue;
      supplierOfItem.set(item.id, item.supplier_id);
      const s = map.get(item.supplier_id) || { ...EMPTY, items: [], purchases: [] };
      s.items.push(item);
      s.stockValue += item.current_quantity * item.unit_cost;
      map.set(item.supplier_id, s);
    }
    for (const p of activity.purchases) {
      const supplierId = supplierOfItem.get(p.inventory_item_id);
      if (!supplierId) continue;
      const s = map.get(supplierId)!;
      s.purchases.push(p);
      s.bought += p.quantity * p.unit_cost;
      if (!s.lastPurchase || p.date > s.lastPurchase) s.lastPurchase = p.date;
    }
    return map;
  }, [activity]);

  /** Supplier names typed on items that are not linked to a supplier record yet (capitals and spaces ignored). */
  const unlinkedTypedCount = useMemo(() => {
    const keys = new Set<string>();
    for (const item of activity.items) {
      if (item.supplier_id) continue;
      const typed = (item.supplier_name || '').trim() || (item.supplier_contact || '').trim();
      if (typed) keys.add(typed.toLowerCase());
    }
    return keys.size;
  }, [activity.items]);

  const summaryFor = useCallback((supplierId: string) => bySupplier.get(supplierId) || EMPTY, [bySupplier]);

  return {
    isLoading,
    fetchActivity,
    summaryFor,
    unlinkedTypedCount,
    itemNameById: useMemo(() => new Map(activity.items.map((i) => [i.id, i.item_name])), [activity.items]),
  };
}
