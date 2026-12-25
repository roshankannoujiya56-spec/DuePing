import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  Clock,
  CreditCard,
  FileText,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Plus,
  RefreshCw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type {
  Client,
  DateRangeKey,
  FollowUpRule,
  InvoiceStoredStatus,
  PaymentMethod,
  PlanTier,
  Profile,
  ReminderChannel,
  ReminderLanguage,
  ReminderStatus,
  ReminderTone,
  WorkspaceState,
} from './types/domain';
import {
  PLAN_ENTITLEMENTS,
  getDaysOverdue,
  getDisplayStatus,
  todayISODate,
} from './utils/invoices';
import { formatINR, getRemainingPaise } from './utils/money';
import {
  createEmptyWorkspaceForUser,
  loadDemoWorkspace,
  resetDemoWorkspace,
  saveDemoWorkspace,
} from './services/storage';
import {
  DbAuthError,
  createClientRecord,
  createInvoiceRecord,
  createReminderRecord,
  deleteClientRecord,
  deleteDraftInvoiceRecord,
  fetchWorkspaceData,
  markReminderSentRecord,
  recordPaymentRecord,
  updateClientRecord,
  updateFollowUpRuleRecord,
  updateInvoiceRecord,
  updateProfileRecord,
} from './services/duepingDb';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { ToastProvider, useToast } from './components/ui/Toast';
import { LandingPage } from './components/LandingPage';
import { AuthView, type AuthMode } from './components/AuthView';
import { OverviewView } from './components/OverviewView';
import { ClientsView } from './components/ClientsView';
import { InvoicesView } from './components/InvoicesView';
import { RemindersView } from './components/RemindersView';
import { FollowUpsView } from './components/FollowUpsView';
import { AnalyticsView } from './components/AnalyticsView';
import { PricingView } from './components/PricingView';
import { SettingsView } from './components/SettingsView';

const FOUNDER_AVATAR = '/src/assets/images/founder_avatar_1798220939581.jpg';

type AppRoute = 'landing' | 'auth' | 'app';
type AppTab =
  | 'overview'
  | 'clients'
  | 'invoices'
  | 'reminders'
  | 'followups'
  | 'analytics'
  | 'pricing'
  | 'settings';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'reminders', label: 'AI Reminders', icon: MessageSquare },
  { id: 'followups', label: 'Follow-ups', icon: Clock },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'pricing', label: 'Pricing', icon: CreditCard },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const TAB_TITLES: Record<AppTab, string> = {
  overview: 'Dashboard',
  clients: 'Clients',
  invoices: 'Invoices',
  reminders: 'AI Reminders',
  followups: 'Follow-ups',
  analytics: 'Analytics',
  pricing: 'Pricing & Plans',
  settings: 'Settings',
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

function DuePingApp() {
  const { showToast } = useToast();

  const [route, setRoute] = useState<AppRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'app';
    return 'landing';
  });
  const [authMode, setAuthMode] = useState<AuthMode>('signup');
  const [isDemoMode, setIsDemoMode] = useState<boolean>(true);
  const [authUser, setAuthUser] = useState<{
    id: string;
    email: string;
    fullName: string;
    businessName: string;
  } | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState('');
  const [activeTab, setActiveTab] = useState<AppTab>('overview');
  const [dateRange, setDateRange] = useState<DateRangeKey>('30d');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [reminderInvoiceId, setReminderInvoiceId] = useState<string | null>(null);
  const [openCreateInvoiceTrigger, setOpenCreateInvoiceTrigger] = useState(0);

  const [workspace, setWorkspace] = useState<WorkspaceState>(() => loadDemoWorkspace());

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const paymentInFlightRef = useRef<Set<string>>(new Set());

  // Persist demo state changes ONLY in Demo Mode (never write cloud user data to localStorage)
  useEffect(() => {
    if (isDemoMode) {
      saveDemoWorkspace(workspace);
    }
  }, [workspace, isDemoMode]);

  function clearPrivateState() {
    loadedUserIdRef.current = null;
    paymentInFlightRef.current.clear();
    setAuthUser(null);
    setWorkspaceLoading(false);
    setWorkspaceError('');
    setSelectedClientId(null);
    setSelectedInvoiceId(null);
    setReminderInvoiceId(null);
    setActiveTab('overview');
  }

  async function handleSessionExpired() {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    clearPrivateState();
    setIsDemoMode(true);
    setWorkspace(loadDemoWorkspace());
    setAuthMode('login');
    setRoute('auth');
    showToast('Your session expired. Please sign in again.', 'error');
  }

  async function loadCloudWorkspace(user: {
    id: string;
    email: string;
    fullName: string;
    businessName: string;
  }) {
    // Guard against concurrent duplicate loads (e.g. getSession + SIGNED_IN firing together)
    if (loadedUserIdRef.current === user.id) {
      return;
    }
    loadedUserIdRef.current = user.id;
    setIsDemoMode(false);
    setAuthUser(user);
    setWorkspaceLoading(true);
    setWorkspaceError('');
    // Reset to empty state while fetching so previous user/demo records never flash
    setWorkspace(createEmptyWorkspaceForUser(user));
    setRoute('app');

    try {
      const data = await fetchWorkspaceData(user);
      if (loadedUserIdRef.current !== user.id) return;
      setWorkspace(data);
    } catch (err: unknown) {
      loadedUserIdRef.current = null;
      if (err instanceof DbAuthError) {
        await handleSessionExpired();
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to load workspace data from Supabase.';
      setWorkspaceError(message);
      showToast(message, 'error');
    } finally {
      setWorkspaceLoading(false);
    }
  }

  function extractAuthUser(user: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, unknown>;
  }) {
    return {
      id: user.id,
      email: user.email ?? '',
      fullName:
        (user.user_metadata?.full_name as string | undefined) ||
        (user.email ?? 'User').split('@')[0],
      businessName:
        (user.user_metadata?.business_name as string | undefined) || 'My Business',
    };
  }

  // Listen for active Supabase session and auth lifecycle events if configured
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    let active = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        showToast('Unable to restore your session. Please sign in again.', 'error');
        return;
      }
      if (data.session?.user) {
        const mapped = extractAuthUser(data.session.user);
        if (loadedUserIdRef.current !== mapped.id) {
          void loadCloudWorkspace(mapped);
        }
      }
    });

    const { data: subscriptionData } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('reset');
        setRoute('auth');
      } else if (event === 'SIGNED_OUT') {
        clearPrivateState();
        setIsDemoMode(true);
        setWorkspace(loadDemoWorkspace());
        setRoute('landing');
      } else if (event === 'SIGNED_IN' && session?.user) {
        const mapped = extractAuthUser(session.user);
        if (loadedUserIdRef.current !== mapped.id) {
          void loadCloudWorkspace(mapped);
        }
      } else if (event === 'TOKEN_REFRESHED' && session?.user) {
        setAuthUser(extractAuthUser(session.user));
      }
    });

    return () => {
      active = false;
      subscriptionData.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close popovers on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, []);

  const entitlements = PLAN_ENTITLEMENTS[workspace.subscription.plan];
  const today = todayISODate();

  const overdueAlerts = useMemo(
    () =>
      workspace.invoices
        .filter((inv) => getDisplayStatus(inv, today) === 'overdue')
        .sort((a, b) => getDaysOverdue(b, today) - getDaysOverdue(a, today)),
    [workspace.invoices, today]
  );

  async function runDbMutation<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err: unknown) {
      if (err instanceof DbAuthError) {
        await handleSessionExpired();
      }
      throw err;
    }
  }

  // Workspace mutation handlers (Demo Mode = localStorage; Signed-in = real Supabase Postgres)
  async function handleAddClient(input: Omit<Client, 'id' | 'user_id' | 'created_at'>) {
    if (!isDemoMode && authUser) {
      const created = await runDbMutation(() => createClientRecord(authUser.id, input));
      setWorkspace((prev) => ({
        ...prev,
        clients: [created, ...prev.clients],
      }));
      return;
    }
    const newClient: Client = {
      ...input,
      id: makeId('cli'),
      user_id: workspace.profile.id,
      created_at: new Date().toISOString(),
    };
    setWorkspace((prev) => ({
      ...prev,
      clients: [newClient, ...prev.clients],
    }));
  }

  async function handleUpdateClient(
    id: string,
    input: Omit<Client, 'id' | 'user_id' | 'created_at'>
  ) {
    if (!isDemoMode && authUser) {
      const updated = await runDbMutation(() => updateClientRecord(authUser.id, id, input));
      setWorkspace((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === id ? updated : c)),
      }));
      return;
    }
    setWorkspace((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => (c.id === id ? { ...c, ...input } : c)),
    }));
  }

  async function handleDeleteClient(id: string) {
    if (!isDemoMode && authUser) {
      await runDbMutation(() => deleteClientRecord(authUser.id, id));
      setWorkspace((prev) => ({
        ...prev,
        clients: prev.clients.filter((c) => c.id !== id),
      }));
      return;
    }
    setWorkspace((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== id),
    }));
  }

  async function handleCreateInvoice(input: {
    client_id: string;
    invoice_number: string;
    description: string;
    amount_paise: number;
    issue_date: string;
    due_date: string;
    status: InvoiceStoredStatus;
    notes?: string;
  }) {
    if (!isDemoMode && authUser) {
      const { invoice, payment } = await runDbMutation(() =>
        createInvoiceRecord(authUser.id, input)
      );
      setWorkspace((prev) => ({
        ...prev,
        invoices: [invoice, ...prev.invoices],
        payments: payment ? [payment, ...prev.payments] : prev.payments,
      }));
      return;
    }

    const now = new Date().toISOString();
    const paidAmount = input.status === 'paid' ? input.amount_paise : 0;
    const invId = makeId('inv');
    const newInvoice = {
      id: invId,
      user_id: workspace.profile.id,
      client_id: input.client_id,
      invoice_number: input.invoice_number,
      description: input.description,
      amount_paise: input.amount_paise,
      paid_amount_paise: paidAmount,
      issue_date: input.issue_date,
      due_date: input.due_date,
      status: input.status,
      notes: input.notes,
      created_at: now,
      updated_at: now,
    };

    setWorkspace((prev) => ({
      ...prev,
      invoices: [newInvoice, ...prev.invoices],
      payments:
        paidAmount > 0
          ? [
              {
                id: makeId('pay'),
                user_id: prev.profile.id,
                invoice_id: invId,
                amount_paise: paidAmount,
                payment_date: input.issue_date,
                payment_method: 'bank_transfer' as PaymentMethod,
                reference: 'Marked paid on creation',
                created_at: now,
              },
              ...prev.payments,
            ]
          : prev.payments,
    }));
  }

  async function handleUpdateInvoice(
    id: string,
    input: {
      client_id: string;
      invoice_number: string;
      description: string;
      amount_paise: number;
      issue_date: string;
      due_date: string;
      status: InvoiceStoredStatus;
      notes?: string;
    }
  ) {
    if (!isDemoMode && authUser) {
      const existing = workspace.invoices.find((i) => i.id === id);
      if (!existing) throw new Error('Invoice not found.');
      const { invoice, payment } = await runDbMutation(() =>
        updateInvoiceRecord(authUser.id, id, existing, input)
      );
      setWorkspace((prev) => ({
        ...prev,
        invoices: prev.invoices.map((inv) => (inv.id === id ? invoice : inv)),
        payments: payment ? [payment, ...prev.payments] : prev.payments,
      }));
      return;
    }

    const now = new Date().toISOString();
    setWorkspace((prev) => {
      const target = prev.invoices.find((i) => i.id === id);
      if (!target) return prev;

      const safeAmountPaise = Math.max(target.paid_amount_paise, Math.round(input.amount_paise));
      const desiredPaid =
        input.status === 'paid'
          ? safeAmountPaise
          : Math.min(target.paid_amount_paise, safeAmountPaise);
      const balanceDelta = desiredPaid - target.paid_amount_paise;
      const derivedStatus: InvoiceStoredStatus =
        desiredPaid >= safeAmountPaise
          ? 'paid'
          : desiredPaid > 0
          ? 'partially_paid'
          : input.status === 'partially_paid'
          ? 'pending'
          : input.status;

      const nextPayments =
        balanceDelta > 0
          ? [
              {
                id: makeId('pay'),
                user_id: prev.profile.id,
                invoice_id: target.id,
                amount_paise: balanceDelta,
                payment_date: todayISODate(),
                payment_method: 'bank_transfer' as PaymentMethod,
                reference: 'Marked paid via invoice edit',
                created_at: now,
              },
              ...prev.payments,
            ]
          : prev.payments;

      const nextInvoices = prev.invoices.map((inv) =>
        inv.id === id
          ? {
              ...inv,
              ...input,
              amount_paise: safeAmountPaise,
              paid_amount_paise: desiredPaid,
              status: derivedStatus,
              updated_at: now,
            }
          : inv
      );

      return {
        ...prev,
        invoices: nextInvoices,
        payments: nextPayments,
      };
    });
  }

  async function handleDeleteDraftInvoice(id: string) {
    if (!isDemoMode && authUser) {
      await runDbMutation(() => deleteDraftInvoiceRecord(authUser.id, id));
      setWorkspace((prev) => ({
        ...prev,
        invoices: prev.invoices.filter((i) => i.id !== id),
      }));
      return;
    }
    setWorkspace((prev) => ({
      ...prev,
      invoices: prev.invoices.filter(
        (i) => !(i.id === id && i.status === 'draft' && i.paid_amount_paise === 0)
      ),
    }));
  }

  async function handleRecordPayment(input: {
    invoice_id: string;
    amount_paise: number;
    payment_date: string;
    payment_method: PaymentMethod;
    reference?: string;
    notes?: string;
  }) {
    const safeAmount = Math.round(input.amount_paise);
    if (!Number.isSafeInteger(safeAmount) || safeAmount <= 0) {
      throw new Error('Payment amount must be a positive integer paise value.');
    }

    // Prevent concurrent duplicate payment inserts on the same invoice
    if (paymentInFlightRef.current.has(input.invoice_id)) {
      throw new Error('A payment for this invoice is already being saved.');
    }
    paymentInFlightRef.current.add(input.invoice_id);

    try {
      if (!isDemoMode && authUser) {
        const { payment, invoice } = await runDbMutation(() =>
          recordPaymentRecord(authUser.id, { ...input, amount_paise: safeAmount })
        );
        setWorkspace((prev) => ({
          ...prev,
          payments: [payment, ...prev.payments],
          invoices: prev.invoices.map((inv) => (inv.id === invoice.id ? invoice : inv)),
        }));
        return;
      }

      const target = workspace.invoices.find((inv) => inv.id === input.invoice_id);
      if (!target || target.status === 'draft') {
        throw new Error('Cannot record a payment against a draft invoice.');
      }
      const remaining = getRemainingPaise(target.amount_paise, target.paid_amount_paise);
      if (safeAmount > remaining) {
        throw new Error(`Payment exceeds remaining balance of ${formatINR(remaining)}.`);
      }

      const now = new Date().toISOString();
      setWorkspace((prev) => {
        const invTarget = prev.invoices.find((inv) => inv.id === input.invoice_id);
        if (!invTarget || invTarget.status === 'draft') return prev;

        const newPayment = {
          id: makeId('pay'),
          user_id: prev.profile.id,
          ...input,
          amount_paise: safeAmount,
          created_at: now,
        };

        const nextPayments = [newPayment, ...prev.payments];
        const totalPaidForInv = nextPayments
          .filter((p) => p.invoice_id === input.invoice_id)
          .reduce((s, p) => s + p.amount_paise, 0);

        const nextInvoices = prev.invoices.map((inv) => {
          if (inv.id !== input.invoice_id) return inv;
          const clampedPaid = Math.min(totalPaidForInv, inv.amount_paise);
          const nextStatus: InvoiceStoredStatus =
            clampedPaid >= inv.amount_paise
              ? 'paid'
              : clampedPaid > 0
              ? 'partially_paid'
              : inv.status;
          return {
            ...inv,
            paid_amount_paise: clampedPaid,
            status: nextStatus,
            updated_at: now,
          };
        });

        return {
          ...prev,
          payments: nextPayments,
          invoices: nextInvoices,
        };
      });
    } finally {
      paymentInFlightRef.current.delete(input.invoice_id);
    }
  }

  async function handleSaveReminder(input: {
    invoice_id: string;
    client_id: string;
    message: string;
    language: ReminderLanguage;
    tone: ReminderTone;
    channel: ReminderChannel;
    status: ReminderStatus;
    source: 'gemini' | 'template';
  }) {
    if (!isDemoMode && authUser) {
      const created = await runDbMutation(() => createReminderRecord(authUser.id, input));
      setWorkspace((prev) => ({
        ...prev,
        reminders: [created, ...prev.reminders],
      }));
      return;
    }

    const now = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      reminders: [
        {
          id: makeId('rem'),
          user_id: prev.profile.id,
          ...input,
          sent_at: input.status === 'marked_sent' ? now : undefined,
          created_at: now,
        },
        ...prev.reminders,
      ],
    }));
  }

  async function handleMarkReminderSent(id: string) {
    if (!isDemoMode && authUser) {
      const updated = await runDbMutation(() => markReminderSentRecord(authUser.id, id));
      setWorkspace((prev) => ({
        ...prev,
        reminders: prev.reminders.map((r) => (r.id === id ? updated : r)),
      }));
      return;
    }

    const now = new Date().toISOString();
    setWorkspace((prev) => ({
      ...prev,
      reminders: prev.reminders.map((r) =>
        r.id === id ? { ...r, status: 'marked_sent', sent_at: now } : r
      ),
    }));
  }

  async function handleUpdateRule(id: string, patch: Partial<FollowUpRule>) {
    if (!isDemoMode && authUser) {
      const updated = await runDbMutation(() => updateFollowUpRuleRecord(authUser.id, id, patch));
      setWorkspace((prev) => ({
        ...prev,
        rules: prev.rules.map((r) => (r.id === id ? updated : r)),
      }));
      return;
    }

    setWorkspace((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  }

  async function handleUpdateProfile(patch: Partial<Profile>) {
    if (!isDemoMode && authUser) {
      const updated = await runDbMutation(() => updateProfileRecord(authUser.id, patch));
      setWorkspace((prev) => ({
        ...prev,
        profile: updated,
      }));
      return;
    }

    setWorkspace((prev) => ({
      ...prev,
      profile: { ...prev.profile, ...patch },
    }));
  }

  function handleSelectDevPlan(plan: PlanTier) {
    // Subscription records are strictly read-only for authenticated users.
    if (!isDemoMode) return;
    setWorkspace((prev) => ({
      ...prev,
      subscription: { ...prev.subscription, plan },
    }));
  }

  function handleResetDemoData() {
    if (!isDemoMode) return;
    const fresh = resetDemoWorkspace();
    setWorkspace(fresh);
    setSelectedClientId(null);
    setSelectedInvoiceId(null);
  }

  async function handleLogout() {
    if (isSupabaseConfigured && supabase && !isDemoMode) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    setProfileMenuOpen(false);
    clearPrivateState();
    setIsDemoMode(true);
    setWorkspace(loadDemoWorkspace());
    setRoute('landing');
    showToast('Signed out.');
  }

  function navigateToDraftReminder(invoiceId: string) {
    setReminderInvoiceId(invoiceId);
    setActiveTab('reminders');
    setMobileSidebarOpen(false);
  }

  function navigateToInvoice(invoiceId: string) {
    setSelectedInvoiceId(invoiceId);
    setActiveTab('invoices');
    setMobileSidebarOpen(false);
  }

  function navigateToClient(clientId: string) {
    setSelectedClientId(clientId);
    setActiveTab('clients');
    setMobileSidebarOpen(false);
  }

  function triggerAddInvoice() {
    setActiveTab('invoices');
    setOpenCreateInvoiceTrigger((n) => n + 1);
    setMobileSidebarOpen(false);
  }

  if (route === 'landing') {
    return (
      <LandingPage
        onStartFree={() => {
          setAuthMode('signup');
          setRoute('auth');
        }}
        onOpenDemo={() => {
          setIsDemoMode(true);
          setWorkspace(loadDemoWorkspace());
          setRoute('app');
        }}
      />
    );
  }

  if (route === 'auth') {
    return (
      <AuthView
        initialMode={authMode}
        onBack={() => setRoute('landing')}
        onEnterDemo={() => {
          setIsDemoMode(true);
          setWorkspace(loadDemoWorkspace());
          setRoute('app');
        }}
        onAuthSuccess={(user) => {
          void loadCloudWorkspace(user).then(() => {
            showToast(`Welcome, ${user.fullName}.`);
          });
        }}
      />
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className="font-display text-xl font-bold tracking-tight text-[#111827]"
        >
          DuePing
        </button>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-[#64748B] hover:bg-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                if (item.id !== 'clients') setSelectedClientId(null);
                setMobileSidebarOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#6941C6]/8 text-[#6941C6]'
                  : 'text-[#64748B] hover:text-[#111827] hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
              {item.id === 'invoices' && overdueAlerts.length > 0 ? (
                <span className="ml-auto font-mono text-[11px] font-semibold text-[#DC2626] tabular-nums">
                  {overdueAlerts.length}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 text-xs text-[#64748B] space-y-1">
        <p className="font-semibold text-[#111827] truncate">{workspace.profile.business_name}</p>
        <p>
          Plan: {entitlements.name}
          {isDemoMode ? ' · Demo Mode' : ''}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden flex no-print"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileSidebarOpen(false);
          }}
        >
          <div className="fixed inset-0 bg-[#111827]/40" />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{sidebarContent}</div>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-[#111827] hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#111827] leading-tight truncate">
                {TAB_TITLES[activeTab]}
              </h1>
              <p className="hidden sm:block text-xs text-[#64748B] truncate">
                {workspace.profile.business_name}
                {isDemoMode ? ' · Sample demo data' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {activeTab === 'overview' ? (
              <select
                aria-label="Dashboard date range"
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as DateRangeKey)}
                className="hidden md:block px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-[#111827]"
              >
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="90d">Last 90 days</option>
                <option value="year">This year</option>
              </select>
            ) : null}

            {/* Notifications popover */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label={`Notifications (${overdueAlerts.length} overdue)`}
                onClick={() => {
                  setNotificationsOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                className="relative p-2 rounded-lg text-[#64748B] hover:text-[#111827] hover:bg-slate-100 transition-colors"
              >
                <Bell className="w-4 h-4" />
                {overdueAlerts.length > 0 ? (
                  <span className="absolute top-1 right-1 text-[9px] font-bold leading-none text-[#DC2626] tabular-nums">
                    {overdueAlerts.length}
                  </span>
                ) : null}
              </button>
              {notificationsOpen ? (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-100 text-xs font-semibold text-[#111827]">
                    Overdue alerts ({overdueAlerts.length})
                  </div>
                  {overdueAlerts.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-[#64748B]">
                      No overdue invoices right now.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                      {overdueAlerts.map((inv) => {
                        const c = workspace.clients.find((cl) => cl.id === inv.client_id);
                        return (
                          <li key={inv.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setNotificationsOpen(false);
                                navigateToDraftReminder(inv.id);
                              }}
                              className="w-full px-4 py-3 text-left hover:bg-slate-50 transition-colors"
                            >
                              <div className="flex justify-between gap-2 text-xs">
                                <span className="font-semibold text-[#111827] truncate">
                                  {c?.business_name || c?.name || 'Client'}
                                </span>
                                <span className="font-mono text-[#DC2626] tabular-nums shrink-0">
                                  {getDaysOverdue(inv, today)}d late
                                </span>
                              </div>
                              <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
                                {inv.invoice_number} ·{' '}
                                {formatINR(getRemainingPaise(inv.amount_paise, inv.paid_amount_paise))}
                              </p>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            {/* Primary Add Invoice Button */}
            <button
              type="button"
              aria-label="Add invoice"
              onClick={triggerAddInvoice}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Add Invoice</span>
            </button>

            {/* Profile menu */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                aria-label="Open profile menu"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setNotificationsOpen(false);
                }}
                className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 bg-slate-100 shrink-0"
              >
                <img
                  src={FOUNDER_AVATAR}
                  alt={workspace.profile.full_name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
              {profileMenuOpen ? (
                <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-40">
                  <div className="px-4 py-3 border-b border-slate-100">
                    <p className="text-xs font-semibold text-[#111827] truncate">
                      {workspace.profile.full_name}
                    </p>
                    <p className="text-[11px] text-[#64748B] truncate">{workspace.profile.email}</p>
                  </div>
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setActiveTab('settings');
                      }}
                      className="w-full px-4 py-2 text-left text-xs text-[#111827] hover:bg-slate-50 flex items-center gap-2"
                    >
                      <Settings className="w-3.5 h-3.5 text-[#64748B]" />
                      Settings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        setActiveTab('pricing');
                      }}
                      className="w-full px-4 py-2 text-left text-xs text-[#111827] hover:bg-slate-50 flex items-center gap-2"
                    >
                      <CreditCard className="w-3.5 h-3.5 text-[#64748B]" />
                      Plan &amp; Billing ({entitlements.name})
                    </button>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full px-4 py-2 text-left text-xs text-[#DC2626] hover:bg-red-50 flex items-center gap-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {!isDemoMode && workspaceLoading ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center text-center">
              <Loader2 className="w-6 h-6 text-[#6941C6] animate-spin" />
              <p className="mt-3 text-sm font-semibold text-[#111827]">
                Loading your workspace…
              </p>
              <p className="mt-1 text-xs text-[#64748B]">
                Fetching your clients, invoices, payments, and reminder rules from Supabase.
              </p>
            </div>
          ) : !isDemoMode && workspaceError ? (
            <div className="bg-white border border-red-200 rounded-2xl p-10 text-center max-w-lg mx-auto">
              <AlertCircle className="w-6 h-6 text-[#DC2626] mx-auto" />
              <h2 className="mt-3 text-base font-semibold text-[#111827]">
                Could not load your Supabase workspace
              </h2>
              <p className="mt-1.5 text-xs text-[#64748B] leading-relaxed">{workspaceError}</p>
              <div className="mt-5 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => authUser && void loadCloudWorkspace(authUser)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6941C6] hover:bg-[#5B34B3] text-white text-xs font-semibold"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#111827]"
                >
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <>
              {isDemoMode ? (
                <div className="mb-5 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2 no-print">
                  <span>
                    <strong className="font-semibold">Demo Mode:</strong> Sample data is saved only in this browser&apos;s local storage — not synced to a cloud database.
                  </span>
                </div>
              ) : null}
              {activeTab === 'overview' ? (
            <OverviewView
              clients={workspace.clients}
              invoices={workspace.invoices}
              payments={workspace.payments}
              reminders={workspace.reminders}
              rules={workspace.rules}
              dateRange={dateRange}
              onAddInvoice={triggerAddInvoice}
              onNavigate={(tab) => setActiveTab(tab as AppTab)}
              onDraftReminder={navigateToDraftReminder}
              onOpenInvoice={navigateToInvoice}
              onOpenClient={navigateToClient}
            />
          ) : null}

          {activeTab === 'clients' ? (
            <ClientsView
              clients={workspace.clients}
              invoices={workspace.invoices}
              payments={workspace.payments}
              entitlements={entitlements}
              selectedClientId={selectedClientId}
              onSelectClient={setSelectedClientId}
              onAddClient={handleAddClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              onDraftReminder={navigateToDraftReminder}
              onOpenInvoice={navigateToInvoice}
              onOpenUpgrade={() => setActiveTab('pricing')}
            />
          ) : null}

          {activeTab === 'invoices' ? (
            <InvoicesView
              profile={workspace.profile}
              clients={workspace.clients}
              invoices={workspace.invoices}
              payments={workspace.payments}
              entitlements={entitlements}
              openCreateTrigger={openCreateInvoiceTrigger}
              selectedInvoiceId={selectedInvoiceId}
              onSelectInvoice={setSelectedInvoiceId}
              onCreateInvoice={handleCreateInvoice}
              onUpdateInvoice={handleUpdateInvoice}
              onDeleteDraftInvoice={handleDeleteDraftInvoice}
              onRecordPayment={handleRecordPayment}
              onDraftReminder={navigateToDraftReminder}
              onOpenUpgrade={() => setActiveTab('pricing')}
            />
          ) : null}

          {activeTab === 'reminders' ? (
            <RemindersView
              profile={workspace.profile}
              clients={workspace.clients}
              invoices={workspace.invoices}
              reminders={workspace.reminders}
              entitlements={entitlements}
              initialInvoiceId={reminderInvoiceId}
              onSaveReminder={handleSaveReminder}
              onMarkReminderSent={handleMarkReminderSent}
              onOpenUpgrade={() => setActiveTab('pricing')}
            />
          ) : null}

          {activeTab === 'followups' ? (
            <FollowUpsView
              clients={workspace.clients}
              invoices={workspace.invoices}
              reminders={workspace.reminders}
              rules={workspace.rules}
              entitlements={entitlements}
              onUpdateRule={handleUpdateRule}
              onDraftReminder={navigateToDraftReminder}
              onOpenUpgrade={() => setActiveTab('pricing')}
            />
          ) : null}

          {activeTab === 'analytics' ? (
            <AnalyticsView
              clients={workspace.clients}
              invoices={workspace.invoices}
              payments={workspace.payments}
              entitlements={entitlements}
              dateRange={dateRange}
              onChangeDateRange={setDateRange}
              onOpenUpgrade={() => setActiveTab('pricing')}
            />
          ) : null}

          {activeTab === 'pricing' ? (
            <PricingView
              currentPlan={workspace.subscription.plan}
              isDemoMode={isDemoMode}
              onSelectDevPlan={handleSelectDevPlan}
            />
          ) : null}

          {activeTab === 'settings' ? (
            <SettingsView
              profile={workspace.profile}
              isDemoMode={isDemoMode}
              onUpdateProfile={handleUpdateProfile}
              onResetDemoData={handleResetDemoData}
            />
          ) : null}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <DuePingApp />
    </ToastProvider>
  );
}
