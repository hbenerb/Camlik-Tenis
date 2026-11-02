-- No direct API table access: all reads and writes use checked functions.
-- Explicit denial also documents the intentional default-deny RLS setup.
create policy defilig_settings_no_direct_access on private.defilig_settings for all to authenticated using (false) with check (false);
create policy defilig_ladders_no_direct_access on private.defilig_ladders for all to authenticated using (false) with check (false);
create policy defilig_entries_no_direct_access on private.defilig_entries for all to authenticated using (false) with check (false);
create policy defilig_accounts_no_direct_access on private.defilig_accounts for all to authenticated using (false) with check (false);
create policy defilig_challenges_no_direct_access on private.defilig_challenges for all to authenticated using (false) with check (false);
