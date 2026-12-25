export type InvoiceStoredStatus =
  | 'draft'
  | 'sent'
  | 'pending'
  | 'partially_paid'
  | 'paid';

export type InvoiceDisplayStatus =
  | 'draft'
  | 'sent'
  | 'pending'
  | 'partially_paid'
  | 'paid'
  | 'overdue';

export type ReminderLanguage = 'english' | 'hinglish';

export type ReminderTone =
  | 'friendly'
  | 'professional'
  | 'polite_firm'
  | 'urgent';

export type ReminderChannel = 'email' | 'whatsapp' | 'manual';

export type ReminderStatus = 'prepared' | 'marked_sent' | 'scheduled';

export type PaymentMethod = 'upi' | 'neft' | 'rtgs' | 'imps' | 'bank_transfer' | 'card' | 'cash' | 'other';

export type PlanTier = 'free' | 'pro' | 'agency';

export type SubscriptionStatus = 'active' | 'trialing' | 'past_due' | 'canceled';

export type DateRangeKey = '7d' | '30d' | '90d' | 'year' | 'custom';

export interface Profile {
  id: string;
  full_name: string;
  business_name: string;
  email: string;
  phone: string;
  gstin?: string;
  upi_id?: string;
  address?: string;
  created_at: string;
}

export interface Client {
  id: string;
  user_id: string;
  name: string;
  business_name: string;
  email: string;
  phone: string;
  address: string;
  gstin?: string;
  notes?: string;
  created_at: string;
}

export interface Invoice {
  id: string;
  user_id: string;
  client_id: string;
  invoice_number: string;
  description: string;
  amount_paise: number;
  paid_amount_paise: number;
  issue_date: string; // YYYY-MM-DD
  due_date: string; // YYYY-MM-DD
  status: InvoiceStoredStatus;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  user_id: string;
  invoice_id: string;
  amount_paise: number;
  payment_date: string; // YYYY-MM-DD
  payment_method: PaymentMethod;
  reference?: string;
  notes?: string;
  created_at: string;
}

export interface Reminder {
  id: string;
  user_id: string;
  invoice_id: string;
  client_id: string;
  message: string;
  language: ReminderLanguage;
  tone: ReminderTone;
  channel: ReminderChannel;
  status: ReminderStatus;
  source?: 'gemini' | 'template';
  scheduled_at?: string;
  sent_at?: string;
  created_at: string;
}

export interface FollowUpRule {
  id: string;
  label: string;
  offset_days: number; // negative = before due date, 0 = on due date, positive = after due date
  tone: ReminderTone;
  language: ReminderLanguage;
  channel: ReminderChannel;
  enabled: boolean;
}

export interface SubscriptionRecord {
  id: string;
  user_id: string;
  plan: PlanTier;
  status: SubscriptionStatus;
  current_period_start: string;
  current_period_end: string;
  created_at: string;
}

export interface PlanEntitlements {
  tier: PlanTier;
  name: string;
  price_inr: number;
  max_clients: number | null; // null = unlimited
  max_active_invoices: number | null; // null = unlimited
  ai_reminders: boolean;
  hinglish_support: boolean;
  whatsapp_workflow: boolean;
  analytics: boolean;
  follow_up_queue: boolean;
  multi_workspace: boolean;
  custom_templates: boolean;
  team_members: number;
}

export interface ClientPaymentMetrics {
  client_id: string;
  total_invoices: number;
  total_billed_paise: number;
  total_collected_paise: number;
  outstanding_paise: number;
  overdue_count: number;
  paid_count: number;
  on_time_count: number;
  on_time_percentage: number | null;
  average_days_to_payment: number | null;
  average_delay_days: number | null;
  reliability_label: 'Reliable' | 'Occasional Delays' | 'Frequently Late' | 'Insufficient History';
  reliability_note: string;
}

export interface WorkspaceState {
  profile: Profile;
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  reminders: Reminder[];
  rules: FollowUpRule[];
  subscription: SubscriptionRecord;
}
