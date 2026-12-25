import { supabase } from '../lib/supabase';
import type {
  Client,
  FollowUpRule,
  Invoice,
  InvoiceStoredStatus,
  Payment,
  PaymentMethod,
  PlanTier,
  Profile,
  Reminder,
  ReminderChannel,
  ReminderLanguage,
  ReminderStatus,
  ReminderTone,
  SubscriptionRecord,
  SubscriptionStatus,
  WorkspaceState,
} from '../types/domain';
import { todayISODate } from '../utils/invoices';

interface PgErrorLike {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

export class DbAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DbAuthError';
  }
}

function requireClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured in this environment.');
  }
  return supabase;
}

function formatDbError(err: unknown, fallback: string): Error {
  if (err instanceof DbAuthError) return err;
  const pg = err as PgErrorLike | null;
  const code = pg?.code ?? '';
  const msg = pg?.message ?? '';

  if (
    code === 'PGRST301' ||
    code === '401' ||
    /jwt expired|invalid jwt|auth session missing/i.test(msg)
  ) {
    return new DbAuthError('Your session expired. Please sign in again.');
  }
  if (code === '23505') {
    if (/invoice_number/i.test(msg) || /invoice_number/i.test(pg?.details ?? '')) {
      return new Error('An invoice with that invoice number already exists.');
    }
    return new Error('A duplicate record already exists.');
  }
  if (code === '23503') {
    return new Error(
      'Cannot complete this action because related records exist (for example, linked invoices).'
    );
  }
  if (code === '42501' || /row-level security/i.test(msg)) {
    return new Error('Permission denied by workspace security policy.');
  }
  if (msg) {
    return new Error(msg);
  }
  return new Error(fallback);
}

function toSafeInt(value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n);
}

function mapProfileRow(row: Record<string, unknown>): Profile {
  return {
    id: String(row.id),
    full_name: String(row.full_name ?? ''),
    business_name: String(row.business_name ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    gstin: String(row.gstin ?? ''),
    upi_id: String(row.upi_id ?? ''),
    address: String(row.address ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapClientRow(row: Record<string, unknown>): Client {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    business_name: String(row.business_name ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    address: String(row.address ?? ''),
    gstin: String(row.gstin ?? ''),
    notes: String(row.notes ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapInvoiceRow(row: Record<string, unknown>): Invoice {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    client_id: String(row.client_id),
    invoice_number: String(row.invoice_number ?? ''),
    description: String(row.description ?? ''),
    amount_paise: toSafeInt(row.amount_paise),
    paid_amount_paise: toSafeInt(row.paid_amount_paise),
    issue_date: String(row.issue_date ?? ''),
    due_date: String(row.due_date ?? ''),
    status: row.status as InvoiceStoredStatus,
    notes: String(row.notes ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapPaymentRow(row: Record<string, unknown>): Payment {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    invoice_id: String(row.invoice_id),
    amount_paise: toSafeInt(row.amount_paise),
    payment_date: String(row.payment_date ?? ''),
    payment_method: row.payment_method as PaymentMethod,
    reference: String(row.reference ?? ''),
    notes: String(row.notes ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapReminderRow(row: Record<string, unknown>): Reminder {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    invoice_id: String(row.invoice_id),
    client_id: String(row.client_id),
    message: String(row.message ?? ''),
    language: row.language as ReminderLanguage,
    tone: row.tone as ReminderTone,
    channel: row.channel as ReminderChannel,
    status: row.status as ReminderStatus,
    source: row.source === 'gemini' || row.source === 'template' ? row.source : undefined,
    scheduled_at: row.scheduled_at ? String(row.scheduled_at) : undefined,
    sent_at: row.sent_at ? String(row.sent_at) : undefined,
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapRuleRow(row: Record<string, unknown>): FollowUpRule {
  return {
    id: String(row.id),
    label: String(row.label ?? ''),
    offset_days: toSafeInt(row.offset_days),
    tone: row.tone as ReminderTone,
    language: row.language as ReminderLanguage,
    channel: row.channel as ReminderChannel,
    enabled: Boolean(row.enabled),
  };
}

function mapSubscriptionRow(row: Record<string, unknown>): SubscriptionRecord {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    plan: (row.plan as PlanTier) ?? 'free',
    status: (row.status as SubscriptionStatus) ?? 'active',
    current_period_start: String(row.current_period_start ?? new Date().toISOString()),
    current_period_end: String(
      row.current_period_end ?? new Date(Date.now() + 30 * 86_400_000).toISOString()
    ),
    created_at: String(row.created_at ?? new Date().toISOString()),
  };
}

export async function fetchWorkspaceData(user: {
  id: string;
  email: string;
  fullName: string;
  businessName: string;
}): Promise<WorkspaceState> {
  const db = requireClient();

  try {
    const [
      profileRes,
      clientsRes,
      invoicesRes,
      paymentsRes,
      remindersRes,
      rulesRes,
      subRes,
    ] = await Promise.all([
      db
        .from('profiles')
        .select('id, full_name, business_name, email, phone, gstin, upi_id, address, created_at')
        .eq('id', user.id)
        .maybeSingle(),
      db
        .from('clients')
        .select('id, user_id, name, business_name, email, phone, address, gstin, notes, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      db
        .from('invoices')
        .select(
          'id, user_id, client_id, invoice_number, description, amount_paise, paid_amount_paise, issue_date, due_date, status, notes, created_at, updated_at'
        )
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      db
        .from('payments')
        .select(
          'id, user_id, invoice_id, amount_paise, payment_date, payment_method, reference, notes, created_at'
        )
        .eq('user_id', user.id)
        .order('payment_date', { ascending: false })
        .order('created_at', { ascending: false }),
      db
        .from('reminders')
        .select(
          'id, user_id, invoice_id, client_id, message, language, tone, channel, status, source, scheduled_at, sent_at, created_at'
        )
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      db
        .from('follow_up_rules')
        .select('id, label, offset_days, tone, language, channel, enabled, created_at')
        .eq('user_id', user.id)
        .order('offset_days', { ascending: true }),
      // Read-only table for authenticated clients
      db
        .from('subscription_records')
        .select('id, user_id, plan, status, current_period_start, current_period_end, created_at')
        .eq('user_id', user.id)
        .maybeSingle(),
    ]);

    for (const res of [
      profileRes,
      clientsRes,
      invoicesRes,
      paymentsRes,
      remindersRes,
      rulesRes,
      subRes,
    ]) {
      if (res.error) throw res.error;
    }

    // Ensure profile row exists (fallback if user was created before trigger existed)
    let profile: Profile;
    if (profileRes.data) {
      profile = mapProfileRow(profileRes.data as Record<string, unknown>);
    } else {
      const { data: insertedProfile, error: insProfileErr } = await db
        .from('profiles')
        .insert({
          id: user.id,
          full_name: user.fullName.slice(0, 120) || 'User',
          business_name: user.businessName.slice(0, 140) || 'My Business',
          email: user.email,
        })
        .select('id, full_name, business_name, email, phone, gstin, upi_id, address, created_at')
        .single();
      if (insProfileErr) throw insProfileErr;
      profile = mapProfileRow(insertedProfile as Record<string, unknown>);
    }

    // Default follow-up rules are seeded atomically on signup by handle_new_user() in Postgres
    const rules = (rulesRes.data ?? []).map((r) => mapRuleRow(r as Record<string, unknown>));

    // Read-only subscription fallback (NEVER write to subscription_records from client)
    const now = new Date().toISOString();
    const subscription: SubscriptionRecord = subRes.data
      ? mapSubscriptionRow(subRes.data as Record<string, unknown>)
      : {
          id: `readonly-fallback-${user.id}`,
          user_id: user.id,
          plan: 'free',
          status: 'active',
          current_period_start: now,
          current_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
          created_at: now,
        };

    return {
      profile,
      clients: (clientsRes.data ?? []).map((r) => mapClientRow(r as Record<string, unknown>)),
      invoices: (invoicesRes.data ?? []).map((r) => mapInvoiceRow(r as Record<string, unknown>)),
      payments: (paymentsRes.data ?? []).map((r) => mapPaymentRow(r as Record<string, unknown>)),
      reminders: (remindersRes.data ?? []).map((r) => mapReminderRow(r as Record<string, unknown>)),
      rules,
      subscription,
    };
  } catch (err) {
    throw formatDbError(err, 'Failed to load workspace data from Supabase.');
  }
}

export async function updateProfileRecord(
  userId: string,
  patch: Partial<Pick<Profile, 'full_name' | 'business_name' | 'phone' | 'gstin' | 'upi_id' | 'address'>>
): Promise<Profile> {
  const db = requireClient();
  const payload: Record<string, string> = {};
  if (patch.full_name !== undefined) payload.full_name = patch.full_name.trim();
  if (patch.business_name !== undefined) payload.business_name = patch.business_name.trim();
  if (patch.phone !== undefined) payload.phone = patch.phone.trim();
  if (patch.gstin !== undefined) payload.gstin = patch.gstin.trim().toUpperCase();
  if (patch.upi_id !== undefined) payload.upi_id = patch.upi_id.trim();
  if (patch.address !== undefined) payload.address = patch.address.trim();

  const { data, error } = await db
    .from('profiles')
    .update(payload)
    .eq('id', userId)
    .select('id, full_name, business_name, email, phone, gstin, upi_id, address, created_at')
    .single();
  if (error) throw formatDbError(error, 'Could not update profile.');
  return mapProfileRow(data as Record<string, unknown>);
}

export async function createClientRecord(
  userId: string,
  input: Omit<Client, 'id' | 'user_id' | 'created_at'>
): Promise<Client> {
  const db = requireClient();
  const { data, error } = await db
    .from('clients')
    .insert({
      user_id: userId,
      name: input.name.trim(),
      business_name: input.business_name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      gstin: (input.gstin ?? '').trim().toUpperCase(),
      notes: (input.notes ?? '').trim(),
    })
    .select('id, user_id, name, business_name, email, phone, address, gstin, notes, created_at')
    .single();
  if (error) throw formatDbError(error, 'Could not create client.');
  return mapClientRow(data as Record<string, unknown>);
}

export async function updateClientRecord(
  userId: string,
  clientId: string,
  input: Omit<Client, 'id' | 'user_id' | 'created_at'>
): Promise<Client> {
  const db = requireClient();
  const { data, error } = await db
    .from('clients')
    .update({
      name: input.name.trim(),
      business_name: input.business_name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim(),
      address: input.address.trim(),
      gstin: (input.gstin ?? '').trim().toUpperCase(),
      notes: (input.notes ?? '').trim(),
    })
    .eq('id', clientId)
    .eq('user_id', userId)
    .select('id, user_id, name, business_name, email, phone, address, gstin, notes, created_at')
    .single();
  if (error) throw formatDbError(error, 'Could not update client.');
  return mapClientRow(data as Record<string, unknown>);
}

export async function deleteClientRecord(userId: string, clientId: string): Promise<void> {
  const db = requireClient();
  const { error } = await db
    .from('clients')
    .delete()
    .eq('id', clientId)
    .eq('user_id', userId);
  if (error) throw formatDbError(error, 'Could not delete client.');
}

export interface InvoiceMutationInput {
  client_id: string;
  invoice_number: string;
  description: string;
  amount_paise: number;
  issue_date: string;
  due_date: string;
  status: InvoiceStoredStatus;
  notes?: string;
}

export async function createInvoiceRecord(
  userId: string,
  input: InvoiceMutationInput
): Promise<{ invoice: Invoice; payment: Payment | null }> {
  const db = requireClient();
  const safeAmount = Math.round(input.amount_paise);
  if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0) {
    throw new Error('Invoice amount must be a positive integer paise value.');
  }

  // Per schema trigger guard_invoice_integrity, new invoices MUST start with paid_amount_paise = 0.
  // If user chose 'paid', insert as 'sent' first, then record a balancing payment so DB triggers
  // atomically compute paid_amount_paise and status = 'paid'.
  const initialStatus: InvoiceStoredStatus =
    input.status === 'paid' || input.status === 'partially_paid' ? 'sent' : input.status;

  const { data: createdInv, error: invErr } = await db
    .from('invoices')
    .insert({
      user_id: userId,
      client_id: input.client_id,
      invoice_number: input.invoice_number.trim(),
      description: input.description.trim(),
      amount_paise: safeAmount,
      paid_amount_paise: 0,
      issue_date: input.issue_date,
      due_date: input.due_date,
      status: initialStatus,
      notes: (input.notes ?? '').trim(),
    })
    .select(
      'id, user_id, client_id, invoice_number, description, amount_paise, paid_amount_paise, issue_date, due_date, status, notes, created_at, updated_at'
    )
    .single();

  if (invErr) throw formatDbError(invErr, 'Could not create invoice.');
  let invoice = mapInvoiceRow(createdInv as Record<string, unknown>);
  let payment: Payment | null = null;

  if (input.status === 'paid') {
    const paidRes = await recordPaymentRecord(userId, {
      invoice_id: invoice.id,
      amount_paise: safeAmount,
      payment_date: input.issue_date,
      payment_method: 'bank_transfer',
      reference: 'Marked paid on creation',
    });
    invoice = paidRes.invoice;
    payment = paidRes.payment;
  }

  return { invoice, payment };
}

export async function updateInvoiceRecord(
  userId: string,
  invoiceId: string,
  existingInvoice: Invoice,
  input: InvoiceMutationInput
): Promise<{ invoice: Invoice; payment: Payment | null }> {
  const db = requireClient();
  const safeAmount = Math.round(input.amount_paise);
  if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0) {
    throw new Error('Invoice amount must be a positive integer paise value.');
  }
  if (safeAmount < existingInvoice.paid_amount_paise) {
    throw new Error('Invoice amount cannot be less than already recorded payments.');
  }

  const wantsPaid = input.status === 'paid';
  const balanceDelta = wantsPaid ? safeAmount - existingInvoice.paid_amount_paise : 0;

  // Never directly spoof paid_amount_paise; let payments trigger own it.
  // If adding a balancing payment, ensure status is not 'draft' first.
  const nextStatus: InvoiceStoredStatus =
    balanceDelta > 0
      ? existingInvoice.status === 'draft'
        ? 'sent'
        : existingInvoice.status
      : existingInvoice.paid_amount_paise >= safeAmount
      ? 'paid'
      : existingInvoice.paid_amount_paise > 0
      ? 'partially_paid'
      : input.status === 'partially_paid'
      ? 'pending'
      : input.status;

  const { data: updatedInv, error: updErr } = await db
    .from('invoices')
    .update({
      client_id: input.client_id,
      invoice_number: input.invoice_number.trim(),
      description: input.description.trim(),
      amount_paise: safeAmount,
      issue_date: input.issue_date,
      due_date: input.due_date,
      status: nextStatus,
      notes: (input.notes ?? '').trim(),
    })
    .eq('id', invoiceId)
    .eq('user_id', userId)
    .select(
      'id, user_id, client_id, invoice_number, description, amount_paise, paid_amount_paise, issue_date, due_date, status, notes, created_at, updated_at'
    )
    .single();

  if (updErr) throw formatDbError(updErr, 'Could not update invoice.');
  let invoice = mapInvoiceRow(updatedInv as Record<string, unknown>);
  let payment: Payment | null = null;

  if (balanceDelta > 0) {
    const paidRes = await recordPaymentRecord(userId, {
      invoice_id: invoice.id,
      amount_paise: balanceDelta,
      payment_date: todayISODate(),
      payment_method: 'bank_transfer',
      reference: 'Marked paid via invoice edit',
    });
    invoice = paidRes.invoice;
    payment = paidRes.payment;
  }

  return { invoice, payment };
}

export async function deleteDraftInvoiceRecord(userId: string, invoiceId: string): Promise<void> {
  const db = requireClient();
  const { error } = await db
    .from('invoices')
    .delete()
    .eq('id', invoiceId)
    .eq('user_id', userId)
    .eq('status', 'draft');
  if (error) throw formatDbError(error, 'Could not delete draft invoice.');
}

export async function recordPaymentRecord(
  userId: string,
  input: {
    invoice_id: string;
    amount_paise: number;
    payment_date: string;
    payment_method: PaymentMethod;
    reference?: string;
    notes?: string;
  }
): Promise<{ payment: Payment; invoice: Invoice }> {
  const db = requireClient();
  const safeAmount = Math.round(input.amount_paise);
  if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0) {
    throw new Error('Payment amount must be a positive integer paise value.');
  }

  const { data: createdPayment, error: payErr } = await db
    .from('payments')
    .insert({
      user_id: userId,
      invoice_id: input.invoice_id,
      amount_paise: safeAmount,
      payment_date: input.payment_date,
      payment_method: input.payment_method,
      reference: (input.reference ?? '').trim(),
      notes: (input.notes ?? '').trim(),
    })
    .select(
      'id, user_id, invoice_id, amount_paise, payment_date, payment_method, reference, notes, created_at'
    )
    .single();
  if (payErr) throw formatDbError(payErr, 'Could not record payment.');

  // Re-fetch invoice to pick up the exact paid_amount_paise & status calculated by Postgres trigger
  const { data: refreshedInvoice, error: invErr } = await db
    .from('invoices')
    .select(
      'id, user_id, client_id, invoice_number, description, amount_paise, paid_amount_paise, issue_date, due_date, status, notes, created_at, updated_at'
    )
    .eq('id', input.invoice_id)
    .eq('user_id', userId)
    .single();
  if (invErr) throw formatDbError(invErr, 'Payment saved, but failed to refresh invoice balance.');

  return {
    payment: mapPaymentRow(createdPayment as Record<string, unknown>),
    invoice: mapInvoiceRow(refreshedInvoice as Record<string, unknown>),
  };
}

export async function createReminderRecord(
  userId: string,
  input: {
    invoice_id: string;
    client_id: string;
    message: string;
    language: ReminderLanguage;
    tone: ReminderTone;
    channel: ReminderChannel;
    status: ReminderStatus;
    source: 'gemini' | 'template';
  }
): Promise<Reminder> {
  const db = requireClient();
  const sentAt = input.status === 'marked_sent' ? new Date().toISOString() : null;
  const { data, error } = await db
    .from('reminders')
    .insert({
      user_id: userId,
      invoice_id: input.invoice_id,
      client_id: input.client_id,
      message: input.message.trim(),
      language: input.language,
      tone: input.tone,
      channel: input.channel,
      status: input.status,
      source: input.source,
      sent_at: sentAt,
    })
    .select(
      'id, user_id, invoice_id, client_id, message, language, tone, channel, status, source, scheduled_at, sent_at, created_at'
    )
    .single();
  if (error) throw formatDbError(error, 'Could not save reminder.');
  return mapReminderRow(data as Record<string, unknown>);
}

export async function markReminderSentRecord(userId: string, reminderId: string): Promise<Reminder> {
  const db = requireClient();
  const { data, error } = await db
    .from('reminders')
    .update({
      status: 'marked_sent',
      sent_at: new Date().toISOString(),
    })
    .eq('id', reminderId)
    .eq('user_id', userId)
    .select(
      'id, user_id, invoice_id, client_id, message, language, tone, channel, status, source, scheduled_at, sent_at, created_at'
    )
    .single();
  if (error) throw formatDbError(error, 'Could not mark reminder as sent.');
  return mapReminderRow(data as Record<string, unknown>);
}

export async function updateFollowUpRuleRecord(
  userId: string,
  ruleId: string,
  patch: Partial<Pick<FollowUpRule, 'enabled' | 'tone' | 'language' | 'channel' | 'label' | 'offset_days'>>
): Promise<FollowUpRule> {
  const db = requireClient();
  const { data, error } = await db
    .from('follow_up_rules')
    .update(patch)
    .eq('id', ruleId)
    .eq('user_id', userId)
    .select('id, label, offset_days, tone, language, channel, enabled, created_at')
    .single();
  if (error) throw formatDbError(error, 'Could not update follow-up rule.');
  return mapRuleRow(data as Record<string, unknown>);
}
