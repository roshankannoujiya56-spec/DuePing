import { Check } from 'lucide-react';
import type { PlanTier } from '../types/domain';
import { PLAN_ENTITLEMENTS } from '../utils/invoices';
import { useToast } from './ui/Toast';

interface PricingViewProps {
  currentPlan: PlanTier;
  isDemoMode: boolean;
  onSelectDevPlan: (tier: PlanTier) => void;
}

export function PricingView({
  currentPlan,
  isDemoMode,
  onSelectDevPlan,
}: PricingViewProps) {
  const { showToast } = useToast();

  function handlePlanClick(tier: PlanTier) {
    if (isDemoMode) {
      onSelectDevPlan(tier);
      showToast(`Development preview switched to ${PLAN_ENTITLEMENTS[tier].name} plan entitlements. No charge occurred.`);
    } else {
      showToast(
        'Live Razorpay checkout is not yet enabled. Server-side subscription records remain protected.',
        'info'
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#111827]">
            Current Plan: {PLAN_ENTITLEMENTS[currentPlan].name} (₹{PLAN_ENTITLEMENTS[currentPlan].price_inr}/month)
          </h2>
          <p className="text-xs text-[#64748B] mt-1">
            {isDemoMode
              ? 'Demo Mode uses development entitlement states so you can test Free limits, Pro AI features, and Agency access. No payments are processed.'
              : 'Subscription records are managed server-side via verified webhooks (ready for Razorpay).'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {(['free', 'pro', 'agency'] as const).map((tier) => {
          const plan = PLAN_ENTITLEMENTS[tier];
          const isCurrent = tier === currentPlan;
          return (
            <div
              key={tier}
              className={`bg-white rounded-2xl border p-6 flex flex-col justify-between ${
                isCurrent ? 'border-[#6941C6] ring-1 ring-[#6941C6]/20' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-lg font-semibold text-[#111827]">{plan.name}</h3>
                  {isCurrent ? (
                    <span className="text-xs font-semibold text-[#6941C6]">Active</span>
                  ) : null}
                </div>
                <p className="mt-3 flex items-baseline gap-1">
                  <span className="font-mono text-3xl font-bold text-[#111827] tabular-nums">
                    ₹{plan.price_inr}
                  </span>
                  <span className="text-sm text-[#64748B]">/month</span>
                </p>

                <ul className="mt-5 space-y-2.5 text-sm text-[#111827]">
                  {tier === 'free' ? (
                    <>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Up to 5 active invoices</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Up to 5 clients</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Basic overdue tracking</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Manual template reminders</li>
                    </>
                  ) : tier === 'pro' ? (
                    <>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Unlimited invoices &amp; clients</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Gemini AI payment reminders</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />English &amp; Hinglish support</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />WhatsApp-assisted workflow</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Analytics &amp; follow-up queue</li>
                    </>
                  ) : (
                    <>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Everything in Pro</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Up to 5 team members</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Multiple workspaces</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Advanced client insights</li>
                      <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Custom reminder templates</li>
                    </>
                  )}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent}
                onClick={() => handlePlanClick(tier)}
                className={`mt-7 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors ${
                  isCurrent
                    ? 'bg-slate-100 text-[#64748B] cursor-default'
                    : 'bg-[#6941C6] hover:bg-[#5B34B3] text-white'
                }`}
              >
                {isCurrent
                  ? 'Current plan'
                  : isDemoMode
                  ? `Preview ${plan.name} entitlements`
                  : `Upgrade to ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Concrete comparison table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-medium text-[#64748B]">
              <tr>
                <th className="py-3 px-6">Entitlement</th>
                <th className="py-3 px-4">Free</th>
                <th className="py-3 px-4">Pro</th>
                <th className="py-3 px-6">Agency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              <tr>
                <td className="py-3 px-6 text-[#111827] font-medium">Active invoices</td>
                <td className="py-3 px-4 font-mono">5</td>
                <td className="py-3 px-4">Unlimited</td>
                <td className="py-3 px-6">Unlimited</td>
              </tr>
              <tr>
                <td className="py-3 px-6 text-[#111827] font-medium">Clients</td>
                <td className="py-3 px-4 font-mono">5</td>
                <td className="py-3 px-4">Unlimited</td>
                <td className="py-3 px-6">Unlimited</td>
              </tr>
              <tr>
                <td className="py-3 px-6 text-[#111827] font-medium">AI reminder engine (Gemini)</td>
                <td className="py-3 px-4 text-[#64748B]">—</td>
                <td className="py-3 px-4 text-[#16A34A] font-medium">Included</td>
                <td className="py-3 px-6 text-[#16A34A] font-medium">Included</td>
              </tr>
              <tr>
                <td className="py-3 px-6 text-[#111827] font-medium">Hinglish support</td>
                <td className="py-3 px-4 text-[#64748B]">—</td>
                <td className="py-3 px-4 text-[#16A34A] font-medium">Included</td>
                <td className="py-3 px-6 text-[#16A34A] font-medium">Included</td>
              </tr>
              <tr>
                <td className="py-3 px-6 text-[#111827] font-medium">WhatsApp click-to-chat workflow</td>
                <td className="py-3 px-4 text-[#64748B]">—</td>
                <td className="py-3 px-4 text-[#16A34A] font-medium">Included</td>
                <td className="py-3 px-6 text-[#16A34A] font-medium">Included</td>
              </tr>
              <tr>
                <td className="py-3 px-6 text-[#111827] font-medium">Analytics &amp; CSV export</td>
                <td className="py-3 px-4 text-[#64748B]">—</td>
                <td className="py-3 px-4 text-[#16A34A] font-medium">Included</td>
                <td className="py-3 px-6 text-[#16A34A] font-medium">Included</td>
              </tr>
              <tr>
                <td className="py-3 px-6 text-[#111827] font-medium">Team members</td>
                <td className="py-3 px-4 font-mono">1</td>
                <td className="py-3 px-4 font-mono">1</td>
                <td className="py-3 px-6 font-mono">5</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
