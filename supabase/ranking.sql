-- Ranking de mazos de la comunidad (#ranking). Pégalo en Supabase → SQL Editor → New query → Run,
-- después de supabase/schema.sql (usa is_admin()). Se puede ejecutar más de una vez y no borra nada.
begin;

-- Los mazos del ranking: un comandante (o una pareja) por fila. La lista de cartas es opcional.
create table if not exists public.ranking_decks (
  id       uuid primary key default gen_random_uuid(),
  cmd_key  text not null unique,               -- comandantes en minúsculas y ordenados: evita repetidos
  cmds     jsonb not null,                     -- ["Edgar Markov"] o ["Tymna the Weaver", "Thrasios, Triton Hero"]
  text     text not null default '' check (char_length(text) <= 20000),
  added_by uuid default auth.uid() references auth.users (id) on delete set null,
  created  timestamptz not null default now()
);
-- Sin políticas a propósito: se lee y se escribe solo con las funciones de abajo, que no enseñan quién agregó cada mazo.
alter table public.ranking_decks enable row level security;
revoke all on public.ranking_decks from anon, authenticated;

-- Un voto por persona y mazo: S = 5, A = 4, B = 3, C = 2, D = 1. `pos` es el orden dentro de la fila en su ranking.
create table if not exists public.ranking_votes (
  deck_id uuid not null references public.ranking_decks (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  tier    smallint not null check (tier between 1 and 5),
  pos     double precision not null default 0,
  primary key (deck_id, user_id)
);
create index if not exists ranking_votes_user_idx on public.ranking_votes (user_id);
alter table public.ranking_votes enable row level security;
revoke all on public.ranking_votes from anon;
drop policy if exists "Cada uno sus votos del ranking" on public.ranking_votes;
create policy "Cada uno sus votos del ranking" on public.ranking_votes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.ranking_votes to authenticated;

-- La tabla entera: media y votos de cada mazo y, si has entrado, tu fila. Se puede leer sin cuenta.
drop function if exists public.ranking_board();
create function public.ranking_board()
returns table (id uuid, cmds jsonb, has_list boolean, created timestamptz, average numeric, votes bigint,
               my_tier smallint, my_pos double precision, can_delete boolean)
language sql stable security definer set search_path = '' as $$
  select d.id, d.cmds, d.text <> '', d.created, round(v.average, 4), coalesce(v.votes, 0), m.tier, m.pos,
         auth.uid() is not null
           and (public.is_admin() or (d.added_by = auth.uid() and coalesce(v.votes, 0) = (m.tier is not null)::int))
  from public.ranking_decks d
  left join (select deck_id, avg(tier) as average, count(*) as votes from public.ranking_votes group by deck_id) v on v.deck_id = d.id
  left join public.ranking_votes m on m.deck_id = d.id and m.user_id = auth.uid()
  order by v.average desc nulls last, v.votes desc nulls last, d.created desc;
$$;

create or replace function public.ranking_deck_list(p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select text from public.ranking_decks where id = p_id;
$$;

-- Agrega un mazo. Si el comandante ya está, devuelve el que hay; y si traes lista, se la pone cuando no tenía
-- (o la cambia si lo agregaste tú).
drop function if exists public.ranking_add(jsonb, text);
create function public.ranking_add(p_cmds jsonb, p_text text default '')
returns table (id uuid, existed boolean, list_saved boolean)
language plpgsql security definer set search_path = '' as $$
declare names text[]; k text; list text := btrim(coalesce(p_text, '')); d public.ranking_decks; fresh boolean := false; saved boolean := false;
begin
  if auth.uid() is null then raise exception 'Entra con tu cuenta para agregar mazos'; end if;
  if p_cmds is null or jsonb_typeof(p_cmds) <> 'array' or jsonb_array_length(p_cmds) not between 1 and 2 then
    raise exception 'Elige uno o dos comandantes';
  end if;
  select array_agg(btrim(x) order by lower(btrim(x))) into names from jsonb_array_elements_text(p_cmds) x;
  if exists (select 1 from unnest(names) n where n is null or char_length(n) not between 2 and 141)
     or (cardinality(names) = 2 and lower(names[1]) = lower(names[2])) then
    raise exception 'Comandante no válido';
  end if;
  if char_length(list) > 20000 then raise exception 'La lista es demasiado larga'; end if;
  k := lower(array_to_string(names, ' + '));
  insert into public.ranking_decks as r (cmd_key, cmds, text, added_by) values (k, to_jsonb(names), list, auth.uid())
    on conflict (cmd_key) do nothing returning r.* into d;
  if found then fresh := true; saved := list <> '';
  else
    select r.* into d from public.ranking_decks r where r.cmd_key = k for update;
    if list <> '' and (d.text = '' or d.added_by = auth.uid()) then
      update public.ranking_decks r set text = list where r.id = d.id; saved := true;
    end if;
  end if;
  return query select d.id, not fresh, saved;
end $$;

-- Quita un mazo: un administrador siempre; quien lo agregó, solo mientras no haya votado nadie más.
create or replace function public.ranking_delete(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare owner uuid;
begin
  if auth.uid() is null then raise exception 'Entra con tu cuenta'; end if;
  select added_by into owner from public.ranking_decks where id = p_id for update;
  if not found then return; end if;
  if not public.is_admin() then
    if owner is distinct from auth.uid() then raise exception 'Solo puede quitarlo quien lo agregó'; end if;
    if exists (select 1 from public.ranking_votes where deck_id = p_id and user_id <> auth.uid()) then
      raise exception 'Ya lo han votado otras personas: no se puede quitar';
    end if;
  end if;
  delete from public.ranking_decks where id = p_id;
end $$;

revoke all on function public.ranking_board(), public.ranking_deck_list(uuid), public.ranking_add(jsonb, text), public.ranking_delete(uuid) from public, anon, authenticated;
grant execute on function public.ranking_board(), public.ranking_deck_list(uuid) to anon, authenticated;
grant execute on function public.ranking_add(jsonb, text), public.ranking_delete(uuid) to authenticated;

commit;

-- Para que la API vea al momento las tablas y funciones nuevas.
notify pgrst, 'reload schema';
