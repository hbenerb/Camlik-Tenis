import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath, pathToFileURL} from 'node:url';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';

registerHooks({resolve(specifier,context,next) {
  if (specifier.startsWith('@/')) {
    const base=fileURLToPath(new URL(`../src/${specifier.slice(2)}`,import.meta.url));
    const path=[base,`${base}.ts`].find(existsSync); if (path) return next(pathToFileURL(path).href,context);
  }
  return next(specifier,context);
}});
const {createLeagueDraft, prepareLeagueCategories} = await import('../src/lib/league-draft.ts');
const fixture=JSON.parse(readFileSync(new URL('./fixtures/finals-2026-10-13.json',import.meta.url),'utf8'));
const uid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
const migration=name=>readFileSync(new URL(`../../../supabase/migrations/${name}.sql`,import.meta.url),'utf8');
async function as(db,n,role='admin') {
  await db.exec('reset role');
  await db.query("select set_config('request.uid',$1,false),set_config('request.app_role',$2,false)",[n?uid(n):'',role]);
  await db.exec(`set role ${role==='anon'?'anon':'authenticated'}`);
}
async function setup(t) {
  const db=new PGlite();t.after(()=>db.close());
  await db.exec(`create role anon;create role authenticated;create schema auth;grant usage on schema public,auth to anon,authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.uid',true),'')::uuid$$;
    create function public.is_admin() returns boolean language sql stable as $$select coalesce(current_setting('request.app_role',true) in ('admin','super_admin'),false)$$;
    create table public.profiles(id uuid primary key);create table public.tournament_players(id uuid primary key);create table public.tournaments(id uuid primary key);
    create table public.app_notifications(message text,schedule_type text,status text,starts_at timestamptz,target_user_id uuid,created_by uuid);
    insert into public.profiles values('${uid(1)}'),('${uid(2)}');`);
  const draft=createLeagueDraft(fixture);
  await db.query('insert into public.tournaments values($1)',[draft.source_tournament_id]);
  await db.exec(migration('20261016160834_admin_league_draft'));
  await db.query(`insert into public.league_drafts(id,name,source_tournament_id,source_tournament_name) values($1,$2,$3,$4)`,[draft.id,draft.name,draft.source_tournament_id,draft.source_tournament_name]);
  for (const [index,category] of draft.categories.entries()) await db.query('insert into public.league_draft_categories values($1,$2,$3,$4)',[draft.id,category.key,index,category]);
  await db.exec(migration('20261102120129_defilig_system_and_league_settings'));
  await db.exec(migration('20261102120332_explicit_defilig_table_denial'));
  await db.exec(migration('20261102135021_competition_match_history'));
  await as(db,1);return {db,draft};
}
async function results(db) {return (await db.query("select public.read_league_match_results('2026-2027') as data")).rows[0].data;}
async function save(db,draft,overrides={}) {
  const match=draft.categories[0].matches[0];
  const p={id:match.id,revision:1,date:'2026-11-01T12:30:00Z',winner:match.player1_entry_id,score:'6-4 6-3',...overrides};
  return (await db.query('select public.save_league_match_result($1,$2,$3,$4,$5,$6,$7) as data',[draft.id,p.id,p.revision,p.date,p.winner,p.score,'Kort A'])).rows[0].data;
}
test('only dated played results enter history; admin can correct scores and stale/forged writes roll back',async t=>{
  const {db,draft}=await setup(t);
  assert.deepEqual(await results(db),[]);
  await assert.rejects(save(db,draft,{winner:'someone-else'}),/kazanan/);
  await assert.rejects(save(db,draft,{date:'2099-01-01T00:00:00Z'}),/gelecekte/);
  await assert.rejects(save(db,draft,{id:'unknown'}),/bulunamadı/);
  assert.deepEqual(await results(db),[]);
  const saved=await save(db,draft);
  assert.equal(saved.length,1);assert.equal(saved[0].score,'6-4 6-3');assert.equal(saved[0].group_number,1);
  assert.equal(new Date(saved[0].played_at).toISOString(),'2026-11-01T12:30:00.000Z');
  await assert.rejects(save(db,draft),{code:'40001'});
  const corrected=await save(db,draft,{revision:2,score:'7-5 6-2'});assert.equal(corrected.length,1);assert.equal(corrected[0].score,'7-5 6-2');
  await as(db,2,'user');await assert.rejects(results(db),{code:'42501'});await assert.rejects(save(db,draft,{revision:3}),{code:'42501'});
  await assert.rejects(db.query('select * from private.league_match_results'),{code:'42501'});
  await as(db,null,'anon');await assert.rejects(results(db),{code:'42501'});
});
test('played fixture participants cannot change through group/order edits; unchanged fixture saves still succeed',async t=>{
  const {db,draft}=await setup(t);await save(db,draft);
  const changed=structuredClone(draft.categories);[changed[0].entrants[0],changed[0].entrants[1]]=[changed[0].entrants[1],changed[0].entrants[0]];
  await assert.rejects(db.query('select public.save_league_draft($1,$2,$3)',[draft.id,2,prepareLeagueCategories(changed)]),/oynanmış/);
  assert.equal((await results(db))[0].player1_entry_id,draft.categories[0].matches[0].player1_entry_id);
  await db.query('select public.save_league_draft($1,$2,$3)',[draft.id,2,draft.categories]);
  assert.equal((await results(db)).length,1);
});
test('Defilig records actual played date through report/confirmation, rejects future results without changing rankings',async t=>{
  const {db}=await setup(t);
  let data=(await db.query('select public.read_defilig() as data')).rows[0].data;
  async function cmd(action,payload) {data=(await db.query('select public.defilig_command($1,$2,$3) as data',[action,payload,data.settings.revision])).rows[0].data;return data;}
  const a=data.ladders[0].entries[3].id,b=data.ladders[0].entries[1].id;
  await cmd('challenge',{challenger_id:a,defender_id:b});const id=data.challenges[0].id;await cmd('accept',{challenge_id:id});
  await assert.rejects(cmd('report',{challenge_id:id,winner_id:a,score:'6-4 6-3',played_at:'2099-01-01T00:00:00Z'}),/gelecekte/);
  assert.equal(data.ladders[0].entries[3].id,a);
  await cmd('report',{challenge_id:id,winner_id:a,score:'6-4 6-3',played_at:'2026-11-01T13:45:00Z'});
  assert.equal(data.challenges[0].status,'completed');assert.equal(new Date(data.challenges[0].played_at).toISOString(),'2026-11-01T13:45:00.000Z');
  assert.equal(data.ladders[0].entries[1].id,a);
});
