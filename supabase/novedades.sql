-- Preferencias y reserva de entregas. Aplicar una vez en el proyecto de Forja.
begin;
create schema if not exists forja_mail;
revoke all on schema forja_mail from public, anon, authenticated;
create table if not exists forja_mail.preferences (
  uid uuid primary key references auth.users(id) on delete cascade,
  address text not null, enabled boolean not null, changed_at timestamptz not null default now(),
  ticket uuid not null unique default gen_random_uuid()
);
create table if not exists forja_mail.deliveries (
  campaign text not null, uid uuid not null references auth.users(id) on delete cascade,
  ticket uuid not null, state text not null default 'waiting', updated_at timestamptz not null default now(),
  primary key(campaign,uid)
);
alter table forja_mail.preferences enable row level security;
alter table forja_mail.deliveries enable row level security;
create or replace function public.forja_news_preference(opt boolean default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare addr text;
begin
  select lower(email) into addr from auth.users where id=auth.uid() and email_confirmed_at is not null;
  if addr is null then raise exception 'Confirma tu correo'; end if;
  if opt is not null then
    insert into forja_mail.preferences as p(uid,address,enabled) values(auth.uid(),addr,opt)
    on conflict(uid) do update set address=excluded.address,enabled=opt,changed_at=now(),ticket=gen_random_uuid()
      where p.enabled is distinct from opt or p.address<>excluded.address;
  end if;
  return exists(select 1 from forja_mail.preferences where uid=auth.uid() and enabled and address=addr);
end $$;
create or replace function public.forja_news_stop(code uuid)
returns void language sql security definer set search_path = '' as $$
  update forja_mail.preferences set enabled=false, changed_at=now(), ticket=gen_random_uuid() where ticket=code and enabled
$$;
create or replace view forja_mail.audience with (security_invoker=true) as
  select p.uid,p.address,p.ticket from forja_mail.preferences p join auth.users u on u.id=p.uid
  where p.enabled and lower(u.email)=p.address and u.email_confirmed_at is not null
    and u.deleted_at is null and (u.banned_until is null or u.banned_until<now());
create or replace function public.forja_news_dispatch(op text, batch text, recipient uuid default null, expected integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare member record;
begin
  if public.is_admin() is not true or auth.uid() is null then raise exception 'Solo administración'; end if;
  if batch is null or batch !~ '^[a-f0-9]{64}$' then raise exception 'Campaña incorrecta'; end if;
  perform pg_advisory_xact_lock(hashtext(batch));
  if op='start' and not exists(select 1 from forja_mail.deliveries where campaign=batch) then
    insert into forja_mail.deliveries(campaign,uid,ticket) select batch,uid,ticket from forja_mail.audience;
    if expected is distinct from (select count(*) from forja_mail.deliveries where campaign=batch)
      then raise exception 'Vuelve a revisar los destinatarios'; end if;
  elsif op='claim' then
    update forja_mail.deliveries d set state='skipped',updated_at=now()
      where campaign=batch and state='waiting' and not exists
      (select 1 from forja_mail.audience a where a.uid=d.uid and a.ticket=d.ticket);
    select a.* into member from forja_mail.deliveries d join forja_mail.audience a using(uid,ticket)
      where d.campaign=batch and d.state='waiting' order by d.uid limit 1;
    if not found then return null; end if;
    update forja_mail.deliveries set state='reserved',updated_at=now() where campaign=batch and uid=member.uid;
    return to_jsonb(member);
  elsif op in ('sent','uncertain') then
    update forja_mail.deliveries set state=op, updated_at=now() where campaign=batch and uid=recipient and state='reserved';
  end if;
  return (select jsonb_build_object('eligible',(select count(*) from forja_mail.audience),
    'total',count(*),'waiting',count(*) filter(where state='waiting'),
    'sent',count(*) filter(where state='sent'),'skipped',count(*) filter(where state='skipped'),
    'uncertain',count(*) filter(where state in ('reserved','uncertain')))
    from forja_mail.deliveries where campaign=batch);
end $$;
revoke all on function public.forja_news_preference(boolean), public.forja_news_stop(uuid), public.forja_news_dispatch(text,text,uuid,integer) from public, anon, authenticated;
grant execute on function public.forja_news_preference(boolean), public.forja_news_dispatch(text,text,uuid,integer) to authenticated;
grant execute on function public.forja_news_stop(uuid) to anon,authenticated;
commit;
