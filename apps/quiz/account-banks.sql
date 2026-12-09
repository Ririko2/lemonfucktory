begin;

create table public.quiz_account_banks (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,79}$' and id <> 'demo'),
  bank jsonb not null check (
    jsonb_typeof(bank) = 'object'
    and (bank ->> 'id') is not distinct from id
    and (bank ->> 'format') is not distinct from 'lemon-quiz-bank'
    and (bank -> 'version') is not distinct from '1'::jsonb
  )
);

alter table public.quiz_account_banks enable row level security;
revoke all on table public.quiz_account_banks from public, anon, authenticated;
grant select on table public.quiz_account_banks to authenticated;

create policy quiz_account_banks_read
on public.quiz_account_banks for select to authenticated
using ((select auth.uid()) = '339df2c8-5e72-41aa-86d5-00c81974acdd'::uuid);

commit;
