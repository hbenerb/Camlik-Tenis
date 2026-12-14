-- Scoped managers never receive an application-wide admin role.
create table private.competition_admin_grants (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('tournament','league','defilig')),
  resource_id text not null,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id,kind,resource_id)
);
create index competition_grants_resource_idx on private.competition_admin_grants(kind,resource_id);
create index competition_grants_actor_idx on private.competition_admin_grants(granted_by);
alter table private.competition_admin_grants enable row level security;
revoke all on private.competition_admin_grants from public,anon,authenticated;
create policy competition_grants_no_direct_access on private.competition_admin_grants for all to authenticated using(false) with check(false);

create function private.can_manage_competition(p_kind text,p_id text) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and (public.is_admin() or exists(
    select 1 from private.competition_admin_grants where user_id=auth.uid() and kind=p_kind and resource_id=p_id
  ));
$$;
create function public.can_manage_competition(p_kind text,p_id text) returns boolean
language sql stable security invoker set search_path='' as $$ select private.can_manage_competition(p_kind,p_id); $$;
revoke all on function private.can_manage_competition(text,text),public.can_manage_competition(text,text) from public,anon,authenticated;
grant execute on function private.can_manage_competition(text,text),public.can_manage_competition(text,text) to authenticated;

create function private.read_competition_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Oturum açın.' using errcode='42501'; end if;
  return jsonb_build_object('user_id',auth.uid(),'global_admin',public.is_admin(),'grants',coalesce((
    select jsonb_agg(jsonb_build_object('kind',kind,'resource_id',resource_id)) from private.competition_admin_grants where user_id=auth.uid()
  ),'[]'::jsonb));
end; $$;
create function private.list_competition_admins() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Yetkileri yalnızca genel adminler yönetebilir.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(g) || jsonb_build_object('full_name',p.full_name) order by p.full_name,g.kind)
    from private.competition_admin_grants g join public.profiles p on p.id=g.user_id),'[]'::jsonb);
end; $$;
create function private.set_competition_admin(p_user_id uuid,p_kind text,p_id text,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Yetkileri yalnızca genel adminler yönetebilir.' using errcode='42501'; end if;
  if p_enabled is null or p_kind not in ('tournament','league','defilig') or p_kind is null then raise exception 'Yetki kapsamı geçersiz.'; end if;
  if p_enabled and not (case p_kind
    when 'tournament' then exists(select 1 from public.tournaments where id::text=p_id)
    when 'league' then exists(select 1 from public.league_drafts where id=p_id)
    when 'defilig' then p_id='1' and exists(select 1 from private.defilig_settings where id=1) else false end) then raise exception 'Turnuva veya lig bulunamadı.'; end if;
  if p_enabled then insert into private.competition_admin_grants(user_id,kind,resource_id,granted_by)
    values(p_user_id,p_kind,p_id,auth.uid()) on conflict(user_id,kind,resource_id) do nothing;
  else delete from private.competition_admin_grants where user_id=p_user_id and kind=p_kind and resource_id=p_id; end if;
  return private.list_competition_admins();
end; $$;
create function public.read_competition_access() returns jsonb language sql stable security invoker set search_path='' as $$ select private.read_competition_access(); $$;
create function public.list_competition_admins() returns jsonb language sql stable security invoker set search_path='' as $$ select private.list_competition_admins(); $$;
create function public.set_competition_admin(p_user_id uuid,p_kind text,p_id text,p_enabled boolean) returns jsonb language sql security invoker set search_path='' as $$ select private.set_competition_admin(p_user_id,p_kind,p_id,p_enabled); $$;
revoke all on function private.read_competition_access(),private.list_competition_admins(),private.set_competition_admin(uuid,text,text,boolean),public.read_competition_access(),public.list_competition_admins(),public.set_competition_admin(uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function private.read_competition_access(),private.list_competition_admins(),private.set_competition_admin(uuid,text,text,boolean),public.read_competition_access(),public.list_competition_admins(),public.set_competition_admin(uuid,text,text,boolean) to authenticated;

create policy league_scoped_select on public.league_drafts for select to authenticated using(public.can_manage_competition('league',id));
create policy league_scoped_update on public.league_drafts for update to authenticated using(public.can_manage_competition('league',id)) with check(public.can_manage_competition('league',id));
create policy league_categories_scoped_select on public.league_draft_categories for select to authenticated using(public.can_manage_competition('league',league_id));
create policy league_categories_scoped_update on public.league_draft_categories for update to authenticated using(public.can_manage_competition('league',league_id)) with check(public.can_manage_competition('league',league_id));
create policy tournament_scoped_select on public.tournaments for select to authenticated using(public.can_manage_competition('tournament',id::text));
create policy tournament_scoped_update on public.tournaments for update to authenticated using(public.can_manage_competition('tournament',id::text)) with check(public.can_manage_competition('tournament',id::text));

-- Both USING and WITH CHECK bind child rows to their assigned tournament.
do $$ declare t text; predicate text; begin
  foreach t in array array['tournament_courts','tournament_categories','tournament_players','tournament_matches','tournament_groups','tournament_participants','tournament_entries','tournament_entry_players'] loop
    if t in ('tournament_courts','tournament_categories','tournament_players','tournament_matches') then predicate:='public.can_manage_competition(''tournament'',tournament_id::text)';
    elsif t='tournament_entry_players' then predicate:='public.can_manage_competition(''tournament'',(select c.tournament_id::text from public.tournament_entries e join public.tournament_categories c on c.id=e.category_id where e.id=entry_id))';
    else predicate:='public.can_manage_competition(''tournament'',(select c.tournament_id::text from public.tournament_categories c where c.id=category_id))'; end if;
    execute format('create policy %I on public.%I for all to authenticated using (%s) with check (%s)',t||'_scoped_manage',t,predicate,predicate);
  end loop;
end; $$;

create or replace function public.save_league_draft(
  p_id text,
  p_expected_revision integer,
  p_categories jsonb
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  v_revision integer;
  v_category record;
  v_input jsonb;
  v_entries jsonb;
  v_groups jsonb;
  v_frozen_entries jsonb;
  v_submitted_entries jsonb;
  v_count integer;
  v_capacity integer;
  v_size_text text;
  v_size integer;
  v_offset integer;
  v_group_number integer;
  v_month integer;
  v_pair integer;
  v_ring text[];
  v_matches jsonb;
begin
  if not coalesce(public.can_manage_competition('league',p_id), false) then
    raise exception 'Lig taslağına yalnızca yöneticiler erişebilir.' using errcode = '42501';
  end if;

  select revision into v_revision from public.league_drafts where id = p_id for update;
  if not found then
    raise exception 'Lig taslağı bulunamadı.' using errcode = 'P0002';
  end if;
  if v_revision is distinct from p_expected_revision then
    raise exception 'Lig taslağı başka bir yönetici tarafından güncellendi. Yeniden yükleyin.' using errcode = '40001';
  end if;

  if jsonb_typeof(p_categories) is distinct from 'array' then
    raise exception 'Beş lig kategorisi birlikte kaydedilmeli.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_categories) <> 5 or
    (select count(distinct item ->> 'key') from jsonb_array_elements(p_categories) item
      where item ->> 'key' in ('men', 'women', 'women-doubles', 'men-doubles', 'mixed-doubles')) <> 5 or
    (select count(*) from public.league_draft_categories where league_id = p_id) <> 5 then
    raise exception 'Beş lig kategorisi birlikte kaydedilmeli.' using errcode = '22023';
  end if;

  for v_category in
    select category_key, payload from public.league_draft_categories
      where league_id = p_id order by display_order for update
  loop
    select item into v_input from jsonb_array_elements(p_categories) item
      where item ->> 'key' = v_category.category_key;
    v_entries := v_input -> 'entrants';
    v_groups := v_input -> 'group_sizes';
    if v_input -> 'name' is distinct from v_category.payload -> 'name' or
      v_input -> 'kind' is distinct from v_category.payload -> 'kind' or
      jsonb_typeof(v_entries) is distinct from 'array' or
      jsonb_typeof(v_groups) is distinct from 'array' then
      raise exception 'Kategori bilgileri ve kaynak katılımcılar değiştirilemez.' using errcode = '22023';
    end if;

    v_count := jsonb_array_length(v_entries);
    if v_count < 4 or jsonb_array_length(v_groups) = 0 or
      (select count(distinct item ->> 'id') from jsonb_array_elements(v_entries) item
        where jsonb_typeof(item) = 'object' and coalesce(item ->> 'id', '') <> '') <> v_count then
      raise exception 'Katılımcı listesi eksik veya yinelenen kayıt içeriyor.' using errcode = '22023';
    end if;
    select jsonb_agg(item order by item ->> 'id') into v_frozen_entries
      from jsonb_array_elements(v_category.payload -> 'entrants') item;
    select jsonb_agg(item order by item ->> 'id') into v_submitted_entries
      from jsonb_array_elements(v_entries) item;
    if v_frozen_entries is distinct from v_submitted_entries then
      raise exception 'Kaynak katılımcılar ve çiftlerin partnerleri değiştirilemez; yalnızca sıralama düzenlenebilir.' using errcode = '22023';
    end if;

    if exists (select 1 from jsonb_array_elements(v_groups) item where jsonb_typeof(item) <> 'number') then
      raise exception 'Grup büyüklükleri sayı olmalı.' using errcode = '22023';
    end if;
    v_capacity := 0;
    for v_size_text in select jsonb_array_elements_text(v_groups) loop
      if v_size_text not in ('4', '6', '8', '10') then
        raise exception 'Gruplar 4, 6, 8 veya 10 katılımcılı olmalı.' using errcode = '22023';
      end if;
      v_capacity := v_capacity + v_size_text::integer;
    end loop;
    if v_capacity <> v_count then
      raise exception 'Grup kapasitesi katılımcı sayısıyla eşleşmeli.' using errcode = '22023';
    end if;

    -- Circle rotation provides one same-group opponent each month. Repeating the
    -- rotation only after n-1 rounds gives a complete first leg before rematches.
    v_matches := '[]'::jsonb;
    v_offset := 0;
    v_group_number := 0;
    for v_size_text in select jsonb_array_elements_text(v_groups) loop
      v_size := v_size_text::integer;
      v_group_number := v_group_number + 1;
      select array_agg(item ->> 'id' order by position) into v_ring
        from jsonb_array_elements(v_entries) with ordinality as entry(item, position)
        where position > v_offset and position <= v_offset + v_size;
      for v_month in 0..11 loop
        for v_pair in 1..(v_size / 2) loop
          v_matches := v_matches || jsonb_build_array(jsonb_build_object(
            'id', v_category.category_key || '-g' || v_group_number || '-m' || (v_month + 1) || '-' || v_pair,
            'month_index', v_month,
            'group_number', v_group_number,
            'player1_entry_id', v_ring[v_pair],
            'player2_entry_id', v_ring[v_size + 1 - v_pair]
          ));
        end loop;
        v_ring := array[v_ring[1], v_ring[v_size]] || v_ring[2:(v_size - 1)];
      end loop;
      v_offset := v_offset + v_size;
    end loop;
    select jsonb_agg(item order by (item ->> 'month_index')::integer, (item ->> 'group_number')::integer, position)
      into v_matches from jsonb_array_elements(v_matches) with ordinality as fixture(item, position);

    update public.league_draft_categories set payload = v_category.payload || jsonb_build_object(
      'entrants', v_entries, 'group_sizes', v_groups, 'matches', v_matches
    ) where league_id = p_id and category_key = v_category.category_key;
  end loop;

  update public.league_drafts set revision = revision + 1, updated_at = now()
    where id = p_id returning revision into v_revision;
  return v_revision;
end;
$$;

create or replace function public.save_league_settings(p_id text,p_name text,p_season_start date,p_expected_revision integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_revision integer;
begin
  if auth.uid() is null or not public.can_manage_competition('league',p_id) then raise exception 'Yalnızca adminler Lig ayarlarını değiştirebilir.' using errcode = '42501'; end if;
  if p_name is null or length(trim(p_name)) not between 1 and 100 or p_season_start is null or extract(day from p_season_start) <> 1 then raise exception 'Lig adı ve ayın ilk gününü seçin.'; end if;
  update public.league_drafts set name = trim(p_name), season_start = p_season_start, revision = revision + 1, updated_at = now()
    where id = p_id and revision = p_expected_revision returning revision into v_revision;
  if not found then raise exception 'Lig güncellendi. Yenileyip tekrar deneyin.' using errcode = '40001'; end if;
  return v_revision;
end;
$$;

create or replace function private.defilig_read() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_admin boolean := public.can_manage_competition('defilig','1'); v_settings private.defilig_settings;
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

create or replace function private.defilig_command(p_action text, p_payload jsonb, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean := public.can_manage_competition('defilig','1'); v_uid uuid := auth.uid();
  s private.defilig_settings; c private.defilig_challenges;
  a private.defilig_entries; b private.defilig_entries;
  v_own_a boolean; v_own_b boolean; v_finalize boolean := false;
  v_played_at timestamptz; v_winner text; v_score text; v_order jsonb; v_player uuid;
begin
  if v_uid is null then raise exception 'Oturum açın.' using errcode = '42501'; end if;
  select * into s from private.defilig_settings where id = 1 for update;
  if not found then raise exception 'Defilig listesi hazırlanmadı.'; end if;
  if not v_admin and not s.enabled and p_action='challenge' then raise exception 'Oyuncu teklifleri henüz açılmadı.' using errcode = '42501'; end if;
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
      v_played_at := coalesce(nullif(p_payload->>'played_at','')::timestamptz, now());
      if v_played_at > now() then raise exception 'Oynanan maç tarihi gelecekte olamaz.'; end if;
      if v_winner is null or v_winner not in (a.id,b.id) or v_score is null or length(v_score) not between 1 and 120 then raise exception 'Kazananı ve skoru girin.'; end if;
      update private.defilig_challenges set winner_id = v_winner, score = v_score, played_at = v_played_at,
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

create or replace function private.read_league_match_results(p_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.can_manage_competition('league',p_id) then raise exception 'Lig maçları yalnızca adminlere açıktır.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.played_at desc, r.match_id) from private.league_match_results r where league_id = p_id), '[]'::jsonb);
end;
$$;

create or replace function private.save_league_match_result(p_id text,p_match_id text,p_expected_revision integer,p_played_at timestamptz,p_winner_entry_id text,p_score text,p_venue text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_revision integer; v_category jsonb; v_match jsonb; v_a jsonb; v_b jsonb;
begin
  if auth.uid() is null or not public.can_manage_competition('league',p_id) then raise exception 'Lig sonuçlarını yalnızca adminler kaydedebilir.' using errcode = '42501'; end if;
  select revision into v_revision from public.league_drafts where id = p_id for update;
  if v_revision is distinct from p_expected_revision then raise exception 'Lig güncellendi. Sayfayı yenileyip tekrar deneyin.' using errcode = '40001'; end if;
  select payload, m.item into v_category, v_match from public.league_draft_categories c,
    lateral jsonb_array_elements(c.payload->'matches') m(item)
    where c.league_id = p_id and m.item->>'id' = p_match_id;
  if v_match is null then raise exception 'Lig fikstüründe bu maç bulunamadı.'; end if;
  select item into v_a from jsonb_array_elements(v_category->'entrants') item where item->>'id' = v_match->>'player1_entry_id';
  select item into v_b from jsonb_array_elements(v_category->'entrants') item where item->>'id' = v_match->>'player2_entry_id';
  if v_a is null or v_b is null or p_winner_entry_id is null or p_winner_entry_id not in (v_a->>'id',v_b->>'id') then raise exception 'Bu maçın kazananını seçin.'; end if;
  if p_played_at is null or p_played_at > now() then raise exception 'Oynanan maçın tarihini ve saatini girin; tarih gelecekte olamaz.'; end if;
  if p_score is null or length(trim(p_score)) not between 1 and 120 then raise exception 'Maç skorunu girin.'; end if;
  if exists(select 1 from private.league_match_results where league_id=p_id and match_id=p_match_id
    and (player1_entry_id <> v_a->>'id' or player2_entry_id <> v_b->>'id' or group_number <> (v_match->>'group_number')::integer)) then
    raise exception 'Bu maçın katılımcıları değişmiş. Kayıtlı sonucu farklı oyunculara aktaramazsınız.';
  end if;
  insert into private.league_match_results(league_id,match_id,category_key,category_name,group_number,
    player1_entry_id,player2_entry_id,player1_name,player2_name,played_at,winner_entry_id,score,venue)
  values(p_id,p_match_id,v_category->>'key',v_category->>'name',(v_match->>'group_number')::integer,
    v_a->>'id',v_b->>'id',v_a->>'display_name',v_b->>'display_name',p_played_at,p_winner_entry_id,trim(p_score),nullif(trim(p_venue),''))
  on conflict (league_id,match_id) do update set played_at=excluded.played_at,winner_entry_id=excluded.winner_entry_id,
    score=excluded.score,venue=excluded.venue,updated_at=now();
  update public.league_drafts set revision=revision+1,updated_at=now() where id=p_id;
  return private.read_league_match_results(p_id);
end;
$$;

notify pgrst, 'reload schema';
