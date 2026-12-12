begin;

create schema if not exists private;

create table if not exists public.quiz_registration_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[a-z0-9][a-z0-9_-]{2,23}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.quiz_registration_requests enable row level security;
revoke all on table public.quiz_registration_requests from public, anon, authenticated;
grant select on table public.quiz_registration_requests to authenticated;

create policy quiz_registration_read on public.quiz_registration_requests for select to authenticated
using (
  user_id = (select auth.uid())
  or (select auth.uid()) = '339df2c8-5e72-41aa-86d5-00c81974acdd'::uuid
);

create or replace function private.record_quiz_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email ~ '^[a-z0-9][a-z0-9_-]{2,23}@quiz[.]example[.]com$' then
    insert into public.quiz_registration_requests (user_id, username)
    values (new.id, split_part(new.email, '@', 1));
  end if;
  return new;
end;
$$;

revoke all on function private.record_quiz_registration() from public, anon, authenticated;

create trigger record_quiz_registration after insert on auth.users
for each row execute function private.record_quiz_registration();

create or replace function public.review_quiz_registration(p_user_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_status text;
  shared_banks text[] := array['maogai', 'topographic-map'];
begin
  if auth.uid() is distinct from '339df2c8-5e72-41aa-86d5-00c81974acdd'::uuid then
    raise exception 'Only the quiz administrator can review applications.' using errcode = '42501';
  end if;

  select status into request_status
  from public.quiz_registration_requests
  where user_id = p_user_id
  for update;

  if request_status is distinct from 'pending' or p_approve is null then
    raise exception 'The application is no longer pending.' using errcode = '22023';
  end if;

  if p_approve then
    if (select count(*) from public.quiz_account_banks where id = any (shared_banks)) <> cardinality(shared_banks) then
      raise exception 'One or more shared quiz banks are missing.';
    end if;
    insert into public.quiz_members (user_id, bank_ids)
    values (p_user_id, shared_banks)
    on conflict (user_id) do nothing;
  end if;

  update public.quiz_registration_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_at = now()
  where user_id = p_user_id;
end;
$$;

revoke all on function public.review_quiz_registration(uuid, boolean) from public, anon, authenticated;
grant execute on function public.review_quiz_registration(uuid, boolean) to authenticated;

commit;
