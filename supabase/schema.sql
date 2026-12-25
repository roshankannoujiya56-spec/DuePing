-- =============================================================================
-- DuePing — Accounts Receivable & Payment Collection SaaS
-- PostgreSQL Schema & Strict Row Level Security (Supabase Compatible)
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. PROFILES
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) >= 1 and char_length(full_name) <= 120),
  business_name text not null check (char_length(business_name) >= 1 and char_length(business_name) <= 140),
  email text not null unique,
  phone text default '',
  gstin text default '',
  upi_id text default '',
  address text default '',
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. CLIENTS
-- -----------------------------------------------------------------------------
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) >= 1 and char_length(name) <= 120),
  business_name text not null default '',
  email text not null default '',
  phone text not null default '',
  address text not null default '',
  gstin text default '' check (
    gstin = '' or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$'
  ),
  notes text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_clients_user_id on public.clients(user_id);

-- -----------------------------------------------------------------------------
-- 3. INVOICES (integer paise for monetary integrity)
-- -----------------------------------------------------------------------------
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete restrict,
  invoice_number text not null check (char_length(invoice_number) >= 1 and char_length(invoice_number) <= 40),
  description text not null default '',
  amount_paise bigint not null check (amount_paise > 0),
  paid_amount_paise bigint not null default 0 check (paid_amount_paise >= 0 and paid_amount_paise <= amount_paise),
  issue_date date not null,
  due_date date not null check (due_date >= issue_date),
  status text not null check (status in ('draft', 'sent', 'pending', 'partially_paid', 'paid')),
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, invoice_number),
  constraint chk_draft_unpaid check (not (status = 'draft' and paid_amount_paise > 0))
);

create index if not exists idx_invoices_user_id on public.invoices(user_id);
create index if not exists idx_invoices_client_id on public.invoices(client_id);
create index if not exists idx_invoices_due_date on public.invoices(user_id, due_date);

-- Auto-update updated_at
create or replace function public.handle_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_invoices_updated_at on public.invoices;
create trigger trg_invoices_updated_at
  before update on public.invoices
  for each row execute function public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 4. PAYMENTS (audit-friendly ledger)
-- -----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  amount_paise bigint not null check (amount_paise > 0),
  payment_date date not null,
  payment_method text not null check (
    payment_method in ('upi', 'neft', 'rtgs', 'imps', 'bank_transfer', 'card', 'cash', 'other')
  ),
  reference text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_user_id on public.payments(user_id);
create index if not exists idx_payments_invoice_id on public.payments(invoice_id);

-- Prevent clients from spoofing paid_amount_paise, changing user_id, or dropping amount below paid total
create or replace function public.guard_invoice_integrity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ledger_paid bigint;
begin
  if tg_op = 'INSERT' then
    if new.paid_amount_paise <> 0 then
      raise exception 'New invoices must start with paid_amount_paise = 0; record payments via the payments table.';
    end if;
    return new;
  end if;

  if new.user_id <> old.user_id then
    raise exception 'Cannot transfer invoice ownership.';
  end if;

  if pg_trigger_depth() <= 1 then
    select coalesce(sum(amount_paise), 0) into v_ledger_paid
    from public.payments
    where invoice_id = old.id;

    if new.amount_paise < v_ledger_paid then
      raise exception 'Invoice amount cannot be less than recorded payments (% paise).', v_ledger_paid;
    end if;

    if new.paid_amount_paise <> v_ledger_paid then
      raise exception 'paid_amount_paise is managed automatically by the payments ledger.';
    end if;

    if new.status = 'draft' and v_ledger_paid > 0 then
      raise exception 'Cannot revert an invoice with recorded payments back to draft.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_invoices_guard_integrity on public.invoices;
create trigger trg_invoices_guard_integrity
  before insert or update on public.invoices
  for each row execute function public.guard_invoice_integrity();

-- Validate incoming payments before inserting/updating (blocks draft payments & overpayment)
create or replace function public.validate_payment_against_invoice()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_invoice record;
  v_existing_paid bigint;
begin
  select id, user_id, amount_paise, status into v_invoice
  from public.invoices
  where id = new.invoice_id
  for update;

  if not found then
    raise exception 'Invoice not found.';
  end if;

  if v_invoice.user_id <> new.user_id then
    raise exception 'Payment owner must match invoice owner.';
  end if;

  if v_invoice.status = 'draft' then
    raise exception 'Cannot record a payment against a draft invoice.';
  end if;

  select coalesce(sum(amount_paise), 0) into v_existing_paid
  from public.payments
  where invoice_id = new.invoice_id
    and (tg_op = 'INSERT' or id <> new.id);

  if (v_existing_paid + new.amount_paise) > v_invoice.amount_paise then
    raise exception 'Payment exceeds remaining invoice balance.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_payments_validate on public.payments;
create trigger trg_payments_validate
  before insert or update on public.payments
  for each row execute function public.validate_payment_against_invoice();

-- Atomic server-side balance synchronization when a payment is recorded
create or replace function public.sync_invoice_paid_amount()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_total_paid bigint;
  v_invoice_amount bigint;
begin
  select coalesce(sum(amount_paise), 0) into v_total_paid
  from public.payments
  where invoice_id = coalesce(new.invoice_id, old.invoice_id);

  select amount_paise into v_invoice_amount
  from public.invoices
  where id = coalesce(new.invoice_id, old.invoice_id);

  update public.invoices
  set
    paid_amount_paise = least(v_total_paid, v_invoice_amount),
    status = case
      when v_total_paid >= v_invoice_amount then 'paid'
      when v_total_paid > 0 then 'partially_paid'
      when status = 'paid' or status = 'partially_paid' then 'pending'
      else status
    end
  where id = coalesce(new.invoice_id, old.invoice_id);

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_payments_sync_invoice on public.payments;
create trigger trg_payments_sync_invoice
  after insert or update or delete on public.payments
  for each row execute function public.sync_invoice_paid_amount();

-- Protect immutable profile columns from client updates
create or replace function public.guard_profile_immutable_fields()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.id <> old.id or new.email <> old.email or new.created_at <> old.created_at then
    raise exception 'Profile id, email, and created_at are immutable.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_guard_immutable on public.profiles;
create trigger trg_profiles_guard_immutable
  before update on public.profiles
  for each row execute function public.guard_profile_immutable_fields();

-- -----------------------------------------------------------------------------
-- 5. REMINDERS
-- -----------------------------------------------------------------------------
create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  message text not null check (char_length(message) >= 1 and char_length(message) <= 4000),
  language text not null check (language in ('english', 'hinglish')),
  tone text not null check (tone in ('friendly', 'professional', 'polite_firm', 'urgent')),
  channel text not null check (channel in ('email', 'whatsapp', 'manual')),
  status text not null check (status in ('prepared', 'marked_sent', 'scheduled')),
  source text check (source in ('gemini', 'template')),
  scheduled_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_reminders_user_id on public.reminders(user_id);
create index if not exists idx_reminders_invoice_id on public.reminders(invoice_id);

-- Enforce reminder ownership and invoice-client consistency on both OLD and NEW rows
create or replace function public.guard_reminder_integrity()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old_invoice record;
  v_old_client record;
  v_new_invoice record;
  v_new_client record;
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id then
      raise exception 'Cannot transfer reminder ownership.';
    end if;

    -- Validate existing (OLD) relationship as defense-in-depth alongside RLS USING
    select id, user_id, client_id into v_old_invoice
    from public.invoices
    where id = old.invoice_id;

    if not found then
      raise exception 'Existing reminder references missing invoice.';
    end if;

    select id, user_id into v_old_client
    from public.clients
    where id = old.client_id;

    if not found then
      raise exception 'Existing reminder references missing client.';
    end if;

    if v_old_invoice.user_id <> old.user_id
       or v_old_client.user_id <> old.user_id
       or v_old_invoice.client_id <> old.client_id then
      raise exception 'Existing reminder relationship integrity violation.';
    end if;
  end if;

  -- Validate target (NEW) relationship on both INSERT and UPDATE
  select id, user_id, client_id into v_new_invoice
  from public.invoices
  where id = new.invoice_id;

  if not found then
    raise exception 'Referenced invoice not found.';
  end if;

  select id, user_id into v_new_client
  from public.clients
  where id = new.client_id;

  if not found then
    raise exception 'Referenced client not found.';
  end if;

  if v_new_invoice.user_id <> new.user_id or v_new_client.user_id <> new.user_id then
    raise exception 'Reminder invoice and client must belong to the reminder owner.';
  end if;

  if v_new_invoice.client_id <> new.client_id then
    raise exception 'Reminder client_id must match the referenced invoice client_id.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_reminders_guard_integrity on public.reminders;
create trigger trg_reminders_guard_integrity
  before insert or update on public.reminders
  for each row execute function public.guard_reminder_integrity();

-- -----------------------------------------------------------------------------
-- 6. FOLLOW-UP RULES
-- -----------------------------------------------------------------------------
create table if not exists public.follow_up_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  offset_days integer not null check (offset_days >= -30 and offset_days <= 90),
  tone text not null check (tone in ('friendly', 'professional', 'polite_firm', 'urgent')),
  language text not null check (language in ('english', 'hinglish')),
  channel text not null check (channel in ('email', 'whatsapp', 'manual')),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_follow_up_rules_user_id on public.follow_up_rules(user_id);
create unique index if not exists idx_follow_up_rules_user_offset_label
  on public.follow_up_rules(user_id, offset_days, label);

-- -----------------------------------------------------------------------------
-- 7. SUBSCRIPTION RECORDS (server/service-role managed entitlements only)
-- -----------------------------------------------------------------------------
create table if not exists public.subscription_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'agency')),
  status text not null default 'active' check (status in ('active', 'trialing', 'past_due', 'canceled')),
  razorpay_subscription_id text,
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null default (now() + interval '30 days'),
  created_at timestamptz not null default now()
);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- Never rely on editable user_metadata for authorization; always use auth.uid()
-- =============================================================================

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.reminders enable row level security;
alter table public.follow_up_rules enable row level security;
alter table public.subscription_records enable row level security;

-- PROFILES
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- CLIENTS
create policy "clients_select_own" on public.clients
  for select using (auth.uid() = user_id);
create policy "clients_insert_own" on public.clients
  for insert with check (auth.uid() = user_id);
create policy "clients_update_own" on public.clients
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "clients_delete_own" on public.clients
  for delete using (auth.uid() = user_id);

-- INVOICES (ensure referenced client also belongs to caller)
create policy "invoices_select_own" on public.invoices
  for select using (auth.uid() = user_id);
create policy "invoices_insert_own" on public.invoices
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.clients c where c.id = client_id and c.user_id = auth.uid())
  );
create policy "invoices_update_own" on public.invoices
  for update using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.clients c where c.id = client_id and c.user_id = auth.uid())
  );
create policy "invoices_delete_draft_own" on public.invoices
  for delete using (
    auth.uid() = user_id
    and status = 'draft'
    and paid_amount_paise = 0
    and not exists (select 1 from public.payments p where p.invoice_id = id)
  );

-- PAYMENTS (ensure referenced invoice belongs to caller)
create policy "payments_select_own" on public.payments
  for select using (auth.uid() = user_id);
create policy "payments_insert_own" on public.payments
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.invoices i where i.id = invoice_id and i.user_id = auth.uid())
  );
create policy "payments_delete_own" on public.payments
  for delete using (auth.uid() = user_id);

-- REMINDERS
create policy "reminders_select_own" on public.reminders
  for select using (auth.uid() = user_id);
-- REMINDERS (validate both OLD and NEW invoice/client ownership and matching pair)
drop policy if exists "reminders_insert_own" on public.reminders;
create policy "reminders_insert_own" on public.reminders
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.invoices i
      join public.clients c on c.id = i.client_id
      where i.id = reminders.invoice_id
        and i.user_id = auth.uid()
        and c.id = reminders.client_id
        and c.user_id = auth.uid()
    )
  );
drop policy if exists "reminders_update_own" on public.reminders;
create policy "reminders_update_own" on public.reminders
  for update
  using (
    auth.uid() = user_id
    and exists (
      select 1
      from public.invoices i
      join public.clients c on c.id = i.client_id
      where i.id = reminders.invoice_id
        and i.user_id = auth.uid()
        and c.id = reminders.client_id
        and c.user_id = auth.uid()
    )
  )
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.invoices i
      join public.clients c on c.id = i.client_id
      where i.id = reminders.invoice_id
        and i.user_id = auth.uid()
        and c.id = reminders.client_id
        and c.user_id = auth.uid()
    )
  );
create policy "reminders_delete_own" on public.reminders
  for delete using (auth.uid() = user_id);

-- FOLLOW-UP RULES
create policy "rules_select_own" on public.follow_up_rules
  for select using (auth.uid() = user_id);
create policy "rules_insert_own" on public.follow_up_rules
  for insert with check (auth.uid() = user_id);
create policy "rules_update_own" on public.follow_up_rules
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "rules_delete_own" on public.follow_up_rules
  for delete using (auth.uid() = user_id);

-- SUBSCRIPTION RECORDS: READ-ONLY for authenticated clients!
-- Mutations MUST go through verified server-side webhooks / service_role.
revoke insert, update, delete on public.subscription_records from anon, authenticated;
create policy "subscriptions_select_own" on public.subscription_records
  for select using (auth.uid() = user_id);

-- Atomic, idempotent default follow-up rules seeding (internal trigger helper only)
create or replace function public.seed_default_follow_up_rules(p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':default_rules', 0));

  insert into public.follow_up_rules (user_id, label, offset_days, tone, language, channel, enabled)
  values
    (p_user_id, 'Before due date (3 days early)', -3, 'friendly', 'english', 'email', true),
    (p_user_id, 'On due date', 0, 'professional', 'english', 'whatsapp', true),
    (p_user_id, '3 days overdue', 3, 'professional', 'hinglish', 'whatsapp', true),
    (p_user_id, '7 days overdue', 7, 'polite_firm', 'english', 'whatsapp', true),
    (p_user_id, '14 days overdue (Escalation suggestion)', 14, 'urgent', 'english', 'email', true)
  on conflict (user_id, offset_days, label) do nothing;
end;
$$;

revoke all on function public.seed_default_follow_up_rules(uuid) from public, anon, authenticated;

-- Automatic profile + free subscription + default follow-up rules bootstrap on signup
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, business_name, email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1)),
    coalesce(nullif(new.raw_user_meta_data->>'business_name', ''), 'My Business'),
    new.email
  )
  on conflict (id) do nothing;

  insert into public.subscription_records (user_id, plan, status)
  values (new.id, 'free', 'active')
  on conflict (user_id) do nothing;

  perform public.seed_default_follow_up_rules(new.id);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
