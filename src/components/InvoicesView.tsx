import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit2,
  IndianRupee,
  MessageSquare,
  Plus,
  Printer,
  Search,
  Trash2,
  ArrowUpDown,
} from 'lucide-react';
import type {
  Client,
  Invoice,
  InvoiceDisplayStatus,
  InvoiceStoredStatus,
  Payment,
  PaymentMethod,
  PlanEntitlements,
  Profile,
} from '../types/domain';
import {
  formatINR,
  getRemainingPaise,
  paiseToRupeeInput,
  parseRupeesToPaise,
} from '../utils/money';
import {
  formatShortDate,
  getDaysOverdue,
  getDisplayStatus,
  getNextInvoiceNumber,
  todayISODate,
} from '../utils/invoices';
import { Modal } from './ui/Modal';
import { InvoiceStatusText, methodLabel } from './ui/StatusText';
import { useToast } from './ui/Toast';

interface InvoicesViewProps {
  profile: Profile;
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  entitlements: PlanEntitlements;
  openCreateTrigger: number;
  selectedInvoiceId: string | null;
  onSelectInvoice: (id: string | null) => void;
  onCreateInvoice: (input: {
    client_id: string;
    invoice_number: string;
    description: string;
    amount_paise: number;
    issue_date: string;
    due_date: string;
    status: InvoiceStoredStatus;
    notes?: string;
  }) => Promise<void> | void;
  onUpdateInvoice: (
    id: string,
    input: {
      client_id: string;
      invoice_number: string;
      description: string;
      amount_paise: number;
      issue_date: string;
      due_date: string;
      status: InvoiceStoredStatus;
      notes?: string;
    }
  ) => Promise<void> | void;
  onDeleteDraftInvoice: (id: string) => Promise<void> | void;
  onRecordPayment: (input: {
    invoice_id: string;
    amount_paise: number;
    payment_date: string;
    payment_method: PaymentMethod;
    reference?: string;
    notes?: string;
  }) => Promise<void> | void;
  onDraftReminder: (invoiceId: string) => void;
  onOpenUpgrade: () => void;
}

export function InvoicesView({
  profile,
  clients,
  invoices,
  payments,
  entitlements,
  openCreateTrigger,
  selectedInvoiceId,
  onSelectInvoice,
  onCreateInvoice,
  onUpdateInvoice,
  onDeleteDraftInvoice,
  onRecordPayment,
  onDraftReminder,
  onOpenUpgrade,
}: InvoicesViewProps) {
  const { showToast } = useToast();
  const today = todayISODate();
  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceDisplayStatus>('all');
  const [sortAsc, setSortAsc] = useState(true);

  // Invoice create/edit modal state
  const [lastTrigger, setLastTrigger] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [form, setForm] = useState({
    client_id: '',
    invoice_number: '',
    description: '',
    amount_rupees: '',
    issue_date: today,
    due_date: today,
    status: 'sent' as InvoiceStoredStatus,
    notes: '',
  });
  const [formError, setFormError] = useState('');
  const [savingInvoice, setSavingInvoice] = useState(false);

  // Payment recording modal state
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount_rupees: '',
    payment_date: today,
    payment_method: 'upi' as PaymentMethod,
    reference: '',
    notes: '',
  });
  const [paymentError, setPaymentError] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Open create modal when top-bar "+ Add Invoice" triggers
  useEffect(() => {
    if (openCreateTrigger !== lastTrigger) {
      setLastTrigger(openCreateTrigger);
      if (openCreateTrigger > 0) {
        openNewInvoiceModal();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateTrigger, lastTrigger]);

  function getActiveInvoiceCount() {
    return invoices.filter((i) => getDisplayStatus(i, today) !== 'paid').length;
  }

  function openNewInvoiceModal() {
    const activeCount = getActiveInvoiceCount();
    if (entitlements.max_active_invoices !== null && activeCount >= entitlements.max_active_invoices) {
      showToast(
        `Free plan supports up to ${entitlements.max_active_invoices} active invoices. Upgrade to add more.`,
        'info'
      );
      onOpenUpgrade();
      return;
    }
    const defaultDue = new Date();
    defaultDue.setDate(defaultDue.getDate() + 14);
    const dueISO = todayISODate(defaultDue);
    setEditingInvoice(null);
    setForm({
      client_id: clients[0]?.id ?? '',
      invoice_number: getNextInvoiceNumber(invoices),
      description: '',
      amount_rupees: '',
      issue_date: today,
      due_date: dueISO,
      status: 'sent',
      notes: '',
    });
    setFormError('');
    setFormOpen(true);
  }

  function openEditInvoiceModal(inv: Invoice) {
    setEditingInvoice(inv);
    setForm({
      client_id: inv.client_id,
      invoice_number: inv.invoice_number,
      description: inv.description,
      amount_rupees: paiseToRupeeInput(inv.amount_paise),
      issue_date: inv.issue_date,
      due_date: inv.due_date,
      status: inv.status,
      notes: inv.notes ?? '',
    });
    setFormError('');
    setFormOpen(true);
  }

  async function handleSaveInvoice(e: FormEvent) {
    e.preventDefault();
    if (savingInvoice) return;
    setFormError('');

    if (!form.client_id) {
      setFormError('Select a client before creating an invoice.');
      return;
    }
    if (!form.invoice_number.trim()) {
      setFormError('Invoice number is required.');
      return;
    }
    const duplicate = invoices.find(
      (i) =>
        i.invoice_number.toLowerCase() === form.invoice_number.trim().toLowerCase() &&
        i.id !== editingInvoice?.id
    );
    if (duplicate) {
      setFormError(`Invoice number "${form.invoice_number.trim()}" already exists.`);
      return;
    }
    const amountPaise = parseRupeesToPaise(form.amount_rupees);
    if (amountPaise === null) {
      setFormError('Enter a valid positive amount in INR (up to 2 decimal places).');
      return;
    }
    if (editingInvoice && amountPaise < editingInvoice.paid_amount_paise) {
      setFormError(
        `Amount cannot be less than already recorded payments (${formatINR(editingInvoice.paid_amount_paise)}).`
      );
      return;
    }
    if (!form.issue_date || !form.due_date || form.due_date < form.issue_date) {
      setFormError('Due date must be on or after the issue date.');
      return;
    }
    const existingPaidPaise = editingInvoice?.paid_amount_paise ?? 0;
    if (form.status === 'partially_paid' && existingPaidPaise === 0) {
      setFormError(
        'Cannot save as Partially Paid with ₹0 recorded. Create the invoice as Sent/Pending and use Record Payment.'
      );
      return;
    }
    if (form.status === 'draft' && existingPaidPaise > 0) {
      setFormError('Cannot revert an invoice with recorded payments back to Draft.');
      return;
    }

    const payload = {
      client_id: form.client_id,
      invoice_number: form.invoice_number.trim(),
      description: form.description.trim() || 'Professional services',
      amount_paise: amountPaise,
      issue_date: form.issue_date,
      due_date: form.due_date,
      status: form.status,
      notes: form.notes.trim(),
    };

    setSavingInvoice(true);
    try {
      if (editingInvoice) {
        await onUpdateInvoice(editingInvoice.id, payload);
        showToast(`Invoice ${payload.invoice_number} updated.`);
      } else {
        await onCreateInvoice(payload);
        showToast(`Invoice ${payload.invoice_number} created.`);
      }
      setFormOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not save invoice.';
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSavingInvoice(false);
    }
  }

  function openPaymentModal(inv: Invoice, prefillFull?: boolean) {
    const remaining = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
    setPaymentInvoice(inv);
    setPaymentForm({
      amount_rupees: prefillFull ? paiseToRupeeInput(remaining) : '',
      payment_date: today,
      payment_method: 'upi',
      reference: '',
      notes: '',
    });
    setPaymentError('');
  }

  async function handleSavePayment(e: FormEvent) {
    e.preventDefault();
    if (!paymentInvoice || savingPayment) return;
    setPaymentError('');
    const amountPaise = parseRupeesToPaise(paymentForm.amount_rupees);
    if (amountPaise === null) {
      setPaymentError('Enter a valid positive payment amount in INR.');
      return;
    }
    const remaining = getRemainingPaise(paymentInvoice.amount_paise, paymentInvoice.paid_amount_paise);
    if (amountPaise > remaining) {
      setPaymentError(`Payment exceeds remaining balance of ${formatINR(remaining)}.`);
      return;
    }
    setSavingPayment(true);
    try {
      await onRecordPayment({
        invoice_id: paymentInvoice.id,
        amount_paise: amountPaise,
        payment_date: paymentForm.payment_date || today,
        payment_method: paymentForm.payment_method,
        reference: paymentForm.reference.trim(),
        notes: paymentForm.notes.trim(),
      });
      showToast(`Recorded ${formatINR(amountPaise)} for ${paymentInvoice.invoice_number}.`);
      setPaymentInvoice(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not record payment.';
      setPaymentError(msg);
      showToast(msg, 'error');
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleDeleteDraft(inv: Invoice) {
    try {
      await onDeleteDraftInvoice(inv.id);
      showToast(`Draft ${inv.invoice_number} deleted.`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not delete draft.', 'error');
    }
  }

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices
      .filter((inv) => {
        const displayStatus = getDisplayStatus(inv, today);
        if (statusFilter !== 'all' && displayStatus !== statusFilter) return false;
        if (!q) return true;
        const client = clientMap.get(inv.client_id);
        return (
          inv.invoice_number.toLowerCase().includes(q) ||
          inv.description.toLowerCase().includes(q) ||
          (client?.name ?? '').toLowerCase().includes(q) ||
          (client?.business_name ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        sortAsc ? a.due_date.localeCompare(b.due_date) : b.due_date.localeCompare(a.due_date)
      );
  }, [invoices, statusFilter, search, sortAsc, clientMap, today]);

  const activeDetailInvoice = selectedInvoiceId
    ? invoices.find((i) => i.id === selectedInvoiceId) ?? null
    : null;
  const activeDetailClient = activeDetailInvoice
    ? clientMap.get(activeDetailInvoice.client_id) ?? null
    : null;
  const activeDetailPayments = activeDetailInvoice
    ? payments
        .filter((p) => p.invoice_id === activeDetailInvoice.id)
        .sort((a, b) => b.payment_date.localeCompare(a.payment_date))
    : [];

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice # or client…"
              aria-label="Search invoices"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                ['all', 'All'],
                ['overdue', 'Overdue'],
                ['pending', 'Pending'],
                ['partially_paid', 'Partial'],
                ['sent', 'Sent'],
                ['paid', 'Paid'],
                ['draft', 'Draft'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === key
                    ? 'bg-white text-[#111827] shadow-sm'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openNewInvoiceModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Invoice
        </button>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filteredInvoices.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[#111827]">
              {invoices.length === 0 ? 'No invoices yet' : 'No invoices match this filter'}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              {invoices.length === 0
                ? 'Create an invoice in integer paise to start tracking balances and follow-ups.'
                : 'Try clearing the search query or changing the status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="py-3 px-6">Invoice</th>
                  <th className="py-3 px-4">Client</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => setSortAsc((v) => !v)}
                      className="inline-flex items-center gap-1 hover:text-[#111827]"
                    >
                      Due date
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInvoices.map((inv) => {
                  const client = clientMap.get(inv.client_id);
                  const status = getDisplayStatus(inv, today);
                  const remaining = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
                  const overdueDays = getDaysOverdue(inv, today);

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-6 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectInvoice(inv.id)}
                          className="font-mono text-xs font-semibold text-[#4338CA] hover:underline block"
                        >
                          {inv.invoice_number}
                        </button>
                        <span className="text-xs text-[#64748B] truncate max-w-[180px] block">
                          {inv.description}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#111827] whitespace-nowrap">
                        {client?.business_name || client?.name || 'Unknown'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                        {formatINR(inv.amount_paise)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#111827] whitespace-nowrap">
                        {formatINR(remaining)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <span className="text-[#64748B] tabular-nums">{formatShortDate(inv.due_date)}</span>
                        {overdueDays > 0 ? (
                          <span className="block text-[11px] font-semibold text-[#DC2626] tabular-nums">
                            {overdueDays}d overdue
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <InvoiceStatusText status={status} />
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          {status !== 'paid' && status !== 'draft' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openPaymentModal(inv, false)}
                                title="Record payment"
                                className="text-xs font-semibold text-[#16A34A] hover:underline"
                              >
                                Record pay
                              </button>
                              <button
                                type="button"
                                onClick={() => onDraftReminder(inv.id)}
                                title="Draft reminder"
                                aria-label={`Draft reminder for ${inv.invoice_number}`}
                                className="text-[#6941C6] hover:text-[#4338CA]"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => openEditInvoiceModal(inv)}
                            aria-label={`Edit ${inv.invoice_number}`}
                            className="text-[#64748B] hover:text-[#111827]"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {inv.status === 'draft' ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteDraft(inv)}
                              aria-label={`Delete draft ${inv.invoice_number}`}
                              className="text-[#64748B] hover:text-[#DC2626]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Invoice Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingInvoice ? `Edit ${editingInvoice.invoice_number}` : 'Create invoice'}
        subtitle="Monetary values are stored in integer paise for exact INR calculation."
      >
        <form onSubmit={handleSaveInvoice} className="space-y-4">
          {formError ? (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-[#DC2626]">
              {formError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="inv-client" className="block text-xs font-medium text-[#111827] mb-1">
                Client *
              </label>
              <select
                id="inv-client"
                value={form.client_id}
                onChange={(e) => setForm({ ...form, client_id: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                required
              >
                <option value="">Select client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.business_name || c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="inv-number" className="block text-xs font-medium text-[#111827] mb-1">
                Invoice number *
              </label>
              <input
                id="inv-number"
                type="text"
                value={form.invoice_number}
                onChange={(e) => setForm({ ...form, invoice_number: e.target.value })}
                placeholder="INV-111"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="inv-desc" className="block text-xs font-medium text-[#111827] mb-1">
              Description *
            </label>
            <input
              id="inv-desc"
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Website Design & Development Retainer"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="inv-amount" className="block text-xs font-medium text-[#111827] mb-1">
                Amount in INR *
              </label>
              <div className="relative">
                <IndianRupee className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="inv-amount"
                  type="text"
                  inputMode="decimal"
                  value={form.amount_rupees}
                  onChange={(e) => setForm({ ...form, amount_rupees: e.target.value })}
                  placeholder="25000"
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="inv-status" className="block text-xs font-medium text-[#111827] mb-1">
                Payment status
              </label>
              <select
                id="inv-status"
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as InvoiceStoredStatus })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
              >
                <option
                  value="draft"
                  disabled={Boolean(editingInvoice && editingInvoice.paid_amount_paise > 0)}
                >
                  Draft
                </option>
                <option value="sent">Sent</option>
                <option value="pending">Pending</option>
                <option
                  value="partially_paid"
                  disabled={(editingInvoice?.paid_amount_paise ?? 0) === 0}
                >
                  Partially Paid
                </option>
                <option value="paid">Paid</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="inv-issue" className="block text-xs font-medium text-[#111827] mb-1">
                Issue date *
              </label>
              <input
                id="inv-issue"
                type="date"
                value={form.issue_date}
                onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                required
              />
            </div>
            <div>
              <label htmlFor="inv-due" className="block text-xs font-medium text-[#111827] mb-1">
                Due date *
              </label>
              <input
                id="inv-due"
                type="date"
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="inv-notes" className="block text-xs font-medium text-[#111827] mb-1">
              Notes / PO reference
            </label>
            <textarea
              id="inv-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Milestone terms, PO number, or payment notes…"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingInvoice}
              className="px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-xs font-semibold disabled:opacity-60"
            >
              {savingInvoice ? 'Saving…' : editingInvoice ? 'Save changes' : 'Create invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(paymentInvoice)}
        onClose={() => setPaymentInvoice(null)}
        title={`Record payment · ${paymentInvoice?.invoice_number ?? ''}`}
        subtitle={
          paymentInvoice
            ? `Remaining balance: ${formatINR(
                getRemainingPaise(paymentInvoice.amount_paise, paymentInvoice.paid_amount_paise)
              )}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSavePayment} className="space-y-4">
          {paymentError ? (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-[#DC2626]">
              {paymentError}
            </div>
          ) : null}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="pay-amount" className="block text-xs font-medium text-[#111827]">
                Amount received (INR) *
              </label>
              {paymentInvoice ? (
                <button
                  type="button"
                  onClick={() =>
                    setPaymentForm({
                      ...paymentForm,
                      amount_rupees: paiseToRupeeInput(
                        getRemainingPaise(
                          paymentInvoice.amount_paise,
                          paymentInvoice.paid_amount_paise
                        )
                      ),
                    })
                  }
                  className="text-xs font-semibold text-[#6941C6] hover:text-[#4338CA]"
                >
                  Fill full balance
                </button>
              ) : null}
            </div>
            <input
              id="pay-amount"
              type="text"
              inputMode="decimal"
              value={paymentForm.amount_rupees}
              onChange={(e) => setPaymentForm({ ...paymentForm, amount_rupees: e.target.value })}
              placeholder="10000"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-date" className="block text-xs font-medium text-[#111827] mb-1">
                Payment date *
              </label>
              <input
                id="pay-date"
                type="date"
                value={paymentForm.payment_date}
                onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                required
              />
            </div>
            <div>
              <label htmlFor="pay-method" className="block text-xs font-medium text-[#111827] mb-1">
                Method
              </label>
              <select
                id="pay-method"
                value={paymentForm.payment_method}
                onChange={(e) =>
                  setPaymentForm({
                    ...paymentForm,
                    payment_method: e.target.value as PaymentMethod,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
              >
                <option value="upi">UPI</option>
                <option value="neft">NEFT</option>
                <option value="rtgs">RTGS</option>
                <option value="imps">IMPS</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="cash">Cash</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="pay-ref" className="block text-xs font-medium text-[#111827] mb-1">
              UTR / transaction reference
            </label>
            <input
              id="pay-ref"
              type="text"
              value={paymentForm.reference}
              onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
              placeholder="UPI/631209874421"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPaymentInvoice(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPayment}
              className="px-4 py-2 rounded-lg bg-[#16A34A] hover:bg-green-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              {savingPayment ? 'Saving…' : 'Save payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Invoice Details & Print/PDF Modal */}
      <Modal
        open={Boolean(activeDetailInvoice)}
        onClose={() => onSelectInvoice(null)}
        title={`Invoice ${activeDetailInvoice?.invoice_number ?? ''}`}
        maxWidthClass="max-w-2xl"
        printable
      >
        {activeDetailInvoice ? (
          <div className="space-y-6">
            <div className="print-invoice-surface border border-slate-200 rounded-xl p-6 bg-white">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#111827]">
                    {profile.business_name}
                  </h3>
                  {profile.address ? (
                    <p className="text-xs text-[#64748B] mt-0.5">{profile.address}</p>
                  ) : null}
                  {profile.gstin ? (
                    <p className="text-xs text-[#64748B] font-mono mt-0.5">
                      GSTIN: {profile.gstin}
                    </p>
                  ) : null}
                </div>
                <div className="text-right">
                  <p className="font-mono text-sm font-semibold text-[#111827]">
                    {activeDetailInvoice.invoice_number}
                  </p>
                  <div className="mt-1 flex justify-end">
                    <InvoiceStatusText status={getDisplayStatus(activeDetailInvoice, today)} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-b border-slate-200 text-sm">
                <div>
                  <p className="text-xs font-medium text-[#64748B]">Billed to</p>
                  <p className="mt-1 font-semibold text-[#111827]">
                    {activeDetailClient?.business_name || activeDetailClient?.name || 'Client'}
                  </p>
                  <p className="text-xs text-[#64748B]">{activeDetailClient?.name}</p>
                  {activeDetailClient?.address ? (
                    <p className="text-xs text-[#64748B]">{activeDetailClient.address}</p>
                  ) : null}
                  {activeDetailClient?.gstin ? (
                    <p className="text-xs font-mono text-[#64748B] mt-0.5">
                      GSTIN: {activeDetailClient.gstin}
                    </p>
                  ) : null}
                </div>
                <div className="sm:text-right text-xs text-[#64748B] space-y-1">
                  <p>
                    Issue date:{' '}
                    <span className="text-[#111827] font-medium tabular-nums">
                      {formatShortDate(activeDetailInvoice.issue_date)}
                    </span>
                  </p>
                  <p>
                    Due date:{' '}
                    <span className="text-[#111827] font-medium tabular-nums">
                      {formatShortDate(activeDetailInvoice.due_date)}
                    </span>
                  </p>
                  {profile.upi_id ? (
                    <p>
                      UPI:{' '}
                      <span className="text-[#111827] font-mono">{profile.upi_id}</span>
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="py-5 border-b border-slate-200">
                <div className="flex items-start justify-between gap-4 text-sm">
                  <span className="text-[#111827]">{activeDetailInvoice.description}</span>
                  <span className="font-mono font-semibold text-[#111827] tabular-nums shrink-0">
                    {formatINR(activeDetailInvoice.amount_paise, { decimals: true })}
                  </span>
                </div>
                {activeDetailInvoice.notes ? (
                  <p className="mt-2 text-xs text-[#64748B]">{activeDetailInvoice.notes}</p>
                ) : null}
              </div>

              <div className="pt-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-[#64748B]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(activeDetailInvoice.amount_paise, { decimals: true })}
                  </span>
                </div>
                <div className="flex justify-between text-[#16A34A]">
                  <span>Paid</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(activeDetailInvoice.paid_amount_paise, { decimals: true })}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-100 font-semibold text-[#111827]">
                  <span>Balance due</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(
                      getRemainingPaise(
                        activeDetailInvoice.amount_paise,
                        activeDetailInvoice.paid_amount_paise
                      ),
                      { decimals: true }
                    )}
                  </span>
                </div>
              </div>
            </div>

            {activeDetailPayments.length > 0 ? (
              <div>
                <h4 className="text-xs font-semibold text-[#64748B] mb-2">Payment ledger</h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
                  {activeDetailPayments.map((p) => (
                    <div key={p.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-medium text-[#111827]">{methodLabel(p.payment_method)}</span>
                        {p.reference ? (
                          <span className="text-[#64748B] font-mono"> · {p.reference}</span>
                        ) : null}
                        <span className="text-[#64748B] block">{formatShortDate(p.payment_date)}</span>
                      </div>
                      <span className="font-mono font-semibold text-[#16A34A] tabular-nums">
                        +{formatINR(p.amount_paise)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#111827]"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {getDisplayStatus(activeDetailInvoice, today) !== 'paid' &&
                getDisplayStatus(activeDetailInvoice, today) !== 'draft' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const inv = activeDetailInvoice;
                        onSelectInvoice(null);
                        openPaymentModal(inv, true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 text-[#16A34A] hover:bg-emerald-50 text-xs font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark as paid
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const id = activeDetailInvoice.id;
                        onSelectInvoice(null);
                        onDraftReminder(id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-xs font-semibold"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      AI Reminder
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
