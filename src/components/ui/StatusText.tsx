import { AlertCircle, CheckCircle2, Clock, FileEdit, Send, Split } from 'lucide-react';
import type { InvoiceDisplayStatus, ClientPaymentMetrics } from '../../types/domain';

const STATUS_META: Record<
  InvoiceDisplayStatus,
  { label: string; colorClass: string; icon: typeof CheckCircle2 }
> = {
  paid: { label: 'Paid', colorClass: 'text-[#16A34A]', icon: CheckCircle2 },
  overdue: { label: 'Overdue', colorClass: 'text-[#DC2626]', icon: AlertCircle },
  partially_paid: { label: 'Partially Paid', colorClass: 'text-[#D97706]', icon: Split },
  pending: { label: 'Pending', colorClass: 'text-[#D97706]', icon: Clock },
  sent: { label: 'Sent', colorClass: 'text-[#4338CA]', icon: Send },
  draft: { label: 'Draft', colorClass: 'text-[#64748B]', icon: FileEdit },
};

/**
 * Unboxed semantic status indicator using icon + text (never pill enclosures or color-only signals).
 */
export function InvoiceStatusText({ status }: { status: InvoiceDisplayStatus }) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${meta.colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function ReliabilityText({
  label,
}: {
  label: ClientPaymentMetrics['reliability_label'];
}) {
  const color =
    label === 'Reliable'
      ? 'text-[#16A34A]'
      : label === 'Frequently Late'
      ? 'text-[#DC2626]'
      : label === 'Occasional Delays'
      ? 'text-[#D97706]'
      : 'text-[#64748B]';

  return <span className={`text-xs font-semibold whitespace-nowrap ${color}`}>{label}</span>;
}

export function toneLabel(tone: string): string {
  switch (tone) {
    case 'friendly':
      return 'Friendly';
    case 'professional':
      return 'Professional';
    case 'polite_firm':
      return 'Polite but firm';
    case 'urgent':
      return 'Urgent';
    default:
      return tone;
  }
}

export function methodLabel(method: string): string {
  switch (method) {
    case 'upi':
      return 'UPI';
    case 'neft':
      return 'NEFT';
    case 'rtgs':
      return 'RTGS';
    case 'imps':
      return 'IMPS';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'card':
      return 'Card';
    case 'cash':
      return 'Cash';
    default:
      return 'Other';
  }
}
