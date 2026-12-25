import { MessageSquare, Lock } from 'lucide-react';
import type {
  Client,
  FollowUpRule,
  Invoice,
  PlanEntitlements,
  Reminder,
  ReminderLanguage,
  ReminderTone,
} from '../types/domain';
import { formatINR } from '../utils/money';
import { buildFollowUpQueue, formatShortDate, todayISODate } from '../utils/invoices';
import { toneLabel } from './ui/StatusText';
import { useToast } from './ui/Toast';

interface FollowUpsViewProps {
  clients: Client[];
  invoices: Invoice[];
  reminders: Reminder[];
  rules: FollowUpRule[];
  entitlements: PlanEntitlements;
  onUpdateRule: (id: string, patch: Partial<FollowUpRule>) => Promise<void> | void;
  onDraftReminder: (invoiceId: string) => void;
  onOpenUpgrade: () => void;
}

export function FollowUpsView({
  clients,
  invoices,
  reminders,
  rules,
  entitlements,
  onUpdateRule,
  onDraftReminder,
  onOpenUpgrade,
}: FollowUpsViewProps) {
  const { showToast } = useToast();
  const today = todayISODate();
  const queue = buildFollowUpQueue(invoices, clients, reminders, rules, today);

  async function applyRuleUpdate(
    id: string,
    patch: Partial<FollowUpRule>,
    successMsg?: string
  ) {
    try {
      await onUpdateRule(id, patch);
      if (successMsg) showToast(successMsg);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Could not update follow-up rule.',
        'error'
      );
    }
  }

  if (!entitlements.follow_up_queue) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
        <Lock className="w-6 h-6 text-[#6941C6] mx-auto" />
        <h2 className="mt-3 text-lg font-semibold text-[#111827]">
          Smart follow-up queue is part of Pro &amp; Agency
        </h2>
        <p className="mt-1.5 text-sm text-[#64748B] max-w-md mx-auto">
          Configure automated rule suggestions for before due date, on due date, and 3/7/14+ days overdue — always executed manually by you.
        </p>
        <button
          type="button"
          onClick={onOpenUpgrade}
          className="mt-5 px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold"
        >
          View plans
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Manual Queue */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-[#111827]">Manual Follow-up Queue</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            {queue.length} {queue.length === 1 ? 'invoice matches' : 'invoices match'} your enabled rules. No client is contacted automatically.
          </p>
        </div>

        {queue.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#64748B]">
            No invoices currently require follow-up under your active rules.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="py-3 px-6">Client &amp; Invoice</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Timing</th>
                  <th className="py-3 px-4">Matched Rule</th>
                  <th className="py-3 px-4">Last contact</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {queue.map((item) => {
                  const lastDate = item.lastReminder?.sent_at || item.lastReminder?.created_at;
                  return (
                    <tr key={item.invoice.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-6 whitespace-nowrap">
                        <span className="font-medium text-[#111827] block">
                          {item.client.business_name || item.client.name}
                        </span>
                        <span className="font-mono text-xs text-[#64748B]">
                          {item.invoice.invoice_number}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#111827] whitespace-nowrap">
                        {formatINR(item.remainingPaise)}
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap tabular-nums">
                        {item.daysFromDue > 0 ? (
                          <span className="font-semibold text-[#DC2626]">{item.daysFromDue}d overdue</span>
                        ) : item.daysFromDue === 0 ? (
                          <span className="font-semibold text-[#D97706]">Due today</span>
                        ) : (
                          <span className="text-[#64748B]">Due in {Math.abs(item.daysFromDue)}d</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#111827] whitespace-nowrap">
                        {toneLabel(item.matchedRule.tone)} ·{' '}
                        {item.matchedRule.language === 'hinglish' ? 'Hinglish' : 'English'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap tabular-nums">
                        {lastDate ? formatShortDate(lastDate) : 'Never'}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onDraftReminder(item.invoice.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-xs font-semibold"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Review &amp; Draft
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Rule Configuration */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-[#111827]">Collection Cadence Rules</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Customize the suggested tone and language at each stage of an invoice&apos;s timeline.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                <input
                  id={`rule-toggle-${rule.id}`}
                  type="checkbox"
                  checked={rule.enabled}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    void applyRuleUpdate(
                      rule.id,
                      { enabled },
                      `Rule "${rule.label}" ${enabled ? 'enabled' : 'paused'}.`
                    );
                  }}
                  className="mt-1 h-4 w-4 rounded border-slate-300 text-[#6941C6] focus:ring-[#6941C6]"
                />
                <label htmlFor={`rule-toggle-${rule.id}`} className="cursor-pointer">
                  <span className="text-sm font-medium text-[#111827] block">{rule.label}</span>
                  <span className="text-xs text-[#64748B]">
                    {rule.offset_days < 0
                      ? `${Math.abs(rule.offset_days)} days before due date`
                      : rule.offset_days === 0
                      ? 'Triggered on due date'
                      : `${rule.offset_days} days past due date`}
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 pl-7 md:pl-0">
                <select
                  aria-label={`Tone for ${rule.label}`}
                  value={rule.tone}
                  onChange={(e) =>
                    void applyRuleUpdate(rule.id, { tone: e.target.value as ReminderTone })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-[#111827]"
                >
                  <option value="friendly">Friendly</option>
                  <option value="professional">Professional</option>
                  <option value="polite_firm">Polite but firm</option>
                  <option value="urgent">Urgent</option>
                </select>

                <select
                  aria-label={`Language for ${rule.label}`}
                  value={rule.language}
                  onChange={(e) =>
                    void applyRuleUpdate(rule.id, { language: e.target.value as ReminderLanguage })
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-[#111827]"
                >
                  <option value="english">English</option>
                  <option value="hinglish">Hinglish</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
