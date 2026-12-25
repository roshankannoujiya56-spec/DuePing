import type {
  Client,
  ClientPaymentMetrics,
  FollowUpRule,
  Invoice,
  InvoiceDisplayStatus,
  Payment,
  PlanEntitlements,
  PlanTier,
  Reminder,
  ReminderTone,
} from '../types/domain';
import { getRemainingPaise } from './money.ts';

const MS_PER_DAY = 86_400_000;

export function todayISODate(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODateUTC(dateStr: string): number {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
}

export function daysBetweenISO(fromISO: string, toISO: string): number {
  return Math.round((parseISODateUTC(toISO) - parseISODateUTC(fromISO)) / MS_PER_DAY);
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function getDisplayStatus(
  invoice: Invoice,
  referenceDateISO: string = todayISODate()
): InvoiceDisplayStatus {
  const remaining = getRemainingPaise(invoice.amount_paise, invoice.paid_amount_paise);
  if (invoice.status === 'paid' || remaining === 0) {
    return 'paid';
  }
  if (invoice.status === 'draft') {
    return 'draft';
  }
  if (daysBetweenISO(invoice.due_date, referenceDateISO) > 0) {
    return 'overdue';
  }
  if (invoice.paid_amount_paise > 0) {
    return 'partially_paid';
  }
  return invoice.status;
}

export function getDaysOverdue(
  invoice: Invoice,
  referenceDateISO: string = todayISODate()
): number {
  const status = getDisplayStatus(invoice, referenceDateISO);
  if (status !== 'overdue') return 0;
  return Math.max(0, daysBetweenISO(invoice.due_date, referenceDateISO));
}

export function getDaysUntilDue(
  invoice: Invoice,
  referenceDateISO: string = todayISODate()
): number {
  return daysBetweenISO(referenceDateISO, invoice.due_date);
}

export function getSuggestedAction(
  invoice: Invoice,
  referenceDateISO: string = todayISODate()
): { label: string; tone: ReminderTone; priority: number } {
  const status = getDisplayStatus(invoice, referenceDateISO);
  if (status === 'paid') {
    return { label: 'Closed', tone: 'friendly', priority: 0 };
  }
  if (status === 'draft') {
    return { label: 'Send invoice', tone: 'professional', priority: 1 };
  }
  const overdueDays = getDaysOverdue(invoice, referenceDateISO);
  if (overdueDays >= 14) {
    return { label: 'Escalate follow-up', tone: 'urgent', priority: 5 };
  }
  if (overdueDays >= 7) {
    return { label: 'Send firm reminder', tone: 'polite_firm', priority: 4 };
  }
  if (overdueDays >= 3) {
    return { label: 'Send professional reminder', tone: 'professional', priority: 3 };
  }
  if (overdueDays >= 1) {
    return { label: 'Gentle overdue nudge', tone: 'friendly', priority: 3 };
  }
  const daysUntil = getDaysUntilDue(invoice, referenceDateISO);
  if (daysUntil === 0) {
    return { label: 'Due today notification', tone: 'professional', priority: 2 };
  }
  if (daysUntil <= 3) {
    return { label: 'Upcoming due reminder', tone: 'friendly', priority: 1 };
  }
  return { label: 'Monitor until due', tone: 'friendly', priority: 0 };
}

export interface AgeingBucket {
  bucket: string;
  amount_paise: number;
  count: number;
}

export function calculateOverdueAgeing(
  invoices: Invoice[],
  referenceDateISO: string = todayISODate()
): AgeingBucket[] {
  const buckets: AgeingBucket[] = [
    { bucket: 'Current', amount_paise: 0, count: 0 },
    { bucket: '1–7 days', amount_paise: 0, count: 0 },
    { bucket: '8–14 days', amount_paise: 0, count: 0 },
    { bucket: '15–30 days', amount_paise: 0, count: 0 },
    { bucket: '30+ days', amount_paise: 0, count: 0 },
  ];

  for (const inv of invoices) {
    const status = getDisplayStatus(inv, referenceDateISO);
    if (status === 'paid' || status === 'draft') continue;
    const remaining = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
    if (remaining <= 0) continue;
    const overdueDays = getDaysOverdue(inv, referenceDateISO);
    if (overdueDays <= 0) {
      buckets[0].amount_paise += remaining;
      buckets[0].count += 1;
    } else if (overdueDays <= 7) {
      buckets[1].amount_paise += remaining;
      buckets[1].count += 1;
    } else if (overdueDays <= 14) {
      buckets[2].amount_paise += remaining;
      buckets[2].count += 1;
    } else if (overdueDays <= 30) {
      buckets[3].amount_paise += remaining;
      buckets[3].count += 1;
    } else {
      buckets[4].amount_paise += remaining;
      buckets[4].count += 1;
    }
  }
  return buckets;
}

export function calculateClientMetrics(
  client: Client,
  invoices: Invoice[],
  payments: Payment[],
  referenceDateISO: string = todayISODate()
): ClientPaymentMetrics {
  const clientInvoices = invoices.filter((i) => i.client_id === client.id && i.status !== 'draft');
  let totalBilled = 0;
  let totalCollected = 0;
  let outstanding = 0;
  let overdueCount = 0;
  let paidCount = 0;
  let onTimeCount = 0;

  const daysToPaymentList: number[] = [];
  const delayDaysList: number[] = [];

  for (const inv of clientInvoices) {
    totalBilled += inv.amount_paise;
    totalCollected += inv.paid_amount_paise;
    const remaining = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
    const displayStatus = getDisplayStatus(inv, referenceDateISO);
    if (displayStatus === 'overdue') {
      overdueCount += 1;
    }
    if (remaining > 0) {
      outstanding += remaining;
    }

    const invPayments = payments
      .filter((p) => p.invoice_id === inv.id)
      .sort((a, b) => a.payment_date.localeCompare(b.payment_date));

    if (displayStatus === 'paid') {
      paidCount += 1;
      const lastPaymentDate =
        invPayments.length > 0 ? invPayments[invPayments.length - 1].payment_date : inv.updated_at.slice(0, 10);
      const daysToPay = Math.max(0, daysBetweenISO(inv.issue_date, lastPaymentDate));
      const delay = daysBetweenISO(inv.due_date, lastPaymentDate);
      daysToPaymentList.push(daysToPay);
      delayDaysList.push(Math.max(0, delay));
      if (delay <= 0) {
        onTimeCount += 1;
      }
    } else if (displayStatus === 'overdue') {
      delayDaysList.push(getDaysOverdue(inv, referenceDateISO));
    }
  }

  const evaluatedForOnTime = paidCount + overdueCount;
  const onTimePercentage =
    evaluatedForOnTime > 0 ? Math.round((onTimeCount / evaluatedForOnTime) * 100) : null;
  const averageDaysToPayment =
    daysToPaymentList.length > 0
      ? Math.round(daysToPaymentList.reduce((a, b) => a + b, 0) / daysToPaymentList.length)
      : null;
  const averageDelayDays =
    delayDaysList.length > 0
      ? Math.round(delayDaysList.reduce((a, b) => a + b, 0) / delayDaysList.length)
      : null;

  let reliabilityLabel: ClientPaymentMetrics['reliability_label'] = 'Insufficient History';
  let reliabilityNote = 'Needs at least one due or settled invoice to summarize payment history.';

  if (evaluatedForOnTime > 0) {
    const pct = onTimePercentage ?? 0;
    const avgDelay = averageDelayDays ?? 0;
    if (pct >= 75 && avgDelay <= 4 && overdueCount === 0) {
      reliabilityLabel = 'Reliable';
      reliabilityNote = `${onTimeCount} of ${evaluatedForOnTime} evaluated invoices settled on time.`;
    } else if (pct < 40 || overdueCount >= 2 || avgDelay >= 10) {
      reliabilityLabel = 'Frequently Late';
      reliabilityNote = `Avg delay ${avgDelay}d across ${evaluatedForOnTime} evaluated invoices.`;
    } else {
      reliabilityLabel = 'Occasional Delays';
      reliabilityNote = `${onTimeCount} of ${evaluatedForOnTime} on time · avg delay ${avgDelay}d.`;
    }
  }

  return {
    client_id: client.id,
    total_invoices: clientInvoices.length,
    total_billed_paise: totalBilled,
    total_collected_paise: totalCollected,
    outstanding_paise: outstanding,
    overdue_count: overdueCount,
    paid_count: paidCount,
    on_time_count: onTimeCount,
    on_time_percentage: onTimePercentage,
    average_days_to_payment: averageDaysToPayment,
    average_delay_days: averageDelayDays,
    reliability_label: reliabilityLabel,
    reliability_note: reliabilityNote,
  };
}

export interface QueueItem {
  invoice: Invoice;
  client: Client;
  matchedRule: FollowUpRule;
  daysFromDue: number;
  lastReminder?: Reminder;
  remainingPaise: number;
}

export function buildFollowUpQueue(
  invoices: Invoice[],
  clients: Client[],
  reminders: Reminder[],
  rules: FollowUpRule[],
  referenceDateISO: string = todayISODate()
): QueueItem[] {
  const clientMap = new Map(clients.map((c) => [c.id, c]));
  const enabledRules = [...rules].filter((r) => r.enabled).sort((a, b) => b.offset_days - a.offset_days);
  const items: QueueItem[] = [];

  for (const inv of invoices) {
    const status = getDisplayStatus(inv, referenceDateISO);
    if (status === 'paid' || status === 'draft') continue;
    const client = clientMap.get(inv.client_id);
    if (!client) continue;
    const remaining = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
    if (remaining <= 0) continue;

    // Positive means overdue by N days; negative means due in |N| days
    const daysFromDue = daysBetweenISO(inv.due_date, referenceDateISO);

    const matchedRule = enabledRules.find((r) => {
      if (r.offset_days < 0) {
        return daysFromDue >= r.offset_days && daysFromDue < 0;
      }
      return daysFromDue >= r.offset_days;
    });

    if (!matchedRule) continue;

    const invReminders = reminders
      .filter((r) => r.invoice_id === inv.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    items.push({
      invoice: inv,
      client,
      matchedRule,
      daysFromDue,
      lastReminder: invReminders[0],
      remainingPaise: remaining,
    });
  }

  return items.sort((a, b) => b.daysFromDue - a.daysFromDue);
}

/**
 * Generates a properly encoded WhatsApp click-to-chat URL.
 * Does NOT claim or automate delivery.
 */
export function buildWhatsAppUrl(phone: string, message: string): string | null {
  const digitsOnly = phone.replace(/\D/g, '');
  if (digitsOnly.length < 10) return null;
  const normalized = digitsOnly.length === 10 ? `91${digitsOnly}` : digitsOnly;
  const encoded = encodeURIComponent(message.trim());
  return `https://wa.me/${normalized}?text=${encoded}`;
}

export function isValidGSTIN(gstin: string): boolean {
  const trimmed = gstin.trim().toUpperCase();
  if (!trimmed) return true;
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(trimmed);
}

export const PLAN_ENTITLEMENTS: Record<PlanTier, PlanEntitlements> = {
  free: {
    tier: 'free',
    name: 'Free',
    price_inr: 0,
    max_clients: 5,
    max_active_invoices: 5,
    ai_reminders: false,
    hinglish_support: false,
    whatsapp_workflow: false,
    analytics: false,
    follow_up_queue: false,
    multi_workspace: false,
    custom_templates: false,
    team_members: 1,
  },
  pro: {
    tier: 'pro',
    name: 'Pro',
    price_inr: 499,
    max_clients: null,
    max_active_invoices: null,
    ai_reminders: true,
    hinglish_support: true,
    whatsapp_workflow: true,
    analytics: true,
    follow_up_queue: true,
    multi_workspace: false,
    custom_templates: false,
    team_members: 1,
  },
  agency: {
    tier: 'agency',
    name: 'Agency',
    price_inr: 999,
    max_clients: null,
    max_active_invoices: null,
    ai_reminders: true,
    hinglish_support: true,
    whatsapp_workflow: true,
    analytics: true,
    follow_up_queue: true,
    multi_workspace: true,
    custom_templates: true,
    team_members: 5,
  },
};

export function getNextInvoiceNumber(existingInvoices: Invoice[]): string {
  let maxNum = 100;
  for (const inv of existingInvoices) {
    const match = inv.invoice_number.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `INV-${maxNum + 1}`;
}
