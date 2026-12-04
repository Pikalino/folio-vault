begin;
create schema if not exists folio_private;
revoke all on schema folio_private from public, anon, authenticated;

create table folio_private.login_names (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text collate "C" not null unique
    check (username ~ '^[a-zа-яёөү0-9_]{3,32}$')
);
alter table folio_private.login_names enable row level security;

-- A bounded set of counters covers the whole beta and 64 username buckets.
create table folio_private.login_budget (
  bucket integer primary key check (bucket between -1 and 63),
  period bigint not null,
  attempts integer not null
);
alter table folio_private.login_budget enable row level security;
revoke all on table folio_private.login_names, folio_private.login_budget from public, anon, authenticated;

create function public.folio_set_username(new_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then
    raise insufficient_privilege;
  end if;
  if new_name is null or new_name collate "C" !~ '^[a-zа-яёөү0-9_]{3,32}$' then
    raise exception 'invalid username' using errcode='22023';
  end if;
  insert into folio_private.login_names(user_id, username) values(uid,new_name)
  on conflict(user_id) do update set username=excluded.username;
end $$;
revoke all on function public.folio_set_username(text) from public, anon, authenticated;
grant execute on function public.folio_set_username(text) to authenticated;

-- Only the sign-in function may resolve a name. The browser never receives the directory.
create function public.folio_login_target(login_name text)
returns table(status text, account_id uuid, address text)
language plpgsql security definer set search_path = '' as $$
declare
  window_id bigint := floor(extract(epoch from now())/300);
  counter integer;
  used integer;
begin
  if login_name is null or login_name collate "C" !~ '^[a-zа-яёөү0-9_]{3,32}$' then
    return query select 'absent'::text,null::uuid,null::text;
    return;
  end if;
  foreach counter in array array[-1,(pg_catalog.hashtext(login_name)::bigint & 63)::integer] loop
    insert into folio_private.login_budget as budget(bucket,period,attempts)
    values(counter,window_id,1)
    on conflict(bucket) do update set period=excluded.period,
      attempts=case when budget.period=excluded.period then least(budget.attempts+1,121) else 1 end
    returning attempts into used;
    if used > (case when counter=-1 then 120 else 12 end) then
      return query select 'limited'::text,null::uuid,null::text;
      return;
    end if;
  end loop;
  return query select 'found'::text,u.id,u.email::text from folio_private.login_names h
    join auth.users u on u.id=h.user_id where h.username=login_name and u.email_confirmed_at is not null;
  if not found then return query select 'absent'::text,null::uuid,null::text; end if;
end $$;
revoke all on function public.folio_login_target(text) from public, anon, authenticated;
grant execute on function public.folio_login_target(text) to service_role;
commit;
