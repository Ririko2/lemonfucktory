begin;

create table public.quiz_progress_events (
  event_id text primary key check (event_id ~ '^[a-z0-9]{1,64}$'),
  owner_id uuid not null default auth.uid() references auth.users (id),
  event jsonb not null check (
    octet_length(event::text) <= 2000
    and jsonb_typeof(event) = 'array'
    and jsonb_array_length(event) = 6
    and (event ->> 0) is not distinct from event_id
  )
);

alter table public.quiz_progress_events enable row level security;
revoke all on table public.quiz_progress_events from public, anon, authenticated;
grant select, insert on table public.quiz_progress_events to authenticated;

create policy quiz_progress_read
on public.quiz_progress_events for select to authenticated
using (
  owner_id = (select auth.uid())
  and owner_id = '339df2c8-5e72-41aa-86d5-00c81974acdd'::uuid
  and (select auth.jwt() ->> 'aal') = 'aal2'
);

create policy quiz_progress_insert
on public.quiz_progress_events for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and owner_id = '339df2c8-5e72-41aa-86d5-00c81974acdd'::uuid
  and (select auth.jwt() ->> 'aal') = 'aal2'
);

commit;
