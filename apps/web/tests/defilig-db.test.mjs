import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
import {defiligTargets} from '../src/lib/defilig.ts';

const migration = readFileSync(new URL('../../../supabase/migrations/20261102120129_defilig_system_and_league_settings.sql', import.meta.url), 'utf8');
const leagueMigration = readFileSync(new URL('../../../supabase/migrations/20261016160834_admin_league_draft.sql', import.meta.url), 'utf8');
const uid = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const entryId = n => `men:e${n}`;

async function setup(t) {
  const db = new PGlite(); t.after(() => db.close());
  await db.exec(`create role anon; create role authenticated; create schema auth;
    grant usage on schema public, auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid',true),'')::uuid $$;
    create function public.is_admin() returns boolean language sql stable as $$ select coalesce(current_setting('request.app_role',true) in ('admin','super_admin'),false) $$;
    create table public.profiles(id uuid primary key);
    create table public.tournament_players(id uuid primary key);
    create table public.tournaments(id uuid primary key);
    create table public.app_notifications(message text,schedule_type text,status text,starts_at timestamptz,target_user_id uuid,created_by uuid);
    insert into public.tournaments values('${uid(99)}');
  `);
  await db.exec(leagueMigration);
  await db.query(`insert into public.league_drafts(id,name,source_tournament_id,source_tournament_name) values('2026-2027','Lig',$1,'Turnuva')`, [uid(99)]);
  for (let n = 1; n <= 9; n++) {
    await db.query('insert into public.profiles values($1)', [uid(n)]);
    await db.query('insert into public.tournament_players values($1)', [uid(n)]);
  }
  const entrants = Array.from({length:5}, (_, i) => ({id:`e${i+1}`, display_name:`Oyuncu ${i+1}`, player_ids:[uid(i+1)], player_names:[`Oyuncu ${i+1}`]}));
  await db.query(`insert into public.league_draft_categories values('2026-2027','men',0,$1)`, [{key:'men',name:'Erkek',entrants}]);
  await db.query(`insert into public.league_draft_categories values('2026-2027','men-doubles',1,$1)`, [{key:'men-doubles',name:'Double Erkek',entrants:[
    {id:'d1',display_name:'Oyuncu 1 / 6',player_ids:[uid(1),uid(6)],player_names:['Oyuncu 1','Oyuncu 6']},
    {id:'d2',display_name:'Oyuncu 7 / 8',player_ids:[uid(7),uid(8)],player_names:['Oyuncu 7','Oyuncu 8']},
  ]}]);
  await db.exec(migration);
  await db.exec(readFileSync(new URL('../../../supabase/migrations/20261102120332_explicit_defilig_table_denial.sql', import.meta.url), 'utf8'));
  for (let n = 1; n <= 8; n++) await db.query('insert into private.defilig_accounts values($1,$1)', [uid(n)]);
  await as(db, 9, 'admin');
  return db;
}
async function as(db, n, role = 'user') {
  await db.exec('reset role');
  await db.query("select set_config('request.uid',$1,false),set_config('request.app_role',$2,false)", [n ? uid(n) : '', role]);
  await db.exec(`set role ${role === 'anon' ? 'anon' : 'authenticated'}`);
}
async function read(db) {return (await db.query('select public.read_defilig() as data')).rows[0].data;}
async function cmd(db, action, payload = {}, revision) {
  if (revision === undefined) revision = (await read(db)).settings.revision;
  return (await db.query('select public.defilig_command($1,$2,$3) as data', [action, payload, revision])).rows[0].data;
}
async function enable(db) {const data = await read(db); return cmd(db, 'settings', {...data.settings, enabled:true});}
async function offer(db, from = 4, to = 2) {
  const data = await cmd(db, 'challenge', {challenger_id:entryId(from),defender_id:entryId(to)});
  return data.challenges.find(c => c.challenger_id === entryId(from) && c.status === 'pending');
}

test('Defilig seeds independent complete ladders and restricts guests, disabled members and direct table writes', async t => {
  const db = await setup(t);
  const data = await read(db);
  assert.equal(data.ladders.flatMap(l => l.entries).length, 7);
  assert.equal(data.settings.max_rank_gap, 3);
  await as(db, null, 'anon');
  await assert.rejects(read(db), {code:'42501'});
  await assert.rejects(db.query("select public.defilig_command('settings','{}',1)"), {code:'42501'});
  await as(db, null);
  await assert.rejects(read(db), {code:'42501'});
  await as(db, 4);
  assert.equal(await read(db), null);
  await assert.rejects(db.query('select * from private.defilig_entries'), {code:'42501'});
  await assert.rejects(db.query("select public.defilig_command('challenge','{}',1)"), {code:'42501'});
  await as(db, 9, 'super_admin'); await enable(db);
  await as(db, 4);
  const memberData = await read(db);
  assert.equal(memberData.is_admin, false);
  assert.deepEqual(memberData.accounts, []);
  assert.equal(memberData.ladders[0].entries.find(e => e.id === entryId(4)).is_mine, true);
  await assert.rejects(cmd(db, 'settings', {...memberData.settings, max_rank_gap:100}), {code:'42501'});
  await assert.rejects(cmd(db, 'link', {player_id:uid(1), user_id:uid(4)}), {code:'42501'});
});

test('only own upward offers within X, correct opponent responses and one open match per player, including doubles', async t => {
  const db = await setup(t); await enable(db); await as(db, 5);
  await assert.rejects(offer(db,5,1), /en fazla/);
  await assert.rejects(offer(db,2,1), {code:'42501'});
  await assert.rejects(offer(db,5,5), /uygun/);
  await as(db,4); const c = await offer(db);
  await assert.rejects(offer(db,4,1), /açık/);
  await assert.rejects(cmd(db,'accept',{challenge_id:c.id}), {code:'42501'});
  await as(db,1); await assert.rejects(cmd(db,'accept',{challenge_id:c.id}), {code:'42501'});
  await as(db,2); await cmd(db,'accept',{challenge_id:c.id});
  await assert.rejects(cmd(db,'accept',{challenge_id:c.id}), /artık/);
  await as(db,4); await assert.rejects(cmd(db,'cancel',{challenge_id:c.id}), {code:'42501'});
  await as(db,9,'admin'); await cmd(db,'cancel',{challenge_id:c.id});
  await as(db,8); const d = await cmd(db,'challenge',{challenger_id:'men-doubles:d2',defender_id:'men-doubles:d1'});
  assert.equal(d.challenges.length, 1);
  await as(db,3); await assert.rejects(offer(db,3,1), /açık/);
});

test('challenger win shifts the whole interval exactly once only after opposing confirmation', async t => {
  const db = await setup(t); await enable(db); await as(db,4); const c = await offer(db);
  await as(db,2); await cmd(db,'accept',{challenge_id:c.id});
  await as(db,4); const reported = await cmd(db,'report',{challenge_id:c.id,winner_id:entryId(4),score:'6-4 6-3'});
  assert.deepEqual(reported.ladders[0].entries.map(e => e.id), [1,2,3,4,5].map(entryId));
  await assert.rejects(cmd(db,'confirm',{challenge_id:c.id}), {code:'42501'});
  await as(db,2); const done = await cmd(db,'confirm',{challenge_id:c.id});
  assert.deepEqual(done.ladders[0].entries.map(e => e.id), [1,4,2,3,5].map(entryId));
  assert.deepEqual(done.ladders[0].entries.map(e => e.rank), [1,2,3,4,5]);
  assert.equal(done.challenges[0].status,'completed');
  assert.equal(done.challenges[0].challenger_rank_before,4);
  await assert.rejects(cmd(db,'confirm',{challenge_id:c.id}), /Onay/);
  await as(db,9,'admin');
  assert.deepEqual((await db.query("select payload->'entrants' as entrants from public.league_draft_categories where category_key='men'")).rows[0].entrants.map(e => e.id), ['e1','e2','e3','e4','e5']);
  await db.exec('reset role');
  const messages = (await db.query('select * from public.app_notifications')).rows;
  assert(messages.some(n => n.target_user_id === uid(2) && n.message.includes('Yeni maç teklifi')));
  assert(messages.some(n => n.target_user_id === uid(4) && n.message.includes('kesinleşti')));
  assert(messages.every(n => n.target_user_id && n.target_user_id !== n.created_by));
});

test('disputed result waits for admin; defender victory keeps every rank unchanged', async t => {
  const db = await setup(t); await enable(db); await as(db,4); const c = await offer(db);
  await as(db,2); await cmd(db,'accept',{challenge_id:c.id});
  await as(db,4); await cmd(db,'report',{challenge_id:c.id,winner_id:entryId(4),score:'6-0 6-0'});
  await as(db,2); const disputed = await cmd(db,'dispute',{challenge_id:c.id}); assert.equal(disputed.challenges[0].status,'disputed');
  await assert.rejects(cmd(db,'report',{challenge_id:c.id,winner_id:entryId(2),score:'6-2 6-3'}), /sonuç/);
  await as(db,9,'admin'); const done = await cmd(db,'report',{challenge_id:c.id,winner_id:entryId(2),score:'6-2 6-3'});
  assert.equal(done.challenges[0].status,'completed');
  assert.deepEqual(done.ladders[0].entries.map(e => e.id), [1,2,3,4,5].map(entryId));
});

test('expiry releases players; settings and order edits reject stale or invalid input atomically', async t => {
  const db = await setup(t); await enable(db); const c = await offer(db);
  const before = await read(db);
  await assert.rejects(cmd(db,'settings',{...before.settings,max_rank_gap:0}), {code:'23514'});
  assert.equal((await read(db)).settings.revision,before.settings.revision);
  await assert.rejects(cmd(db,'link',{player_id:uid(4),user_id:uid(5)}), /açık/);
  await assert.rejects(cmd(db,'reorder',{ladder_id:'men',entry_ids:[5,4,3,2,1].map(entryId)}), /açık/);
  await db.exec('reset role'); await db.query("update private.defilig_challenges set expires_at=now()-interval '1 minute' where id=$1",[c.id]);
  await as(db,9,'admin'); assert.equal((await read(db)).challenges[0].status,'expired');
  await offer(db);
  await assert.rejects(cmd(db,'settings',before.settings,before.settings.revision), {code:'40001'});
  const open = (await read(db)).challenges.find(c => c.status === 'pending'); await cmd(db,'cancel',{challenge_id:open.id});
  await assert.rejects(cmd(db,'reorder',{ladder_id:'men',entry_ids:[1,1,3,4,5].map(entryId)}), /birer/);
  const reordered = await cmd(db,'reorder',{ladder_id:'men',entry_ids:[5,4,3,2,1].map(entryId)});
  assert.deepEqual(reordered.ladders[0].entries.map(e => e.id),[5,4,3,2,1].map(entryId));
});

test('double partner can accept but cannot approve their own side result; unrelated users cannot see offers', async t => {
  const db = await setup(t); await enable(db); await as(db,8);
  const created = await cmd(db,'challenge',{challenger_id:'men-doubles:d2',defender_id:'men-doubles:d1'}); const c = created.challenges[0];
  await as(db,6); await cmd(db,'accept',{challenge_id:c.id});
  await as(db,7); await cmd(db,'report',{challenge_id:c.id,winner_id:'men-doubles:d2',score:'6-4 7-5'});
  await as(db,8); await assert.rejects(cmd(db,'confirm',{challenge_id:c.id}), {code:'42501'});
  await as(db,3); assert.deepEqual((await read(db)).challenges,[]);
  await assert.rejects(cmd(db,'confirm',{challenge_id:c.id}), {code:'42501'});
  await as(db,1); const done = await cmd(db,'confirm',{challenge_id:c.id});
  assert.equal(done.ladders[1].entries[0].id,'men-doubles:d2');
});

test('League settings require admin/revision and store a valid first-of-month start', async t => {
  const db = await setup(t);
  await assert.rejects(db.query("select save_league_settings('2026-2027','Yeni','2027-01-02',1)"), /ilk gün/);
  assert.equal((await db.query("select save_league_settings('2026-2027','Yeni','2027-01-01',1) as revision")).rows[0].revision,2);
  await assert.rejects(db.query("select save_league_settings('2026-2027','Eski','2027-01-01',1)"), {code:'40001'});
  await as(db,1); await assert.rejects(db.query("select save_league_settings('2026-2027','Sahte','2027-01-01',2)"), {code:'42501'});
});

test('offer targets enforce category, upper X ranks and preserve shared partners', () => {
  const entries = [1,2,3,4,5].map(rank => ({id:String(rank),ladder_id:'men',rank,player_ids:[String(rank)]}));
  assert.deepEqual(defiligTargets(entries,entries[4],3).map(e => e.rank),[2,3,4]);
  entries[1].player_ids.push('5'); entries[2].ladder_id='women';
  assert.deepEqual(defiligTargets(entries,entries[4],3).map(e => e.rank),[4]);
});
