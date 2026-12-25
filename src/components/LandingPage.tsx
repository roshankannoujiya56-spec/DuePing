import { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  MessageSquare,
  ShieldCheck,
  Menu,
  X,
} from 'lucide-react';
import { PLAN_ENTITLEMENTS } from '../utils/invoices';

const HERO_IMAGE = '/src/assets/images/dueping_studio_hero_1798220942162.jpg';

interface LandingPageProps {
  onStartFree: () => void;
  onOpenDemo: () => void;
}

const FAQS = [
  {
    q: 'Does DuePing automatically message my clients on WhatsApp?',
    a: 'No. DuePing never sends messages automatically or uses unofficial WhatsApp automation. It prepares personalized reminders in English or Hinglish so you can review, edit, copy, or open a properly encoded WhatsApp click-to-chat link yourself.',
  },
  {
    q: 'Can I record partial payments and GST invoices?',
    a: 'Yes. All invoice and payment math runs in integer paise for exact INR precision. You can store optional client GSTIN numbers, record partial UPI, NEFT, RTGS, or IMPS payments, and download clean print-ready PDF invoices.',
  },
  {
    q: 'How does the client payment reliability indicator work?',
    a: 'It summarizes only your own recorded invoice history—settled on time vs. overdue counts and average payment delay in days. It is an internal workflow indicator, not an external credit score.',
  },
  {
    q: 'Is my client and invoice data isolated from other accounts?',
    a: 'Yes. The PostgreSQL schema enforces strict Row Level Security (RLS) on every user table so each authenticated account can only access its own clients, invoices, payments, and reminders.',
  },
  {
    q: 'Are there live payments for Pro and Agency plans yet?',
    a: 'Subscription billing is modular and ready for Razorpay integration. In development preview mode, plan switching lets you evaluate feature entitlements without charging a card or simulating a fake payment.',
  },
];

export function LandingPage({ onStartFree, onOpenDemo }: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#111827]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0"
          >
            DuePing
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#64748B]">
            <a href="#features" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#pricing" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="hidden md:flex items-center shrink-0">
            <button
              type="button"
              onClick={onStartFree}
              className="px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Start Free
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 rounded-lg text-[#111827] hover:bg-slate-100"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileMenuOpen ? (
          <div className="md:hidden border-t border-slate-200 bg-white px-6 py-4 flex flex-col gap-3">
            <a href="#features" onClick={() => setMobileMenuOpen(false)} className="text-sm font-medium text-[#111827] py-1">
              Features
            </a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)} className="text-sm font-medium text-[#111827] py-1">
              How It Works
            </a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)} className="text-sm font-medium text-[#111827] py-1">
              Pricing
            </a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)} className="text-sm font-medium text-[#111827] py-1">
              FAQ
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onStartFree();
              }}
              className="mt-2 w-full py-2.5 px-4 rounded-lg bg-[#6941C6] text-white text-sm font-semibold"
            >
              Start Free
            </button>
          </div>
        ) : null}
      </header>

      <main id="top">
        {/* 1. Hero Section */}
        <section className="max-w-6xl mx-auto px-6 pt-16 pb-14 lg:pt-24 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-[#6941C6] mb-4">
                Built for Indian freelancers, consultants &amp; digital agencies
              </p>
              <h1
                className="font-display font-bold tracking-tight text-[#111827] leading-[1.1]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Stop Chasing Payments. Start Getting Paid.
              </h1>
              <p className="mt-5 text-base lg:text-lg text-[#64748B] leading-relaxed max-w-xl">
                DuePing helps freelancers and agencies track outstanding invoices, send smarter payment reminders and understand their clients&apos; payment behaviour.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenDemo}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  Start Free
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center px-5 py-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#111827] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  See How It Works
                </a>
              </div>
              <p className="mt-6 text-xs text-[#64748B]">
                INR paise-accurate tracking · English &amp; Hinglish reminders · WhatsApp-assisted workflow
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={HERO_IMAGE}
                  alt="Indian studio founder reviewing accounts receivable trends at a minimalist desk"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 2. Problem & Solution */}
        <section className="border-y border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-16">
              <div>
                <p className="text-xs font-semibold text-[#DC2626] mb-2">The usual way</p>
                <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#111827]" style={{ textWrap: 'balance' }}>
                  Sending the invoice is the easy part. Collecting it drains your week.
                </h2>
                <ul className="mt-6 space-y-3 text-sm text-[#64748B] leading-relaxed">
                  <li>Scattered PDFs across email threads and spreadsheets make it hard to know who still owes what.</li>
                  <li>Writing polite-yet-firm WhatsApp follow-ups in English or Hinglish feels awkward every single time.</li>
                  <li>Partial UPI and NEFT advances leave manual balance mistakes on retainers.</li>
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold text-[#16A34A] mb-2">With DuePing</p>
                <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#111827]" style={{ textWrap: 'balance' }}>
                  One calm receivables workspace built around Indian payment workflows.
                </h2>
                <ul className="mt-6 space-y-3 text-sm text-[#111827] leading-relaxed">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    <span>Integer-paise INR ledgers automatically flag overdue invoices and exact remaining balances.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    <span>Draft personalized English or Hinglish reminders tuned to the exact tone and days overdue.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    <span>Open WhatsApp click-to-chat only when you approve — never blind automated spam.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Asymmetric Product Features */}
        <section id="features" className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight text-[#111827]" style={{ textWrap: 'balance' }}>
              Everything needed to close outstanding receivables
            </h2>
            <p className="mt-3 text-base text-[#64748B]">
              Focused on collection execution rather than bloated accounting menus.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-2xl p-7">
              <p className="text-xs font-semibold text-[#6941C6]">01. Reminder Drafting</p>
              <h3 className="mt-2 text-xl font-semibold text-[#111827]">
                English &amp; Hinglish reminders calibrated to each client
              </h3>
              <p className="mt-2 text-sm text-[#64748B] leading-relaxed max-w-xl">
                Choose Friendly, Professional, Polite but firm, or Urgent. DuePing passes invoice number, outstanding INR balance, overdue days, and follow-up count to craft a message ready for WhatsApp or email.
              </p>
              <div className="mt-6 rounded-xl bg-[#F8FAFC] border border-slate-200 p-4 text-sm text-[#111827] leading-relaxed">
                <span className="text-xs font-medium text-[#64748B] block mb-1.5">
                  Example Hinglish · Polite but firm
                </span>
                &ldquo;Hi Rahul, invoice INV-105 for ₹52,000 abhi 9 din overdue hai. Hamare accounts close karne ke liye zaroori hai ki yeh clear ho — please ek confirmed payment date share karein.&rdquo;
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-7 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-[#6941C6]">02. WhatsApp-Assisted</p>
                <h3 className="mt-2 text-xl font-semibold text-[#111827]">
                  Human-approved click-to-chat
                </h3>
                <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
                  Review and edit every message before copying or launching WhatsApp. Track what was prepared and what you manually marked as sent.
                </p>
              </div>
              <div className="mt-6 flex items-center gap-2 text-xs font-medium text-[#4338CA]">
                <MessageSquare className="w-4 h-4" />
                <span>Zero unofficial automation</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-7">
              <p className="text-xs font-semibold text-[#6941C6]">03. Exact INR Ledger</p>
              <h3 className="mt-2 text-xl font-semibold text-[#111827]">
                Partial payments &amp; ageing
              </h3>
              <p className="mt-2 text-sm text-[#64748B] leading-relaxed">
                Log UPI, NEFT, RTGS, or IMPS installments in integer paise. Overdue status and 1–7, 8–14, 15–30, and 30+ day ageing buckets update automatically.
              </p>
            </div>

            <div className="md:col-span-2 bg-white border border-slate-200 rounded-2xl p-7 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-[#6941C6]">04. Client Payment Intelligence</p>
                <h3 className="mt-2 text-xl font-semibold text-[#111827]">
                  Spot repeat delays before starting your next retainer
                </h3>
                <p className="mt-2 text-sm text-[#64748B] leading-relaxed max-w-xl">
                  See total billed, total collected, average days to payment, on-time settlement percentage, and a transparent reliability label built strictly from your own recorded invoices.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-xs text-[#64748B] border-t border-slate-100 pt-4">
                <span>Transparent calculation from invoice history</span>
                <span>CSV export with formula protection</span>
                <span>Not a third-party credit score</span>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Dashboard Preview */}
        <section className="border-y border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div>
                <h2 className="text-3xl font-bold tracking-tight text-[#111827]">
                  Inside the DuePing workspace
                </h2>
                <p className="mt-2 text-sm text-[#64748B]">
                  Illustrative layout showing how overdue balances, follow-ups, and upcoming retainers stay visible.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenDemo}
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#6941C6] hover:text-[#4338CA] whitespace-nowrap"
              >
                Explore interactive demo
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] overflow-hidden">
              <div className="px-6 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between text-xs text-[#64748B]">
                <span className="font-display font-bold text-[#111827] text-sm">DuePing</span>
                <span>Sample Demo Preview</span>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { label: 'Total Outstanding', value: '₹2,33,000', sub: '5 open invoices' },
                    { label: 'Overdue Amount', value: '₹1,45,000', sub: '3 past due date' },
                    { label: 'Collected This Month', value: '₹42,000', sub: '1 settled payment' },
                    { label: 'Upcoming Payments', value: '₹88,000', sub: 'Due within 14 days' },
                  ].map((card) => (
                    <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-4">
                      <p className="text-xs font-medium text-[#64748B]">{card.label}</p>
                      <p className="mt-1.5 font-mono text-xl font-semibold text-[#111827] tabular-nums">
                        {card.value}
                      </p>
                      <p className="mt-1 text-xs text-[#64748B]">{card.sub}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs font-medium text-[#64748B]">
                      <tr>
                        <th className="py-3 px-4">Invoice</th>
                        <th className="py-3 px-4">Client</th>
                        <th className="py-3 px-4 text-right">Balance</th>
                        <th className="py-3 px-4">Overdue</th>
                        <th className="py-3 px-4">Suggested next action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      <tr>
                        <td className="py-3 px-4 font-mono text-xs text-[#111827]">INV-104</td>
                        <td className="py-3 px-4 font-medium text-[#111827]">Verve Logistics Tech</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">₹55,000</td>
                        <td className="py-3 px-4 text-xs font-semibold text-[#DC2626]">16 days</td>
                        <td className="py-3 px-4 text-xs text-[#64748B]">Escalate follow-up</td>
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-mono text-xs text-[#111827]">INV-105</td>
                        <td className="py-3 px-4 font-medium text-[#111827]">Kora Wellness Pvt Ltd</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">₹52,000</td>
                        <td className="py-3 px-4 text-xs font-semibold text-[#DC2626]">9 days</td>
                        <td className="py-3 px-4 text-xs text-[#64748B]">Send firm reminder</td>
                      </tr>
                      <tr>
                        <td className="py-3 px-4 font-mono text-xs text-[#111827]">INV-106</td>
                        <td className="py-3 px-4 font-medium text-[#111827]">Northstar Interiors</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[#111827]">₹38,000</td>
                        <td className="py-3 px-4 text-xs font-semibold text-[#D97706]">4 days</td>
                        <td className="py-3 px-4 text-xs text-[#64748B]">Send professional reminder</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. How It Works */}
        <section id="how-it-works" className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold tracking-tight text-[#111827]">
              How DuePing fits your weekly routine
            </h2>
            <p className="mt-2 text-base text-[#64748B]">
              Three focused steps from open invoice to recorded payment.
            </p>
          </div>
          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                step: '01. Track',
                title: 'Add clients and INR invoices',
                desc: 'Keep invoice numbers, due dates, optional GSTIN, and partial UPI/NEFT receipts in one searchable ledger.',
              },
              {
                step: '02. Draft & Review',
                title: 'Generate context-aware reminders',
                desc: 'Pick English or Hinglish and the right tone. Edit freely, save to history, and open WhatsApp only when ready.',
              },
              {
                step: '03. Learn',
                title: 'Understand payment behaviour',
                desc: 'Review overdue ageing buckets, monthly collections, and each client’s historical settlement timing.',
              },
            ].map((item) => (
              <div key={item.step} className="pt-5 border-t border-slate-300">
                <p className="text-xs font-semibold text-[#6941C6]">{item.step}</p>
                <h3 className="mt-2 text-lg font-semibold text-[#111827]">{item.title}</h3>
                <p className="mt-2 text-sm text-[#64748B] leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 6. Pricing */}
        <section id="pricing" className="border-y border-slate-200 bg-white">
          <div className="max-w-6xl mx-auto px-6 py-16 lg:py-24">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-[#111827]">
                Simple, predictable pricing in INR
              </h2>
              <p className="mt-2 text-base text-[#64748B]">
                Start free while you validate your workflow. Upgrade only when your receivables volume grows.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
              {(['free', 'pro', 'agency'] as const).map((tier) => {
                const plan = PLAN_ENTITLEMENTS[tier];
                const isHighlighted = tier === 'pro';
                return (
                  <div
                    key={tier}
                    className={`rounded-2xl border p-7 flex flex-col justify-between ${
                      isHighlighted
                        ? 'border-[#6941C6] bg-white shadow-sm'
                        : 'border-slate-200 bg-[#F8FAFC]'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-lg font-semibold text-[#111827]">{plan.name}</h3>
                        {isHighlighted ? (
                          <span className="text-xs font-semibold text-[#6941C6]">Recommended</span>
                        ) : null}
                      </div>
                      <p className="mt-4 flex items-baseline gap-1">
                        <span className="font-mono text-3xl font-bold text-[#111827] tabular-nums">
                          ₹{plan.price_inr}
                        </span>
                        <span className="text-sm text-[#64748B]">/month</span>
                      </p>

                      <ul className="mt-6 space-y-2.5 text-sm text-[#111827]">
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
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />AI payment reminders</li>
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />English &amp; Hinglish support</li>
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />WhatsApp-assisted reminders</li>
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Analytics &amp; follow-up queue</li>
                          </>
                        ) : (
                          <>
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Everything in Pro</li>
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Multiple team members (up to 5)</li>
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Multiple workspaces</li>
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Advanced client insights &amp; reports</li>
                            <li className="flex items-start gap-2"><Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />Custom reminder templates</li>
                          </>
                        )}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={tier === 'free' ? onStartFree : onOpenDemo}
                      className={`mt-8 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors ${
                        isHighlighted
                          ? 'bg-[#6941C6] hover:bg-[#5B34B3] text-white'
                          : 'border border-slate-300 bg-white hover:bg-slate-50 text-[#111827]'
                      }`}
                    >
                      {tier === 'free' ? 'Start Free' : 'Preview in Demo'}
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="mt-6 text-xs text-[#64748B]">
              Billing gateway integration is modular for future Razorpay launch. Preview mode uses development entitlement states with no charges.
            </p>
          </div>
        </section>

        {/* 7. FAQ */}
        <section id="faq" className="max-w-3xl mx-auto px-6 py-16 lg:py-24">
          <h2 className="text-3xl font-bold tracking-tight text-[#111827] text-center">
            Frequently asked questions
          </h2>
          <div className="mt-10 divide-y divide-slate-200 border-y border-slate-200 bg-white rounded-2xl overflow-hidden border">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#111827] hover:bg-slate-50 transition-colors"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#64748B] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen ? (
                    <div className="px-6 pb-5 text-sm text-[#64748B] leading-relaxed">
                      {item.a}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* 8. Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="font-display text-lg font-bold text-[#111827]">DuePing</p>
            <p className="mt-1 text-xs text-[#64748B]">
              Get Paid Without Chasing · Built for Indian service businesses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#64748B]">
            <a href="#features" className="hover:text-[#111827]">Features</a>
            <a href="#how-it-works" className="hover:text-[#111827]">How It Works</a>
            <a href="#pricing" className="hover:text-[#111827]">Pricing</a>
            <a href="#faq" className="hover:text-[#111827]">FAQ</a>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
              RLS-ready schema
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
