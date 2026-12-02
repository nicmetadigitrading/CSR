-- ─────────────────────────────────────────────────────────────────────────────
-- CSR active / inactive status
-- Run once in Supabase → SQL Editor → New query → Run.
-- Safe to run more than once.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Status columns on the roster. Everyone starts as active.
alter table public.csr_roster add column if not exists active          boolean     not null default true;
alter table public.csr_roster add column if not exists deactivated_at  timestamptz;
alter table public.csr_roster add column if not exists deactivated_by  text;

-- 2. Make sure every CSR who already has entries is in the roster,
--    so they can be marked inactive from the website.
insert into public.csr_roster (csr_name)
select distinct trim(csr_name) from public.performance_entries
where csr_name is not null and trim(csr_name) <> ''
on conflict (csr_name) do nothing;

insert into public.csr_roster (csr_name)
select distinct trim(csr_name) from public.monthly_performance_entries
where csr_name is not null and trim(csr_name) <> ''
on conflict (csr_name) do nothing;

-- 3. Let signed-in users read, add, update and delete roster rows.
--    (Only needed if Row Level Security is on for csr_roster. The website
--    itself only shows the roster page to TL Nic and TL Regie.)
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'csr_roster' and policyname = 'csr_roster_select') then
    create policy csr_roster_select on public.csr_roster for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'csr_roster' and policyname = 'csr_roster_insert') then
    create policy csr_roster_insert on public.csr_roster for insert to authenticated with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'csr_roster' and policyname = 'csr_roster_update') then
    create policy csr_roster_update on public.csr_roster for update to authenticated using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'csr_roster' and policyname = 'csr_roster_delete') then
    create policy csr_roster_delete on public.csr_roster for delete to authenticated using (true);
  end if;
end $$;
