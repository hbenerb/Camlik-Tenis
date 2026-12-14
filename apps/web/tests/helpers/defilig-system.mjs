import {existsSync,readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {PGlite} from '@electric-sql/pglite';

registerHooks({resolve(s,c,next){if(s.startsWith('@/')){const base=fileURLToPath(new URL(`../../src/${s.slice(2)}`,import.meta.url));const p=[base,`${base}.ts`].find(existsSync);if(p)return next(pathToFileURL(p).href,c);}return next(s,c);}});
const {createLeagueDraft}=await import('../../src/lib/league-draft.ts');
export const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
export async function as(db,n){await db.exec('reset role');await db.query("select set_config('request.uid',$1,false)",[n?uid(n):'']);await db.exec(`set role ${n?'authenticated':'anon'}`);}
export async function read(db){return (await db.query('select public.read_defilig() as data')).rows[0].data;}
export async function command(db,action,payload={},revision){const r=revision??(await read(db)).settings.revision;return (await db.query('select public.defilig_command($1,$2,$3) as data',[action,payload,r])).rows[0].data;}
export async function grant(db,n,kind,id,enabled=true){return db.query('select public.set_competition_admin($1,$2,$3,$4)',[uid(n),kind,id,enabled]);}
export async function setup(t,{enabled=true}={}){
 const db=new PGlite();t.after(()=>db.close());
 await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema public,auth to anon,authenticated;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
 create table public.profiles(id uuid primary key,full_name text,email text,app_role text default 'user',is_trainer boolean not null default false,can_book boolean default false);
 create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$select coalesce((select app_role in('admin','super_admin') from public.profiles where id=auth.uid()),false)$$;
 create table public.courts(id uuid primary key,name text);create table public.club_settings(id integer primary key,title text);
 grant select on public.profiles,public.courts,public.club_settings to authenticated;
 create table public.tournaments(id uuid primary key,name text,is_active boolean default false);
 create table public.tournament_categories(id uuid primary key,tournament_id uuid references public.tournaments(id),name text);
 create table public.tournament_players(id uuid primary key,tournament_id uuid references public.tournaments(id),display_name text);
 create table public.tournament_matches(id uuid primary key,tournament_id uuid references public.tournaments(id),name text);
 create table public.tournament_courts(tournament_id uuid references public.tournaments(id),court_id uuid,primary key(tournament_id,court_id));
 create table public.tournament_groups(id uuid primary key,category_id uuid references public.tournament_categories(id),name text);
 create table public.tournament_participants(id uuid primary key,category_id uuid references public.tournament_categories(id),name text);
 create table public.tournament_entries(id uuid primary key,category_id uuid references public.tournament_categories(id));
 create table public.tournament_entry_players(entry_id uuid references public.tournament_entries(id),player_id uuid references public.tournament_players(id),primary key(entry_id,player_id));
 create table public.app_notifications(id uuid primary key default gen_random_uuid(),expires_at timestamptz,interval_minutes integer,message text,schedule_type text,status text,starts_at timestamptz,target_user_id uuid,created_by uuid);
 `);
 for(let n=1;n<=10;n++)await db.query('insert into public.profiles(id,full_name,email,app_role) values($1,$2,$3,$4)',[uid(n),`Oyuncu ${n}`,`player${n}@example.test`,n===1?'super_admin':'user']);
 const tables=['tournaments','tournament_categories','tournament_players','tournament_matches','tournament_courts','tournament_groups','tournament_participants','tournament_entries','tournament_entry_players'];
 for(const table of tables){await db.exec(`alter table public.${table} enable row level security;grant select,insert,update,delete on public.${table} to authenticated;create policy baseline_admin on public.${table} for all to authenticated using(public.is_admin()) with check(public.is_admin());`);}
 const fixture=JSON.parse(readFileSync(new URL('../fixtures/finals-2026-10-13.json',import.meta.url),'utf8'));
 const draft=createLeagueDraft(fixture);
 await db.query('insert into public.tournaments values($1,$2,true),($3,$4,false),($5,$6,false)',[draft.source_tournament_id,'Kaynak',uid(901),'Yetkili turnuva',uid(902),'Diğer turnuva']);
 const migrations=['20261016160834_admin_league_draft','20261102120129_defilig_system_and_league_settings','20261102120332_explicit_defilig_table_denial','20261102135021_competition_match_history','20261214135924_scoped_competition_management','20261214135931_defilig_ladder_operations','20261214170209_defilig_category_selection','20261214175830_multiple_competitions'];
 for(const [i,name]of migrations.entries()){
   await db.exec(readFileSync(new URL(`../../../../supabase/migrations/${name}.sql`,import.meta.url),'utf8'));
   if(i===0){await db.query('insert into public.league_drafts(id,name,source_tournament_id,source_tournament_name) values($1,$2,$3,$4)',[draft.id,draft.name,draft.source_tournament_id,draft.source_tournament_name]);for(const [n,c]of draft.categories.entries())await db.query('insert into public.league_draft_categories values($1,$2,$3,$4)',[draft.id,c.key,n,c]);}
 }
 await as(db,1);await grant(db,9,'defilig','1');
 if(enabled){
   await db.query("select public.set_competition_visibility('defilig','1',true,'all',$1)",[(await read(db)).settings.revision]);
   const s=(await read(db)).settings;
   const [{tomorrow}]=(await db.query("select ((clock_timestamp() at time zone 'Europe/Istanbul')::date + 1)::text as tomorrow")).rows;
   await command(db,'settings',{...s,enabled:true,join_deadline:s.join_deadline>tomorrow?s.join_deadline:tomorrow});
 }
 let data=await read(db);const a=data.ladders[0].entries[3],b=data.ladders[0].entries[1];
 await command(db,'link',{player_id:a.player_ids[0],user_id:uid(2)});await command(db,'link',{player_id:b.player_ids[0],user_id:uid(3)});
 return{db,draft,a:a.id,b:b.id,playerA:a.player_ids[0],playerB:b.player_ids[0]};
}
export const normalSets=[{set_number:1,type:'regular',player1_score:6,player2_score:4,player1_tiebreak:null,player2_tiebreak:null},{set_number:2,type:'regular',player1_score:6,player2_score:3,player1_tiebreak:null,player2_tiebreak:null}];
export async function offer(db,a,b){const d=await command(db,'challenge',{challenger_id:a,defender_id:b});return d.challenges.find(c=>c.challenger_id===a&&c.status==='pending');}
