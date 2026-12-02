// User types
export interface User {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: 'admin' | 'dentist' | 'receptionist';
  phone?: string;
  is_active: boolean;
  created_at: string;
}

// Patient types
export interface Patient {
  id: string;
  patient_number: string;
  first_name: string;
  last_name: string;
  date_of_birth?: string;
  gender?: 'male' | 'female' | 'other';
  phone: string;
  email?: string;
  address?: string;
  city?: string;
  emergency_contact_name?: string;
  emergency_contact_phone?: string;
  allergies?: string;
  current_medications?: string;
  medical_conditions?: string;
  registration_date: string;
  last_visit_date?: string;
  notes?: string;
  status: 'active' | 'inactive' | 'lead' | 'archived';
  created_at: string;
  created_by?: string;
  balance?: number;
  archived_at?: string;
}

// Appointment types
export type AppointmentStatus = 'scheduled' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';
export type AppointmentType =
  | 'Checkup'
  | 'Cleaning'
  | 'Filling'
  | 'Root Canal'
  | 'Extraction'
  | 'Crown'
  | 'Other';

export interface Appointment {
  id: string;
  patient_id: string;
  dentist_id: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  appointment_type: AppointmentType;
  status: AppointmentStatus;
  reason_for_visit?: string;
  notes?: string;
  created_at: string;
  patient?: Patient;
  dentist?: User;
}

// Treatment types
export interface TreatmentType {
  id: string;
  name: string;
  code?: string;
  default_price: number;
  duration_minutes: number;
  category: string;
  is_active: boolean;
}

// Invoice types
export type InvoiceStatus = 'draft' | 'unpaid' | 'partial' | 'paid' | 'overdue';
export type PaymentMethod =
  | 'cash'
  | 'card'
  | 'bank_transfer';

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  description: string;
  /** Which tooth or teeth the work was on, as the dentist writes it (e.g. "36", "36, 37", "UR6"). */
  tooth_number?: string | null;
  quantity: number;
  unit_price: number;
  total: number;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  patient_id: string;
  visit_id?: string;
  is_void?: boolean;
  voided_at?: string;
  voided_reason?: string;
  voided_by?: string;
  invoice_date: string;
  due_date?: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  amount_paid: number;
  balance: number;
  status: InvoiceStatus;
  payment_terms?: string;
  notes?: string;
  created_at: string;
  patient?: Patient;
  items?: InvoiceItem[];
}

export interface Payment {
  id: string;
  invoice_id: string;
  patient_id: string;
  visit_id?: string;
  payment_date: string;
  amount: number;
  payment_method: PaymentMethod;
  reference_number?: string;
  notes?: string;
  created_at: string;
}

export interface Visit {
  id: string;
  patient_id: string;
  visit_date: string;
  visit_number: number;
  created_at: string;
}

export type InvoiceAdjustmentType = 'credit' | 'debit';

export interface InvoiceAdjustment {
  id: string;
  invoice_id: string;
  patient_id: string;
  adjustment_date: string;
  type: InvoiceAdjustmentType;
  amount: number;
  reason?: string;
  created_at: string;
  created_by?: string;
}

// Inventory types
export type InventoryStatus = 'in_stock' | 'low_stock' | 'out_of_stock';
export type MovementType = 'stock_in' | 'stock_out' | 'adjustment';

export interface InventoryCategory {
  id: string;
  name: string;
  description?: string;
}

export interface InventoryItem {
  id: string;
  category_id?: string;
  item_name: string;
  item_code?: string;
  unit_of_measure: string;
  current_quantity: number;
  minimum_threshold: number;
  unit_cost?: number;
  /** The supplier record (phase 26). The typed name and phone below are kept in step with it. */
  supplier_id?: string | null;
  supplier_name?: string;
  supplier_contact?: string;
  expiry_date?: string;
  status: InventoryStatus;
  created_at: string;
  category?: InventoryCategory;
}

export type SupplierType = 'depot' | 'lab' | 'equipment' | 'other';

/** Someone the clinic buys from (database-migrations/phase26_suppliers.sql). */
export interface Supplier {
  id: string;
  clinic_id: string;
  name: string;
  supplier_type: SupplierType;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** What a clinic owes one supplier: bills minus payments (phase 28). A negative balance is an advance. */
export interface SupplierAccountTotals {
  supplier_id: string;
  billed: number;
  paid: number;
  balance: number;
  bill_count: number;
  payment_count: number;
  last_bill: string | null;
  last_payment: string | null;
}

/** One line of a supplier's account: a bill (adds to what is owed) or a payment (an expense, takes away). */
export interface SupplierLedgerEntry {
  kind: 'bill' | 'payment';
  id: string;
  date: string;
  amount: number;
  description: string | null;
  reference: string | null;
  payment_method: PaymentMethod | null;
  category_id: string | null;
  patient_id: string | null;
  patient_name: string | null;
  stock_movement_id: string | null;
  notes: string | null;
  created_at: string;
  /** What was owed after this entry. */
  balance: number;
}

export interface StockMovement {
  id: string;
  inventory_item_id: string;
  movement_type: MovementType;
  quantity: number;
  previous_quantity: number;
  new_quantity: number;
  unit_cost?: number;
  notes?: string;
  movement_date: string;
  created_at: string;
  created_by?: string;
  item?: InventoryItem;
}

// Dashboard types
export interface DashboardStats {
  today: {
    revenue: number;
    appointments_scheduled: number;
    appointments_completed: number;
    new_patients: number;
  };
  month: {
    revenue: number;
    outstanding: number;
    total_treatments: number;
  };
  year: {
    current_month: number;
    previous_month: number;
    ytd_revenue: number;
    monthly_trend: Array<{ month: string; revenue: number }>;
  };
  alerts: {
    low_stock_count: number;
    overdue_invoices_count: number;
  };
}

// Report types
export interface RevenueReport {
  total_revenue: number;
  total_patients: number;
  total_invoices: number;
  average_transaction: number;
  payment_breakdown: {
    method: PaymentMethod;
    amount: number;
    count: number;
  }[];
  treatment_breakdown: {
    type: string;
    revenue: number;
    count: number;
  }[];
}

export interface OutstandingReport {
  total_outstanding: number;
  aging: {
    range: string;
    amount: number;
    count: number;
  }[];
  patients: {
    patient: Patient;
    amount: number;
    days_overdue: number;
  }[];
}

// Expenses types
export type ExpenseType = 'ad_hoc' | 'recurring';

export interface ExpenseCategory {
  id: string;
  clinic_id: string;
  name: string;
  is_system: boolean;
  created_at: string;
}

export interface Expense {
  id: string;
  clinic_id: string;
  expense_date: string;
  amount: number;
  expense_type: ExpenseType;
  is_recurring?: boolean;
  recurring_expense_id?: string | null;
  category_id?: string | null;
  vendor_name?: string | null;
  payment_method?: PaymentMethod | null;
  description: string;
  notes?: string | null;
  /** Set when the expense is a payment to a supplier (database-migrations/phase28_supplier_accounts.sql). */
  supplier_id?: string | null;
  created_at: string;
  category?: ExpenseCategory;
}

export interface RecurringExpense {
  id: string;
  clinic_id: string;
  next_due_date: string;
  amount: number;
  category_id?: string | null;
  vendor_name?: string | null;
  payment_method?: PaymentMethod | null;
  description: string;
  notes?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  category?: ExpenseCategory;
}
