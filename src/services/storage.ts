import type { FollowUpRule, WorkspaceState } from '../types/domain';
import { createDemoSeedState } from '../data/demoSeed';

const DEMO_STORAGE_KEY = 'dueping_demo_workspace_v1';

export const DEFAULT_FOLLOW_UP_RULES: Array<Omit<FollowUpRule, 'id'>> = [
  {
    label: 'Before due date (3 days early)',
    offset_days: -3,
    tone: 'friendly',
    language: 'english',
    channel: 'email',
    enabled: true,
  },
  {
    label: 'On due date',
    offset_days: 0,
    tone: 'professional',
    language: 'english',
    channel: 'whatsapp',
    enabled: true,
  },
  {
    label: '3 days overdue',
    offset_days: 3,
    tone: 'professional',
    language: 'hinglish',
    channel: 'whatsapp',
    enabled: true,
  },
  {
    label: '7 days overdue',
    offset_days: 7,
    tone: 'polite_firm',
    language: 'english',
    channel: 'whatsapp',
    enabled: true,
  },
  {
    label: '14 days overdue (Escalation suggestion)',
    offset_days: 14,
    tone: 'urgent',
    language: 'english',
    channel: 'email',
    enabled: true,
  },
];

export function loadDemoWorkspace(): WorkspaceState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) {
      const seed = createDemoSeedState();
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (!parsed || !Array.isArray(parsed.clients) || !Array.isArray(parsed.invoices)) {
      throw new Error('Corrupt demo state');
    }
    return parsed;
  } catch {
    const seed = createDemoSeedState();
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(seed));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
    return seed;
  }
}

export function saveDemoWorkspace(state: WorkspaceState): void {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetDemoWorkspace(): WorkspaceState {
  const seed = createDemoSeedState();
  saveDemoWorkspace(seed);
  return seed;
}

export function createEmptyWorkspaceForUser(user: {
  id: string;
  email: string;
  fullName: string;
  businessName: string;
}): WorkspaceState {
  const now = new Date().toISOString();
  const end = new Date(Date.now() + 30 * 86_400_000).toISOString();
  return {
    profile: {
      id: user.id,
      full_name: user.fullName,
      business_name: user.businessName,
      email: user.email,
      phone: '',
      gstin: '',
      upi_id: '',
      address: '',
      created_at: now,
    },
    clients: [],
    invoices: [],
    payments: [],
    reminders: [],
    rules: DEFAULT_FOLLOW_UP_RULES.map((rule, idx) => ({
      ...rule,
      id: `rule-${idx + 1}`,
    })),
    subscription: {
      id: `sub-${user.id}`,
      user_id: user.id,
      plan: 'free',
      status: 'active',
      current_period_start: now,
      current_period_end: end,
      created_at: now,
    },
  };
}
