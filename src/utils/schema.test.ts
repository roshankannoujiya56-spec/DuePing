import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_FOLLOW_UP_RULES } from '../services/storage.ts';

const schemaSql = fs.readFileSync(path.resolve('supabase/schema.sql'), 'utf8');
const dbServiceSource = fs.readFileSync(path.resolve('src/services/duepingDb.ts'), 'utf8');

test('reminders RLS insert and update policies validate both old and new invoice-client ownership', () => {
  assert.match(schemaSql, /create policy "reminders_insert_own" on public\.reminders/);
  assert.match(schemaSql, /create policy "reminders_update_own" on public\.reminders/);

  const updatePolicyStart = schemaSql.indexOf('create policy "reminders_update_own"');
  const updatePolicyEnd = schemaSql.indexOf('create policy "reminders_delete_own"');
  assert.ok(updatePolicyStart > -1 && updatePolicyEnd > updatePolicyStart);

  const updatePolicySql = schemaSql.slice(updatePolicyStart, updatePolicyEnd);
  assert.match(updatePolicySql, /using\s*\(/i);
  assert.match(updatePolicySql, /with check\s*\(/i);

  // Must explicitly qualify reminders.invoice_id and reminders.client_id to prevent ambiguity
  const invoiceMatches = updatePolicySql.match(/reminders\.invoice_id/g) ?? [];
  const clientMatches = updatePolicySql.match(/reminders\.client_id/g) ?? [];
  assert.equal(invoiceMatches.length, 2, 'USING and WITH CHECK must both check reminders.invoice_id');
  assert.equal(clientMatches.length, 2, 'USING and WITH CHECK must both check reminders.client_id');

  // Must join invoices and clients on i.client_id to prevent mismatched pair updates
  const joinMatches = updatePolicySql.match(/join public\.clients c on c\.id = i\.client_id/g) ?? [];
  assert.equal(joinMatches.length, 2, 'USING and WITH CHECK must both verify invoice belongs to client');
});

test('reminders database trigger guards OLD and NEW ownership and blocks transfer', () => {
  assert.match(schemaSql, /create or replace function public\.guard_reminder_integrity\(\)/);
  assert.match(schemaSql, /security definer set search_path = public/);
  assert.match(schemaSql, /if new\.user_id <> old\.user_id then/);
  assert.match(schemaSql, /v_old_invoice\.user_id <> old\.user_id/);
  assert.match(schemaSql, /v_old_invoice\.client_id <> old\.client_id/);
  assert.match(schemaSql, /v_new_invoice\.user_id <> new\.user_id/);
  assert.match(schemaSql, /v_new_invoice\.client_id <> new\.client_id/);
  assert.match(
    schemaSql,
    /before insert or update on public\.reminders\s+for each row execute function public\.guard_reminder_integrity\(\)/i
  );
});

test('follow_up_rules default seeding is atomic in Postgres and matches app defaults', () => {
  assert.match(
    schemaSql,
    /create unique index if not exists idx_follow_up_rules_user_offset_label\s+on public\.follow_up_rules\(user_id, offset_days, label\)/i
  );
  assert.match(schemaSql, /create or replace function public\.seed_default_follow_up_rules\(p_user_id uuid\)/);
  assert.match(schemaSql, /pg_advisory_xact_lock/);
  assert.match(schemaSql, /on conflict \(user_id, offset_days, label\) do nothing/i);
  assert.match(
    schemaSql,
    /revoke all on function public\.seed_default_follow_up_rules\(uuid\) from public, anon, authenticated/i
  );
  assert.match(schemaSql, /perform public\.seed_default_follow_up_rules\(new\.id\);/);

  // Ensure every default rule in storage.ts is present in the SQL seed function
  for (const rule of DEFAULT_FOLLOW_UP_RULES) {
    assert.ok(
      schemaSql.includes(`'${rule.label}'`),
      `Missing default rule label in SQL: ${rule.label}`
    );
    assert.ok(
      schemaSql.includes(`'${rule.label}', ${rule.offset_days}, '${rule.tone}', '${rule.language}', '${rule.channel}', ${rule.enabled}`),
      `Default rule attributes mismatch in SQL for: ${rule.label}`
    );
  }
});

test('duepingDb no longer seeds follow_up_rules from the client', () => {
  assert.doesNotMatch(dbServiceSource, /DEFAULT_FOLLOW_UP_RULES/);
  assert.doesNotMatch(dbServiceSource, /\.from\('follow_up_rules'\)\s*\.insert\(/);
});
