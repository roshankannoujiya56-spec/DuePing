import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Download, Lock } from 'lucide-react';
import type {
  Client,
  DateRangeKey,
  Invoice,
  Payment,
  PlanEntitlements,
} from '../types/domain';
import { formatINR, formatINRCompact, getRemainingPaise } from '../utils/money';
import {
  calculateClientMetrics,
  calculateOverdueAgeing,
  getDisplayStatus,
  todayISODate,
} from '../utils/invoices';
import { buildCsvString, triggerCsvDownload } from '../utils/csv';
import { useToast } from './ui/Toast';

interface AnalyticsViewProps {
  clients: Client[];
  invoices: Invoice[];
  payments: Payment[];
  entitlements: PlanEntitlements;
  dateRange: DateRangeKey;
  onChangeDateRange: (range: DateRangeKey) => void;
  onOpenUpgrade: () => void;
}

export function AnalyticsView({
  clients,
  invoices,
  payments,
  entitlements,
  dateRange,
  onChangeDateRange,
  onOpenUpgrade,
}: AnalyticsViewProps) {
  const { showToast } = useToast();
  const today = todayISODate();
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    return todayISODate(d);
  });
  const [customEnd, setCustomEnd] = useState(today);

  const rangeBounds = useMemo(() => {
    const now = new Date();
    if (dateRange === 'custom') {
      return { start: customStart || '2020-01-01', end: customEnd || today };
    }
    const start = new Date(now.getTime());
    if (dateRange === '7d') start.setDate(start.getDate() - 7);
    else if (dateRange === '30d') start.setDate(start.getDate() - 30);
    else if (dateRange === '90d') start.setDate(start.getDate() - 90);
    else start.setMonth(0, 1);
    return { start: todayISODate(start), end: today };
  }, [dateRange, customStart, customEnd, today]);

  const filteredInvoices = useMemo(
    () =>
      invoices.filter(
        (i) =>
          i.status !== 'draft' &&
          i.issue_date >= rangeBounds.start &&
          i.issue_date <= rangeBounds.end
      ),
    [invoices, rangeBounds]
  );

  const filteredPayments = useMemo(
    () =>
      payments.filter(
        (p) => p.payment_date >= rangeBounds.start && p.payment_date <= rangeBounds.end
      ),
    [payments, rangeBounds]
  );

  const monthlySeries = useMemo(() => {
    const map = new Map<string, { label: string; collected: number; outstanding: number }>();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      map.set(key, {
        label: d.toLocaleDateString('en-IN', { month: 'short' }),
        collected: 0,
        outstanding: 0,
      });
    }
    for (const p of payments) {
      const key = p.payment_date.slice(0, 7);
      const row = map.get(key);
      if (row) row.collected += Math.round(p.amount_paise / 100);
    }
    for (const inv of invoices) {
      if (inv.status === 'draft') continue;
      const key = inv.issue_date.slice(0, 7);
      const row = map.get(key);
      if (row) row.outstanding += Math.round(getRemainingPaise(inv.amount_paise, inv.paid_amount_paise) / 100);
    }
    return [...map.values()];
  }, [invoices, payments]);

  const paidVsUnpaid = useMemo(() => {
    let paid = 0;
    let unpaid = 0;
    for (const inv of filteredInvoices) {
      const st = getDisplayStatus(inv, today);
      if (st === 'paid') paid += 1;
      else unpaid += 1;
    }
    return [
      { name: 'Paid', value: paid, color: '#16A34A' },
      { name: 'Unpaid / Open', value: unpaid, color: '#6941C6' },
    ];
  }, [filteredInvoices, today]);

  const ageingData = useMemo(
    () =>
      calculateOverdueAgeing(invoices, today).map((b) => ({
        bucket: b.bucket,
        amount_paise: b.amount_paise,
        amount: Math.round(b.amount_paise / 100),
        count: b.count,
      })),
    [invoices, today]
  );

  const clientOutstandingData = useMemo(
    () =>
      clients
        .map((c) => {
          const m = calculateClientMetrics(c, invoices, payments, today);
          return {
            name: (c.business_name || c.name).slice(0, 16),
            outstanding: Math.round(m.outstanding_paise / 100),
          };
        })
        .filter((d) => d.outstanding > 0)
        .sort((a, b) => b.outstanding - a.outstanding),
    [clients, invoices, payments, today]
  );

  const totalCollectedRange = filteredPayments.reduce((s, p) => s + p.amount_paise, 0);
  const totalInvoicedRange = filteredInvoices.reduce((s, i) => s + i.amount_paise, 0);

  function handleExportCSV() {
    const clientMap = new Map(clients.map((c) => [c.id, c]));
    const headers = [
      'Invoice Number',
      'Client',
      'Description',
      'Issue Date',
      'Due Date',
      'Status',
      'Amount (INR)',
      'Paid (INR)',
      'Balance (INR)',
    ];
    const rows = invoices.map((inv) => {
      const c = clientMap.get(inv.client_id);
      const rem = getRemainingPaise(inv.amount_paise, inv.paid_amount_paise);
      return [
        inv.invoice_number,
        c?.business_name || c?.name || '',
        inv.description,
        inv.issue_date,
        inv.due_date,
        getDisplayStatus(inv, today),
        (inv.amount_paise / 100).toFixed(2),
        (inv.paid_amount_paise / 100).toFixed(2),
        (rem / 100).toFixed(2),
      ];
    });
    const csv = buildCsvString(headers, rows);
    triggerCsvDownload(`dueping-receivables-${today}.csv`, csv);
    showToast('CSV exported.');
  }

  if (!entitlements.analytics) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
        <Lock className="w-6 h-6 text-[#6941C6] mx-auto" />
        <h2 className="mt-3 text-lg font-semibold text-[#111827]">
          Analytics &amp; Ageing Reports require Pro or Agency
        </h2>
        <p className="mt-1.5 text-sm text-[#64748B] max-w-md mx-auto">
          Unlock monthly collection charts, overdue ageing buckets, client-wise outstanding trends, and CSV export.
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
      {/* Filter bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                ['7d', 'Last 7 days'],
                ['30d', 'Last 30 days'],
                ['90d', 'Last 90 days'],
                ['year', 'This year'],
                ['custom', 'Custom'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onChangeDateRange(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dateRange === key
                    ? 'bg-white text-[#111827] shadow-sm'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {dateRange === 'custom' ? (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                aria-label="Start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white tabular-nums"
              />
              <span className="text-[#64748B]">to</span>
              <input
                type="date"
                aria-label="End date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white tabular-nums"
              />
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={handleExportCSV}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#111827] whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Invoiced in Range</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#111827] tabular-nums">
            {formatINR(totalInvoicedRange)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">{filteredInvoices.length} non-draft invoices</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Collected in Range</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#16A34A] tabular-nums">
            {formatINR(totalCollectedRange)}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">{filteredPayments.length} recorded payments</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <p className="text-xs font-medium text-[#64748B]">Overdue Across All Time</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-[#DC2626] tabular-nums">
            {formatINR(
              ageingData
                .filter((b) => b.bucket !== 'Current')
                .reduce((s, b) => s + b.amount_paise, 0)
            )}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {ageingData.filter((b) => b.bucket !== 'Current').reduce((s, b) => s + b.count, 0)} open overdue invoices
          </p>
        </div>
      </div>

      {/* Charts grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h3 className="text-base font-semibold text-[#111827]">Monthly Collections</h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-4">Payments recorded over the last 6 months</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(Number(v) * 100)}
                  width={56}
                />
                <Tooltip formatter={(v: unknown) => [formatINR(Number(v) * 100), 'Collected']} />
                <Bar dataKey="collected" fill="#6941C6" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h3 className="text-base font-semibold text-[#111827]">Outstanding Balance Trend</h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-4">Open balance remaining by invoice issue month</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(Number(v) * 100)}
                  width={56}
                />
                <Tooltip formatter={(v: unknown) => [formatINR(Number(v) * 100), 'Outstanding']} />
                <Line
                  type="monotone"
                  dataKey="outstanding"
                  stroke="#4338CA"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#4338CA' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h3 className="text-base font-semibold text-[#111827]">Overdue Ageing</h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-4">Open INR balance grouped by days overdue</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ageingData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(Number(v) * 100)}
                  width={56}
                />
                <Tooltip formatter={(v: unknown) => [formatINR(Number(v) * 100), 'Balance']} />
                <Bar dataKey="amount" fill="#DC2626" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-6">
          <h3 className="text-base font-semibold text-[#111827]">Paid vs Unpaid Invoices</h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-4">Count of settled vs open invoices in selected range</p>
          <div className="h-52 flex items-center justify-center">
            {filteredInvoices.length === 0 ? (
              <p className="text-xs text-[#64748B]">No invoices in selected date range.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paidVsUnpaid}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {paidVsUnpaid.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-2 flex items-center justify-center gap-6 text-xs text-[#64748B]">
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#16A34A]" />
              Paid ({paidVsUnpaid[0].value})
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#6941C6]" />
              Unpaid ({paidVsUnpaid[1].value})
            </span>
          </div>
        </section>
      </div>

      {/* Client-wise outstanding */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <h3 className="text-base font-semibold text-[#111827]">Client-wise Outstanding</h3>
        <p className="text-xs text-[#64748B] mt-0.5 mb-4">Largest open balances across your client list</p>
        {clientOutstandingData.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#64748B]">No outstanding client balances.</p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={clientOutstandingData} layout="vertical" margin={{ left: 16, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatINRCompact(Number(v) * 100)}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#111827' }}
                  axisLine={false}
                  tickLine={false}
                  width={120}
                />
                <Tooltip formatter={(v: unknown) => [formatINR(Number(v) * 100), 'Outstanding']} />
                <Bar dataKey="outstanding" fill="#4338CA" radius={[0, 6, 6, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
