import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ranklist } from '@algoux/standard-ranklist';
import { GeneralExcelConverter, VJudgeReplayConverter, CodeforcesGymGhostDATConverter } from '../src/index';

function makeRanklist(): Ranklist {
  return {
    type: 'general',
    version: '0.4.0',
    contest: { title: 'Test', startAt: '2026-01-01T00:00:00Z', duration: '5:00:00' },
    sorter: { algorithm: 'ICPC', config: { penalty: '0:20:00' } },
    problems: [{}],
    series: [{ title: 'Rank', rule: { preset: 'ICPC', options: {} } }],
    rows: [
      {
        user: { id: 'a', name: 'A' },
        score: { value: 1, time: [1, 'm'] },
        statuses: [{ result: 'FB', time: [60000000, 'us'], tries: 1 }],
      },
      {
        user: { id: 'b', name: 'B' },
        score: { value: 1, time: '0:01:00' },
        statuses: [{ result: 'AC', time: '0:01:00.000000001', tries: 1 }],
      },
    ],
  };
}

test('0.4.0 converters accept both duration forms and apply ranking criteria', () => {
  const data = makeRanklist();
  const excel = new GeneralExcelConverter();
  const sheet = excel.convert(data).Sheets.Main;
  assert.equal(sheet.A3.v, '2');
  assert.equal(sheet.I3.v, 'AC/1/0:01:00.000000001');
  assert.equal(new VJudgeReplayConverter().convert(data).Sheets.Main.B2.v, '0:01:00/1');
  assert.match(new CodeforcesGymGhostDATConverter().convert(data).content, /@contlen 300/);
  const rounded = excel.convert({
    ...data,
    sorter: { algorithm: 'ICPC', config: { rankingTimePrecision: 'min', rankingTimeRounding: 'floor' } },
  }).Sheets.Main;
  assert.equal(rounded.A3.v, '1');
  assert.equal(rounded.I3.v, 'AC/1/0:01:00.000000001');
  data.sorter = { algorithm: 'ICPC', config: { sortCriteria: ['scoreValue.desc', 'scoreTime.asc'] } };
  assert.equal(excel.convert(data).Sheets.Main.A3.v, '1');
});

test('a 0.3 ranklist keeps equal ranks for equal scores and penalties', () => {
  const data = makeRanklist();
  data.version = '0.3.14';
  data.contest.duration = [5, 'h'];
  data.sorter = { algorithm: 'ICPC', config: {} };
  data.rows[0].score.time = [1, 'min'];
  data.rows[0].statuses[0].time = [60000, 'ms'];
  data.rows[1].score.time = [60, 's'];
  data.rows[1].statuses[0].time = [60001, 'ms'];
  const excel = new GeneralExcelConverter();
  assert.equal(excel.convert(data).Sheets.Main.A3.v, '1');
  data.version = '0.4.0';
  assert.equal(excel.convert(data).Sheets.Main.A3.v, '2');
});

test('Excel groups fractional seconds by three digits and VJudge uses whole seconds', () => {
  const data = makeRanklist();
  data.rows[0].score.time = '0:01:00.1';
  data.rows[0].statuses[0].time = [60123400, 'us'];
  data.rows[1].statuses[0].time = '-0:00:00.000000100';
  const sheet = new GeneralExcelConverter().convert(data).Sheets.Main;
  assert.equal(sheet.H2.v, '0:01:00.100');
  assert.equal(sheet.I2.v, 'FB/1/0:01:00.123400');
  assert.equal(sheet.I3.v, 'AC/1/-0:00:00.000000100');
  const replay = new VJudgeReplayConverter().convert(data).Sheets.Main;
  assert.equal(replay.B1.v, '0:01:00/1');
  assert.equal(replay.B2.v, '0:00:00/1');
});

test('Gym orders submissions on the original timeline and omits frozen submissions from the count', () => {
  const data = makeRanklist();
  data.rows[0].statuses[0].solutions = [
    { result: 'AC', time: '0:01:00.000000002' },
    { result: '?', time: [100, 's'] },
  ];
  const dat = new CodeforcesGymGhostDATConverter().convert(data).content;
  assert.match(dat, /^@submissions 2$/m);
  assert.deepEqual(
    dat.split('\n').filter((line) => line.startsWith('@s ')),
    ['@s 2,A,1,60,OK', '@s 1,A,1,60,OK'],
  );
});

function gymSubmissions(data: Ranklist): string[] {
  const lines = new CodeforcesGymGhostDATConverter().convert(data).content.split('\n');
  const submissions = lines.filter((line) => line.startsWith('@s '));
  assert.ok(lines.includes(`@submissions ${submissions.length}`));
  return submissions;
}

test('missing summaries use the first solve and effective tries, preserving CE in Gym', () => {
  const data = makeRanklist();
  data.rows.length = 1;
  data.rows[0].statuses[0] = {
    result: 'AC',
    solutions: [
      { result: 'CE', time: [0, 's'] },
      { result: 'NOUT', time: [1, 's'] },
      { result: 'UKE', time: [2, 's'] },
      { result: 'WA', time: [3, 's'] },
      { result: '?', time: [4, 's'] },
      { result: 'AC', time: '0:01:00.000000001' },
      { result: 'WA', time: '0:01:00.000000001' },
      { result: 'AC', time: [61, 's'] },
    ],
  };
  const before = JSON.stringify(data);
  assert.equal(new GeneralExcelConverter().convert(data).Sheets.Main.I2.v, 'AC/2/0:01:00.000000001');
  assert.equal(new VJudgeReplayConverter().convert(data).Sheets.Main.B1.v, '0:01:00/2');
  assert.deepEqual(gymSubmissions(data), ['@s 1,A,1,0,CE', '@s 1,A,2,3,RJ', '@s 1,A,3,60,OK']);
  assert.equal(JSON.stringify(data), before);
});

test('custom ICPC rules replace the defaults, including CE and exempt wrong attempts', () => {
  const data = makeRanklist();
  data.sorter = { algorithm: 'ICPC', config: { noPenaltyResults: ['WA', '?'] } };
  data.rows.length = 1;
  data.rows[0].statuses[0] = {
    result: 'FB',
    solutions: [
      { result: 'WA', time: [1, 's'] },
      { result: 'CE', time: [2, 's'] },
      { result: '?', time: [4, 's'] },
      { result: 'FB', time: [5, 's'] },
    ],
  };
  assert.equal(new GeneralExcelConverter().convert(data).Sheets.Main.I2.v, 'FB/2/0:00:05');
  assert.equal(new VJudgeReplayConverter().convert(data).Sheets.Main.B1.v, '0:00:05/2');
  assert.deepEqual(gymSubmissions(data), ['@s 1,A,1,2,RJ', '@s 1,A,2,5,OK']);
  data.sorter.config.noPenaltyResults = [];
  assert.equal(new GeneralExcelConverter().convert(data).Sheets.Main.I2.v, 'FB/4/0:00:05');
  assert.deepEqual(gymSubmissions(data), ['@s 1,A,1,1,RJ', '@s 1,A,2,2,RJ', '@s 1,A,3,4,RJ', '@s 1,A,4,5,OK']);
});

test('0.3 summaries preserve declared values, skip unconfirmed accepts and ignore score-sorter extensions', () => {
  const data = makeRanklist();
  data.version = '0.3.14';
  data.contest.duration = [5, 'h'];
  data.sorter = { algorithm: 'score', config: { noPenaltyResults: ['WA'], penalty: [1, 's'] } };
  data.rows[0].score.time = [0, 's'];
  data.rows[0].statuses[0] = { result: 'AC', tries: 2, time: [0, 's'] };
  data.rows[1].score.time = [0, 's'];
  data.rows[1].statuses[0] = {
    result: '?',
    solutions: [
      { result: 'WA', time: [1, 's'] },
      { result: 'AC', time: [2, 's'] },
    ],
  };
  const sheet = new GeneralExcelConverter().convert(data).Sheets.Main;
  assert.equal(sheet.I2.v, 'AC/2/0:00:00');
  assert.equal(sheet.I3.v, '?/1');
  assert.equal(new VJudgeReplayConverter().convert(data).Sheets.Main.B1.v, '0:00:00/2');
  assert.match(new CodeforcesGymGhostDATConverter().convert(data).content, /^@p A,A,20,0$/m);
  assert.deepEqual(gymSubmissions(data), ['@s 1,A,1,0,RJ', '@s 1,A,2,0,OK', '@s 2,A,1,1,RJ']);
});

test('without a known solve time replays omit the solve and Excel shows an explicit placeholder', () => {
  const data = makeRanklist();
  data.rows[0].statuses[0] = { result: 'AC' };
  data.rows[1].statuses[0] = { result: 'RJ' };
  const sheet = new GeneralExcelConverter().convert(data).Sheets.Main;
  assert.equal(sheet.I2.v, 'AC/1/--');
  assert.equal(sheet.I3.v, 'RJ/--');
  const replay = new VJudgeReplayConverter().convert(data).Sheets.Main;
  assert.equal(replay.B1.v, '');
  assert.equal(replay.B2.v, '');
  assert.deepEqual(gymSubmissions(data), []);
});

test('a partial history retains the declared solve and never turns a frozen verdict into an acceptance', () => {
  const data = makeRanklist();
  data.rows[0].statuses[0] = { result: 'FB', time: [60, 's'], solutions: [{ result: 'CE', time: [1, 's'] }] };
  data.rows[1].statuses[0] = { result: '?', solutions: [{ result: '?', time: [30, 's'] }] };
  assert.deepEqual(gymSubmissions(data), ['@s 1,A,1,1,CE', '@s 1,A,2,60,OK']);
  assert.equal(new GeneralExcelConverter().convert(data).Sheets.Main.I2.v, 'FB/1/0:01:00');
});

test('0.3 ICPC details fill missing fields without replacing a declared summary', () => {
  const data = makeRanklist();
  data.version = '0.3.14';
  data.contest.duration = [5, 'h'];
  data.sorter = { algorithm: 'ICPC', config: {} };
  data.rows.length = 1;
  data.rows[0].score.time = [1, 'min'];
  const status = data.rows[0].statuses[0];
  status.solutions = [
    { result: 'CE', time: [1, 's'] },
    { result: 'FB', time: [61, 's'] },
  ];
  status.time = [1, 'min'];
  delete status.tries;
  assert.equal(new GeneralExcelConverter().convert(data).Sheets.Main.I2.v, 'FB/1/0:01:00');
  delete status.time;
  status.tries = 3;
  assert.equal(new VJudgeReplayConverter().convert(data).Sheets.Main.B1.v, '0:01:01/3');
  assert.deepEqual(gymSubmissions(data), ['@s 1,A,1,1,CE', '@s 1,A,2,61,OK']);
});
