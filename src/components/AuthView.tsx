import { useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

interface AuthViewProps {
  initialMode?: AuthMode;
  onBack: () => void;
  onEnterDemo: () => void;
  onAuthSuccess: (user: {
    id: string;
    email: string;
    fullName: string;
    businessName: string;
  }) => void;
}

export function AuthView({
  initialMode = 'login',
  onBack,
  onEnterDemo,
  onAuthSuccess,
}: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');

    if (mode !== 'reset' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError('Enter your full name.');
        return;
      }
      if (!businessName.trim()) {
        setError('Enter your studio or business name.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
    }

    if (mode === 'reset') {
      if (password.length < 8) {
        setError('New password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isSupabaseConfigured && supabase) {
        if (mode === 'signup') {
          const { data, error: signUpError } = await supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              data: {
                full_name: fullName.trim(),
                business_name: businessName.trim(),
              },
            },
          });
          if (signUpError) throw signUpError;
          if (data.session?.user) {
            onAuthSuccess({
              id: data.session.user.id,
              email: data.session.user.email ?? email.trim(),
              fullName: fullName.trim(),
              businessName: businessName.trim(),
            });
          } else {
            setNotice('Account created. Check your inbox to verify your email before signing in.');
            setMode('login');
          }
          return;
        }

        if (mode === 'login') {
          const { data, error: signInError } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (signInError) throw signInError;
          const user = data.user;
          onAuthSuccess({
            id: user.id,
            email: user.email ?? email.trim(),
            fullName:
              (user.user_metadata?.full_name as string | undefined) ||
              email.trim().split('@')[0],
            businessName:
              (user.user_metadata?.business_name as string | undefined) || 'My Business',
          });
          return;
        }

        if (mode === 'forgot') {
          const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: window.location.origin,
          });
          if (resetErr) throw resetErr;
          setNotice('Password reset link sent to your email address.');
          return;
        }

        if (mode === 'reset') {
          const { error: updateErr } = await supabase.auth.updateUser({ password });
          if (updateErr) throw updateErr;
          setNotice('Password updated. You can now sign in with your new password.');
          setMode('login');
          return;
        }
      }

      // Supabase is not yet connected in this preview environment.
      // Give clear, honest feedback and allow immediate exploration via Demo Workspace.
      if (mode === 'forgot') {
        setNotice(
          'Connect Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) to send live password reset emails.'
        );
      } else if (mode === 'reset') {
        setNotice(
          'Connect Supabase environment variables to complete live password updates.'
        );
      } else {
        setError(
          'Supabase Auth is not connected yet in this environment. Use "Open Demo Workspace" below to explore the full product immediately, or configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to complete authentication request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="px-6 py-4 border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#64748B] hover:text-[#111827] transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to DuePing
          </button>
          <span className="font-display text-lg font-bold tracking-tight text-[#111827]">
            DuePing
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8">
          <h1 className="text-2xl font-bold tracking-tight text-[#111827]">
            {mode === 'login' && 'Sign in to DuePing'}
            {mode === 'signup' && 'Create your workspace'}
            {mode === 'forgot' && 'Reset your password'}
            {mode === 'reset' && 'Choose a new password'}
          </h1>
          <p className="mt-1.5 text-sm text-[#64748B]">
            {mode === 'login' && 'Track outstanding INR invoices and follow up calmly.'}
            {mode === 'signup' && 'Start on the Free plan — up to 5 clients and 5 active invoices.'}
            {mode === 'forgot' && 'Enter your email to receive a password reset link.'}
            {mode === 'reset' && 'Set a strong password of at least 8 characters.'}
          </p>

          {!isSupabaseConfigured ? (
            <div className="mt-5 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-[#64748B] leading-relaxed">
              Supabase keys are not configured in this environment. You can explore every workflow right now in the local Demo Workspace.
            </div>
          ) : null}

          {error ? (
            <div className="mt-5 flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-[#DC2626] leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : null}

          {notice ? (
            <div className="mt-5 flex items-start gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-[#16A34A] leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'signup' ? (
              <>
                <div>
                  <label htmlFor="auth-fullname" className="block text-xs font-medium text-[#111827] mb-1.5">
                    Full name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Rohan Kulkarni"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="auth-business" className="block text-xs font-medium text-[#111827] mb-1.5">
                    Business or studio name
                  </label>
                  <input
                    id="auth-business"
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="Kulkarni Digital Studio"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                    required
                  />
                </div>
              </>
            ) : null}

            {mode !== 'reset' ? (
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-[#111827] mb-1.5">
                  Work email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.in"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                  required
                />
              </div>
            ) : null}

            {mode !== 'forgot' ? (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#111827]">
                    {mode === 'reset' ? 'New password' : 'Password'}
                  </label>
                  {mode === 'login' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setNotice('');
                        setMode('forgot');
                      }}
                      className="text-xs font-medium text-[#6941C6] hover:text-[#4338CA]"
                    >
                      Forgot password?
                    </button>
                  ) : null}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                  required
                />
              </div>
            ) : null}

            {mode === 'reset' ? (
              <div>
                <label htmlFor="auth-confirm" className="block text-xs font-medium text-[#111827] mb-1.5">
                  Confirm new password
                </label>
                <input
                  id="auth-confirm"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#6941C6]/25 focus:border-[#6941C6]"
                  required
                />
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {submitting
                ? 'Please wait…'
                : mode === 'login'
                ? 'Sign in'
                : mode === 'signup'
                ? 'Create account'
                : mode === 'forgot'
                ? 'Send reset link'
                : 'Update password'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-[#64748B]">
            <div className="flex-1 h-px bg-slate-200" />
            <span>or</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={onEnterDemo}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-[#111827] transition-colors"
          >
            Open Demo Workspace
          </button>

          <div className="mt-6 text-center text-xs text-[#64748B] space-y-1">
            {mode === 'login' ? (
              <p>
                New to DuePing?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('signup');
                  }}
                  className="font-semibold text-[#6941C6] hover:text-[#4338CA]"
                >
                  Create an account
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setNotice('');
                    setMode('login');
                  }}
                  className="font-semibold text-[#6941C6] hover:text-[#4338CA]"
                >
                  Sign in
                </button>
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
