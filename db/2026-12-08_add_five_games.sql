-- Adds the five newer arcade games to the shared high score table:
--   'seed' (Seed Phrase), 'crack' (Crack the Wallet), 'bank' (Break the Bank), 'cross' (Cross the Chain), 'stampede' (Rhino Stampede).
-- Score rules: a positive whole number up to 1,000,000. Seed Phrase scores are word counts, so any whole number;
-- the other four always score in tens, so a multiple of 10. Rules for the five existing games are unchanged.
-- STATUS: applied to the Supabase project on 2026-12-08 with the owner's approval. Kept here as a record. The publish job does not run it.
begin;

alter table public.arcade_scores drop constraint arcade_scores_game_check;
alter table public.arcade_scores add constraint arcade_scores_game_check
  check (game = any (array['stack'::text, 'scammer'::text, 'inout'::text, 'rugscan'::text, 'runner'::text,
                            'seed'::text, 'crack'::text, 'bank'::text, 'cross'::text, 'stampede'::text]));

alter table public.arcade_scores drop constraint arcade_scores_score_check;
alter table public.arcade_scores add constraint arcade_scores_score_check
  check (
    score > 0
    and (
      (game = 'rugscan' and score <= 2000000 and score % 5 = 0)
      or (game <> 'rugscan' and score <= 1000000 and (game in ('inout', 'seed') or score % 10 = 0))
    )
  );

create or replace function public.submit_score(p_game text, p_name text, p_score integer)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_count integer;
  v_lowest integer;
begin
  if p_game is null or p_game not in ('stack', 'scammer', 'inout', 'rugscan', 'runner', 'seed', 'crack', 'bank', 'cross', 'stampede') then return false; end if;
  if p_name is null or p_name !~ '^[A-Z]{3}$' then return false; end if;
  if p_score is null or p_score <= 0 then return false; end if;
  if p_game = 'rugscan' then
    if p_score > 2000000 or p_score % 5 <> 0 then return false; end if;
  else
    if p_score > 1000000 then return false; end if;
    if p_game not in ('inout', 'seed') and p_score % 10 <> 0 then return false; end if;
  end if;
  -- three-letter names that are not shown in public
  if p_name in ('ASS','FUK','FUC','FCK','FAG','FGT','NIG','NGR','KKK','CUM','JIZ','TIT','SEX','DIK','DIC','DCK','COK','COC','CNT','KUN','PUS','VAG','SHT','SLT','HOR','WOP','KYK','KIK','JEW','GAY','FAP','POO','PEE','NAZ','SUK','SUX','BCH','BJS','ANL','ORL','RAP','GOD','XXX') then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('arcade_scores:' || p_game)); -- one writer per game at a time

  if exists (select 1 from public.arcade_scores s where s.game = p_game and s.name = p_name and s.score = p_score) then
    return true; -- already on the table
  end if;
  select count(*), min(s.score) into v_count, v_lowest from public.arcade_scores s where s.game = p_game;
  if v_count >= 10 and p_score <= v_lowest then return false; end if; -- does not beat the tenth place

  insert into public.arcade_scores (game, name, score) values (p_game, p_name, p_score);
  delete from public.arcade_scores d
   where d.game = p_game
     and d.id not in (select k.id from public.arcade_scores k where k.game = p_game order by k.score desc, k.created_at, k.id limit 10);
  return true;
end;
$function$;

commit;
