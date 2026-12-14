import assert from 'node:assert/strict';import test from 'node:test';
import {setup,as,read,command,grant,uid} from './helpers/defilig-system.mjs';
import {canManageCompetition,hasCompetitionAdminAccess} from '../src/lib/competition-access.ts';

test('scoped Defilig manager cannot access club/league/tournament management or delegate their own role',async t=>{
 const {db}=await setup(t,{enabled:false});await as(db,9);
 const access=(await db.query('select public.read_competition_access() as data')).rows[0].data;
 assert.deepEqual(access.grants,[{kind:'defilig',resource_id:'1'}]);assert.equal(access.global_admin,false);assert.equal((await read(db)).is_admin,true);
 assert.equal((await db.query("select public.read_league_draft('2026-2027') as data")).rows[0].data,null);
 await assert.rejects(db.query("select public.save_league_settings('2026-2027','Hack','2027-01-01',1)"),{code:'42501'});
 await assert.rejects(grant(db,9,'league','2026-2027'),{code:'42501'});await assert.rejects(db.query('select public.list_competition_admins()'),{code:'42501'});
 await assert.rejects(db.query("update public.club_settings set title='Hack'"),{code:'42501'});await assert.rejects(db.query("update public.profiles set app_role='super_admin' where id=$1",[uid(9)]),{code:'42501'});
 assert.equal((await db.query("update public.tournaments set name='Hack' returning id")).rows.length,0);
 const s=(await read(db)).settings;await command(db,'settings',{...s,max_rank_gap:4});assert.equal((await read(db)).settings.max_rank_gap,4);
 await assert.rejects(db.query('select * from private.competition_admin_grants'),{code:'42501'});
 await assert.rejects(db.query("select private.defilig_command('settings','{}',1)"),{code:'42501'});
 await as(db,1);await grant(db,9,'defilig','1',false);await as(db,9);assert.equal(await read(db),null);
 await assert.rejects(db.query("select public.defilig_command('settings','{}',1)"),{code:'42501'});
});
test('specific league grant permits its draft/settings/results but does not grant root creation/deletion or permission management',async t=>{
 const {db,draft}=await setup(t);await grant(db,6,'league',draft.id);await as(db,6);
 const d=(await db.query('select read_league_draft($1) as data',[draft.id])).rows[0].data;assert.equal(d.id,draft.id);
 await db.query('select save_league_settings($1,$2,$3,$4)',[draft.id,'Yeni lig','2026-11-01',d.revision]);
 assert.equal((await db.query('delete from public.league_drafts where id=$1 returning id',[draft.id])).rows.length,0);
 await assert.rejects(db.query("insert into public.league_drafts(id,name,source_tournament_id,source_tournament_name) values('new','new',$1,'source')",[draft.source_tournament_id]),{code:'42501'});
 assert.equal((await read(db)).is_admin,false);await assert.rejects(command(db,'reorder',{ladder_id:'men',entry_ids:[]}),{code:'42501'});
});
test('tournament grant scopes every child table and rejects cross-tournament reparenting and new tournaments',async t=>{
 const {db}=await setup(t);await grant(db,7,'tournament',uid(901));await as(db,7);
 assert.equal((await db.query('select * from public.tournaments')).rows.length,1);
 assert.equal((await db.query('update public.tournaments set name=$1 where id=$2 returning id',['Yetkili',uid(901)])).rows.length,1);
 assert.equal((await db.query('update public.tournaments set name=$1 where id=$2 returning id',['Hack',uid(902)])).rows.length,0);
 await assert.rejects(db.query('insert into public.tournaments values($1,$2,false)',[uid(999),'new']),{code:'42501'});
 for(const [table,index]of [['tournament_categories',100],['tournament_players',101],['tournament_matches',102]]){
  await db.query(`insert into public.${table}(id,tournament_id) values($1,$2)`,[uid(index),uid(901)]);
  await assert.rejects(db.query(`update public.${table} set tournament_id=$1 where id=$2`,[uid(902),uid(index)]),{code:'42501'});
  await assert.rejects(db.query(`insert into public.${table}(id,tournament_id) values($1,$2)`,[uid(index+200),uid(902)]),{code:'42501'});
 }
 for(const [table,index]of [['tournament_groups',110],['tournament_participants',111],['tournament_entries',112]])await db.query(`insert into public.${table}(id,category_id) values($1,$2)`,[uid(index),uid(100)]);
 await db.query('insert into public.tournament_entry_players values($1,$2)',[uid(112),uid(101)]);
 await db.query('insert into public.tournament_courts values($1,$2)',[uid(901),uid(150)]);
 await assert.rejects(db.query('insert into public.tournament_courts values($1,$2)',[uid(902),uid(151)]),{code:'42501'});
 await as(db,1);await grant(db,7,'tournament',uid(901),false);await as(db,7);assert.equal((await db.query('select * from public.tournaments')).rows.length,0);
});
test('client derives exact-scope menus without carrying privileges across account changes',()=>{
 const p={id:uid(9),app_role:'user'};const access={user_id:p.id,global_admin:false,grants:[{kind:'defilig',resource_id:'1'}]};
 assert.equal(hasCompetitionAdminAccess(p,access),true);assert.equal(canManageCompetition(p,access,'defilig','1'),true);assert.equal(canManageCompetition(p,access,'league','2026-2027'),false);assert.equal(canManageCompetition({...p,id:uid(2)},access,'defilig','1'),false);
});
