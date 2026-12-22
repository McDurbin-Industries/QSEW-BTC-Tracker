-- Suits picker: a private page where the owner logs in with a secret code and picks which of his NFTs
-- appear in the public "Suits" slideshow (Root.S tab, About the builder).
--
-- How it stays private:
--  * The owner's code is never stored. Only a bcrypt hash of it is (pgcrypto), so even someone who reads
--    the database cannot read the code.
--  * The first code is set with a one-time setup key. The key's hash is deleted the moment it is used.
--  * After 5 wrong tries, logins and setup are locked for 15 minutes.
--  * A successful login returns a random session token that lasts 12 hours. Only its SHA-256 hash is stored.
--  * The public can read four columns of the picks (name, collection, picture address, order) and nothing else.
--    Wallet addresses are not stored in the database at all (they are a secret of the suits-list server program).
--
-- The tables have Row Level Security on and no write policies, so the public key cannot change them directly.
-- All changes go through the functions below, which check the code or the session first.
--
-- STATUS: applied to the Supabase project on 2026-12-19 with the owner's approval. Kept here as a record.
-- The publish job does not run it.
begin;

create table public.suits_admin (
  id boolean primary key default true check (id),   -- exactly one row
  code_hash text,                                     -- bcrypt hash of the owner's code; empty until set up
  setup_hash text,                                    -- bcrypt hash of the one-time setup key; emptied once used
  failed integer not null default 0 check (failed >= 0),
  locked_until timestamptz
);
insert into public.suits_admin (id) values (true);

create table public.suits_sessions (
  token_hash text primary key,                        -- SHA-256 of the session token, as hex
  expires_at timestamptz not null
);

create table public.suits_picks (
  item_key text primary key check (char_length(item_key) between 3 and 200),  -- chain + ":" + token id
  chain text not null check (chain in ('solana', 'ethereum', 'base', 'polygon', 'arbitrum', 'optimism', 'ape_chain', 'avalanche', 'other')),
  name text not null check (char_length(name) between 1 and 200),
  collection text check (char_length(collection) <= 200),
  image_url text not null check (image_url ~ '^https://' and char_length(image_url) <= 2000),
  position integer not null check (position >= 0),
  picked_at timestamptz not null default now()
);

alter table public.suits_admin enable row level security;
alter table public.suits_sessions enable row level security;
alter table public.suits_picks enable row level security;

revoke all on public.suits_admin, public.suits_sessions, public.suits_picks from anon, authenticated;
-- The public slideshow reads only these four columns.
grant select (name, collection, image_url, position) on public.suits_picks to anon;
create policy "public can read the picked suits" on public.suits_picks for select to anon using (true);

-- Shared lockout check. Returns the time the lock ends, or null when not locked.
create or replace function public.suits_lock_state()
 returns timestamptz
 language sql
 stable
 security definer
 set search_path to ''
as $$
  select case when locked_until > now() then locked_until end from public.suits_admin where id;
$$;

-- Records one wrong try; the fifth locks everything for 15 minutes.
create or replace function public.suits_fail()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $$
begin
  update public.suits_admin
     set failed = case when failed + 1 >= 5 then 0 else failed + 1 end,
         locked_until = case when failed + 1 >= 5 then now() + interval '15 minutes' else locked_until end
   where id;
end;
$$;

-- Makes a new 12-hour session and returns its token. Also clears out expired sessions.
create or replace function public.suits_new_session()
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  delete from public.suits_sessions where expires_at < now();
  insert into public.suits_sessions (token_hash, expires_at)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '12 hours');
  return v_token;
end;
$$;

-- First-time setup: the one-time key plus the owner's new code. Returns {ok, token} or {ok:false, reason}.
create or replace function public.suits_setup(p_key text, p_code text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $$
declare
  v_admin public.suits_admin;
  v_lock timestamptz := public.suits_lock_state();
begin
  if v_lock is not null then return jsonb_build_object('ok', false, 'reason', 'locked', 'until', v_lock); end if;
  if p_code is null or p_code !~ '^[A-Za-z0-9]{12,64}$' then
    return jsonb_build_object('ok', false, 'reason', 'bad_code');
  end if;
  select * into v_admin from public.suits_admin where id for update;
  if v_admin.setup_hash is null then return jsonb_build_object('ok', false, 'reason', 'setup_used'); end if;
  if p_key is null or char_length(p_key) > 100 or extensions.crypt(p_key, v_admin.setup_hash) <> v_admin.setup_hash then
    perform public.suits_fail();
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  update public.suits_admin
     set code_hash = extensions.crypt(p_code, extensions.gen_salt('bf', 10)), setup_hash = null, failed = 0, locked_until = null
   where id;
  delete from public.suits_sessions where true;   -- a new code ends every older session
  return jsonb_build_object('ok', true, 'token', public.suits_new_session());
end;
$$;

-- Log in with the code. Returns {ok, token} or {ok:false, reason}.
create or replace function public.suits_login(p_code text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $$
declare
  v_hash text;
  v_lock timestamptz := public.suits_lock_state();
begin
  if v_lock is not null then return jsonb_build_object('ok', false, 'reason', 'locked', 'until', v_lock); end if;
  select code_hash into v_hash from public.suits_admin where id;
  if v_hash is null then return jsonb_build_object('ok', false, 'reason', 'not_set_up'); end if;
  if p_code is null or char_length(p_code) > 64 or extensions.crypt(p_code, v_hash) <> v_hash then
    perform public.suits_fail();
    return jsonb_build_object('ok', false, 'reason', 'wrong');
  end if;
  update public.suits_admin set failed = 0 where id;
  return jsonb_build_object('ok', true, 'token', public.suits_new_session());
end;
$$;

-- Is this session token valid right now?
create or replace function public.suits_check(p_token text)
 returns boolean
 language sql
 stable
 security definer
 set search_path to ''
as $$
  select p_token is not null and p_token ~ '^[0-9a-f]{64}$' and exists (
    select 1 from public.suits_sessions
     where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') and expires_at > now());
$$;

-- The keys of the current picks, so the picker can show what is already chosen.
create or replace function public.suits_my_picks(p_token text)
 returns jsonb
 language plpgsql
 stable
 security definer
 set search_path to ''
as $$
begin
  if not public.suits_check(p_token) then return null; end if;
  return coalesce((select jsonb_agg(item_key order by position) from public.suits_picks), '[]'::jsonb);
end;
$$;

-- Replace all picks at once. p_picks is a list of {key, chain, name, collection, image}. Returns how many were saved, or null if the session is not valid.
create or replace function public.suits_save(p_token text, p_picks jsonb)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $$
declare
  v_count integer;
begin
  if not public.suits_check(p_token) then return null; end if;
  if p_picks is null or jsonb_typeof(p_picks) <> 'array' or jsonb_array_length(p_picks) > 500 then raise exception 'picks must be a list of at most 500'; end if;
  delete from public.suits_picks where true;
  insert into public.suits_picks (item_key, chain, name, collection, image_url, position)
  select e->>'key', e->>'chain', left(coalesce(nullif(e->>'name', ''), 'Untitled'), 200), left(e->>'collection', 200), e->>'image', (i - 1)::integer
    from jsonb_array_elements(p_picks) with ordinality as t(e, i);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- End a session.
create or replace function public.suits_logout(p_token text)
 returns void
 language sql
 security definer
 set search_path to ''
as $$
  delete from public.suits_sessions where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- Only the six entry points are callable from the public key. The helpers are internal.
revoke execute on function public.suits_lock_state(), public.suits_fail(), public.suits_new_session() from public, anon, authenticated;
revoke execute on function public.suits_setup(text, text), public.suits_login(text), public.suits_check(text),
  public.suits_my_picks(text), public.suits_save(text, jsonb), public.suits_logout(text) from public, authenticated;
grant execute on function public.suits_setup(text, text), public.suits_login(text), public.suits_check(text),
  public.suits_my_picks(text), public.suits_save(text, jsonb), public.suits_logout(text) to anon;

commit;
