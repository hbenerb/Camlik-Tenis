-- Private tables can only be changed by the checked, transactional commands below.
create schema if not exists private;
grant usage on schema private to authenticated;

create table private.defilig_settings (
  id integer primary key check (id = 1),
  title text not null default 'Defilig' check (length(trim(title)) between 1 and 80),
  enabled boolean not null default false,
  max_rank_gap integer not null default 3 check (max_rank_gap between 1 and 100),
  response_hours integer not null default 72 check (response_hours between 1 and 720),
  match_days integer not null default 14 check (match_days between 1 and 90),
  revision integer not null default 1,
  source_tournament_name text not null,
  source_captured_at timestamptz not null default now()
);
create table private.defilig_ladders (
  id text primary key,
  name text not null,
  display_order integer not null
);
create table private.defilig_entries (
  id text primary key,
  ladder_id text not null references private.defilig_ladders(id),
  display_name text not null,
  player_ids uuid[] not null,
  player_names text[] not null,
  rank integer not null check (rank > 0),
  unique (ladder_id, rank) deferrable initially deferred
);
create table private.defilig_accounts (
  player_id uuid primary key references public.tournament_players(id),
  user_id uuid not null unique references public.profiles(id) on delete cascade
);
create table private.defilig_challenges (
  id uuid primary key default gen_random_uuid(),
  ladder_id text not null references private.defilig_ladders(id),
  challenger_id text not null references private.defilig_entries(id),
  defender_id text not null references private.defilig_entries(id),
  status text not null default 'pending' check (status in ('pending','accepted','reported','disputed','completed','declined','canceled','expired')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  play_by timestamptz,
  proposed_at timestamptz,
  venue text,
  winner_id text references private.defilig_entries(id),
  score text,
  reported_by_entry_id text references private.defilig_entries(id),
  completed_at timestamptz,
  challenger_rank_before integer,
  defender_rank_before integer,
  check (challenger_id <> defender_id),
  check (winner_id is null or winner_id in (challenger_id, defender_id))
);
create index defilig_challenges_ladder_idx on private.defilig_challenges(ladder_id, created_at desc);
create index defilig_challenges_challenger_idx on private.defilig_challenges(challenger_id);
create index defilig_challenges_defender_idx on private.defilig_challenges(defender_id);
create index defilig_challenges_winner_idx on private.defilig_challenges(winner_id);
create index defilig_challenges_reporter_idx on private.defilig_challenges(reported_by_entry_id);
create index defilig_challenges_creator_idx on private.defilig_challenges(created_by);
alter table private.defilig_settings enable row level security;
alter table private.defilig_ladders enable row level security;
alter table private.defilig_entries enable row level security;
alter table private.defilig_accounts enable row level security;
alter table private.defilig_challenges enable row level security;
revoke all on private.defilig_settings, private.defilig_ladders, private.defilig_entries,
  private.defilig_accounts, private.defilig_challenges from public, anon, authenticated;

-- Copy every seeded tournament entrant/team once; subsequent league edits are independent.
insert into private.defilig_settings(id, source_tournament_name)
select 1, source_tournament_name from public.league_drafts where id = '2026-2027';
insert into private.defilig_ladders(id, name, display_order)
select category_key, payload->>'name', display_order
from public.league_draft_categories where league_id = '2026-2027';
insert into private.defilig_entries(id, ladder_id, display_name, player_ids, player_names, rank)
select category_key || ':' || (e.item->>'id'), category_key, e.item->>'display_name',
  array(select jsonb_array_elements_text(e.item->'player_ids')::uuid),
  array(select jsonb_array_elements_text(e.item->'player_names')), e.position::integer
from public.league_draft_categories c,
  lateral jsonb_array_elements(c.payload->'entrants') with ordinality e(item, position)
where league_id = '2026-2027';

create function private.defilig_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_admin boolean := public.is_admin(); v_settings private.defilig_settings;
begin
  if auth.uid() is null then raise exception 'Oturum açın.' using errcode = '42501'; end if;
  select * into v_settings from private.defilig_settings where id = 1;
  if not found or (not v_admin and not v_settings.enabled) then return null; end if;
  return jsonb_build_object(
    'settings', to_jsonb(v_settings), 'is_admin', v_admin,
    'ladders', coalesce((select jsonb_agg(to_jsonb(l) || jsonb_build_object('entries',
      coalesce((select jsonb_agg(to_jsonb(e) || jsonb_build_object(
        'is_mine', exists(select 1 from private.defilig_accounts a where a.player_id = any(e.player_ids) and a.user_id = auth.uid()),
        'can_receive', exists(select 1 from private.defilig_accounts a where a.player_id = any(e.player_ids))
      ) order by e.rank) from private.defilig_entries e where e.ladder_id = l.id), '[]'::jsonb)
    ) order by l.display_order) from private.defilig_ladders l), '[]'::jsonb),
    'accounts', case when v_admin then coalesce((select jsonb_agg(to_jsonb(a)) from private.defilig_accounts a), '[]'::jsonb) else '[]'::jsonb end,
    'challenges', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('status',
      case when (c.status = 'pending' and c.expires_at <= now()) or (c.status = 'accepted' and c.play_by <= now()) then 'expired' else c.status end
    ) order by c.created_at desc) from private.defilig_challenges c
      where v_admin or exists(select 1 from private.defilig_entries e join private.defilig_accounts a on a.player_id = any(e.player_ids)
        where e.id in (c.challenger_id, c.defender_id) and a.user_id = auth.uid())), '[]'::jsonb)
  );
end;
$$;

create function private.defilig_command(p_action text, p_payload jsonb, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean := public.is_admin(); v_uid uuid := auth.uid();
  s private.defilig_settings; c private.defilig_challenges;
  a private.defilig_entries; b private.defilig_entries;
  v_own_a boolean; v_own_b boolean; v_finalize boolean := false;
  v_winner text; v_score text; v_order jsonb; v_player uuid;
begin
  if v_uid is null then raise exception 'Oturum açın.' using errcode = '42501'; end if;
  select * into s from private.defilig_settings where id = 1 for update;
  if not found then raise exception 'Defilig listesi hazırlanmadı.'; end if;
  if not v_admin and not s.enabled then raise exception 'Oyuncu teklifleri henüz açılmadı.' using errcode = '42501'; end if;
  if p_expected_revision is distinct from s.revision then
    raise exception 'Liste güncellendi. Yenileyip tekrar deneyin.' using errcode = '40001';
  end if;
  update private.defilig_challenges set status = 'expired'
    where (status = 'pending' and expires_at <= now()) or (status = 'accepted' and play_by <= now());

  if p_action = 'settings' then
    if not v_admin then raise exception 'Yalnızca adminler ayarları değiştirebilir.' using errcode = '42501'; end if;
    update private.defilig_settings set title = trim(p_payload->>'title'), enabled = (p_payload->>'enabled')::boolean,
      max_rank_gap = (p_payload->>'max_rank_gap')::integer, response_hours = (p_payload->>'response_hours')::integer,
      match_days = (p_payload->>'match_days')::integer where id = 1;
  elsif p_action = 'link' then
    if not v_admin then raise exception 'Yalnızca adminler hesap eşleştirebilir.' using errcode = '42501'; end if;
    v_player := (p_payload->>'player_id')::uuid;
    if not exists(select 1 from private.defilig_entries where v_player = any(player_ids)) then raise exception 'Oyuncu listede yok.'; end if;
    -- Preserve the authority of existing participants until their match is closed.
    if exists(select 1 from private.defilig_challenges ch join private.defilig_entries e on e.id in (ch.challenger_id, ch.defender_id)
      where ch.status in ('pending','accepted','reported','disputed') and v_player = any(e.player_ids)) then
      raise exception 'Hesabı değiştirmeden önce oyuncunun açık teklifini/maçını kapatın.';
    end if;
    delete from private.defilig_accounts where player_id = v_player;
    if nullif(p_payload->>'user_id','') is not null then
      insert into private.defilig_accounts values(v_player, (p_payload->>'user_id')::uuid);
    end if;
  elsif p_action = 'reorder' then
    if not v_admin then raise exception 'Yalnızca adminler sıra değiştirebilir.' using errcode = '42501'; end if;
    if exists(select 1 from private.defilig_challenges where ladder_id = p_payload->>'ladder_id' and status in ('pending','accepted','reported','disputed')) then
      raise exception 'Sıralamayı düzenlemeden önce bu kategorinin açık maçlarını kapatın.';
    end if;
    v_order := p_payload->'entry_ids';
    if jsonb_typeof(v_order) is distinct from 'array' then raise exception 'Sıralama geçersiz.'; end if;
    if (select count(*) from private.defilig_entries where ladder_id = p_payload->>'ladder_id') <> jsonb_array_length(v_order)
      or (select count(distinct x) from jsonb_array_elements_text(v_order) x) <> jsonb_array_length(v_order)
      or exists(select 1 from jsonb_array_elements_text(v_order) x where not exists(select 1 from private.defilig_entries where id = x and ladder_id = p_payload->>'ladder_id')) then
      raise exception 'Bütün katılımcılar birer kez bulunmalı.';
    end if;
    update private.defilig_entries e set rank = x.position::integer
      from jsonb_array_elements_text(v_order) with ordinality x(id,position) where e.id = x.id;
  elsif p_action = 'challenge' then
    select * into a from private.defilig_entries where id = p_payload->>'challenger_id';
    select * into b from private.defilig_entries where id = p_payload->>'defender_id';
    if a.id is null or b.id is null or a.ladder_id <> b.ladder_id or a.rank <= b.rank or a.rank - b.rank > s.max_rank_gap or a.player_ids && b.player_ids then
      raise exception 'Aynı kategoride en fazla % sıra üstünüzdeki uygun bir rakibi seçin.', s.max_rank_gap;
    end if;
    if not v_admin and not exists(select 1 from private.defilig_accounts where player_id = any(a.player_ids) and user_id = v_uid) then
      raise exception 'Yalnızca kendi adınıza teklif verebilirsiniz.' using errcode = '42501';
    end if;
    if not v_admin and not exists(select 1 from private.defilig_accounts where player_id = any(b.player_ids)) then
      raise exception 'Rakibin uygulama hesabı henüz eşleştirilmedi.';
    end if;
    if exists(select 1 from private.defilig_challenges ch join private.defilig_entries e on e.id in (ch.challenger_id,ch.defender_id)
      where ch.status in ('pending','accepted','reported','disputed') and (e.player_ids && a.player_ids or e.player_ids && b.player_ids)) then
      raise exception 'Oyunculardan birinin açık teklifi veya maçı var.';
    end if;
    if nullif(p_payload->>'proposed_at','') is not null and (p_payload->>'proposed_at')::timestamptz <= now() then raise exception 'İleri bir maç zamanı seçin.'; end if;
    if length(coalesce(p_payload->>'venue','')) > 120 then raise exception 'Yer bilgisi en fazla 120 karakter olabilir.'; end if;
    insert into private.defilig_challenges(ladder_id,challenger_id,defender_id,created_by,expires_at,proposed_at,venue)
      values(a.ladder_id,a.id,b.id,v_uid,now() + make_interval(hours => s.response_hours),nullif(p_payload->>'proposed_at','')::timestamptz,nullif(trim(p_payload->>'venue'),'')) returning * into c;
  else
    select * into c from private.defilig_challenges where id = (p_payload->>'challenge_id')::uuid for update;
    if not found then raise exception 'Teklif bulunamadı.'; end if;
    select * into a from private.defilig_entries where id = c.challenger_id;
    select * into b from private.defilig_entries where id = c.defender_id;
    select exists(select 1 from private.defilig_accounts where player_id = any(a.player_ids) and user_id = v_uid) into v_own_a;
    select exists(select 1 from private.defilig_accounts where player_id = any(b.player_ids) and user_id = v_uid) into v_own_b;
    if p_action in ('accept','decline') then
      if not v_admin and not v_own_b then raise exception 'Yalnızca teklif alan oyuncu yanıtlayabilir.' using errcode = '42501'; end if;
      if c.status <> 'pending' then raise exception 'Teklif artık yanıt beklemiyor.'; end if;
      if p_action = 'accept' and (a.rank <= b.rank or a.rank - b.rank > s.max_rank_gap) then raise exception 'Sıralama değişti; bu teklif artık geçerli değil. İptal edip yeni teklif gönderin.'; end if;
      update private.defilig_challenges set status = case when p_action = 'accept' then 'accepted' else 'declined' end,
        play_by = case when p_action = 'accept' then now() + make_interval(days => s.match_days) else null end where id = c.id;
    elsif p_action = 'cancel' then
      if not v_admin and not (v_own_a and c.status = 'pending') then raise exception 'Bu teklifi iptal edemezsiniz.' using errcode = '42501'; end if;
      if c.status not in ('pending','accepted','reported','disputed') then raise exception 'Bu teklif zaten kapalı.'; end if;
      update private.defilig_challenges set status = 'canceled' where id = c.id;
    elsif p_action = 'report' then
      if not v_admin and not (v_own_a or v_own_b) then raise exception 'Bu maçta oyuncu değilsiniz.' using errcode = '42501'; end if;
      if (not v_admin and c.status <> 'accepted') or (v_admin and c.status not in ('accepted','reported','disputed')) then raise exception 'Maç sonuç girişine açık değil.'; end if;
      v_winner := p_payload->>'winner_id'; v_score := trim(p_payload->>'score');
      if v_winner is null or v_winner not in (a.id,b.id) or v_score is null or length(v_score) not between 1 and 120 then raise exception 'Kazananı ve skoru girin.'; end if;
      update private.defilig_challenges set winner_id = v_winner, score = v_score,
        reported_by_entry_id = case when v_own_a then a.id else b.id end, status = 'reported' where id = c.id;
      v_finalize := v_admin;
    elsif p_action in ('confirm','dispute') then
      if c.status <> 'reported' then raise exception 'Onay bekleyen sonuç yok.'; end if;
      if not v_admin and not ((v_own_a and c.reported_by_entry_id = b.id) or (v_own_b and c.reported_by_entry_id = a.id)) then
        raise exception 'Sonucu rakip taraf onaylamalı.' using errcode = '42501';
      end if;
      if p_action = 'dispute' then update private.defilig_challenges set status = 'disputed' where id = c.id;
      else v_winner := c.winner_id; v_finalize := true; end if;
    else raise exception 'Geçersiz işlem.';
    end if;
    if v_finalize then
      if v_winner = a.id and a.rank > b.rank then
        update private.defilig_entries set rank = rank + 1 where ladder_id = a.ladder_id and rank >= b.rank and rank < a.rank;
        update private.defilig_entries set rank = b.rank where id = a.id;
      end if;
      update private.defilig_challenges set status = 'completed', completed_at = now(),
        challenger_rank_before = a.rank, defender_rank_before = b.rank where id = c.id;
    end if;
  end if;
  -- Targeted app messages use the existing inbox/push delivery system.
  if c.id is not null then
    insert into public.app_notifications(message,schedule_type,status,starts_at,target_user_id,created_by)
      select 'Defilig · ' || a.display_name || ' / ' || b.display_name || ' · ' ||
        case p_action when 'challenge' then 'Yeni maç teklifi. Mesajlar > Defilig tekliflerim alanından yanıtlayın.'
          when 'accept' then 'Teklif kabul edildi.' when 'decline' then 'Teklif reddedildi.'
          when 'cancel' then 'Teklif/maç iptal edildi.' when 'dispute' then 'Sonuca itiraz edildi; admin değerlendirecek.'
          else case when v_finalize then 'Sonuç kesinleşti; sıralama güncellendi.' else 'Maç sonucu onay bekliyor.' end end,
        'instant','active',now(),acc.user_id,v_uid
      from private.defilig_accounts acc where acc.player_id = any(a.player_ids || b.player_ids) and acc.user_id <> v_uid;
  end if;
  update private.defilig_settings set revision = revision + 1 where id = 1;
  return private.defilig_read();
end;
$$;

revoke all on function private.defilig_read(), private.defilig_command(text,jsonb,integer) from public, anon, authenticated;
grant execute on function private.defilig_read(), private.defilig_command(text,jsonb,integer) to authenticated;
create function public.read_defilig() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.defilig_read(); $$;
create function public.defilig_command(p_action text,p_payload jsonb,p_expected_revision integer) returns jsonb
language sql security invoker set search_path = '' as $$ select private.defilig_command(p_action,p_payload,p_expected_revision); $$;
revoke all on function public.read_defilig(), public.defilig_command(text,jsonb,integer) from public, anon, authenticated;
grant execute on function public.read_defilig(), public.defilig_command(text,jsonb,integer) to authenticated;

create function public.save_league_settings(p_id text,p_name text,p_season_start date,p_expected_revision integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_revision integer;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Yalnızca adminler Lig ayarlarını değiştirebilir.' using errcode = '42501'; end if;
  if p_name is null or length(trim(p_name)) not between 1 and 100 or p_season_start is null or extract(day from p_season_start) <> 1 then raise exception 'Lig adı ve ayın ilk gününü seçin.'; end if;
  update public.league_drafts set name = trim(p_name), season_start = p_season_start, revision = revision + 1, updated_at = now()
    where id = p_id and revision = p_expected_revision returning revision into v_revision;
  if not found then raise exception 'Lig güncellendi. Yenileyip tekrar deneyin.' using errcode = '40001'; end if;
  return v_revision;
end;
$$;
revoke all on function public.save_league_settings(text,text,date,integer) from public,anon,authenticated;
grant execute on function public.save_league_settings(text,text,date,integer) to authenticated;
notify pgrst, 'reload schema';
