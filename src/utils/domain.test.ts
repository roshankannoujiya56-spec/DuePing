import test from 'node:test';
import assert from 'node:assert/strict';
import { formatINR, parseRupeesToPaise, getRemainingPaise } from './money';
import {
  buildFollowUpQueue,
  buildWhatsAppUrl,
  calculateClientMetrics,
  calculateOverdueAgeing,
  getDaysOverdue,
  getDisplayStatus,
  getNextInvoiceNumber,
  isValidGSTIN,
} from './invoices';
import { generateTemplateReminder } from './reminderTemplates';
import { buildCsvString, escapeCsvCell } from './csv';
import type { Client, FollowUpRule, Invoice, Payment } from '../types/domain';

test('parseRupeesToPaise handles valid Indian rupee strings using integer math', () => {
  assert.equal(parseRupeesToPaise('15,000'), 1500000);
  assert.equal(parseRupeesToPaise('₹1,25,450.75'), 12545075);
  assert.equal(parseRupeesToPaise('0.50'), 50);
  assert.equal(parseRupeesToPaise('100.5'), 10050);
  assert.equal(parseRupeesToPaise('0'), null);
  assert.equal(parseRupeesToPaise('0', { allowZero: true }), 0);
  assert.equal(parseRupeesToPaise('12.345'), null);
  assert.equal(parseRupeesToPaise('-100'), null);
  assert.equal(parseRupeesToPaise('abc'), null);
});

test('formatINR formats Indian numbering accurately', () => {
  assert.equal(formatINR(1500000), '₹15,000');
  assert.equal(formatINR(12545075), '₹1,25,450.75');
  assert.equal(formatINR(25000000, { decimals: true }), '₹2,50,000.00');
  assert.equal(getRemainingPaise(1500000, 600000), 900000);
  assert.equal(getRemainingPaise(1500000, 2000000), 0);
});

const sampleClient: Client = {
  id: 'c1',
  user_id: 'u1',
  name: 'Rahul Sharma',
  business_name: 'Kora Labs',
  email: 'rahul@koralabs.in',
  phone: '+91 98765 43210',
  address: 'Bengaluru',
  created_at: '2026-10-01T00:00:00Z',
};

const sampleInvoices: Invoice[] = [
  {
    id: 'i1',
    user_id: 'u1',
    client_id: 'c1',
    invoice_number: 'INV-101',
    description: 'Retainer',
    amount_paise: 5000000,
    paid_amount_paise: 5000000,
    issue_date: '2026-11-01',
    due_date: '2026-11-15',
    status: 'paid',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-14T00:00:00Z',
  },
  {
    id: 'i2',
    user_id: 'u1',
    client_id: 'c1',
    invoice_number: 'INV-102',
    description: 'Landing Page Sprint',
    amount_paise: 3000000,
    paid_amount_paise: 1000000,
    issue_date: '2026-11-20',
    due_date: '2026-12-05',
    status: 'partially_paid',
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'i3',
    user_id: 'u1',
    client_id: 'c1',
    invoice_number: 'INV-103',
    description: 'Draft Proposal',
    amount_paise: 2000000,
    paid_amount_paise: 0,
    issue_date: '2026-12-10',
    due_date: '2026-12-01',
    status: 'draft',
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
  },
];

const samplePayments: Payment[] = [
  {
    id: 'p1',
    user_id: 'u1',
    invoice_id: 'i1',
    amount_paise: 5000000,
    payment_date: '2026-11-14',
    payment_method: 'neft',
    created_at: '2026-11-14T00:00:00Z',
  },
];

test('getDisplayStatus and overdue days calculate accurately', () => {
  assert.equal(getDisplayStatus(sampleInvoices[0], '2026-12-15'), 'paid');
  assert.equal(getDisplayStatus(sampleInvoices[1], '2026-12-15'), 'overdue');
  assert.equal(getDaysOverdue(sampleInvoices[1], '2026-12-15'), 10);
  assert.equal(getDisplayStatus(sampleInvoices[1], '2026-12-02'), 'partially_paid');
  assert.equal(getDisplayStatus(sampleInvoices[2], '2026-12-15'), 'draft');
});

test('calculateOverdueAgeing buckets remaining paise cleanly', () => {
  const ageing = calculateOverdueAgeing(sampleInvoices, '2026-12-15');
  const bucket8to14 = ageing.find((b) => b.bucket === '8–14 days');
  assert.equal(bucket8to14?.amount_paise, 2000000);
  assert.equal(bucket8to14?.count, 1);
});

test('calculateClientMetrics computes transparent history metrics', () => {
  const metrics = calculateClientMetrics(sampleClient, sampleInvoices, samplePayments, '2026-12-15');
  assert.equal(metrics.total_invoices, 2); // excludes draft
  assert.equal(metrics.total_billed_paise, 8000000);
  assert.equal(metrics.total_collected_paise, 6000000);
  assert.equal(metrics.outstanding_paise, 2000000);
  assert.equal(metrics.on_time_count, 1);
  assert.equal(metrics.overdue_count, 1);
  assert.equal(metrics.on_time_percentage, 50);
  assert.equal(metrics.average_days_to_payment, 13);
});

test('buildFollowUpQueue matches highest applicable overdue rule', () => {
  const rules: FollowUpRule[] = [
    { id: 'r1', label: '3d overdue', offset_days: 3, tone: 'professional', language: 'english', channel: 'whatsapp', enabled: true },
    { id: 'r2', label: '7d overdue', offset_days: 7, tone: 'polite_firm', language: 'hinglish', channel: 'whatsapp', enabled: true },
  ];
  const queue = buildFollowUpQueue(sampleInvoices, [sampleClient], [], rules, '2026-12-15');
  assert.equal(queue.length, 1);
  assert.equal(queue[0].matchedRule.id, 'r2');
  assert.equal(queue[0].daysFromDue, 10);
});

test('WhatsApp URL encoder normalizes Indian numbers and encodes text', () => {
  const url = buildWhatsAppUrl('98765 43210', 'Hi Rahul, invoice ₹15,000 pending!');
  assert.ok(url?.startsWith('https://wa.me/919876543210?text='));
  assert.ok(url?.includes(encodeURIComponent('Hi Rahul, invoice ₹15,000 pending!')));
  assert.equal(buildWhatsAppUrl('1234', 'hi'), null);
});

test('GSTIN validator accepts empty or valid 15-character GSTIN', () => {
  assert.equal(isValidGSTIN(''), true);
  assert.equal(isValidGSTIN('29ABCDE1234F1Z5'), true);
  assert.equal(isValidGSTIN('INVALID123'), false);
});

test('Template fallback supports English and Hinglish', () => {
  const msg = generateTemplateReminder({
    clientName: 'Rahul Sharma',
    businessName: 'Studio K',
    invoiceNumber: 'INV-102',
    outstandingPaise: 1500000,
    dueDateISO: '2026-12-05',
    overdueDays: 10,
    language: 'hinglish',
    tone: 'friendly',
    previousReminderCount: 0,
    upiId: 'studiok@upi',
  });
  assert.ok(msg.includes('Rahul'));
  assert.ok(msg.includes('INV-102'));
  assert.ok(msg.includes('₹15,000'));
  assert.ok(msg.includes('studiok@upi'));
});

test('CSV export neutralizes formula injection', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  const csv = buildCsvString(['Name', 'Amount'], [['Kora, Labs', 15000]]);
  assert.equal(csv, 'Name,Amount\r\n"Kora, Labs",15000');
});

test('getNextInvoiceNumber increments numeric suffix', () => {
  assert.equal(getNextInvoiceNumber(sampleInvoices), 'INV-104');
});
