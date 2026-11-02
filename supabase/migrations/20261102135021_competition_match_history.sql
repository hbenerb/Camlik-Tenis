alter table private.defilig_challenges add column played_at timestamptz;

create table private.league_match_results (
  league_id text not null references public.league_drafts(id) on delete cascade,
  match_id text not null,
  category_key text not null,
  category_name text not null,
  group_number integer not null,
  player1_entry_id text not null,
  player2_entry_id text not null,
  player1_name text not null,
  player2_name text not null,
  played_at timestamptz not null,
  winner_entry_id text not null,
  score text not null check (length(trim(score)) between 1 and 120),
  venue text check (length(venue) <= 120),
  updated_at timestamptz not null default now(),
  primary key (league_id, match_id),
  check (winner_entry_id in (player1_entry_id, player2_entry_id))
);
alter table private.league_match_results enable row level security;
revoke all on private.league_match_results from public, anon, authenticated;
create policy league_results_no_direct_access on private.league_match_results for all to authenticated using (false) with check (false);

create function private.read_league_match_results(p_id text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Lig maçları yalnızca adminlere açıktır.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.played_at desc, r.match_id) from private.league_match_results r where league_id = p_id), '[]'::jsonb);
end;
$$;

create function private.save_league_match_result(p_id text,p_match_id text,p_expected_revision integer,p_played_at timestamptz,p_winner_entry_id text,p_score text,p_venue text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_revision integer; v_category jsonb; v_match jsonb; v_a jsonb; v_b jsonb;
begin
  if auth.uid() is null or not public.is_admin() then raise exception 'Lig sonuçlarını yalnızca adminler kaydedebilir.' using errcode = '42501'; end if;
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

-- Keep played fixtures bound to their actual participants when admins edit groups/order.
create function private.protect_played_league_fixtures() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from private.league_match_results where league_id=old.league_id and category_key=old.category_key) then
    if tg_op='DELETE' then raise exception 'Oynanmış maçları olan kategori silinemez.'; end if;
    if exists(select 1 from private.league_match_results r where r.league_id=old.league_id and r.category_key=old.category_key
      and not exists(select 1 from jsonb_array_elements(new.payload->'matches') m where m->>'id'=r.match_id
        and m->>'player1_entry_id'=r.player1_entry_id and m->>'player2_entry_id'=r.player2_entry_id
        and (m->>'group_number')::integer=r.group_number)) then
      raise exception 'Bu değişiklik oynanmış maçların eşleşmelerini değiştiriyor. Mevcut fikstürü koruyun.';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
create trigger protect_played_league_fixtures before update or delete on public.league_draft_categories
  for each row execute function private.protect_played_league_fixtures();
revoke all on function private.protect_played_league_fixtures() from public,anon,authenticated;

create function public.read_league_match_results(p_id text) returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.read_league_match_results(p_id); $$;
create function public.save_league_match_result(p_id text,p_match_id text,p_expected_revision integer,p_played_at timestamptz,p_winner_entry_id text,p_score text,p_venue text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_league_match_result(p_id,p_match_id,p_expected_revision,p_played_at,p_winner_entry_id,p_score,p_venue);
$$;
revoke all on function private.read_league_match_results(text),private.save_league_match_result(text,text,integer,timestamptz,text,text,text),
  public.read_league_match_results(text),public.save_league_match_result(text,text,integer,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function private.read_league_match_results(text),private.save_league_match_result(text,text,integer,timestamptz,text,text,text),
  public.read_league_match_results(text),public.save_league_match_result(text,text,integer,timestamptz,text,text,text) to authenticated;

create or replace function private.defilig_command(p_action text, p_payload jsonb, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin boolean := public.is_admin(); v_uid uuid := auth.uid();
  s private.defilig_settings; c private.defilig_challenges;
  a private.defilig_entries; b private.defilig_entries;
  v_own_a boolean; v_own_b boolean; v_finalize boolean := false;
  v_played_at timestamptz; v_winner text; v_score text; v_order jsonb; v_player uuid;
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

notify pgrst, 'reload schema';
