// T38: vet follow-up date (R8), /api/reminders/follow-ups and the email reminder.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

const queries = [];
let followUpRows = [];
let remindBeforeDays = 7;

const poolPath = require.resolve('../src/config/db');
require.cache[poolPath] = { id: poolPath, filename: poolPath, loaded: true, exports: {
  query: async (sql, params) => {
    if (sql.startsWith('SELECT id, role, is_banned FROM users')) {
      return [[{ id: params[0], role: 'USER', is_banned: 0 }]];
    }
    if (sql.startsWith('SELECT remind_before_days FROM users')) {
      return [[{ remind_before_days: remindBeforeDays }]];
    }
    if (sql.startsWith('SELECT id FROM pets WHERE id = ? AND user_id = ?')) {
      return params[0] === 4 && params[1] === 1 ? [[{ id: 4 }]] : [[]];
    }
    queries.push({ sql, params });
    if (sql.includes('ROW_NUMBER()') && sql.includes('next_visit_date')) {
      return [followUpRows.map((row) => ({ ...row, rn: 1 }))];
    }
    if (sql.startsWith('INSERT INTO vet_visits')) return [{ insertId: 9 }];
    if (sql.includes('FROM vet_visits')) {
      return [[{ id: 9, pet_id: 4, visit_date: '2026-11-20', next_visit_date: '2026-12-20' }]];
    }
    return [[]];
  },
} };
const jwtPath = require.resolve('../src/config/jwt');
require.cache[jwtPath] = { id: jwtPath, filename: jwtPath, loaded: true, exports: { secret: 'test-only-secret' } };

const { todayString, addDays } = require('../src/utils/dates');
const { runReminderEmails } = require('../src/services/reminderEmails.service');

const app = express();
app.use(express.json());
app.use('/api/pets', require('../src/routes/vetVisits.routes'));
app.use('/api/reminders', require('../src/routes/reminders.routes'));
const token = jwt.sign({ id: 1, role: 'USER' }, 'test-only-secret');
const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };

test('vet follow-up (T38)', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (body, id = 4) => fetch(`${base}/api/pets/${id}/visits`, {
    method: 'POST', headers, body: JSON.stringify(body),
  });
  const insertParams = () => queries.filter((q) => q.sql.startsWith('INSERT INTO vet_visits')).at(-1).params;

  await t.test('a visit can store a follow-up date, null and empty string mean none', async () => {
    assert.equal((await post({ visit_date: '2026-11-20', next_visit_date: '2026-12-20' })).status, 201);
    assert.equal(insertParams().at(-1), '2026-12-20');
    assert.equal((await post({ visit_date: '2026-11-20' })).status, 201);
    assert.equal(insertParams().at(-1), null);
    assert.equal((await post({ visit_date: '2026-11-20', next_visit_date: '' })).status, 201);
    assert.equal(insertParams().at(-1), null);
    assert.equal((await post({ visit_date: '2026-11-20', next_visit_date: null })).status, 201);
    assert.equal(insertParams().at(-1), null);
  });

  await t.test('the follow-up may be on the same day as the visit but not before it', async () => {
    assert.equal((await post({ visit_date: '2026-11-20', next_visit_date: '2026-11-20' })).status, 201);
    const response = await post({ visit_date: '2026-11-20', next_visit_date: '2026-11-19' });
    assert.equal(response.status, 400);
    assert.match((await response.json()).message, /next_visit_date/);
  });

  await t.test('bad follow-up values are rejected before touching the database', async () => {
    const before = queries.length;
    for (const value of ['20-12-2026', '2026-02-30', '2026-13-01', 20261220, true, {}, '1800-01-01']) {
      assert.equal((await post({ visit_date: '2026-11-20', next_visit_date: value })).status, 400, String(value));
    }
    assert.equal(queries.length, before);
  });

  await t.test('another users pet still answers 404 and the list returns the new field', async () => {
    assert.equal((await post({ visit_date: '2026-11-20' }, 5)).status, 404);
    const list = await (await fetch(`${base}/api/pets/4/visits`, { headers })).json();
    assert.equal(list[0].next_visit_date, '2026-12-20');
    assert.match(queries.at(-1).sql, /DATE_FORMAT\(next_visit_date, '%Y-%m-%d'\) AS next_visit_date/);
  });

  await t.test('follow-ups are grouped like vaccinations and scoped to the owner', async () => {
    const today = todayString();
    followUpRows = [
      { visit_id: 1, pet_id: 4, pet_name: 'Milo', next_visit_date: addDays(today, -2), clinic: 'A' },
      { visit_id: 2, pet_id: 5, pet_name: 'Luna', next_visit_date: today, clinic: null },
      { visit_id: 3, pet_id: 6, pet_name: 'Kiki', next_visit_date: addDays(today, 7), clinic: null },
      { visit_id: 4, pet_id: 7, pet_name: 'Bobo', next_visit_date: addDays(today, 8), clinic: null },
    ];
    const response = await fetch(`${base}/api/reminders/follow-ups`, { headers });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.today, today);
    assert.equal(body.remind_before_days, 7);
    assert.deepEqual(body.summary, { overdue: 1, due_soon: 2, later: 1, total: 4 });
    assert.equal(body.overdue[0].pet_name, 'Milo');
    assert.equal(body.overdue[0].days_until_due, -2);
    assert.deepEqual(body.due_soon.map((v) => v.pet_name), ['Luna', 'Kiki']);
    assert.equal(body.later[0].status, 'LATER');
    assert.equal('rn' in body.overdue[0], false);
    const q = queries.at(-1);
    assert.deepEqual(q.params, [1]);
    assert.match(q.sql, /is_active = TRUE/);
    assert.match(q.sql, /PARTITION BY v\.pet_id/);
  });

  await t.test('days overrides the window and is validated', async () => {
    const today = todayString();
    followUpRows = [{ visit_id: 4, pet_id: 7, pet_name: 'Bobo', next_visit_date: addDays(today, 20) }];
    const wide = await (await fetch(`${base}/api/reminders/follow-ups?days=30`, { headers })).json();
    assert.equal(wide.summary.due_soon, 1);
    for (const bad of ['0', '366', 'abc', '1.5']) {
      assert.equal((await fetch(`${base}/api/reminders/follow-ups?days=${bad}`, { headers })).status, 400, bad);
    }
    remindBeforeDays = 30;
    const profile = await (await fetch(`${base}/api/reminders/follow-ups`, { headers })).json();
    assert.equal(profile.remind_before_days, 30);
    remindBeforeDays = 7;
  });

  await t.test('follow-ups need a login', async () => {
    assert.equal((await fetch(`${base}/api/reminders/follow-ups`)).status, 401);
  });

  await t.test('old vaccination reminders keep the same response', async () => {
    const response = await fetch(`${base}/api/reminders/upcoming?days=0`, { headers });
    assert.equal(response.status, 400);
    const ok = await (await fetch(`${base}/api/reminders/upcoming`, { headers })).json();
    assert.deepEqual(Object.keys(ok), ['today', 'remind_before_days', 'summary', 'overdue', 'due_soon', 'later']);
  });
});

test('email reminders include follow-up visits', async (t) => {
  const store = { claim: async () => true, complete: async () => {} };
  const base = {
    timezone: 'UTC', now: new Date('2026-11-20T08:00:00Z'), dryRun: false, store,
    from: 'from@example.test', frontendUrl: 'https://petcare.example/',
    listUsers: async () => [{ id: 1, name: 'Owner', email: 'owner@example.test', remind_before_days: 7 }],
  };
  const dose = { pet_name: 'Milo', vaccine_name: 'Rabies', next_due_date: '2026-11-22' };
  const visit = { pet_name: 'Luna', next_visit_date: '2026-11-25', clinic: 'PetCare Clinic' };

  await t.test('a user with only a follow-up gets a follow-up email', async () => {
    const sent = [];
    const result = await runReminderEmails({
      ...base, getLatestDoses: async () => [], getFollowUps: async () => [visit],
      sendMail: async (m) => { sent.push(m); },
    });
    assert.equal(result.sent, 1);
    assert.equal(result.followUpCount, 1);
    assert.equal(sent[0].subject, 'PetCare — Vet follow-up due soon');
    assert.match(sent[0].text, /Luna: follow-up on 2026-11-25 \(PetCare Clinic\)/);
    assert.ok(!sent[0].text.includes('vaccinations are due soon'));
  });

  await t.test('vaccinations and follow-ups share one email', async () => {
    const sent = [];
    await runReminderEmails({
      ...base, getLatestDoses: async () => [dose], getFollowUps: async () => [visit],
      sendMail: async (m) => { sent.push(m); },
    });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].subject, 'PetCare — Health reminders');
    assert.match(sent[0].text, /Rabies/);
    assert.match(sent[0].text, /Luna/);
  });

  await t.test('only vaccinations keeps the original subject', async () => {
    const sent = [];
    await runReminderEmails({
      ...base, getLatestDoses: async () => [dose],
      sendMail: async (m) => { sent.push(m); },
    });
    assert.equal(sent[0].subject, 'PetCare — Vaccinations due soon');
  });

  await t.test('overdue and far-away follow-ups send nothing and dry-run never sends', async () => {
    const far = [{ ...visit, next_visit_date: '2026-11-19' }, { ...visit, next_visit_date: '2026-12-30' }];
    const none = await runReminderEmails({
      ...base, getLatestDoses: async () => [], getFollowUps: async () => far,
      store: { claim: () => assert.fail('no claim expected') },
      sendMail: () => assert.fail('no mail expected'),
    });
    assert.equal(none.eligibleUsers, 0);
    const dry = await runReminderEmails({
      ...base, dryRun: true, getLatestDoses: async () => [], getFollowUps: async () => [visit],
      sendMail: () => assert.fail('dry-run must not send'),
    });
    assert.equal(dry.eligibleUsers, 1);
    assert.equal(dry.followUpCount, 1);
    assert.equal(dry.sent, 0);
  });
});
