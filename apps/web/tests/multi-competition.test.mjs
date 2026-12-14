import assert from 'node:assert/strict';
import test from 'node:test';
import { as, command, grant, normalSets, offer, read, setup, uid } from './helpers/defilig-system.mjs';

const deadline = '2099-12-31';
const start = '2027-01-01';
const denied = { code: '42501' };
const stale = { code: '40001' };

async function value(db, sql, params = []) {
  return (await db.query(`select ${sql} as data`, params)).rows[0].data;
}
const list = db => value(db, 'public.list_competitions()');
const defilig = (db, id) => value(db, 'public.read_defilig($1)', [id]);
const league = (db, id) => value(db, 'public.read_league_draft($1)', [id]);
const results = (db, id) => value(db, 'public.read_league_match_results($1)', [id]);
const create = (db, kind, name, source, date = kind === 'league' ? start : deadline) =>
  value(db, 'public.create_competition($1,$2,$3,$4)', [kind, name, source, date]);

async function record(db, kind, id) {
  const item = (await list(db)).find(row => row.kind === kind && row.id === id);
  assert.ok(item, `Missing ${kind}/${id} in catalog`);
  return item;
}
async function publish(db, kind, id, active, audience, revision) {
  const expected = revision ?? (await record(db, kind, id)).revision;
  return value(db, 'public.set_competition_visibility($1,$2,$3,$4,$5)', [kind, id, active, audience, expected]);
}
async function change(db, id, action, payload, revision) {
  const expected = revision ?? (await defilig(db, id)).settings.revision;
  return value(db, 'public.defilig_command($1,$2,$3,$4)', [action, payload, expected, id]);
}
const roster = snapshot => snapshot.ladders.map(ladder => [
  ladder.name, ladder.entries.map(entry => [entry.rank, entry.display_name, entry.player_names]),
]);

test('the catalog and direct reads agree on active status, trainer access and per-item management', async t => {
  const {db, draft} = await setup(t, {enabled: false});
  await db.exec('reset role');
  await db.query('update public.profiles set is_trainer=true where id=$1', [uid(4)]);
  await as(db, 1);
  const d = await create(db, 'defilig', 'Hoca Defiligi', null);
  const l = await create(db, 'league', 'Hoca Ligi', draft.id);
  const targets = [['defilig', d], ['league', l]];
  for (const [kind, id] of targets) {
    assert.equal(typeof id, 'string');
    const initial = await record(db, kind, id);
    assert.equal(initial.can_manage, true);
    assert.equal(initial.is_active, false);
    assert.equal(initial.audience, 'admins');
    assert.equal(kind === 'league' ? initial.season_start : initial.join_deadline, kind === 'league' ? start : deadline);
    await assert.rejects(publish(db, kind, id, true, 'unknown', initial.revision));
    const revision = await publish(db, kind, id, true, 'trainers', initial.revision);
    assert.equal(revision, initial.revision + 1);
    await assert.rejects(publish(db, kind, id, true, 'all', initial.revision), stale);
    assert.equal((await record(db, kind, id)).audience, 'trainers');
  }

  // Neither an ordinary player nor a manager of the original Defilig is a trainer.
  for (const user of [7, 9]) {
    await as(db, user);
    assert.equal(await defilig(db, d), null);
    assert.equal(await league(db, l), null);
    await assert.rejects(results(db, l), denied);
    const catalog = await list(db);
    for (const [kind, id] of targets) {
      assert(!catalog.some(row => row.kind === kind && row.id === id));
      await assert.rejects(create(db, kind, 'Başka', kind === 'league' ? draft.id : null), denied);
    }
  }
  await as(db, 4);
  for (const [kind, id] of targets) {
    const item = await record(db, kind, id);
    assert.equal(item.can_manage, false);
    await assert.rejects(publish(db, kind, id, false, 'all', item.revision), denied);
  }
  const view = await defilig(db, d);
  assert.equal(view.is_admin, false);
  assert.equal((await league(db, l)).categories.length, 5);
  assert.deepEqual(await results(db, l), []);
  await assert.rejects(change(db, d, 'settings', {...view.settings, title: 'Başka'}), denied);
  await assert.rejects(value(db, 'public.save_league_settings($1,$2,$3,$4)', [l, 'Başka', start, (await league(db, l)).revision]), denied);

  await as(db, 1);
  for (const [kind, id] of targets) await publish(db, kind, id, true, 'all');
  await as(db, 7);
  assert.equal((await defilig(db, d)).is_admin, false);
  assert.equal((await league(db, l)).id, l);
  await as(db, 1);
  for (const [kind, id] of targets) await publish(db, kind, id, false, 'all');
  await as(db, 4);
  assert.equal(await defilig(db, d), null);
  assert.equal(await league(db, l), null);
  assert(!(await list(db)).some(row => row.id === d || row.id === l));
  await as(db, 0);
  await assert.rejects(list(db), denied);
  await assert.rejects(defilig(db, d), denied);
});

test('a blank Defilig has independent categories, players, settings, revision and exact grants', async t => {
  const {db} = await setup(t, {enabled: false});
  const original = await read(db);
  assert.deepEqual(await defilig(db, '1'), original);
  const id = await create(db, 'defilig', 'Yeni Başlayanlar', null);
  const empty = await defilig(db, id);
  assert.equal(empty.settings.title, 'Yeni Başlayanlar');
  assert.equal(empty.settings.join_deadline, deadline);
  assert.equal(empty.players.length, 0);
  assert.equal(empty.ladders.length, original.ladders.length);
  assert(empty.ladders.every(l => !l.entries.length && !original.ladders.some(o => o.id === l.id)));
  const category = empty.ladders.find(l => l.kind === 'singles').id;
  await assert.rejects(change(db, id, 'request_join', {ladder_id: category}));
  await grant(db, 6, 'defilig', id);
  await as(db, 6);
  assert.equal(await read(db), null);
  assert.equal((await defilig(db, id)).is_admin, true);
  await assert.rejects(command(db, 'settings', original.settings, original.settings.revision), denied);
  await assert.rejects(publish(db, 'defilig', id, true, 'all'), denied);
  const settings = {...empty.settings, title: 'Kış Defiligi', max_rank_gap: 5, enabled_ladder_ids: [category],
    enabled: true, audience: 'all', is_active: true, id: '1'};
  const updated = await change(db, id, 'settings', settings);
  assert.deepEqual(updated.ladders.filter(l => l.enabled).map(l => l.id), [category]);
  assert.equal(updated.settings.max_rank_gap, 5);
  const item = await record(db, 'defilig', id);
  assert.equal(item.name, 'Kış Defiligi');
  assert.equal(item.is_active, false);
  assert.equal(item.audience, 'admins');
  await assert.rejects(change(db, id, 'settings', settings, empty.settings.revision), stale);

  const added = await change(db, id, 'save_player', {display_name: 'Yeni Oyuncu', user_id: uid(2)});
  const joined = await change(db, id, 'save_entry', {ladder_id: category, player_ids: [added.players[0].id]});
  assert.equal(joined.ladders.find(l => l.id === category).entries[0].display_name, 'Yeni Oyuncu');
  assert.equal((await record(db, 'defilig', id)).player_count, 1);
  await as(db, 9);
  assert.equal(await defilig(db, id), null);
  await assert.rejects(change(db, id, 'settings', settings, joined.settings.revision), denied);
  await as(db, 1);
  assert.deepEqual(await read(db), original);
  await grant(db, 6, 'defilig', id, false);
  await as(db, 6);
  assert.equal(await defilig(db, id), null);
  await assert.rejects(change(db, id, 'settings', settings, joined.settings.revision), denied);
});

test('copying a Defilig isolates active offers, accounts, match messages, ranks and changes to shared user profiles', async t => {
  const {db, a, b} = await setup(t);
  await as(db, 2);
  const originalOffer = await offer(db, a, b);
  await command(db, 'message', {challenge_id: originalOffer.id, body: 'İlk defilige özel'});
  await as(db, 1);
  const original = await read(db);
  const id = await create(db, 'defilig', 'İkinci Defilig', '1');
  const copied = await defilig(db, id);
  assert.deepEqual(roster(copied), roster(original));
  assert.deepEqual(copied.accounts, []);
  assert.deepEqual(copied.challenges, []);
  assert.deepEqual(copied.join_requests, []);
  assert(!copied.events.some(event => event.action === 'message'));
  const ladder = copied.ladders[0];
  const lower = ladder.entries[3], upper = ladder.entries[1];
  assert.notEqual(lower.id, a);
  assert.notEqual(upper.id, b);
  const challenge = {challenger_id: lower.id, defender_id: upper.id};
  await assert.rejects(change(db, id, 'challenge', challenge));
  await publish(db, 'defilig', id, true, 'all');
  await grant(db, 6, 'defilig', id);

  await as(db, 6);
  await change(db, id, 'link', {player_id: lower.player_ids[0], user_id: uid(2)});
  await change(db, id, 'link', {player_id: upper.player_ids[0], user_id: uid(3)});
  await as(db, 2);
  const participant = await defilig(db, id);
  assert.equal(participant.is_admin, false);
  assert.equal(participant.ladders[0].entries[3].is_mine, true);
  assert.deepEqual(participant.accounts, []);
  const next = await change(db, id, 'challenge', challenge);
  assert.equal(next.challenges.length, 1);
  const match = next.challenges[0].id;
  assert.notEqual(match, originalOffer.id);
  await as(db, 3);
  await change(db, id, 'accept', {challenge_id: match});
  await as(db, 2);
  await change(db, id, 'report', {challenge_id: match, winner_id: lower.id, result_kind: 'normal', score_sets: normalSets});
  await as(db, 3);
  const finished = await change(db, id, 'confirm', {challenge_id: match});
  assert.equal(finished.ladders[0].entries[1].id, lower.id);
  assert.equal(finished.challenges[0].status, 'completed');
  await as(db, 6);
  await change(db, id, 'save_player', {id: lower.player_ids[0], display_name: 'Yerel İsim', user_id: uid(2)});
  assert.equal((await defilig(db, id)).ladders[0].entries[1].display_name, 'Yerel İsim');
  await as(db, 1);
  const untouched = await read(db);
  assert.deepEqual(roster(untouched), roster(original));
  assert.equal(untouched.settings.revision, original.settings.revision);
  assert.equal(untouched.challenges.length, 1);
  assert.equal(untouched.challenges[0].status, 'pending');
  assert.equal(untouched.challenges[0].messages[0].body, 'İlk defilige özel');
  assert.equal(untouched.accounts.find(account => account.user_id === uid(2)).player_id, original.ladders[0].entries[3].player_ids[0]);
});

test('commands reject foreign player, category, challenge and enrollment IDs even for a manager of the selected Defilig', async t => {
  const {db, a, b} = await setup(t);
  await as(db, 2);
  const match = await offer(db, a, b);
  await as(db, 5);
  const request = (await command(db, 'request_join', {ladder_id: 'women'})).join_requests[0];
  await as(db, 1);
  const original = await read(db);
  const id = await create(db, 'defilig', 'İkinci', null);
  await publish(db, 'defilig', id, true, 'all');
  await grant(db, 6, 'defilig', id);
  await as(db, 6);
  const local = await defilig(db, id);
  const foreign = original.ladders[1];
  const entry = foreign.entries[0], player = entry.player_ids[0];
  const localCategory = local.ladders.find(l => l.kind === 'singles').id;
  for (const [action, payload] of [
    ['settings', {...local.settings, enabled_ladder_ids: [foreign.id]}],
    ['link', {player_id: player, user_id: uid(4)}],
    ['save_player', {id: player, display_name: 'Yabancı oyuncu'}],
    ['archive_entry', {id: entry.id}],
    ['save_entry', {ladder_id: localCategory, player_ids: [player]}],
    ['reorder', {ladder_id: foreign.id, entry_ids: foreign.entries.map(e => e.id).reverse()}],
    ['absence', {player_id: player, starts_on: '2027-02-01', ends_on: '2027-02-04'}],
    ['request_join', {ladder_id: foreign.id}],
    ['review_join', {request_id: request.id, approved: false}],
    ['message', {challenge_id: match.id, body: 'Başka defiligin maçı'}],
    ['cancel', {challenge_id: match.id}],
    ['challenge', {challenger_id: foreign.entries[1].id, defender_id: entry.id}],
  ]) {
    await assert.rejects(change(db, id, action, payload, local.settings.revision), `accepted foreign ID in ${action}`);
  }
  assert.deepEqual(await defilig(db, id), local);
  await as(db, 1);
  const intact = await read(db);
  assert.equal(intact.settings.revision, original.settings.revision);
  assert.deepEqual(intact.join_requests, original.join_requests);
  assert.deepEqual(intact.challenges, original.challenges);
  assert.deepEqual(roster(intact), roster(original));
});

test('new entries and join notifications stay in the assigned Defilig through nested approval commands', async t => {
  const {db} = await setup(t, {enabled: false});
  const original = await read(db);
  const id = await create(db, 'defilig', 'Yeni Sezon', null);
  await publish(db, 'defilig', id, true, 'all');
  await grant(db, 6, 'defilig', id);
  await as(db, 2);
  const ladder = (await defilig(db, id)).ladders.find(l => l.kind === 'singles');
  const request = (await change(db, id, 'request_join', {ladder_id: ladder.id})).join_requests[0];
  await db.exec('reset role');
  const recipients = (await db.query('select target_user_id from public.app_notifications where created_by = $1', [uid(2)])).rows;
  assert(recipients.some(row => row.target_user_id === uid(6)));
  assert(!recipients.some(row => row.target_user_id === uid(9)));
  await as(db, 6);
  await change(db, id, 'review_join', {request_id: request.id, approved: true});
  await as(db, 2);
  const joined = (await defilig(db, id)).ladders.find(l => l.id === ladder.id);
  assert.equal(joined.entries.length, 1);
  assert.equal(joined.entries[0].is_mine, true);
  await as(db, 1);
  const intact = await read(db);
  assert.deepEqual(intact.settings, original.settings);
  assert.deepEqual(roster(intact), roster(original));
  assert.deepEqual(intact.join_requests, []);
});

function saveScore(db, draft, score) {
  const match = draft.categories[0].matches[0];
  return value(db, "public.save_league_match_result($1,$2,$3,now() - interval '1 hour',$4,$5,null)",
    [draft.id, match.id, draft.revision, match.player1_entry_id, score]);
}

test('league copies preserve entrants and fixtures while names, results, grants and direct access remain independent', async t => {
  const {db, draft} = await setup(t, {enabled: false});
  await saveScore(db, await league(db, draft.id), '6-2 6-3');
  const original = await league(db, draft.id);
  await assert.rejects(create(db, 'league', 'Kaynak yok', null));
  await assert.rejects(create(db, 'league', 'Geçersiz başlangıç', draft.id, '2027-02-05'));
  const id = await create(db, 'league', 'Yeni Lig', draft.id);
  const copy = await league(db, id);
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.name, 'Yeni Lig');
  assert.equal(copy.season_start, start);
  assert.deepEqual(copy.categories.map(c => c.entrants), original.categories.map(c => c.entrants));
  assert.deepEqual(copy.categories.map(c => c.matches.length), original.categories.map(c => c.matches.length));
  assert.deepEqual(await results(db, id), []);
  await grant(db, 6, 'league', id);

  await as(db, 6);
  assert.equal(await league(db, draft.id), null);
  assert.equal(await value(db, '(select count(*)::int from public.league_drafts where id=$1)', [draft.id]), 0);
  assert.equal(await value(db, '(select count(*)::int from public.league_draft_categories where league_id=$1)', [draft.id]), 0);
  await assert.rejects(saveScore(db, original, '6-0 6-0'), denied);
  await assert.rejects(publish(db, 'league', id, true, 'all'), denied);
  await assert.rejects(db.query("update public.league_drafts set audience='all',is_active=true where id=$1", [id]), denied);
  await assert.rejects(db.query("update public.league_draft_categories set league_id=$1 where league_id=$2", [draft.id, id]), denied);
  await value(db, 'public.save_league_settings($1,$2,$3,$4)', [id, 'İkinci Lig', '2027-03-01', copy.revision]);
  await saveScore(db, await league(db, id), '6-1 6-4');
  assert.equal((await results(db, id))[0].score, '6-1 6-4');
  assert.equal((await record(db, 'league', id)).name, 'İkinci Lig');

  await as(db, 1);
  assert.equal((await results(db, draft.id))[0].score, '6-2 6-3');
  assert.deepEqual(await league(db, draft.id), original);
  await grant(db, 6, 'league', id, false);
  await as(db, 6);
  assert.equal(await league(db, id), null);
});

test('competition visibility gates offers and reschedules reminders only for eligible players', async t => {
  const {db, a, b} = await setup(t);
  await db.exec('reset role');
  await db.query('update public.profiles set is_trainer=true where id=$1', [uid(2)]);
  await as(db, 1);
  await publish(db, 'defilig', '1', true, 'trainers');
  await as(db, 2);
  assert.equal((await read(db)).ladders[0].entries.find(e => e.id === b).can_receive, false);
  await assert.rejects(offer(db, a, b), /teklif alabilecek/);
  await as(db, 1);
  await publish(db, 'defilig', '1', true, 'all');
  await as(db, 2);
  const match = await offer(db, a, b);

  async function checkReminder(count) {
    await db.exec('reset role');
    const rows = await db.query(`select target_user_id from public.app_notifications n
      join private.defilig_reminders r on r.notification_id=n.id
      where n.status='active' and r.challenge_id=$1`, [match.id]);
    assert.deepEqual(rows.rows.map(r => r.target_user_id), count ? [uid(3)] : []);
    await as(db, 1);
  }
  await checkReminder(1);
  await publish(db, 'defilig', '1', true, 'trainers');
  await checkReminder(0);
  await publish(db, 'defilig', '1', true, 'all');
  await checkReminder(1);
  await publish(db, 'defilig', '1', false, 'all');
  await checkReminder(0);
  assert.equal((await read(db)).challenges[0].id, match.id);
});
