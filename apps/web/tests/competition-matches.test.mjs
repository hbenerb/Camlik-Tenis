import assert from 'node:assert/strict';
import test from 'node:test';
import {competitionDateKey, filterCompetitionMatches, matchDateRange} from '../src/lib/competition-matches.ts';

const filters = (extra = {}) => ({category:'all',group:'all',search:'',scope:'all',anchor:'2026-11-02',from:'',to:'',sort:'newest',...extra});
const matches = [
  {id:'a',categoryId:'men',groupNumber:1,player1:'IŞIK',player2:'İlker',playedAt:'2026-11-01T21:30:00Z'},
  {id:'b',categoryId:'women',groupNumber:2,player1:'Ayşe',player2:'Ela',playedAt:'2026-11-01T18:00:00Z'},
  {id:'c',categoryId:'men',groupNumber:2,player1:'Cenk',player2:'Mert',playedAt:'2026-10-28T12:00:00Z'},
  {id:'d',categoryId:'men',groupNumber:1,player1:'Ali',player2:'Mehmet',playedAt:null},
];
test('history filters use actual Istanbul match dates across UTC midnight and inclusive date ranges', () => {
  assert.equal(competitionDateKey(matches[0].playedAt),'2026-11-02');
  assert.deepEqual(filterCompetitionMatches(matches,filters({scope:'day'})).map(m => m.id),['a']);
  assert.deepEqual(filterCompetitionMatches(matches,filters({scope:'week'})).map(m => m.id),['a']);
  assert.deepEqual(filterCompetitionMatches(matches,filters({scope:'range',from:'2026-10-28',to:'2026-11-01'})).map(m => m.id),['b','c']);
  assert.deepEqual(filterCompetitionMatches(matches,filters({scope:'month'})).map(m => m.id),['a','b']);
  assert.deepEqual(matchDateRange(filters({scope:'week',anchor:'2027-01-01'})),['2026-12-28','2027-01-03']);
  assert.deepEqual(matchDateRange(filters({scope:'month',anchor:'2028-02-10'})),['2028-02-01','2028-02-29']);
});
test('category/group/player filters compose, Turkish names work, undated records stay last in either order', () => {
  assert.deepEqual(filterCompetitionMatches(matches,filters({search:'ışık',category:'men',group:'1'})).map(m => m.id),['a']);
  assert.deepEqual(filterCompetitionMatches(matches,filters({search:'ilker'})).map(m => m.id),['a']);
  assert.deepEqual(filterCompetitionMatches(matches,filters({category:'women',group:'1'})),[]);
  assert.deepEqual(filterCompetitionMatches(matches,filters()).map(m => m.id),['a','b','c','d']);
  assert.deepEqual(filterCompetitionMatches(matches,filters({sort:'oldest'})).map(m => m.id),['c','b','a','d']);
});
