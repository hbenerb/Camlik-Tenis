import assert from 'node:assert/strict';import test from 'node:test';
import {setup,as,read,command,grant,uid,offer,normalSets} from './helpers/defilig-system.mjs';

test('category settings validate the selection, enforce Defilig scope, and survive older clients', async t => {
  const {db, draft} = await setup(t);
  const initial = await read(db);
  assert.equal(initial.ladders.length, 5);
  assert(initial.ladders.every(l => l.enabled === true));
  const selection = ['men', 'mixed-doubles'];
  const payload = {...initial.settings, enabled_ladder_ids: selection};
  await grant(db, 6, 'league', draft.id);
  for (const user of [2, 6]) {
    await as(db, user);
    await assert.rejects(command(db, 'settings', payload), {code: '42501'});
  }

  await as(db, 9);
  for (const ids of [[], null, 'men', ['men', null], ['men', 'men'], ['men', 'unknown']]) {
    await assert.rejects(command(db, 'settings', {...payload, enabled_ladder_ids: ids}), {code: '22023'});
  }
  const saved = await command(db, 'settings', payload, initial.settings.revision);
  assert.equal(saved.settings.revision, initial.settings.revision + 1);
  assert.deepEqual(saved.ladders.filter(l => l.enabled).map(l => l.id), selection);
  await assert.rejects(command(db, 'settings', {...payload, enabled_ladder_ids: ['women']}, initial.settings.revision), {code: '40001'});

  await as(db, 1);
  const legacy = {...(await read(db)).settings, response_hours: 48};
  delete legacy.enabled_ladder_ids;
  await command(db, 'settings', legacy);
  const current = await read(db);
  assert.equal(current.settings.response_hours, 48);
  assert.deepEqual(current.ladders.map(l => [l.id, l.enabled]), initial.ladders.map(l => [l.id, selection.includes(l.id)]));
});

test('the Istanbul deadline includes its final day, permits pending reviews and can be extended', async t => {
  const {db, a, b} = await setup(t, {enabled: false});
  await db.query("select public.set_competition_visibility('defilig','1',true,'all',$1)", [(await read(db)).settings.revision]);
  const initial = await read(db);
  assert.equal(initial.settings.join_deadline, '2026-12-31');
  const [{today, yesterday, tomorrow, hour}] = (await db.query(`
    select d::date::text today, (d::date - 1)::text yesterday, (d::date + 1)::text tomorrow,
           extract(hour from d)::int as hour from (select clock_timestamp() at time zone 'Europe/Istanbul' as d) local_time
  `)).rows;
  // Keep the database session date different from the club's date.
  await db.exec(hour < 14 ? "set time zone 'Etc/GMT+12'" : "set time zone 'Pacific/Kiritimati'");
  await as(db, 9);
  const payload = {...initial.settings, enabled: true};
  for (const invalid of [null, 'infinity', '2026-02-30', 'today']) {
    await assert.rejects(command(db, 'settings', {...payload, join_deadline: invalid, enabled_ladder_ids: ['women']}), {code: '22023'});
  }
  const active = await command(db, 'settings', {...payload, join_deadline: today}, initial.settings.revision);
  assert(active.ladders.every(l => l.enabled));
  await as(db, 8);
  const request = (await command(db, 'request_join', {ladder_id: 'men'})).join_requests[0];
  assert.equal(request.status, 'pending');

  await as(db, 9);
  await command(db, 'settings', {...payload, join_deadline: yesterday});
  const legacy = {...payload};
  delete legacy.join_deadline;
  assert.equal((await command(db, 'settings', legacy)).settings.join_deadline, yesterday);
  await as(db, 4);
  await assert.rejects(command(db, 'request_join', {ladder_id: 'women', join_deadline: tomorrow}), /başvuru süresi/);
  await assert.rejects(db.query("select private.defilig_apply_command('request_join', '{}', 1)"), {code: '42501'});
  await as(db, 9);
  const approved = await command(db, 'review_join', {request_id: request.id, approved: true});
  assert.equal(approved.join_requests.find(r => r.id === request.id).status, 'approved');
  await as(db, 2);
  assert.equal((await offer(db, a, b)).status, 'pending');

  await as(db, 9);
  await command(db, 'settings', {...payload, join_deadline: tomorrow});
  await as(db, 4);
  assert.equal((await command(db, 'request_join', {ladder_id: 'women'})).join_requests[0].status, 'pending');
});

test('closing a category blocks new offers and enrollment but preserves in-flight matches, ranks and history', async t => {
  const {db, a, b} = await setup(t);
  const initial = await read(db);
  const men = initial.ladders.find(l => l.id === 'men');
  await as(db, 8);
  const pending = await command(db, 'request_join', {ladder_id: men.id, player_id: men.entries[4].player_ids[0]});
  const request = pending.join_requests[0];

  async function setCategories(ids) {
    await as(db, 9);
    return command(db, 'settings', {...(await read(db)).settings, enabled_ladder_ids: ids});
  }
  await setCategories(['women']);
  await assert.rejects(command(db, 'review_join', {request_id: request.id, approved: true}), /kapalı/i);
  const rejected = await command(db, 'review_join', {request_id: request.id, approved: false});
  assert.equal(rejected.join_requests.find(r => r.id === request.id).status, 'declined');
  await assert.rejects(offer(db, a, b), /kapalı/i);
  await as(db, 2);
  await assert.rejects(command(db, 'challenge', {challenger_id: a, defender_id: b, ladder_id: 'women'}), /kapalı/i);
  await as(db, 4);
  await assert.rejects(command(db, 'request_join', {ladder_id: men.id}), /kapalı/i);
  const open = await command(db, 'request_join', {ladder_id: 'women'});
  assert(open.join_requests.some(r => r.ladder_id === 'women' && r.status === 'pending'));

  await setCategories([men.id, 'women']);
  await as(db, 2);
  const match = await offer(db, a, b);
  await setCategories(['women']);
  await as(db, 3);
  await command(db, 'accept', {challenge_id: match.id});
  await as(db, 2);
  await command(db, 'report', {challenge_id: match.id, winner_id: a, score_sets: normalSets, result_kind: 'normal'});
  await as(db, 3);
  await command(db, 'confirm', {challenge_id: match.id});
  await as(db, 4);
  assert.equal((await read(db)).challenges.find(c => c.id === match.id).status, 'completed');

  const restored = await setCategories(initial.ladders.map(l => l.id));
  const order = men.entries.map(e => e.id);
  order.splice(3, 1);
  order.splice(1, 0, a);
  assert.deepEqual(restored.ladders.find(l => l.id === men.id).entries.map(e => e.id), order);
  assert.equal(restored.challenges.find(c => c.id === match.id).score, '6-4 6-3');
});

test('scoped managers move whole entries across ranks without overwriting other categories or stale revisions', async t => {
  const {db, a, b} = await setup(t);
  await as(db, 9);
  const initial = await read(db);
  const singles = initial.ladders.find(l => l.id === 'men');
  const doubles = initial.ladders.find(l => l.kind === 'doubles');
  const ids = ladder => ladder.entries.map(entry => entry.id);
  const reordered = ids(doubles);
  reordered.unshift(reordered.pop());
  const payload = {ladder_id: doubles.id, entry_ids: reordered};
  const saved = await command(db, 'reorder', payload, initial.settings.revision);
  const selected = saved.ladders.find(l => l.id === doubles.id);
  assert.deepEqual(ids(selected), reordered);
  assert.deepEqual(selected.entries[0].player_ids, doubles.entries.at(-1).player_ids);
  assert.deepEqual(selected.entries.map(entry => entry.rank), reordered.map((_, i) => i + 1));
  assert.deepEqual(ids(saved.ladders.find(l => l.id === singles.id)), ids(singles));
  await assert.rejects(command(db, 'reorder', {...payload, entry_ids: ids(doubles)}, initial.settings.revision), {code: '40001'});
  await as(db, 2);
  await assert.rejects(command(db, 'reorder', payload), {code: '42501'});
  await offer(db, a, b);
  await as(db, 9);
  await assert.rejects(command(db, 'reorder', {ladder_id: singles.id, entry_ids: ids(singles).reverse()}), /Açık maç/);
  const restored = await command(db, 'reorder', {...payload, entry_ids: ids(doubles)});
  assert.deepEqual(ids(restored.ladders.find(l => l.id === doubles.id)), ids(doubles));
  assert.deepEqual(ids(restored.ladders.find(l => l.id === singles.id)), ids(singles));
});

test('offer → peer scheduling and private messages → tennis result → opposing confirmation moves rank once',async t=>{
 const {db,a,b}=await setup(t);await as(db,2);const c=await offer(db,a,b);
 await assert.rejects(command(db,'accept',{challenge_id:c.id}),{code:'42501'});
 await as(db,4);assert.deepEqual((await read(db)).challenges,[]);await assert.rejects(command(db,'message',{challenge_id:c.id,body:'hack'}),{code:'42501'});
 await as(db,3);await command(db,'accept',{challenge_id:c.id});await as(db,2);
 await command(db,'message',{challenge_id:c.id,body:'Cumartesi uygun mu?'});
 const when=new Date(Date.now()+86400000).toISOString();await command(db,'schedule',{challenge_id:c.id,scheduled_at:when,venue:'Kort A'});
 await assert.rejects(command(db,'confirm_schedule',{challenge_id:c.id}),{code:'42501'});
 await as(db,3);await command(db,'confirm_schedule',{challenge_id:c.id});assert.equal((await read(db)).challenges[0].messages[0].body,'Cumartesi uygun mu?');
 await as(db,2);await assert.rejects(command(db,'report',{challenge_id:c.id,winner_id:a,score_sets:[{...normalSets[0],player1_score:7,player2_score:4}],result_kind:'normal'}),/tenis/);
 await command(db,'report',{challenge_id:c.id,winner_id:a,score_sets:normalSets,result_kind:'normal',played_at:new Date().toISOString()});
 await assert.rejects(command(db,'confirm',{challenge_id:c.id}),{code:'42501'});
 await as(db,3);const done=await command(db,'confirm',{challenge_id:c.id});assert.equal(done.ladders[0].entries[1].id,a);assert.equal(done.ladders[0].entries[2].id,b);assert.equal(done.challenges[0].status,'completed');
 await assert.rejects(command(db,'confirm',{challenge_id:c.id}),/Onay/);
 await as(db,4);const publicResult=(await read(db)).challenges[0];assert.equal(publicResult.status,'completed');assert.deepEqual(publicResult.messages,[]);assert.deepEqual((await read(db)).accounts,[]);assert.deepEqual((await read(db)).events,[]);
 await as(db,3);await assert.rejects(offer(db,b,a),/rövanş|beklenmeli/);
});
test('Defilig manager can add/edit/archive/restore independent players and entries, preserving history and active match locks',async t=>{
 const {db,a,b,playerA}=await setup(t);await as(db,9);let d=await command(db,'save_player',{display_name:'Yeni Oyuncu',user_id:uid(8)});const p=d.players.find(p=>p.display_name==='Yeni Oyuncu');
 d=await command(db,'save_entry',{ladder_id:'men',player_ids:[p.id]});let e=d.ladders[0].entries.at(-1);assert.equal(e.rank,33);
 await command(db,'save_player',{id:p.id,display_name:'Yeni Oyuncu Düzenlendi',user_id:uid(8)});assert.equal((await read(db)).ladders[0].entries.at(-1).display_name,'Yeni Oyuncu Düzenlendi');
 await command(db,'archive_entry',{id:e.id});assert.equal((await read(db)).ladders[0].entries.length,32);await command(db,'restore_entry',{id:e.id});assert.equal((await read(db)).ladders[0].entries.at(-1).rank,33);
 const c=await offer(db,a,b);await assert.rejects(command(db,'save_player',{id:playerA,display_name:'Hack',user_id:uid(2)}),/açık/);await assert.rejects(command(db,'archive_entry',{id:a}),/açık/);await command(db,'cancel',{challenge_id:c.id});
 await assert.rejects(command(db,'save_entry',{ladder_id:'men-doubles',player_ids:[p.id,p.id]}),/geçerli/);
 assert((await read(db)).events.some(e=>e.action==='save_player'&&e.actor_id===uid(9)));
});
test('absence blocks challenges across categories; membership requests require manager approval and cannot self-elevate',async t=>{
 const {db,a,b,playerB}=await setup(t);await as(db,3);const today=new Date().toISOString().slice(0,10);await command(db,'absence',{player_id:playerB,starts_on:today,ends_on:today});await as(db,2);await assert.rejects(offer(db,a,b),/izinli/);
 await assert.rejects(command(db,'absence',{player_id:playerB,ends_on:null}),{code:'42501'});
 await as(db,3);await command(db,'absence',{player_id:playerB,ends_on:null});
 await as(db,8);const target=(await read(db)).ladders[0].entries[4].player_ids[0];let d=await command(db,'request_join',{ladder_id:'men',player_id:target});const req=d.join_requests[0];assert.equal(d.ladders[0].entries.find(e=>e.player_ids.includes(target)).is_mine,false);
 await assert.rejects(command(db,'review_join',{request_id:req.id,approved:true}),{code:'42501'});
 await as(db,9);await command(db,'review_join',{request_id:req.id,approved:true});await as(db,8);assert.equal((await read(db)).ladders[0].entries.find(e=>e.player_ids.includes(target)).is_mine,true);
});
test('walkover/retirement are reasoned, disputed results wait for manager, latest result can be safely undone',async t=>{
 const {db,a,b}=await setup(t);await as(db,2);const c=await offer(db,a,b);await as(db,3);await command(db,'accept',{challenge_id:c.id});await as(db,2);
 await assert.rejects(command(db,'report',{challenge_id:c.id,winner_id:a,result_kind:'walkover',score_sets:[]}),/gerekçe/);
 await command(db,'report',{challenge_id:c.id,winner_id:a,result_kind:'walkover',score_sets:[],result_note:'Rakip maça gelemedi'});
 await as(db,3);await command(db,'dispute',{challenge_id:c.id,reason:'Tarih konusunda anlaşmadık'});assert.equal((await read(db)).challenges[0].status,'disputed');
 await as(db,9);let d=await command(db,'report',{challenge_id:c.id,winner_id:a,result_kind:'retired',score_sets:[{...normalSets[0],player1_score:4,player2_score:2}],result_note:'İkinci oyuncu sakatlık nedeniyle maçı bıraktı'});assert.equal(d.challenges[0].status,'completed');assert.equal(d.ladders[0].entries[1].id,a);
 d=await command(db,'undo_result',{challenge_id:c.id,reason:'Yanlış kazanan seçildi'});assert.equal(d.challenges[0].status,'accepted');assert.equal(d.ladders[0].entries[3].id,a);assert.equal(d.ladders[0].entries[1].id,b);
 d=await command(db,'report',{challenge_id:c.id,winner_id:b,result_kind:'walkover',score_sets:[],result_note:'Düzeltilmiş hükmen karar'});assert.equal(d.ladders[0].entries[3].id,a);
});
test('expiry does not fabricate a winner; scoped manager can extend; paused new offers do not prevent finishing an existing match',async t=>{
 const {db,a,b}=await setup(t);await as(db,2);const c=await offer(db,a,b);await db.exec('reset role');await db.query("update private.defilig_challenges set expires_at=now()-interval '1 hour' where id=$1",[c.id]);await as(db,2);assert.equal((await read(db)).challenges[0].status,'expired');
 await as(db,9);await command(db,'extend',{challenge_id:c.id,deadline:new Date(Date.now()+86400000).toISOString(),reason:'Oyunculara ek süre'});await as(db,3);await command(db,'accept',{challenge_id:c.id});await as(db,9);const s=(await read(db)).settings;await command(db,'settings',{...s,allow_offers:false});assert.equal((await read(db)).settings.enabled,false);await as(db,2);
 await command(db,'report',{challenge_id:c.id,winner_id:a,score_sets:normalSets,result_kind:'normal'});await as(db,3);await command(db,'confirm',{challenge_id:c.id});assert.equal((await read(db)).challenges[0].status,'completed');
});

test('doubles signup creates independent partners; either partner responds but cannot approve their own team result',async t=>{
 const {db}=await setup(t);await as(db,8);
 let d=await command(db,'request_join',{ladder_id:'men-doubles',partner_user_id:uid(10)});const request=d.join_requests[0];
 await as(db,9);d=await command(db,'review_join',{request_id:request.id,approved:true});const team=d.ladders.find(l=>l.id==='men-doubles').entries.at(-1);
 assert.equal(team.player_ids.length,2);assert.equal(team.player_ids[0]===team.player_ids[1],false);
 const opponent=d.ladders.find(l=>l.id==='men-doubles').entries.at(-2);
 await command(db,'link',{player_id:opponent.player_ids[0],user_id:uid(4)});
 await as(db,8);const c=await offer(db,team.id,opponent.id);await as(db,4);await command(db,'accept',{challenge_id:c.id});
 await as(db,10);await command(db,'report',{challenge_id:c.id,winner_id:team.id,result_kind:'normal',score_sets:normalSets});
 await as(db,8);await assert.rejects(command(db,'confirm',{challenge_id:c.id}),{code:'42501'});
 await as(db,4);d=await command(db,'confirm',{challenge_id:c.id});assert.equal(d.challenges[0].status,'completed');
});
test('formats are frozen per challenge; regular tie-break and deciding match tie-break validate on server',async t=>{
 const {db,a,b}=await setup(t);await as(db,2);const c=await offer(db,a,b);await as(db,9);
 const s=(await read(db)).settings;await assert.rejects(command(db,'settings',{...s,scoring_rules:{...s.scoring_rules,best_of_sets:null}}),/formatı/);
 await command(db,'settings',{...s,scoring_rules:{...s.scoring_rules,best_of_sets:1}});
 await as(db,3);await command(db,'accept',{challenge_id:c.id});await as(db,2);
 const sets=[{...normalSets[0],player1_score:7,player2_score:6,player1_tiebreak:7,player2_tiebreak:5},{...normalSets[1],player1_score:4,player2_score:6},{...normalSets[1],set_number:3,type:'match_tiebreak',player1_score:10,player2_score:8}];
 await command(db,'report',{challenge_id:c.id,winner_id:a,result_kind:'normal',score_sets:sets});await as(db,3);const d=await command(db,'confirm',{challenge_id:c.id});
 assert.equal(d.challenges[0].rules.best_of_sets,3);assert.equal(d.challenges[0].score,'7-6 (7-5) 4-6 [10-8]');
});
test('scheduled reminders target the right side and are canceled after the offer closes',async t=>{
 const {db,a,b}=await setup(t);await as(db,2);const c=await offer(db,a,b);
 await db.exec('reset role');let rows=(await db.query("select target_user_id,status,starts_at from public.app_notifications where schedule_type='scheduled'")).rows;
 assert.equal(rows.length,1);assert.equal(rows[0].target_user_id,uid(3));assert(new Date(rows[0].starts_at)>new Date());
 await as(db,2);await command(db,'cancel',{challenge_id:c.id});await db.exec('reset role');rows=(await db.query("select status from public.app_notifications where schedule_type='scheduled'")).rows;assert(rows.every(n=>n.status==='canceled'));
});
