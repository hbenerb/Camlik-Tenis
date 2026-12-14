alter table private.defilig_settings
  add column cooldown_days integer not null default 7 check(cooldown_days between 0 and 90),
  add column allow_doubles boolean not null default true,
  add column allow_join_requests boolean not null default true,
  add column rules_text text not null default 'Aynı kategoride ayarlardaki sıra sınırı içinde üst rakibe teklif verilebilir. Alt sıradaki kazanırsa rakibinin sırasına çıkar, aradakiler birer sıra aşağı kayar. Sonuç rakip veya yönetici onayıyla kesinleşir. Kort rezervasyonu ayrıca yapılır.',
  add column scoring_rules jsonb not null default '{"best_of_sets":3,"set_games_to_win":6,"set_tiebreak_points":7,"deciding_set_type":"match_tiebreak","deciding_match_tiebreak_points":10}'::jsonb;

create table private.defilig_players(id uuid primary key default gen_random_uuid(),display_name text not null check(length(trim(display_name)) between 2 and 100));
insert into private.defilig_players(id,display_name)
select distinct on (e.player_ids[x]) e.player_ids[x],e.player_names[x]
from private.defilig_entries e cross join lateral generate_subscripts(e.player_ids,1) x;
alter table private.defilig_accounts drop constraint defilig_accounts_player_id_fkey;
alter table private.defilig_accounts add foreign key(player_id) references private.defilig_players(id);
alter table private.defilig_entries add column is_active boolean not null default true;
alter table private.defilig_ladders add column kind text not null default 'singles' check(kind in ('singles','doubles'));
update private.defilig_ladders set kind='doubles' where id like '%doubles%';
alter table private.defilig_challenges
  add column rules jsonb not null default '{"best_of_sets":3,"set_games_to_win":6,"set_tiebreak_points":7,"deciding_set_type":"match_tiebreak","deciding_match_tiebreak_points":10}'::jsonb,
  add column score_sets jsonb not null default '[]'::jsonb,
  add column result_kind text not null default 'normal' check(result_kind in ('normal','retired','walkover')),
  add column result_note text,
  add column offer_message text,
  add column challenger_name text,
  add column defender_name text,
  add column rank_snapshot jsonb,
  add column scheduled_at timestamptz,
  add column schedule_confirmed boolean not null default false,
  add column schedule_proposed_by_entry_id text;
update private.defilig_challenges c set challenger_name=a.display_name,defender_name=b.display_name
from private.defilig_entries a,private.defilig_entries b where a.id=c.challenger_id and b.id=c.defender_id;

create table private.defilig_absences(player_id uuid primary key references private.defilig_players(id),starts_on date not null,ends_on date not null,check(ends_on>=starts_on and ends_on<=starts_on+90));
create table private.defilig_join_requests(id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,ladder_id text not null references private.defilig_ladders(id),player_id uuid references private.defilig_players(id),partner_user_id uuid references public.profiles(id),status text not null default 'pending' check(status in ('pending','approved','declined')),created_at timestamptz not null default now());
create unique index defilig_join_pending_unique on private.defilig_join_requests(user_id,ladder_id) where status='pending';
create index defilig_join_ladder_idx on private.defilig_join_requests(ladder_id);
create index defilig_join_player_idx on private.defilig_join_requests(player_id);
create index defilig_join_partner_idx on private.defilig_join_requests(partner_user_id);
create table private.defilig_messages(id uuid primary key default gen_random_uuid(),challenge_id uuid not null references private.defilig_challenges(id) on delete cascade,user_id uuid references public.profiles(id) on delete set null,body text not null check(length(trim(body)) between 1 and 500),created_at timestamptz not null default now());
create index defilig_messages_challenge_idx on private.defilig_messages(challenge_id,created_at);
create index defilig_messages_user_idx on private.defilig_messages(user_id);
create table private.defilig_events(id bigint generated always as identity primary key,action text not null,actor_id uuid references public.profiles(id) on delete set null,payload jsonb not null,created_at timestamptz not null default now());
create index defilig_events_actor_idx on private.defilig_events(actor_id);
create table private.defilig_reminders(notification_id uuid primary key references public.app_notifications(id) on delete cascade,challenge_id uuid not null references private.defilig_challenges(id) on delete cascade);
create index defilig_reminders_challenge_idx on private.defilig_reminders(challenge_id);
alter table private.defilig_reminders enable row level security;
revoke all on private.defilig_reminders from public,anon,authenticated;
create policy defilig_reminders_no_direct_access on private.defilig_reminders for all to authenticated using(false) with check(false);
do $$ declare t text; begin
  foreach t in array array['defilig_players','defilig_absences','defilig_join_requests','defilig_messages','defilig_events'] loop
    execute format('alter table private.%I enable row level security',t);
    execute format('revoke all on private.%I from public,anon,authenticated',t);
    execute format('create policy %I on private.%I for all to authenticated using(false) with check(false)',t||'_no_direct_access',t);
  end loop;
end; $$;

create function private.defilig_owns(p_entry text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from private.defilig_entries e join private.defilig_accounts a on a.player_id=any(e.player_ids) where e.id=p_entry and a.user_id=auth.uid());
$$;
create function private.defilig_has_open(p_players uuid[]) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.defilig_challenges c join private.defilig_entries e on e.id in(c.challenger_id,c.defender_id) where c.status in('pending','accepted','reported','disputed') and e.player_ids && p_players);
$$;
create function private.defilig_notify(p_challenge uuid,p_message text,p_managers boolean default false) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Oturum açın.' using errcode='42501'; end if;
 insert into public.app_notifications(message,schedule_type,status,starts_at,target_user_id,created_by)
 select 'Defilig · '||p_message,'instant','active',now(),u.id,auth.uid() from public.profiles u where u.id<>auth.uid() and (
   (p_managers and (u.app_role in('admin','super_admin') or exists(select 1 from private.competition_admin_grants g where g.user_id=u.id and g.kind='defilig' and g.resource_id='1')))
   or exists(select 1 from private.defilig_challenges c join private.defilig_entries e on e.id in(c.challenger_id,c.defender_id) join private.defilig_accounts a on a.player_id=any(e.player_ids) where c.id=p_challenge and a.user_id=u.id)
 );
end; $$;

create or replace function private.defilig_read() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=public.can_manage_competition('defilig','1'); s private.defilig_settings;
begin
 if auth.uid() is null then raise exception 'Oturum açın.' using errcode='42501'; end if;
 select * into s from private.defilig_settings where id=1;
 if not found then return null;end if;
 if not manager and not s.enabled and not exists(select 1 from private.defilig_challenges where private.defilig_owns(challenger_id) or private.defilig_owns(defender_id)) then return null;end if;
 return jsonb_build_object('settings',to_jsonb(s),'is_admin',manager,
 'ladders',coalesce((select jsonb_agg(to_jsonb(l)||jsonb_build_object('entries',coalesce((select jsonb_agg(to_jsonb(e)||jsonb_build_object(
   'is_mine',private.defilig_owns(e.id),'can_receive',exists(select 1 from private.defilig_accounts where player_id=any(e.player_ids)),
   'unavailable',exists(select 1 from private.defilig_absences where player_id=any(e.player_ids) and (now() at time zone 'Europe/Istanbul')::date between starts_on and ends_on)
 ) order by e.rank) from private.defilig_entries e where e.ladder_id=l.id and e.is_active),'[]'::jsonb)) order by l.display_order) from private.defilig_ladders l),'[]'::jsonb),
 'inactive_entries',case when manager then coalesce((select jsonb_agg(to_jsonb(e)) from private.defilig_entries e where not e.is_active),'[]'::jsonb) else '[]'::jsonb end,
 'players',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('is_mine',exists(select 1 from private.defilig_accounts a where a.player_id=p.id and a.user_id=auth.uid()))) from private.defilig_players p),'[]'::jsonb),
 'accounts',case when manager then coalesce((select jsonb_agg(to_jsonb(a)) from private.defilig_accounts a),'[]'::jsonb) else '[]'::jsonb end,
 'absences',coalesce((select jsonb_agg(to_jsonb(a)) from private.defilig_absences a),'[]'::jsonb),
 'join_requests',coalesce((select jsonb_agg(to_jsonb(j)||jsonb_build_object('full_name',p.full_name) order by j.created_at desc) from private.defilig_join_requests j join public.profiles p on p.id=j.user_id where manager or j.user_id=auth.uid()),'[]'::jsonb),
 'events',case when manager then coalesce((select jsonb_agg(to_jsonb(e)) from (select * from private.defilig_events order by id desc limit 100) e),'[]'::jsonb) else '[]'::jsonb end,
 'challenges',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('status',case when c.status='pending' and c.expires_at<=now() or c.status='accepted' and c.play_by<=now() then 'expired' else c.status end,
   'messages',case when manager or private.defilig_owns(c.challenger_id) or private.defilig_owns(c.defender_id) then coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('full_name',p.full_name) order by m.created_at) from (select * from private.defilig_messages where challenge_id=c.id order by created_at desc limit 100) m left join public.profiles p on p.id=m.user_id),'[]'::jsonb) else '[]'::jsonb end
 ) order by c.created_at desc) from private.defilig_challenges c where manager or c.status='completed' or private.defilig_owns(c.challenger_id) or private.defilig_owns(c.defender_id)),'[]'::jsonb));
end; $$;

-- Server-side tennis validation complements the shared client score validator.
create function private.defilig_validate_score(sets jsonb,rules jsonb,kind text,winner integer) returns text
language plpgsql immutable set search_path='' as $$
declare n integer; i integer:=0; x jsonb; a integer; b integer; ta integer; tb integer; wa integer:=0; wb integer:=0; win integer; hi integer; lo integer; target integer; needed integer; best integer; games integer; mtb boolean; out_score text:=''; valid boolean;
begin
 if winner not in(1,2) or winner is null then raise exception 'Kazananı seçin.'; end if;
 if kind='walkover' then return 'W/O'; end if;
 if kind not in('normal','retired') then raise exception 'Sonuç türü geçersiz.'; end if;
 if jsonb_typeof(sets) is distinct from 'array' then raise exception 'Set skorlarını girin.'; end if;
 n:=jsonb_array_length(sets);best:=(rules->>'best_of_sets')::integer;needed:=best/2+1;games:=(rules->>'set_games_to_win')::integer;
 if n<1 or n>best then raise exception 'Set sayısı maç formatına uygun değil.'; end if;
 for x in select * from jsonb_array_elements(sets) loop
   i:=i+1; if wa=needed or wb=needed then raise exception 'Maç bittikten sonra ek set girilemez.'; end if;
   a:=(x->>'player1_score')::integer;b:=(x->>'player2_score')::integer;ta:=(x->>'player1_tiebreak')::integer;tb:=(x->>'player2_tiebreak')::integer;
   if a is null or b is null or a<0 or b<0 or coalesce(ta,0)<0 or coalesce(tb,0)<0 then raise exception 'Set skorları eksik veya geçersiz.'; end if;
   hi:=greatest(a,b);lo:=least(a,b);mtb:=i=best and rules->>'deciding_set_type'='match_tiebreak';
   if x->>'type' is distinct from (case when mtb then 'match_tiebreak' else 'regular' end) then raise exception 'Set türü maç formatına uygun değil.';end if;
   target:=case when mtb then (rules->>'deciding_match_tiebreak_points')::integer else games end;
   if mtb then valid:=hi>=target and hi-lo>=2 and (hi=target or hi-lo=2) and ta is null and tb is null;
   else
     valid:=(hi=games and lo<=games-2) or (hi=games+1 and lo=games-1);
     if hi=games+1 and lo=games then
       valid:=ta is not null and tb is not null and greatest(ta,tb)>=(rules->>'set_tiebreak_points')::integer and abs(ta-tb)>=2
         and (greatest(ta,tb)=(rules->>'set_tiebreak_points')::integer or abs(ta-tb)=2) and ((a>b and ta>tb) or (b>a and tb>ta));
     elsif ta is not null or tb is not null then valid:=false; end if;
   end if;
   if not valid and not(kind='retired' and i=n and (mtb and hi-lo<2 or not mtb and hi<=games+1 and (hi<games or hi-lo<2))) then raise exception '% . set tenis kurallarına uygun değil.',i; end if;
   if valid then if a>b then wa:=wa+1;else wb:=wb+1;end if;end if;
   out_score:=out_score||case when i>1 then ' ' else '' end||case when mtb then '[' else '' end||a||'-'||b||case when mtb then ']' else '' end||case when ta is not null then ' ('||ta||'-'||tb||')' else '' end;
 end loop;
 if kind='normal' and (wa<>needed and wb<>needed or winner<>case when wa>wb then 1 else 2 end) then raise exception 'Kazanan ve kazanılan setler uyuşmuyor.'; end if;
 if kind='retired' and (wa=needed or wb=needed) then raise exception 'Tamamlanmış maçta terk seçilemez.'; end if;
 return out_score||case when kind='retired' then ' (Ret)' else '' end;
end; $$;

create function private.defilig_save_player(p_id uuid,p_name text,p_user uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if not public.can_manage_competition('defilig','1') then raise exception 'Yönetim yetkisi gerekiyor.' using errcode='42501'; end if;
 if p_id is not null and private.defilig_has_open(array[p_id]) then raise exception 'Oyuncunun açık maçını önce kapatın.'; end if;
 if p_id is null then insert into private.defilig_players(display_name) values(trim(p_name)) returning id into result;
 else update private.defilig_players set display_name=trim(p_name) where id=p_id returning id into result; end if;
 if result is null then raise exception 'Oyuncu bulunamadı.'; end if;
 delete from private.defilig_accounts where player_id=result;
 if p_user is not null then insert into private.defilig_accounts values(result,p_user); end if;
 update private.defilig_entries e set player_names=(select array_agg(p.display_name order by x.pos) from unnest(e.player_ids) with ordinality x(id,pos) join private.defilig_players p on p.id=x.id),
 display_name=(select string_agg(p.display_name,' / ' order by x.pos) from unnest(e.player_ids) with ordinality x(id,pos) join private.defilig_players p on p.id=x.id) where result=any(e.player_ids);
 return result;
end; $$;

-- Reuse the application's scheduled inbox/push delivery; cancel stale reminders.
create function private.defilig_sync_reminders(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare c private.defilig_challenges;due timestamptz;deadline timestamptz;recipient uuid;notification uuid;body text;
begin
 if auth.uid() is null then raise exception 'Oturum açın.' using errcode='42501';end if;
 update public.app_notifications set status='canceled' where id in(select notification_id from private.defilig_reminders where challenge_id=p_id);
 delete from private.defilig_reminders where challenge_id=p_id;
 select * into c from private.defilig_challenges where id=p_id;
 if c.status='pending' then deadline:=c.expires_at;body:='Maç teklifinizi yanıtlamayı unutmayın.';
 elsif c.status='accepted' then deadline:=c.play_by;body:='Maçınızı tamamlayıp sonucu uygulamaya girin.';
 elsif c.status='reported' then deadline:=now()+interval '7 days';body:='Rakibinizin bildirdiği maç sonucu onayınızı bekliyor.';
 else return;end if;
 if deadline<=now() then return;end if;
 due:=case when c.status='reported' then now()+interval '1 day' when deadline-now()>interval '1 day' then deadline-interval '1 day' else now()+(deadline-now())/2 end;
 if c.status='accepted' and c.schedule_confirmed and c.scheduled_at>now()+interval '2 hours' then due:=c.scheduled_at-interval '2 hours';body:='Planladığınız maç yaklaşıyor: '||coalesce(c.venue,'kort planını kontrol edin')||'.';end if;
 for recipient in select distinct a.user_id from private.defilig_entries e join private.defilig_accounts a on a.player_id=any(e.player_ids)
   where e.id in(c.challenger_id,c.defender_id) and (c.status='accepted' or c.status='pending' and e.id=c.defender_id or c.status='reported' and e.id<>c.reported_by_entry_id) loop
   insert into public.app_notifications(message,schedule_type,status,starts_at,expires_at,target_user_id,created_by)
    values('Defilig · '||body,'scheduled','active',due,deadline,recipient,auth.uid()) returning id into notification;
   insert into private.defilig_reminders values(notification,p_id);
 end loop;
end; $$;

create function private.defilig_execute(p_action text,p_payload jsonb,p_expected_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare manager boolean:=public.can_manage_competition('defilig','1');s private.defilig_settings;c private.defilig_challenges;a private.defilig_entries;b private.defilig_entries;j private.defilig_join_requests;
 result jsonb; before_ranks jsonb; expected_ranks jsonb; ids uuid[]; player uuid; v_user uuid; lid text; eid text; own_a boolean;own_b boolean;score text;kind text;rules jsonb;new_time timestamptz;ordinal integer;order_ids jsonb;
begin
 if auth.uid() is null then raise exception 'Oturum açın.' using errcode='42501';end if;
 select * into s from private.defilig_settings where id=1 for update;
 if not found then raise exception 'Defilig bulunamadı.';end if;
 if not manager and not s.enabled and p_action in('challenge','request_join') then raise exception 'Yeni teklifler ve katılım başvuruları henüz açılmadı.' using errcode='42501';end if;
 if p_action in('settings','link','save_player','save_entry','archive_entry','restore_entry','reorder','review_join','extend','undo_result') and not manager then raise exception 'Defilig yönetim yetkisi gerekiyor.' using errcode='42501';end if;
 if s.revision is distinct from p_expected_revision then raise exception 'Defilig güncellendi. Güncel listeyi yükleyip tekrar deneyin.' using errcode='40001';end if;
 update private.defilig_challenges set status='expired' where status='pending' and expires_at<=now() or status='accepted' and play_by<=now();
 if p_payload ? 'challenge_id' then
   select * into c from private.defilig_challenges where id=(p_payload->>'challenge_id')::uuid;
   if not found then raise exception 'Maç bulunamadı.';end if;
   own_a:=private.defilig_owns(c.challenger_id);own_b:=private.defilig_owns(c.defender_id);
   if not(manager or own_a or own_b) then raise exception 'Bu maçta işlem yetkiniz yok.' using errcode='42501';end if;
 end if;
 if p_action in('settings','save_player','save_entry','archive_entry','restore_entry','reorder','review_join','extend','undo_result') and not manager then raise exception 'Defilig yönetim yetkisi gerekiyor.' using errcode='42501';end if;
 if p_action='settings' then
   rules:=coalesce(p_payload->'scoring_rules',s.scoring_rules);
   if not coalesce((rules->>'best_of_sets')::integer in(1,3) and (rules->>'set_games_to_win')::integer in(4,6) and (rules->>'set_tiebreak_points')::integer between 5 and 15 and rules->>'deciding_set_type' in('regular','match_tiebreak') and (rules->>'deciding_match_tiebreak_points')::integer between 7 and 21,false) then raise exception 'Tenis maç formatı geçersiz.';end if;
   if (rules->>'best_of_sets')::integer=1 then rules:=rules||jsonb_build_object('deciding_set_type','regular');end if;
   update private.defilig_settings set cooldown_days=coalesce((p_payload->>'cooldown_days')::integer,s.cooldown_days),allow_doubles=coalesce((p_payload->>'allow_doubles')::boolean,s.allow_doubles),allow_join_requests=coalesce((p_payload->>'allow_join_requests')::boolean,s.allow_join_requests),rules_text=left(coalesce(p_payload->>'rules_text',s.rules_text),4000),scoring_rules=rules where id=1;
 elsif p_action='save_player' then
   perform private.defilig_save_player(nullif(p_payload->>'id','')::uuid,p_payload->>'display_name',nullif(p_payload->>'user_id','')::uuid);
 elsif p_action in('save_entry','archive_entry','restore_entry') then
   eid:=nullif(p_payload->>'id','');select * into a from private.defilig_entries where id=eid;
   if eid is not null and a.id is null then raise exception 'Katılımcı bulunamadı.';end if;
   if a.id is not null and private.defilig_has_open(a.player_ids) then raise exception 'Katılımcının açık maçını önce kapatın.';end if;
   if p_action<>'save_entry' and a.id is null then raise exception 'Katılımcıyı seçin.';end if;
   if p_action='archive_entry' then
     if not a.is_active then raise exception 'Katılımcı zaten pasif.';end if;
     update private.defilig_entries set is_active=false,rank=(select greatest(999999,coalesce(max(rank),0))+1 from private.defilig_entries where ladder_id=a.ladder_id) where id=a.id;
     update private.defilig_entries set rank=rank-1 where ladder_id=a.ladder_id and is_active and rank>a.rank;
   elsif p_action='restore_entry' then
     if exists(select 1 from private.defilig_entries where ladder_id=a.ladder_id and is_active and player_ids && a.player_ids) then raise exception 'Oyuncu bu kategoride aktif başka bir katılımcıda bulunuyor.';end if;
     update private.defilig_entries set is_active=true,rank=(select count(*)+1 from private.defilig_entries where ladder_id=a.ladder_id and is_active) where id=a.id and not is_active;
   else
     lid:=coalesce(p_payload->>'ladder_id',a.ladder_id);ids:=array(select jsonb_array_elements_text(p_payload->'player_ids')::uuid);
     if not exists(select 1 from private.defilig_ladders l where l.id=lid and (l.kind='singles' and cardinality(ids)=1 or l.kind='doubles' and cardinality(ids)=2)) or cardinality(ids)<>(select count(distinct x) from unnest(ids) x) or exists(select 1 from unnest(ids) x where not exists(select 1 from private.defilig_players where id=x)) then raise exception 'Kategori için geçerli oyuncuları seçin.';end if;
     if a.id is not null and a.ladder_id<>lid then raise exception 'Kategori değişimi için eski katılımcıyı pasife alın.';end if;
     if exists(select 1 from private.defilig_entries where ladder_id=lid and is_active and player_ids && ids and id is distinct from eid) then raise exception 'Oyuncu bu kategoride zaten bulunuyor.';end if;
     if eid is null then eid:=gen_random_uuid()::text;ordinal:=(select count(*)+1 from private.defilig_entries where ladder_id=lid and is_active);
       insert into private.defilig_entries(id,ladder_id,display_name,player_ids,player_names,rank) select eid,lid,string_agg(display_name,' / ' order by x.pos),ids,array_agg(display_name order by x.pos),ordinal from unnest(ids) with ordinality x(id,pos) join private.defilig_players p on p.id=x.id;
     else update private.defilig_entries e set player_ids=ids,player_names=(select array_agg(p.display_name order by x.pos) from unnest(ids) with ordinality x(id,pos) join private.defilig_players p on p.id=x.id),display_name=(select string_agg(p.display_name,' / ' order by x.pos) from unnest(ids) with ordinality x(id,pos) join private.defilig_players p on p.id=x.id) where id=eid;end if;
   end if;
 elsif p_action='reorder' then
   lid:=p_payload->>'ladder_id';order_ids:=p_payload->'entry_ids';
   if exists(select 1 from private.defilig_challenges where ladder_id=lid and status in('pending','accepted','reported','disputed')) then raise exception 'Açık maçları kapattıktan sonra sıralamayı düzenleyin.';end if;
   if jsonb_typeof(order_ids) is distinct from 'array' or jsonb_array_length(order_ids)<>(select count(*) from private.defilig_entries where ladder_id=lid and is_active) or jsonb_array_length(order_ids)<>(select count(distinct x) from jsonb_array_elements_text(order_ids) x) or exists(select 1 from jsonb_array_elements_text(order_ids) x where not exists(select 1 from private.defilig_entries where id=x and ladder_id=lid and is_active)) then raise exception 'Sıralama bütün aktif katılımcıları içermeli.';end if;
   update private.defilig_entries e set rank=x.pos::integer from jsonb_array_elements_text(order_ids) with ordinality x(id,pos) where e.id=x.id;
 elsif p_action='absence' then
   player:=(p_payload->>'player_id')::uuid;
   if not(manager or exists(select 1 from private.defilig_accounts where player_id=player and user_id=auth.uid())) then raise exception 'Yalnızca kendi izin durumunuzu değiştirebilirsiniz.' using errcode='42501';end if;
   if p_payload->>'ends_on' is null then delete from private.defilig_absences where player_id=player;
   else
     if private.defilig_has_open(array[player]) then raise exception 'Açık maçı kapatmadan izin başlayamaz.';end if;
     insert into private.defilig_absences values(player,(p_payload->>'starts_on')::date,(p_payload->>'ends_on')::date) on conflict(player_id) do update set starts_on=excluded.starts_on,ends_on=excluded.ends_on;
   end if;
 elsif p_action='request_join' then
   if not s.allow_join_requests then raise exception 'Katılım başvuruları kapalı.';end if;
   lid:=p_payload->>'ladder_id';player:=nullif(p_payload->>'player_id','')::uuid;
   if exists(select 1 from private.defilig_entries e where e.ladder_id=lid and e.is_active and private.defilig_owns(e.id)) then raise exception 'Bu kategoride zaten yer alıyorsunuz.';end if;
   if player is not null and not exists(select 1 from private.defilig_entries where ladder_id=lid and is_active and player=any(player_ids)) then raise exception 'Oyuncu bu kategori listesinde bulunamadı.';end if;
   insert into private.defilig_join_requests(user_id,ladder_id,player_id,partner_user_id) values(auth.uid(),lid,player,nullif(p_payload->>'partner_user_id','')::uuid);
   perform private.defilig_notify(null,'Yeni katılım/hesap eşleştirme başvurusu var.',true);
 elsif p_action='review_join' then
   select * into j from private.defilig_join_requests where id=(p_payload->>'request_id')::uuid and status='pending' for update;
   if not found then raise exception 'Bekleyen başvuru bulunamadı.';end if;
   if (p_payload->>'approved')::boolean then
     if j.player_id is not null then
       if exists(select 1 from private.defilig_accounts where player_id=j.player_id and user_id<>j.user_id) or private.defilig_has_open(array[j.player_id]) then raise exception 'Oyuncu eşleştirmesi kullanımda; önce mevcut kaydı kontrol edin.';end if;
       insert into private.defilig_accounts values(j.player_id,j.user_id) on conflict(player_id) do update set user_id=excluded.user_id;
     else
       ids:='{}'::uuid[];
       for v_user in select j.user_id union all select j.partner_user_id where j.partner_user_id is not null loop
         select player_id into player from private.defilig_accounts where defilig_accounts.user_id=v_user;
         if player is null then select private.defilig_save_player(null,coalesce(full_name,'Oyuncu'),v_user) into player from public.profiles where id=v_user;end if;
         ids:=ids||player;
       end loop;
       perform private.defilig_execute('save_entry',jsonb_build_object('ladder_id',j.ladder_id,'player_ids',to_jsonb(ids)),s.revision);
       select * into s from private.defilig_settings where id=1;
     end if;
     update private.defilig_join_requests set status='approved' where id=j.id;
   else update private.defilig_join_requests set status='declined' where id=j.id;end if;
   insert into public.app_notifications(message,schedule_type,status,starts_at,target_user_id,created_by) values('Defilig katılım başvurunuz sonuçlandı. Mesajlar > Defilig alanını açın.','instant','active',now(),j.user_id,auth.uid());
 elsif p_action='extend' then
   if c.status not in('pending','accepted','expired') then raise exception 'Bu maçın süresi uzatılamaz.';end if;
   if length(trim(coalesce(p_payload->>'reason','')))<3 then raise exception 'Süre değişikliğinin gerekçesini girin.';end if;
   new_time:=(p_payload->>'deadline')::timestamptz;
   if new_time is null or new_time<=now() or new_time>now()+interval '90 days' then raise exception 'Önümüzdeki 90 gün içinde yeni son tarihi seçin.';end if;
   if exists(select 1 from private.defilig_challenges x join private.defilig_entries e on e.id in(x.challenger_id,x.defender_id) join private.defilig_entries target on target.id in(c.challenger_id,c.defender_id) where x.id<>c.id and x.status in('pending','accepted','reported','disputed') and e.player_ids && target.player_ids) then raise exception 'Oyunculardan birinin başka açık maçı var.';end if;
   update private.defilig_challenges set status=case when play_by is null then 'pending' else 'accepted' end,expires_at=case when play_by is null then new_time else expires_at end,play_by=case when play_by is not null then new_time else null end where id=c.id;
   perform private.defilig_notify(c.id,'Yönetici maçın/teklifin son tarihini güncelledi.');
 elsif p_action='undo_result' then
   if c.status<>'completed' or c.rank_snapshot is null then raise exception 'Bu sonuç geri alınmaya uygun değil.';end if;
   if length(trim(coalesce(p_payload->>'reason','')))<3 then raise exception 'Düzeltmenin gerekçesini girin.';end if;
   if exists(select 1 from private.defilig_challenges where ladder_id=c.ladder_id and (status in('pending','accepted','reported','disputed') or status='completed' and completed_at>c.completed_at)) then raise exception 'Önce kategorideki açık maçları/sonraki sonuçları kontrol edin. Yalnızca son kesinleşmiş sonuç geri alınabilir.';end if;
   select jsonb_agg(id order by rank) into before_ranks from private.defilig_entries where ladder_id=c.ladder_id and is_active;
   expected_ranks:=c.rank_snapshot;
   if c.winner_id=c.challenger_id and c.challenger_rank_before>c.defender_rank_before then
     select jsonb_agg(value order by case when value=c.challenger_id then c.defender_rank_before-0.5 else pos end) into expected_ranks from jsonb_array_elements_text(c.rank_snapshot) with ordinality x(value,pos);
   end if;
   if before_ranks is distinct from expected_ranks then raise exception 'Sonuçtan sonra sıralama değişmiş. Geçmiş sıralama otomatik geri alınamaz.';end if;
   update private.defilig_entries e set rank=x.pos::integer from jsonb_array_elements_text(c.rank_snapshot) with ordinality x(id,pos) where e.id=x.id;
   update private.defilig_challenges set status='accepted',winner_id=null,score=null,score_sets='[]',played_at=null,completed_at=null,reported_by_entry_id=null,play_by=now()+make_interval(days=>s.match_days),rank_snapshot=null where id=c.id;
   perform private.defilig_notify(c.id,'Sonuç yönetici tarafından düzeltme için geri alındı.');
 elsif p_action in('message','schedule','confirm_schedule') then
   if p_action='message' then
     if (select count(*) from private.defilig_messages where defilig_messages.user_id=auth.uid() and created_at>now()-interval '1 minute')>=10 then raise exception 'Mesaj göndermeden önce biraz bekleyin.';end if;
     insert into private.defilig_messages(challenge_id,user_id,body) values(c.id,auth.uid(),trim(p_payload->>'body'));
     perform private.defilig_notify(c.id,'Maçınız için yeni mesaj var.');
   else
     if c.status<>'accepted' then raise exception 'Planlama için önce teklif kabul edilmeli.';end if;
     if p_action='schedule' then
       new_time:=(p_payload->>'scheduled_at')::timestamptz;
       if new_time is null or new_time<=now() or new_time>c.play_by then raise exception 'Maç süresi içinde ileri bir tarih seçin.';end if;
       if length(coalesce(p_payload->>'venue',''))>120 then raise exception 'Kort bilgisi çok uzun.';end if;
       update private.defilig_challenges set scheduled_at=new_time,schedule_confirmed=manager,schedule_proposed_by_entry_id=case when own_a then c.challenger_id else c.defender_id end,venue=nullif(trim(p_payload->>'venue'),'') where id=c.id;
     else
       if c.scheduled_at is null or not manager and (own_a and c.schedule_proposed_by_entry_id=c.challenger_id or own_b and c.schedule_proposed_by_entry_id=c.defender_id) then raise exception 'Maç planını rakip taraf onaylamalı.' using errcode='42501';end if;
       update private.defilig_challenges set schedule_confirmed=true where id=c.id;
     end if;
     perform private.defilig_notify(c.id,'Maç tarih/kort planınız güncellendi.');
   end if;
 else
   if p_action='challenge' then
     select * into a from private.defilig_entries where id=p_payload->>'challenger_id';select * into b from private.defilig_entries where id=p_payload->>'defender_id';
     if not coalesce(a.is_active,false) or not coalesce(b.is_active,false) then raise exception 'Aktif katılımcıları seçin.';end if;
     if not s.allow_doubles and cardinality(a.player_ids)=2 then raise exception 'Çiftler teklifleri kapalı.';end if;
     if exists(select 1 from private.defilig_absences where player_id=any(a.player_ids||b.player_ids) and (now() at time zone 'Europe/Istanbul')::date between starts_on and ends_on) then raise exception 'Oyunculardan biri izinli.';end if;
     if exists(select 1 from private.defilig_challenges where status='completed' and completed_at>now()-make_interval(days=>s.cooldown_days) and (challenger_id=a.id and defender_id=b.id or challenger_id=b.id and defender_id=a.id)) then raise exception 'Aynı rakiple yeni maç için % gün beklenmeli.',s.cooldown_days;end if;
     if length(coalesce(p_payload->>'offer_message',''))>500 then raise exception 'Teklif mesajı en fazla 500 karakter olabilir.';end if;
   elsif p_action='dispute' then
     if length(trim(coalesce(p_payload->>'reason','')))<3 then raise exception 'İtiraz gerekçesini girin.';end if;
     insert into private.defilig_messages(challenge_id,user_id,body) values(c.id,auth.uid(),'İtiraz: '||left(p_payload->>'reason',490));
   elsif p_action='report' then
     kind:=coalesce(p_payload->>'result_kind','normal');
     if kind in('retired','walkover') and length(trim(coalesce(p_payload->>'result_note','')))<3 then raise exception 'Hükmen/terk sonucunun gerekçesini girin.';end if;
     score:=private.defilig_validate_score(p_payload->'score_sets',c.rules,kind,case when p_payload->>'winner_id'=c.challenger_id then 1 when p_payload->>'winner_id'=c.defender_id then 2 else null end);
     p_payload:=p_payload||jsonb_build_object('score',score);
     update private.defilig_challenges set score_sets=coalesce(p_payload->'score_sets','[]'::jsonb),result_kind=kind,result_note=left(p_payload->>'result_note',500) where id=c.id;
   end if;
   if p_action='confirm' or p_action='report' and manager then select jsonb_agg(id order by rank) into before_ranks from private.defilig_entries where ladder_id=c.ladder_id and is_active;end if;
   result:=private.defilig_command(p_action,p_payload,s.revision);
   if before_ranks is not null then update private.defilig_challenges set rank_snapshot=before_ranks where id=c.id and status='completed';end if;
   if p_action='challenge' then
     select * into c from private.defilig_challenges where challenger_id=a.id and defender_id=b.id and status='pending';
     update private.defilig_challenges set rules=s.scoring_rules,offer_message=nullif(trim(p_payload->>'offer_message'),''),challenger_name=a.display_name,defender_name=b.display_name where id=c.id;
   elsif p_action='accept' then
     update private.defilig_challenges set scheduled_at=case when proposed_at>now() then proposed_at else null end,schedule_confirmed=coalesce(proposed_at>now(),false) where id=c.id;
   elsif p_action='dispute' then perform private.defilig_notify(c.id,'Bir maç sonucu itirazı yönetici incelemesi bekliyor.',true);end if;
 end if;
 if p_action in('settings','link','challenge','accept','decline','cancel','report','confirm','dispute') then null;
 else update private.defilig_settings set revision=revision+1 where id=1;end if;
 -- Settings still use the existing validated base fields and single revision increment.
 if p_action='settings' then perform private.defilig_command(p_action,p_payload,s.revision);end if;
 if c.id is not null and p_action in('challenge','accept','decline','cancel','report','confirm','dispute','schedule','confirm_schedule','extend','undo_result') then perform private.defilig_sync_reminders(c.id);end if;
 insert into private.defilig_events(action,actor_id,payload) values(p_action,auth.uid(),p_payload);
 return private.defilig_read();
end; $$;

-- Only the orchestrator may invoke the lower-level mutation helpers.
revoke all on function private.defilig_command(text,jsonb,integer),private.defilig_owns(text),private.defilig_has_open(uuid[]),private.defilig_notify(uuid,text,boolean),private.defilig_validate_score(jsonb,jsonb,text,integer),private.defilig_save_player(uuid,text,uuid) from public,anon,authenticated;
revoke all on function private.defilig_execute(text,jsonb,integer) from public,anon,authenticated;
revoke all on function private.defilig_sync_reminders(uuid) from public,anon,authenticated;
grant execute on function private.defilig_execute(text,jsonb,integer) to authenticated;
create or replace function public.defilig_command(p_action text,p_payload jsonb,p_expected_revision integer) returns jsonb language sql security invoker set search_path='' as $$ select private.defilig_execute(p_action,p_payload,p_expected_revision); $$;
notify pgrst,'reload schema';
