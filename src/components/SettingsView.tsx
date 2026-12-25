import { useEffect, useState, type FormEvent } from 'react';
import { RotateCcw, ShieldCheck } from 'lucide-react';
import type { Profile } from '../types/domain';
import { isValidGSTIN } from '../utils/invoices';
import { isSupabaseConfigured } from '../lib/supabase';
import { useToast } from './ui/Toast';

interface SettingsViewProps {
  profile: Profile;
  isDemoMode: boolean;
  onUpdateProfile: (patch: Partial<Profile>) => Promise<void> | void;
  onResetDemoData: () => void;
}

export function SettingsView({
  profile,
  isDemoMode,
  onUpdateProfile,
  onResetDemoData,
}: SettingsViewProps) {
  const { showToast } = useToast();
  const [form, setForm] = useState({
    full_name: profile.full_name,
    business_name: profile.business_name,
    email: profile.email,
    phone: profile.phone,
    gstin: profile.gstin ?? '',
    upi_id: profile.upi_id ?? '',
    address: profile.address ?? '',
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      full_name: profile.full_name,
      business_name: profile.business_name,
      email: profile.email,
      phone: profile.phone,
      gstin: profile.gstin ?? '',
      upi_id: profile.upi_id ?? '',
      address: profile.address ?? '',
    });
  }, [profile]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError('');
    if (!form.full_name.trim() || !form.business_name.trim()) {
      setError('Full name and business name are required.');
      return;
    }
    if (form.gstin.trim() && !isValidGSTIN(form.gstin)) {
      setError('Enter a valid 15-character GSTIN or leave blank.');
      return;
    }
    setSaving(true);
    try {
      await onUpdateProfile({
        full_name: form.full_name.trim(),
        business_name: form.business_name.trim(),
        phone: form.phone.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        upi_id: form.upi_id.trim(),
        address: form.address.trim(),
      });
      showToast('Business profile saved.');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Could not save profile.';
      setError(message);
      showToast(message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <h2 className="text-base font-semibold text-[#111827]">Business Profile</h2>
        <p className="text-xs text-[#64748B] mt-0.5">
          Used on generated PDF invoices and personalized payment reminders.
        </p>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          {error ? (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-[#DC2626]">
              {error}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-name" className="block text-xs font-medium text-[#111827] mb-1">
                Full name
              </label>
              <input
                id="set-name"
                type="text"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                required
              />
            </div>
            <div>
              <label htmlFor="set-business" className="block text-xs font-medium text-[#111827] mb-1">
                Business / Studio name
              </label>
              <input
                id="set-business"
                type="text"
                value={form.business_name}
                onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-email" className="block text-xs font-medium text-[#111827] mb-1">
                Account email
              </label>
              <input
                id="set-email"
                type="email"
                value={form.email}
                disabled
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-[#64748B]"
              />
            </div>
            <div>
              <label htmlFor="set-phone" className="block text-xs font-medium text-[#111827] mb-1">
                Phone number
              </label>
              <input
                id="set-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="set-gstin" className="block text-xs font-medium text-[#111827] mb-1">
                Business GSTIN (optional)
              </label>
              <input
                id="set-gstin"
                type="text"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                placeholder="27AADCK4512F1Z8"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
              />
            </div>
            <div>
              <label htmlFor="set-upi" className="block text-xs font-medium text-[#111827] mb-1">
                UPI ID (included in reminders if set)
              </label>
              <input
                id="set-upi"
                type="text"
                value={form.upi_id}
                onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
                placeholder="studio@icici"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="set-address" className="block text-xs font-medium text-[#111827] mb-1">
              Business address
            </label>
            <textarea
              id="set-address"
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save profile'}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-[#111827]">Data &amp; Security Architecture</h3>
            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
              {!isDemoMode && isSupabaseConfigured
                ? 'Connected to live Supabase PostgreSQL with Row Level Security. All clients, invoices, payments, reminders, and rules are stored per account.'
                : 'Running in local Demo Mode (saved only in this browser). Sign in with Supabase configured to persist data to PostgreSQL with Row Level Security.'}
            </p>
          </div>
        </div>

        {isDemoMode ? (
          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#64748B]">
              Restore the initial sample Indian agency clients, invoices, and payments.
            </p>
            <button
              type="button"
              onClick={() => {
                onResetDemoData();
                showToast('Demo workspace reset to initial sample data.');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#111827]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset demo data
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
