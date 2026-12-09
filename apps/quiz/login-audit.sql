begin;

create schema if not exists private;
create table private.quiz_admin_logins (
  session_id uuid primary key,
  signed_in_at timestamptz not null,
  ip inet
);

alter table private.quiz_admin_logins enable row level security;
revoke all on table private.quiz_admin_logins from public, anon, authenticated;

create function private.record_quiz_admin_login()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id = '339df2c8-5e72-41aa-86d5-00c81974acdd'::uuid and new.aal = 'aal2' then
    insert into private.quiz_admin_logins (session_id, signed_in_at, ip)
    values (new.id, statement_timestamp(), new.ip)
    on conflict (session_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function private.record_quiz_admin_login() from public, anon, authenticated;

create trigger record_quiz_admin_login
after insert or update of aal on auth.sessions
for each row execute function private.record_quiz_admin_login();

commit;
