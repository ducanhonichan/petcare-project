// T39: weight change alert (R9) and the health summary.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

const state = {
  weights: [], doses: [], followUps: [], lastVisit: null,
  pet: { id: 4, name: 'Milo', species: 'Dog', breed: 'Poodle', gender: 'MALE', birth_date: '2020-01-15', avatar_url: null },
  remind: 7,
};
const queries = [];
const poolPath = require.resolve('../src/config/db');
require.cache[poolPath] = { id: poolPath, filename: poolPath, loaded: true, exports: {
  query: async (sql, params) => {
    if (sql.startsWith('SELECT id, role, is_banned FROM users')) {
      return [[{ id: params[0], role: 'USER', is_banned: 0 }]];
    }
    if (sql.startsWith('SELECT remind_before_days FROM users')) return [[{ remind_before_days: state.remind }]];
    queries.push({ sql, params });
    if (sql.includes('FROM pets p') && sql.includes('JOIN species')) {
      return [params[0] === 4 && params[1] === 1 ? [state.pet] : []];
    }
    if (sql.includes('FROM weight_logs')) return [state.weights.slice(0, params[1])];
    if (sql.includes('FROM vaccinations v')) return [state.doses.map((d) => ({ ...d, rn: 1 }))];
    if (sql.includes('ROW_NUMBER()') && sql.includes('next_visit_date')) {
      return [state.followUps.map((d) => ({ ...d, rn: 1 }))];
    }
    if (sql.includes('FROM vet_visits')) return [state.lastVisit ? [state.lastVisit] : []];
    return [[]];
  },
} };
const jwtPath = require.resolve('../src/config/jwt');
require.cache[jwtPath] = { id: jwtPath, filename: jwtPath, loaded: true, exports: { secret: 'test-only-secret' } };

const { analyzeWeightTrend, monthsBetween } = require('../src/utils/weightTrend');
const { todayString, addDays } = require('../src/utils/dates');

const w = (weight_kg, measured_date) => ({ weight_kg, measured_date });

test('weight trend rules (R9)', async (t) => {
  await t.test('needs two records', () => {
    assert.deepEqual(
      [analyzeWeightTrend([]).reason, analyzeWeightTrend([w('5.00', '2026-11-01')]).reason],
      ['NO_RECORDS', 'ONE_RECORD']
    );
    assert.equal(analyzeWeightTrend([w('5.00', '2026-11-01')]).status, 'NOT_ENOUGH_DATA');
    assert.equal(analyzeWeightTrend([w('5.00', '2026-11-01')]).latest.weight_kg, 5);
  });

  await t.test('small change is stable, the threshold itself is a change', () => {
    const stable = analyzeWeightTrend([w('10.90', '2026-11-10'), w('10.00', '2026-11-01')]);
    assert.equal(stable.status, 'STABLE');
    assert.equal(stable.change_percent, 9);
    const edge = analyzeWeightTrend([w('11.00', '2026-11-10'), w('10.00', '2026-11-01')]);
    assert.equal(edge.status, 'CHANGED');
    assert.equal(edge.severity, 'NOTICE');
    assert.equal(edge.direction, 'UP');
  });

  await t.test('loss is detected, twice the threshold is a warning', () => {
    const loss = analyzeWeightTrend([w('8.00', '2026-11-10'), w('10.00', '2026-11-01')]);
    assert.equal(loss.status, 'CHANGED');
    assert.equal(loss.severity, 'WARNING');
    assert.equal(loss.direction, 'DOWN');
    assert.equal(loss.change_kg, -2);
    assert.equal(loss.change_percent, -20);
    assert.equal(loss.gap_days, 9);
  });

  await t.test('rounding the displayed percentage does not cross alert thresholds', () => {
    const analyze = (latest, options) => analyzeWeightTrend([
      w(latest, '2026-11-10'), w('25.00', '2026-11-01'),
    ], options);
    assert.equal(analyze('27.49').change_percent, 10); // actual 9.96%
    assert.equal(analyze('27.49').status, 'STABLE');
    assert.equal(analyze('22.51').status, 'STABLE');
    assert.equal(analyze('29.99').severity, 'NOTICE'); // actual 19.96%
    assert.equal(analyze('20.01').severity, 'NOTICE');
    assert.equal(analyze('30.00').severity, 'WARNING');
    assert.equal(analyze('27.51', { thresholdPercent: 10.02 }).status, 'CHANGED');
    assert.equal(analyze('27.51', { thresholdPercent: 10.05 }).status, 'STABLE');
  });

  await t.test('no change, equal weights', () => {
    const same = analyzeWeightTrend([w('5.00', '2026-11-10'), w('5.00', '2026-11-01')]);
    assert.equal(same.status, 'STABLE');
    assert.equal(same.direction, 'NONE');
  });

  await t.test('records more than 60 days apart are not compared', () => {
    const far = analyzeWeightTrend([w('15.00', '2026-11-10'), w('10.00', '2026-09-10')]);
    assert.equal(far.status, 'NOT_ENOUGH_DATA');
    assert.equal(far.reason, 'FAR_APART');
    assert.equal(far.gap_days, 61);
    assert.equal(analyzeWeightTrend([w('15.00', '2026-11-10'), w('10.00', '2026-09-11')]).status, 'CHANGED');
  });

  await t.test('a young pet that gains weight is growing, losing weight is still flagged', () => {
    const options = { birthDate: '2026-06-01' };
    assert.equal(analyzeWeightTrend([w('3.00', '2026-11-10'), w('2.00', '2026-11-01')], options).status, 'GROWING');
    assert.equal(analyzeWeightTrend([w('1.80', '2026-11-10'), w('2.00', '2026-11-01')], options).status, 'CHANGED');
    assert.equal(analyzeWeightTrend([w('3.00', '2026-11-10'), w('2.00', '2026-11-01')], { birthDate: '2024-01-01' }).status, 'CHANGED');
  });

  await t.test('custom threshold and month arithmetic', () => {
    const records = [w('10.50', '2026-11-10'), w('10.00', '2026-11-01')];
    assert.equal(analyzeWeightTrend(records).status, 'STABLE');
    assert.equal(analyzeWeightTrend(records, { thresholdPercent: 5 }).status, 'CHANGED');
    assert.equal(monthsBetween('2026-01-31', '2026-02-28'), 0);
    assert.equal(monthsBetween('2025-11-20', '2026-11-20'), 12);
    assert.equal(monthsBetween('2026-11-20', '2026-01-01'), 0);
  });
});

const app = express();
app.use('/api/pets', require('../src/routes/health.routes'));
const token = jwt.sign({ id: 1, role: 'USER' }, 'test-only-secret');
const headers = { Authorization: 'Bearer ' + token };

test('health endpoints', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path, auth = headers) => fetch(base + path, { headers: auth });
  const today = todayString();

  await t.test('login, valid id and ownership are required', async () => {
    assert.equal((await get('/api/pets/4/health-summary', {})).status, 401);
    assert.equal((await get('/api/pets/4/weight-trend', {})).status, 401);
    assert.equal((await get('/api/pets/abc/health-summary')).status, 400);
    assert.equal((await get('/api/pets/0/weight-trend')).status, 400);
    assert.equal((await get('/api/pets/5/health-summary')).status, 404);
    assert.equal((await get('/api/pets/5/weight-trend')).status, 404);
  });

  await t.test('weight-trend returns the analysis and checks threshold', async () => {
    state.weights = [
      { id: 2, weight_kg: '8.00', measured_date: addDays(today, -1) },
      { id: 1, weight_kg: '10.00', measured_date: addDays(today, -10) },
    ];
    const body = await (await get('/api/pets/4/weight-trend')).json();
    assert.equal(body.status, 'CHANGED');
    assert.equal(body.severity, 'WARNING');
    assert.equal(body.threshold_percent, 10);
    const loose = await (await get('/api/pets/4/weight-trend?threshold=25')).json();
    assert.equal(loose.status, 'STABLE');
    for (const bad of ['0', '101', 'abc', '']) {
      assert.equal((await get('/api/pets/4/weight-trend?threshold=' + bad)).status, 400, bad);
    }
    const last = queries.filter((q) => q.sql.includes('FROM weight_logs')).at(-1);
    assert.deepEqual(last.params, [4, 2]);
  });

  await t.test('summary of a pet with no records is empty and calm', async () => {
    Object.assign(state, { weights: [], doses: [], followUps: [], lastVisit: null });
    const body = await (await get('/api/pets/4/health-summary')).json();
    assert.equal(body.today, today);
    assert.equal(body.pet.name, 'Milo');
    assert.equal(body.pet.age_months >= 70, true);
    assert.equal(body.weight.latest, null);
    assert.equal(body.weight.trend.status, 'NOT_ENOUGH_DATA');
    assert.deepEqual(body.vaccinations.summary, { overdue: 0, due_soon: 0, later: 0, total: 0 });
    assert.equal(body.vaccinations.next_due, null);
    assert.equal(body.vet.last_visit, null);
    assert.equal(body.vet.follow_up, null);
    assert.deepEqual(body.attention, []);
    assert.equal(body.needs_attention, false);
    assert.match(body.disclaimer, /does not diagnose/);
  });

  await t.test('summary gathers attention items, most urgent first, for this pet only', async () => {
    state.weights = [
      { id: 2, weight_kg: '8.50', measured_date: addDays(today, -1) },
      { id: 1, weight_kg: '10.00', measured_date: addDays(today, -8) },
    ];
    state.doses = [
      { pet_id: 4, vaccination_id: 1, vaccine_name: 'Rabies', next_due_date: addDays(today, -3) },
      { pet_id: 4, vaccination_id: 2, vaccine_name: 'DHPP', next_due_date: addDays(today, 5) },
      { pet_id: 4, vaccination_id: 3, vaccine_name: 'Lepto', next_due_date: addDays(today, 90) },
      { pet_id: 9, vaccination_id: 4, vaccine_name: 'Other pet', next_due_date: addDays(today, -30) },
    ];
    state.followUps = [
      { pet_id: 4, visit_id: 7, next_visit_date: addDays(today, 2), clinic: 'PetCare Clinic' },
      { pet_id: 9, visit_id: 8, next_visit_date: addDays(today, -9), clinic: null },
    ];
    state.lastVisit = { id: 7, visit_date: addDays(today, -20), clinic: 'PetCare Clinic', reason: 'Check', diagnosis: null, next_visit_date: addDays(today, 2) };
    const body = await (await get('/api/pets/4/health-summary')).json();
    assert.deepEqual(body.vaccinations.summary, { overdue: 1, due_soon: 1, later: 1, total: 3 });
    assert.equal(body.vaccinations.items.length, 3);
    assert.equal(body.vaccinations.next_due.vaccine_name, 'Rabies');
    assert.equal(body.vet.follow_up.status, 'DUE_SOON');
    assert.equal(body.vet.last_visit.clinic, 'PetCare Clinic');
    assert.equal(body.weight.latest.weight_kg, 8.5);
    assert.equal(body.weight.latest.days_since, 1);
    assert.deepEqual(body.attention.map((a) => a.type), [
      'VACCINATION_OVERDUE', 'FOLLOW_UP_DUE_SOON', 'VACCINATION_DUE_SOON', 'WEIGHT_CHANGED',
    ]);
    assert.deepEqual(body.attention.map((a) => a.severity), ['HIGH', 'MEDIUM', 'MEDIUM', 'LOW']);
    assert.equal(body.needs_attention, true);
    assert.match(body.attention[3].message, /-15% \(-1\.5 kg\) in 7 days/);
    assert.ok(!JSON.stringify(body).includes('Other pet'));
  });

  await t.test('an overdue follow-up and an old weight change', async () => {
    state.weights = [
      { id: 2, weight_kg: '8.00', measured_date: addDays(today, -100) },
      { id: 1, weight_kg: '10.00', measured_date: addDays(today, -105) },
    ];
    state.doses = [];
    state.followUps = [{ pet_id: 4, visit_id: 7, next_visit_date: addDays(today, -1), clinic: null }];
    const body = await (await get('/api/pets/4/health-summary')).json();
    assert.deepEqual(body.attention.map((a) => a.type), ['FOLLOW_UP_OVERDUE']);
    assert.equal(body.weight.trend.status, 'CHANGED');
  });

  await t.test('the queries are scoped to the owner and the pet', async () => {
    const petQuery = queries.find((q) => q.sql.includes('JOIN species'));
    assert.match(petQuery.sql, /p\.user_id = \? AND p\.is_active = TRUE/);
    const doseQuery = queries.filter((q) => q.sql.includes('FROM vaccinations v')).at(-1);
    assert.deepEqual(doseQuery.params, [1]);
  });
});
