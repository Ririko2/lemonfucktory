begin;

create table if not exists public.quiz_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  bank_ids text[] not null
);

alter table public.quiz_members enable row level security;
revoke all on table public.quiz_members from public, anon, authenticated;
grant select on table public.quiz_members to authenticated;

drop policy if exists quiz_member_read_self on public.quiz_members;
create policy quiz_member_read_self on public.quiz_members for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists quiz_member_bank_read on public.quiz_account_banks;
create policy quiz_member_bank_read on public.quiz_account_banks for select to authenticated
using (id = any (
  array(select unnest(bank_ids) from public.quiz_members where user_id = (select auth.uid()))
));

drop policy if exists quiz_member_progress_read on public.quiz_progress_events;
create policy quiz_member_progress_read on public.quiz_progress_events for select to authenticated
using (
  owner_id = (select auth.uid())
  and exists (select from public.quiz_members where user_id = (select auth.uid()))
);

drop policy if exists quiz_member_progress_insert on public.quiz_progress_events;
create policy quiz_member_progress_insert on public.quiz_progress_events for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (select from public.quiz_members where user_id = (select auth.uid()))
);

do $$
declare
  member_id uuid;
  shared_banks text[] := array['maogai', 'topographic-map'];
begin
  select id into member_id from auth.users
  where email = 'tsukimi@quiz.example.com' and email_confirmed_at is not null;
  if not found then
    raise exception 'Create and confirm the tsukimi account in Supabase Authentication first.';
  end if;

  if (select count(*) from public.quiz_account_banks where id = any (shared_banks)) <> cardinality(shared_banks) then
    raise exception 'One or more shared question banks are missing.';
  end if;

  insert into public.quiz_members (user_id, bank_ids) values (member_id, shared_banks)
  on conflict (user_id) do update set bank_ids = excluded.bank_ids;
end;
$$;

commit;
