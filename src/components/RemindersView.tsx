import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Save,
  Send,
  AlertCircle,
  Lock,
} from 'lucide-react';
import type {
  Client,
  Invoice,
  PlanEntitlements,
  Profile,
  Reminder,
  ReminderChannel,
  ReminderLanguage,
  ReminderStatus,
  ReminderTone,
} from '../types/domain';
import { formatINR, getRemainingPaise } from '../utils/money';
import {
  buildWhatsAppUrl,
  formatShortDate,
  getDaysOverdue,
  getDisplayStatus,
  todayISODate,
} from '../utils/invoices';
import { generateTemplateReminder } from '../utils/reminderTemplates';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { toneLabel } from './ui/StatusText';
import { useToast } from './ui/Toast';

interface RemindersViewProps {
  profile: Profile;
  clients: Client[];
  invoices: Invoice[];
  reminders: Reminder[];
  entitlements: PlanEntitlements;
  initialInvoiceId: string | null;
  onSaveReminder: (input: {
    invoice_id: string;
    client_id: string;
    message: string;
    language: ReminderLanguage;
    tone: ReminderTone;
    channel: ReminderChannel;
    status: ReminderStatus;
    source: 'gemini' | 'template';
  }) => Promise<void> | void;
  onMarkReminderSent: (id: string) => Promise<void> | void;
  onOpenUpgrade: () => void;
}

export function RemindersView({
  profile,
  clients,
  invoices,
  reminders,
  entitlements,
  initialInvoiceId,
  onSaveReminder,
  onMarkReminderSent,
  onOpenUpgrade,
}: RemindersViewProps) {
  const { showToast } = useToast();
  const today = todayISODate();
  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const openInvoices = useMemo(
    () =>
      invoices
        .filter((inv) => {
          const st = getDisplayStatus(inv, today);
          return st !== 'paid' && st !== 'draft';
        })
        .sort((a, b) => getDaysOverdue(b, today) - getDaysOverdue(a, today)),
    [invoices, today]
  );

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    initialInvoiceId && openInvoices.some((i) => i.id === initialInvoiceId)
      ? initialInvoiceId
      : openInvoices[0]?.id ?? ''
  );
  const [language, setLanguage] = useState<ReminderLanguage>('english');
  const [tone, setTone] = useState<ReminderTone>('polite_firm');
  const [channel, setChannel] = useState<ReminderChannel>('whatsapp');
  const [message, setMessage] = useState('');
  const [source, setSource] = useState<'gemini' | 'template' | null>(null);
  const [warning, setWarning] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialInvoiceId && openInvoices.some((i) => i.id === initialInvoiceId)) {
      setSelectedInvoiceId(initialInvoiceId);
    }
  }, [initialInvoiceId, openInvoices]);

  const selectedInvoice = openInvoices.find((i) => i.id === selectedInvoiceId) ?? null;
  const selectedClient = selectedInvoice ? clientMap.get(selectedInvoice.client_id) ?? null : null;

  const previousForInvoice = useMemo(
    () =>
      selectedInvoice
        ? reminders
            .filter((r) => r.invoice_id === selectedInvoice.id)
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
        : [],
    [reminders, selectedInvoice]
  );

  const remainingPaise = selectedInvoice
    ? getRemainingPaise(selectedInvoice.amount_paise, selectedInvoice.paid_amount_paise)
    : 0;
  const overdueDays = selectedInvoice ? getDaysOverdue(selectedInvoice, today) : 0;

  async function handleGenerate(useTemplateOnly = false) {
    if (!selectedInvoice || !selectedClient) return;
    setWarning('');

    if (language === 'hinglish' && !entitlements.hinglish_support) {
      showToast('Hinglish reminders require the Pro or Agency plan.', 'info');
      onOpenUpgrade();
      return;
    }

    if (useTemplateOnly || !entitlements.ai_reminders) {
      const text = generateTemplateReminder({
        clientName: selectedClient.name,
        businessName: profile.business_name,
        invoiceNumber: selectedInvoice.invoice_number,
        outstandingPaise: remainingPaise,
        dueDateISO: selectedInvoice.due_date,
        overdueDays,
        language,
        tone,
        previousReminderCount: previousForInvoice.length,
        upiId: profile.upi_id,
      });
      setMessage(text);
      setSource('template');
      if (!entitlements.ai_reminders && !useTemplateOnly) {
        setWarning('AI generation is included on Pro and Agency plans. Using the deterministic template.');
      }
      return;
    }

    setGenerating(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    try {
      const lastRem = previousForInvoice[0];
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (isSupabaseConfigured && supabase) {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }
      const response = await fetch('/api/reminders/generate', {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          clientName: selectedClient.name,
          businessName: profile.business_name,
          invoiceNumber: selectedInvoice.invoice_number,
          outstandingPaise: remainingPaise,
          dueDateISO: selectedInvoice.due_date,
          overdueDays,
          language,
          tone,
          previousReminderCount: previousForInvoice.length,
          previousReminderSummary: lastRem
            ? `Last sent/prepared on ${formatShortDate(lastRem.created_at)} (${toneLabel(lastRem.tone)}, ${lastRem.language})`
            : undefined,
          upiId: profile.upi_id || undefined,
          notes: selectedInvoice.notes || undefined,
        }),
      });

      const payload = (await response.json()) as {
        message?: string;
        source?: 'gemini' | 'template';
        warning?: string;
        error?: string;
      };

      if (!response.ok && !payload.message) {
        throw new Error(payload.error || 'Could not generate reminder.');
      }

      if (payload.message) {
        setMessage(payload.message);
        setSource(payload.source ?? 'template');
        if (payload.warning) {
          setWarning(payload.warning);
        }
        showToast(
          payload.source === 'gemini'
            ? 'AI reminder drafted with Gemini.'
            : 'Drafted using deterministic template fallback.'
        );
      }
    } catch (err: unknown) {
      const fallback = generateTemplateReminder({
        clientName: selectedClient.name,
        businessName: profile.business_name,
        invoiceNumber: selectedInvoice.invoice_number,
        outstandingPaise: remainingPaise,
        dueDateISO: selectedInvoice.due_date,
        overdueDays,
        language,
        tone,
        previousReminderCount: previousForInvoice.length,
        upiId: profile.upi_id,
      });
      setMessage(fallback);
      setSource('template');
      setWarning(
        err instanceof Error && err.name === 'AbortError'
          ? 'AI request timed out. Showing deterministic template fallback.'
          : err instanceof Error
          ? `${err.message} Showing deterministic template fallback.`
          : 'AI service unavailable. Showing deterministic template fallback.'
      );
    } finally {
      window.clearTimeout(timer);
      setGenerating(false);
    }
  }

  async function handleCopy() {
    if (!message.trim()) return;
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      showToast('Message copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Select the message text and copy manually.', 'info');
    }
  }

  async function handleSave(status: ReminderStatus) {
    if (!selectedInvoice || !selectedClient || !message.trim()) {
      showToast('Generate or write a reminder message first.', 'error');
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      await onSaveReminder({
        invoice_id: selectedInvoice.id,
        client_id: selectedClient.id,
        message: message.trim(),
        language,
        tone,
        channel,
        status,
        source: source ?? 'template',
      });
      showToast(
        status === 'marked_sent'
          ? 'Reminder logged as manually marked sent.'
          : 'Reminder saved as prepared in history.'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not save reminder.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkSent(id: string) {
    try {
      await onMarkReminderSent(id);
      showToast('Reminder marked as sent.');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not update reminder status.',
        'error'
      );
    }
  }

  const whatsAppHref =
    selectedClient && message.trim()
      ? buildWhatsAppUrl(selectedClient.phone, message)
      : null;

  const sortedHistory = useMemo(
    () => [...reminders].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [reminders]
  );

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Composer */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">
              AI Payment Reminder Composer
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Generate personalized reminders in English or Hinglish. Nothing is ever sent without your review and explicit action.
            </p>
          </div>

          {openInvoices.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl">
              <p className="text-sm font-medium text-[#111827]">No open invoices need reminders</p>
              <p className="text-xs text-[#64748B] mt-1">
                All non-draft invoices are settled.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="rem-invoice" className="block text-xs font-medium text-[#111827] mb-1.5">
                    Select invoice &amp; client
                  </label>
                  <select
                    id="rem-invoice"
                    value={selectedInvoiceId}
                    onChange={(e) => {
                      setSelectedInvoiceId(e.target.value);
                      setMessage('');
                      setSource(null);
                      setWarning('');
                    }}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                  >
                    {openInvoices.map((inv) => {
                      const c = clientMap.get(inv.client_id);
                      const rem = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
                      const od = getDaysOverdue(inv, today);
                      return (
                        <option key={inv.id} value={inv.id}>
                          {inv.invoice_number} — {c?.business_name || c?.name || 'Client'} ({formatINR(rem)}
                          {od > 0 ? `, ${od}d overdue` : `, due ${formatShortDate(inv.due_date)}`})
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label htmlFor="rem-lang" className="block text-xs font-medium text-[#111827] mb-1.5">
                    Language
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setLanguage('english')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                        language === 'english'
                          ? 'bg-white text-[#111827] shadow-sm'
                          : 'text-[#64748B] hover:text-[#111827]'
                      }`}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!entitlements.hinglish_support) {
                          showToast('Hinglish reminders require Pro or Agency.', 'info');
                          onOpenUpgrade();
                          return;
                        }
                        setLanguage('hinglish');
                      }}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors inline-flex items-center justify-center gap-1 ${
                        language === 'hinglish'
                          ? 'bg-white text-[#111827] shadow-sm'
                          : 'text-[#64748B] hover:text-[#111827]'
                      }`}
                    >
                      {!entitlements.hinglish_support ? <Lock className="w-3 h-3" /> : null}
                      Hinglish
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="rem-channel" className="block text-xs font-medium text-[#111827] mb-1.5">
                    Channel
                  </label>
                  <select
                    id="rem-channel"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as ReminderChannel)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                  >
                    <option value="whatsapp">WhatsApp click-to-chat</option>
                    <option value="email">Email</option>
                    <option value="manual">Manual / Phone note</option>
                  </select>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[#111827] mb-1.5">Reminder tone</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      ['friendly', 'Friendly'],
                      ['professional', 'Professional'],
                      ['polite_firm', 'Polite but firm'],
                      ['urgent', 'Urgent'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTone(key)}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                        tone === key
                          ? 'border-[#6941C6] bg-[#6941C6]/5 text-[#6941C6]'
                          : 'border-slate-200 bg-white text-[#64748B] hover:text-[#111827]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Context passed to generator */}
              {selectedInvoice && selectedClient ? (
                <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-4 py-2.5 text-xs text-[#64748B] grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-x-4 gap-y-1.5">
                  <span>
                    Client: <strong className="text-[#111827]">{selectedClient.name.split(' ')[0]}</strong>
                  </span>
                  <span>
                    Balance: <strong className="font-mono text-[#111827] tabular-nums">{formatINR(remainingPaise)}</strong>
                  </span>
                  <span>
                    Due: <strong className="text-[#111827] tabular-nums">{formatShortDate(selectedInvoice.due_date)}</strong>
                  </span>
                  <span>
                    Overdue: <strong className={overdueDays > 0 ? 'text-[#DC2626]' : 'text-[#111827]'}>{overdueDays}d</strong>
                  </span>
                  <span>
                    Prior: <strong className="text-[#111827]">{previousForInvoice.length}</strong>
                  </span>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => handleGenerate(false)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
                  {generating ? 'Generating…' : message ? 'Regenerate' : 'Generate Reminder'}
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerate(true)}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#111827]"
                >
                  Use template
                </button>
              </div>

              {warning ? (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#92400E]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                  <span>{warning}</span>
                </div>
              ) : null}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="rem-message" className="text-xs font-medium text-[#111827]">
                    Editable message
                  </label>
                  {source ? (
                    <span className="text-xs text-[#64748B]">
                      Source: {source === 'gemini' ? 'Gemini AI' : 'Template fallback'}
                    </span>
                  ) : null}
                </div>
                <textarea
                  id="rem-message"
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Click Generate Reminder to draft a personalized message, or write your own…"
                  className="w-full px-3.5 py-3 rounded-xl border border-slate-200 text-sm text-[#111827] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!message.trim()}
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#111827] disabled:opacity-50"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>

                  {entitlements.whatsapp_workflow && whatsAppHref ? (
                    <a
                      href={whatsAppHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleSave('prepared')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-[#166534] text-xs font-semibold transition-colors"
                    >
                      Open WhatsApp
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!message.trim() || saving}
                    onClick={() => void handleSave('prepared')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#111827] disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving…' : 'Save to history'}
                  </button>
                  <button
                    type="button"
                    disabled={!message.trim() || saving}
                    onClick={() => void handleSave('marked_sent')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111827] hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Mark as sent
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-[#64748B]">
                Opening WhatsApp launches a pre-filled chat link. DuePing never claims a message was delivered — mark it as sent only after you actually send it.
              </p>
            </>
          )}
        </section>

        {/* Reminder History */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#111827]">Reminder History</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Prepared drafts and manually confirmed follow-ups
            </p>
          </div>

          {sortedHistory.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#64748B]">
              No reminders saved yet. Generated drafts will appear here.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto pr-1">
              {sortedHistory.map((rem) => {
                const inv = invoices.find((i) => i.id === rem.invoice_id);
                const client = clients.find((c) => c.id === rem.client_id);
                return (
                  <li key={rem.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold text-[#111827]">
                          {client?.business_name || client?.name || 'Client'}
                        </span>
                        <span className="text-[#64748B]">
                          {' · '}
                          <span className="font-mono">{inv?.invoice_number ?? 'Invoice'}</span>
                        </span>
                      </div>
                      <span
                        className={`font-semibold whitespace-nowrap shrink-0 ${
                          rem.status === 'marked_sent' ? 'text-[#16A34A]' : 'text-[#D97706]'
                        }`}
                      >
                        {rem.status === 'marked_sent' ? 'Marked sent' : 'Prepared'}
                      </span>
                    </div>
                    <p className="text-xs text-[#334155] leading-relaxed bg-[#F8FAFC] rounded-lg p-3 border border-slate-100">
                      {rem.message}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                      <span>
                        {rem.language === 'hinglish' ? 'Hinglish' : 'English'}
                        {' · '}
                        {toneLabel(rem.tone)}
                        {' · '}
                        {rem.channel}
                        {' · '}
                        {formatShortDate(rem.sent_at || rem.created_at)}
                      </span>
                      {rem.status !== 'marked_sent' ? (
                        <button
                          type="button"
                          onClick={() => void handleMarkSent(rem.id)}
                          className="font-semibold text-[#6941C6] hover:text-[#4338CA] whitespace-nowrap"
                        >
                          Mark sent
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
