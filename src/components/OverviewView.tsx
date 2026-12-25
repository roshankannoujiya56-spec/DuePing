import { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { ArrowRight, Plus, Calendar, MessageSquare } from 'lucide-react';
import type {
  Client,
  DateRangeKey,
  FollowUpRule,
  Invoice,
  Payment,
  Reminder,
} from '../types/domain';
import { formatINR, formatINRCompact, getRemainingPaise } from '../utils/money';
import {
  buildFollowUpQueue,
  calculateClientMetrics,
  formatShortDate,
  getDaysOverdue,
  getDaysUntilDue,
  getDisplayStatus,
  getSuggestedAction,
  todayISODate,
} from '../utils/invoices';
import { ReliabilityText, toneLabel } from './ui/StatusText';

interface OverviewViewProps {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  reminders: Reminder[];
  rules: FollowUpRule[];
  dateRange: DateRangeKey;
  onAddInvoice: () => void;
  onNavigate: (tab: string) => void;
  onDraftReminder: (invoiceId: string) => void;
  onOpenInvoice: (invoiceId: string) => void;
  onOpenClient: (clientId: string) => void;
}

export function OverviewView({
  clients,
  invoices,
  payments,
  reminders,
  rules,
  dateRange,
  onAddInvoice,
  onNavigate,
  onDraftReminder,
  onOpenInvoice,
  onOpenClient,
}: OverviewViewProps) {
  const today = todayISODate();
  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);

  const metrics = useMemo(() => {
    const currentMonthPrefix = today.slice(0, 7);
    let totalOutstanding = 0;
    let overdueAmount = 0;
    let overdueCount = 0;
    let openCount = 0;
    let upcomingAmount = 0;
    let upcomingCount = 0;

    for (const inv of invoices) {
      const status = getDisplayStatus(inv, today);
      if (status === 'draft' || status === 'paid') continue;
      const rem = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
      if (rem <= 0) continue;
      openCount += 1;
      totalOutstanding += rem;
      if (status === 'overdue') {
        overdueAmount += rem;
        overdueCount += 1;
      } else if (getDaysUntilDue(inv, today) <= 14) {
        upcomingAmount += rem;
        upcomingCount += 1;
      }
    }

    const collectedThisMonth = payments
      .filter((p) => p.payment_date.slice(0, 7) === currentMonthPrefix)
      .reduce((acc, p) => acc + p.amount_paise, 0);
    const paymentsThisMonthCount = payments.filter(
      (p) => p.payment_date.slice(0, 7) === currentMonthPrefix
    ).length;

    return {
      totalOutstanding,
      openCount,
      overdueAmount,
      overdueCount,
      collectedThisMonth,
      paymentsThisMonthCount,
      upcomingAmount,
      upcomingCount,
    };
  }, [invoices, payments, today]);

  const collectionTrend = useMemo(() => {
    const monthsCount = dateRange === '7d' ? 3 : dateRange === '30d' ? 4 : 6;
    const now = new Date();
    const result: Array<{ month: string; key: string; collected: number; outstanding: number }> = [];

    for (let i = monthsCount - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short' });

      const collectedPaise = payments
        .filter((p) => p.payment_date.slice(0, 7) === key)
        .reduce((sum, p) => sum + p.amount_paise, 0);

      const outstandingPaise = invoices
        .filter((inv) => inv.status !== 'draft' && inv.issue_date.slice(0, 7) === key)
        .reduce((sum, inv) => sum + getRemainingPaise(inv.amount_paise, inv.paid_amount_paise), 0);

      result.push({
        month: label,
        key,
        collected: Math.round(collectedPaise / 100),
        outstanding: Math.round(outstandingPaise / 100),
      });
    }
    return result;
  }, [invoices, payments, dateRange]);

  const overdueInvoices = useMemo(
    () =>
      invoices
        .filter((inv) => getDisplayStatus(inv, today) === 'overdue')
        .sort((a, b) => getDaysOverdue(b, today) - getDaysOverdue(a, today)),
    [invoices, today]
  );

  const followUpQueue = useMemo(
    () => buildFollowUpQueue(invoices, clients, reminders, rules, today).slice(0, 5),
    [invoices, clients, reminders, rules, today]
  );

  const upcomingInvoices = useMemo(
    () =>
      invoices
        .filter((inv) => {
          const st = getDisplayStatus(inv, today);
          return st !== 'paid' && st !== 'draft' && st !== 'overdue';
        })
        .sort((a, b) => a.due_date.localeCompare(b.due_date))
        .slice(0, 5),
    [invoices, today]
  );

  const clientInsights = useMemo(
    () =>
      clients
        .map((c) => ({
          client: c,
          metrics: calculateClientMetrics(c, invoices, payments, today),
        }))
        .sort((a, b) => b.metrics.outstanding_paise - a.metrics.outstanding_paise)
        .slice(0, 5),
    [clients, invoices, payments, today]
  );

  if (invoices.length === 0 && clients.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
        <h2 className="text-xl font-semibold text-[#111827]">No receivables tracked yet</h2>
        <p className="mt-2 text-sm text-[#64748B] max-w-md mx-auto">
          Add your first client and create an INR invoice to start tracking overdue balances, follow-up rules, and collection trends.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('clients')}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-[#111827]"
          >
            Add First Client
          </button>
          <button
            type="button"
            onClick={onAddInvoice}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />
            Add Invoice
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4 Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Key receivable metrics">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Total Outstanding</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {formatINR(metrics.totalOutstanding)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {metrics.openCount} open {metrics.openCount === 1 ? 'invoice' : 'invoices'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Overdue Amount</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#DC2626] tabular-nums">
            {formatINR(metrics.overdueAmount)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {metrics.overdueCount} past due date
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Collected This Month</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
            {formatINR(metrics.collectedThisMonth)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {metrics.paymentsThisMonthCount} {metrics.paymentsThisMonthCount === 1 ? 'payment' : 'payments'} recorded
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Upcoming Payments</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {formatINR(metrics.upcomingAmount)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {metrics.upcomingCount} due in next 14 days
          </p>
        </div>
      </section>

      {/* A. Collection Overview + C. Today's Follow-ups */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#111827]">Collection Overview</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Monthly INR collected vs. remaining open invoices issued
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#6941C6] hover:text-[#4338CA] whitespace-nowrap"
            >
              Analytics
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={collectionTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(Number(v) * 100)}
                  width={56}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    formatINR(Number(value) * 100),
                    name === 'collected' ? 'Collected' : 'Outstanding',
                  ]}
                  contentStyle={{
                    borderRadius: '10px',
                    borderColor: '#E2E8F0',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                  }}
                />
                <Bar dataKey="collected" name="collected" fill="#6941C6" radius={[6, 6, 0, 0]} maxBarSize={32} />
                <Bar dataKey="outstanding" name="outstanding" fill="#CBD5E1" radius={[6, 6, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4 flex items-center gap-6 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#6941C6]" />
              Collected
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#CBD5E1]" />
              Outstanding
            </span>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#111827]">Today&apos;s Follow-ups</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Manual queue matched against your active rules
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('followups')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#6941C6] hover:text-[#4338CA] whitespace-nowrap"
            >
              View queue
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {followUpQueue.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm font-medium text-[#111827]">All caught up</p>
              <p className="text-xs text-[#64748B] mt-1">
                No invoices currently match an active follow-up rule.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 flex-1">
              {followUpQueue.map((item) => {
                const lastDate = item.lastReminder?.sent_at || item.lastReminder?.created_at;
                return (
                  <li key={item.invoice.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenClient(item.client.id)}
                        className="text-sm font-medium text-[#111827] hover:text-[#6941C6] truncate block text-left"
                      >
                        {item.client.business_name || item.client.name}
                      </button>
                      <p className="text-xs text-[#64748B] mt-0.5 truncate">
                        <span className="font-mono">{item.invoice.invoice_number}</span>
                        {' · '}
                        {toneLabel(item.matchedRule.tone)}
                        {lastDate ? ` · Last ${formatShortDate(lastDate)}` : ' · No reminder yet'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDraftReminder(item.invoice.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-[#6941C6] hover:text-[#6941C6] text-xs font-semibold text-[#111827] transition-colors whitespace-nowrap shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Draft
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* B. Overdue Invoices */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#111827]">Overdue Invoices</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Prioritized by days past due date
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('invoices')}
            className="text-xs font-semibold text-[#6941C6] hover:text-[#4338CA] whitespace-nowrap"
          >
            All invoices
          </button>
        </div>

        {overdueInvoices.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#16A34A]">Zero overdue invoices</p>
            <p className="text-xs text-[#64748B] mt-1">
              Every open invoice is currently within its due date.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="py-3 px-6">Client</th>
                  <th className="py-3 px-4">Invoice</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4">Days overdue</th>
                  <th className="py-3 px-4">Suggested next action</th>
                  <th className="py-3 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overdueInvoices.map((inv) => {
                  const client = clientMap.get(inv.client_id);
                  const remaining = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
                  const overdueDays = getDaysOverdue(inv, today);
                  const suggestion = getSuggestedAction(inv, today);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-6 font-medium text-[#111827] whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => client && onOpenClient(client.id)}
                          className="hover:text-[#6941C6] text-left"
                        >
                          {client?.business_name || client?.name || 'Unknown'}
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenInvoice(inv.id)}
                          className="font-mono text-xs text-[#4338CA] hover:underline"
                        >
                          {inv.invoice_number}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[#111827] whitespace-nowrap">
                        {formatINR(remaining)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold text-[#DC2626] tabular-nums whitespace-nowrap">
                        {overdueDays} {overdueDays === 1 ? 'day' : 'days'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] whitespace-nowrap">
                        {suggestion.label}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onDraftReminder(inv.id)}
                          className="text-xs font-semibold text-[#6941C6] hover:text-[#4338CA]"
                        >
                          Remind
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

      {/* D. Upcoming Payments & E. Client Payment Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#111827]">Upcoming Payments</h2>
            <span className="text-xs text-[#64748B] inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              By due date
            </span>
          </div>
          {upcomingInvoices.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-[#64748B]">
              No upcoming open invoices.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-medium text-[#64748B]">
                  <tr>
                    <th className="py-2.5 px-6">Invoice</th>
                    <th className="py-2.5 px-4">Client</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-6 text-right">Due date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {upcomingInvoices.map((inv) => {
                    const client = clientMap.get(inv.client_id);
                    const remaining = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-6 font-mono text-xs text-[#111827]">
                          <button
                            type="button"
                            onClick={() => onOpenInvoice(inv.id)}
                            className="text-[#4338CA] hover:underline"
                          >
                            {inv.invoice_number}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-sm text-[#111827] truncate max-w-[160px]">
                          {client?.business_name || client?.name || 'Unknown'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">
                          {formatINR(remaining)}
                        </td>
                        <td className="py-3 px-6 text-right text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                          {formatShortDate(inv.due_date)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#111827]">Client Payment Insights</h2>
            <button
              type="button"
              onClick={() => onNavigate('clients')}
              className="text-xs font-semibold text-[#6941C6] hover:text-[#4338CA]"
            >
              All clients
            </button>
          </div>
          {clientInsights.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-[#64748B]">
              Add clients and record invoices to see payment history patterns.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-medium text-[#64748B]">
                  <tr>
                    <th className="py-2.5 px-6">Client</th>
                    <th className="py-2.5 px-4">Pattern</th>
                    <th className="py-2.5 px-4 text-right">Avg delay</th>
                    <th className="py-2.5 px-6 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clientInsights.map(({ client, metrics: cm }) => (
                    <tr key={client.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-6">
                        <button
                          type="button"
                          onClick={() => onOpenClient(client.id)}
                          className="font-medium text-[#111827] hover:text-[#6941C6] text-left truncate max-w-[160px] block"
                        >
                          {client.business_name || client.name}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <ReliabilityText label={cm.reliability_label} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#64748B] tabular-nums">
                        {cm.average_delay_days !== null ? `${cm.average_delay_days}d` : '—'}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-[#111827]">
                        {formatINR(cm.outstanding_paise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
