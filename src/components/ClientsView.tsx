import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Edit2,
  Plus,
  Search,
  Trash2,
  Mail,
  Phone,
  MapPin,
} from 'lucide-react';
import type { Client, Invoice, Payment, PlanEntitlements } from '../types/domain';
import { formatINR, getRemainingPaise } from '../utils/money';
import {
  calculateClientMetrics,
  formatShortDate,
  getDisplayStatus,
  isValidGSTIN,
  todayISODate,
} from '../utils/invoices';
import { Modal } from './ui/Modal';
import { InvoiceStatusText, ReliabilityText } from './ui/StatusText';
import { useToast } from './ui/Toast';

interface ClientsViewProps {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  entitlements: PlanEntitlements;
  selectedClientId: string | null;
  onSelectClient: (id: string | null) => void;
  onAddClient: (input: Omit<Client, 'id' | 'user_id' | 'created_at'>) => Promise<void> | void;
  onUpdateClient: (id: string, input: Omit<Client, 'id' | 'user_id' | 'created_at'>) => Promise<void> | void;
  onDeleteClient: (id: string) => Promise<void> | void;
  onDraftReminder: (invoiceId: string) => void;
  onOpenInvoice: (invoiceId: string) => void;
  onOpenUpgrade: () => void;
}

const EMPTY_FORM = {
  name: '',
  business_name: '',
  email: '',
  phone: '',
  address: '',
  gstin: '',
  notes: '',
};

export function ClientsView({
  clients,
  invoices,
  payments,
  entitlements,
  selectedClientId,
  onSelectClient,
  onAddClient,
  onUpdateClient,
  onDeleteClient,
  onDraftReminder,
  onOpenInvoice,
  onOpenUpgrade,
}: ClientsViewProps) {
  const { showToast } = useToast();
  const today = todayISODate();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'outstanding' | 'late' | 'reliable'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);

  const clientRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients
      .map((client) => ({
        client,
        metrics: calculateClientMetrics(client, invoices, payments, today),
      }))
      .filter(({ client, metrics }) => {
        if (filter === 'outstanding' && metrics.outstanding_paise <= 0) return false;
        if (filter === 'late' && metrics.reliability_label !== 'Frequently Late' && metrics.overdue_count === 0)
          return false;
        if (filter === 'reliable' && metrics.reliability_label !== 'Reliable') return false;
        if (!q) return true;
        return (
          client.name.toLowerCase().includes(q) ||
          client.business_name.toLowerCase().includes(q) ||
          client.email.toLowerCase().includes(q) ||
          client.phone.toLowerCase().includes(q) ||
          (client.gstin ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.metrics.outstanding_paise - a.metrics.outstanding_paise);
  }, [clients, invoices, payments, search, filter, today]);

  const atClientLimit =
    entitlements.max_clients !== null && clients.length >= entitlements.max_clients;

  function openCreateModal() {
    if (atClientLimit) {
      showToast(`Free plan includes up to ${entitlements.max_clients} clients. Upgrade to add more.`, 'info');
      onOpenUpgrade();
      return;
    }
    setEditingClient(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(client: Client) {
    setEditingClient(client);
    setForm({
      name: client.name,
      business_name: client.business_name,
      email: client.email,
      phone: client.phone,
      address: client.address,
      gstin: client.gstin ?? '',
      notes: client.notes ?? '',
    });
    setFormError('');
    setModalOpen(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Contact name is required.');
      return;
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (form.gstin.trim() && !isValidGSTIN(form.gstin)) {
      setFormError('GSTIN must follow the standard 15-character format (e.g., 27AABCK8812N1Z2).');
      return;
    }

    const payload = {
      name: form.name.trim(),
      business_name: form.business_name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      address: form.address.trim(),
      gstin: form.gstin.trim().toUpperCase(),
      notes: form.notes.trim(),
    };

    setSaving(true);
    try {
      if (editingClient) {
        await onUpdateClient(editingClient.id, payload);
        showToast('Client updated.');
      } else {
        await onAddClient(payload);
        showToast('Client added.');
      }
      setModalOpen(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not save client.';
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete(client: Client) {
    if (deleting) return;
    const linkedInvoices = invoices.filter((i) => i.client_id === client.id);
    if (linkedInvoices.length > 0) {
      showToast(
        `Cannot delete ${client.business_name || client.name} while ${linkedInvoices.length} invoice(s) are linked to this client.`,
        'error'
      );
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      await onDeleteClient(client.id);
      if (selectedClientId === client.id) onSelectClient(null);
      setDeleteTarget(null);
      showToast('Client deleted.');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not delete client.', 'error');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const activeClient = selectedClientId
    ? clients.find((c) => c.id === selectedClientId) ?? null
    : null;

  if (activeClient) {
    const cm = calculateClientMetrics(activeClient, invoices, payments, today);
    const clientInvoices = invoices
      .filter((i) => i.client_id === activeClient.id)
      .sort((a, b) => b.issue_date.localeCompare(a.issue_date));

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onSelectClient(null)}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#64748B] hover:text-[#111827]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Clients
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openEditModal(activeClient)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#111827]"
            >
              <Edit2 className="w-3.5 h-3.5" />
              Edit client
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(activeClient)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-xs font-semibold text-[#DC2626]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>

        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#111827]">
                {activeClient.business_name || activeClient.name}
              </h2>
              <p className="mt-1 text-sm text-[#64748B]">
                Contact: {activeClient.name}
                {activeClient.gstin ? ` · GSTIN ${activeClient.gstin}` : ''}
                {` · Added ${formatShortDate(activeClient.created_at)}`}
              </p>
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-[#64748B]">
                {activeClient.email ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5" />
                    {activeClient.email}
                  </span>
                ) : null}
                {activeClient.phone ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" />
                    {activeClient.phone}
                  </span>
                ) : null}
                {activeClient.address ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    {activeClient.address}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="md:text-right">
              <p className="text-xs font-medium text-[#64748B]">Internal payment pattern</p>
              <div className="mt-1">
                <ReliabilityText label={cm.reliability_label} />
              </div>
              <p className="mt-1 text-xs text-[#64748B] max-w-xs">{cm.reliability_note}</p>
            </div>
          </div>

          {activeClient.notes ? (
            <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-[#64748B]">
              <span className="font-semibold text-[#111827]">Notes: </span>
              {activeClient.notes}
            </div>
          ) : null}
        </section>

        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs font-medium text-[#64748B]">Total Billed</p>
            <p className="mt-1.5 font-mono text-xl font-semibold text-[#111827] tabular-nums">
              {formatINR(cm.total_billed_paise)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs font-medium text-[#64748B]">Total Collected</p>
            <p className="mt-1.5 font-mono text-xl font-semibold text-[#16A34A] tabular-nums">
              {formatINR(cm.total_collected_paise)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs font-medium text-[#64748B]">Outstanding</p>
            <p className="mt-1.5 font-mono text-xl font-semibold text-[#DC2626] tabular-nums">
              {formatINR(cm.outstanding_paise)}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs font-medium text-[#64748B]">Avg Payment Delay</p>
            <p className="mt-1.5 font-mono text-xl font-semibold text-[#111827] tabular-nums">
              {cm.average_delay_days !== null ? `${cm.average_delay_days} days` : '—'}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              {cm.on_time_percentage !== null
                ? `${cm.on_time_percentage}% on time · Avg ${cm.average_days_to_payment ?? '—'}d to pay`
                : 'No evaluated history'}
            </p>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-[#111827]">Invoice History</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Internal reliability indicator reflects only this recorded invoice history, not an external credit score.
            </p>
          </div>
          {clientInvoices.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#64748B]">
              No invoices recorded for this client yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-medium text-[#64748B]">
                  <tr>
                    <th className="py-3 px-6">Invoice</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Balance</th>
                    <th className="py-3 px-4">Due date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clientInvoices.map((inv) => {
                    const st = getDisplayStatus(inv, today);
                    const rem = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-6 font-mono text-xs">
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(inv.id)}
                            className="text-[#4338CA] hover:underline"
                          >
                            {inv.invoice_number}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-[#111827] max-w-[240px] truncate">{inv.description}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">
                          {formatINR(inv.amount_paise)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">
                          {formatINR(rem)}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                          {formatShortDate(inv.due_date)}
                        </td>
                        <td className="py-3 px-4">
                          <InvoiceStatusText status={st} />
                        </td>
                        <td className="py-3 px-6 text-right whitespace-nowrap">
                          {st !== 'paid' && st !== 'draft' ? (
                            <button
                              type="button"
                              onClick={() => onDraftReminder(inv.id)}
                              className="text-xs font-semibold text-[#6941C6] hover:text-[#4338CA]"
                            >
                              Draft reminder
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenInvoice(inv.id)}
                              className="text-xs font-medium text-[#64748B] hover:text-[#111827]"
                            >
                              View
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <ClientFormModal
          open={modalOpen}
          editing={Boolean(editingClient)}
          saving={saving}
          form={form}
          error={formError}
          onChange={setForm}
          onClose={() => setModalOpen(false)}
          onSubmit={handleSave}
        />

        <Modal
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title="Delete client"
          maxWidthClass="max-w-sm"
        >
          <p className="text-sm text-[#64748B]">
            Are you sure you want to remove <strong className="text-[#111827]">{deleteTarget?.business_name || deleteTarget?.name}</strong>? Clients with linked invoices cannot be deleted to preserve financial history.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => deleteTarget && void confirmDelete(deleteTarget)}
              className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              {deleting ? 'Deleting…' : 'Delete client'}
            </button>
          </div>
        </Modal>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, company, GSTIN…"
              aria-label="Search clients"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'All'],
                ['outstanding', 'Outstanding'],
                ['late', 'Late'],
                ['reliable', 'Reliable'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === key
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
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Client
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {clientRows.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[#111827]">
              {clients.length === 0 ? 'No clients added yet' : 'No matching clients'}
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              {clients.length === 0
                ? 'Add your first client to track billing history and payment timing.'
                : 'Try adjusting your search query or filter.'}
            </p>
            {clients.length === 0 ? (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6941C6] text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Client
              </button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="py-3 px-6">Client</th>
                  <th className="py-3 px-4 text-right">Billed</th>
                  <th className="py-3 px-4 text-right">Collected</th>
                  <th className="py-3 px-4 text-right">Outstanding</th>
                  <th className="py-3 px-4 text-right">Avg delay</th>
                  <th className="py-3 px-4">History pattern</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clientRows.map(({ client, metrics }) => (
                  <tr key={client.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-6">
                      <button
                        type="button"
                        onClick={() => onSelectClient(client.id)}
                        className="font-medium text-[#111827] hover:text-[#6941C6] text-left block"
                      >
                        {client.business_name || client.name}
                      </button>
                      <span className="text-xs text-[#64748B]">
                        {client.name}
                        {client.email ? ` · ${client.email}` : ''}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827] whitespace-nowrap">
                      {formatINR(metrics.total_billed_paise)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#16A34A] whitespace-nowrap">
                      {formatINR(metrics.total_collected_paise)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#111827] whitespace-nowrap">
                      {formatINR(metrics.outstanding_paise)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                      {metrics.average_delay_days !== null ? `${metrics.average_delay_days}d` : '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <ReliabilityText label={metrics.reliability_label} />
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openEditModal(client)}
                          aria-label={`Edit ${client.business_name || client.name}`}
                          className="text-[#64748B] hover:text-[#111827]"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(client)}
                          aria-label={`Delete ${client.business_name || client.name}`}
                          className="text-[#64748B] hover:text-[#DC2626]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ClientFormModal
        open={modalOpen}
        editing={Boolean(editingClient)}
        saving={saving}
        form={form}
        error={formError}
        onChange={setForm}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSave}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete client"
        maxWidthClass="max-w-sm"
      >
        <p className="text-sm text-[#64748B]">
          Remove <strong className="text-[#111827]">{deleteTarget?.business_name || deleteTarget?.name}</strong> from your directory? Clients with linked invoices cannot be deleted.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#111827]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => deleteTarget && void confirmDelete(deleteTarget)}
            className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
          >
            {deleting ? 'Deleting…' : 'Delete client'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

interface ClientFormModalProps {
  open: boolean;
  editing: boolean;
  saving: boolean;
  form: typeof EMPTY_FORM;
  error: string;
  onChange: (next: typeof EMPTY_FORM) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
}

function ClientFormModal({
  open,
  editing,
  saving,
  form,
  error,
  onChange,
  onClose,
  onSubmit,
}: ClientFormModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit client' : 'Add client'}
      subtitle="Each client is isolated to your workspace account."
    >
      <form onSubmit={onSubmit} className="space-y-4">
        {error ? (
          <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-[#DC2626]">
            {error}
          </div>
        ) : null}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cli-name" className="block text-xs font-medium text-[#111827] mb-1">
              Contact name *
            </label>
            <input
              id="cli-name"
              type="text"
              value={form.name}
              onChange={(e) => onChange({ ...form, name: e.target.value })}
              placeholder="Rahul Mehta"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
              required
            />
          </div>
          <div>
            <label htmlFor="cli-business" className="block text-xs font-medium text-[#111827] mb-1">
              Business name
            </label>
            <input
              id="cli-business"
              type="text"
              value={form.business_name}
              onChange={(e) => onChange({ ...form, business_name: e.target.value })}
              placeholder="Kora Wellness Pvt Ltd"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cli-email" className="block text-xs font-medium text-[#111827] mb-1">
              Email
            </label>
            <input
              id="cli-email"
              type="email"
              value={form.email}
              onChange={(e) => onChange({ ...form, email: e.target.value })}
              placeholder="rahul@company.in"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>
          <div>
            <label htmlFor="cli-phone" className="block text-xs font-medium text-[#111827] mb-1">
              Phone (WhatsApp)
            </label>
            <input
              id="cli-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => onChange({ ...form, phone: e.target.value })}
              placeholder="+91 98765 43210"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cli-gstin" className="block text-xs font-medium text-[#111827] mb-1">
              GSTIN (optional)
            </label>
            <input
              id="cli-gstin"
              type="text"
              value={form.gstin}
              onChange={(e) => onChange({ ...form, gstin: e.target.value.toUpperCase() })}
              placeholder="27AABCK8812N1Z2"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>
          <div>
            <label htmlFor="cli-address" className="block text-xs font-medium text-[#111827] mb-1">
              Billing address
            </label>
            <input
              id="cli-address"
              type="text"
              value={form.address}
              onChange={(e) => onChange({ ...form, address: e.target.value })}
              placeholder="Lower Parel, Mumbai"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="cli-notes" className="block text-xs font-medium text-[#111827] mb-1">
            Follow-up notes
          </label>
          <textarea
            id="cli-notes"
            rows={2}
            value={form.notes}
            onChange={(e) => onChange({ ...form, notes: e.target.value })}
            placeholder="Preferred payout day, accounts contact, PO requirements…"
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#111827]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-xs font-semibold disabled:opacity-60"
          >
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add client'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
