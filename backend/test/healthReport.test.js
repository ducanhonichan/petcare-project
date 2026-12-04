// T40: printable health record (PDF).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

const state = { visits: [], vaccinations: [], weights: [] };
const queries = [];
const poolPath = require.resolve('../src/config/db');
require.cache[poolPath] = { id: poolPath, filename: poolPath, loaded: true, exports: {
  query: async (sql, params) => {
    if (sql.startsWith('SELECT id, role, is_banned FROM users')) {
      return [[{ id: params[0], role: 'USER', is_banned: 0 }]];
    }
    if (sql.startsWith('SELECT remind_before_days FROM users')) return [[{ remind_before_days: 7 }]];
    queries.push({ sql, params });
    if (sql.includes('FROM pets p') && sql.includes('JOIN species')) {
      return [params[0] === 4 && params[1] === 1
        ? [{ id: 4, name: 'Bé Mực Đặng', species: 'Dog', breed: 'Poodle', gender: 'MALE', birth_date: '2023-05-12', avatar_url: null }]
        : []];
    }
    if (sql.includes('FROM weight_logs')) return [state.weights.slice(0, params[1])];
    if (sql.includes('FROM vaccinations v') && sql.includes('ROW_NUMBER()')) return [[]];
    if (sql.includes('FROM vaccinations v')) return [state.vaccinations];
    if (sql.includes('ROW_NUMBER()') && sql.includes('next_visit_date')) return [[]];
    if (sql.includes('FROM vet_visits') && sql.includes('LIMIT 1')) return [state.visits.slice(0, 1)];
    if (sql.includes('FROM vet_visits')) return [state.visits];
    return [[]];
  },
} };
const jwtPath = require.resolve('../src/config/jwt');
require.cache[jwtPath] = { id: jwtPath, filename: jwtPath, loaded: true, exports: { secret: 'test-only-secret' } };

const { clip, ageText } = require('../src/services/healthReport.service');

const app = express();
app.use('/api/pets', require('../src/routes/health.routes'));
const token = jwt.sign({ id: 1, role: 'USER' }, 'test-only-secret');
const headers = { Authorization: 'Bearer ' + token };
const pageCount = (buffer) => (buffer.toString('latin1').match(/\/Type \/Page\b(?!s)/g) || []).length;

test('health report PDF (T40)', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (path, auth = headers) => fetch(base + path, { headers: auth });

  await t.test('needs a login, a valid id and an owned pet', async () => {
    assert.equal((await get('/api/pets/4/health-report.pdf', {})).status, 401);
    assert.equal((await get('/api/pets/abc/health-report.pdf')).status, 400);
    assert.equal((await get('/api/pets/5/health-report.pdf')).status, 404);
  });

  await t.test('an empty record still gives a valid one-page PDF', async () => {
    const response = await get('/api/pets/4/health-report.pdf');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.match(response.headers.get('content-disposition'), /^attachment; filename="petcare-health-record-4\.pdf"$/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = Buffer.from(await response.arrayBuffer());
    assert.equal(body.subarray(0, 5).toString(), '%PDF-');
    assert.match(body.subarray(-8).toString(), /%%EOF/);
    assert.equal(Number(response.headers.get('content-length')), body.length);
    assert.equal(pageCount(body), 1);
  });

  await t.test('many records span pages and fonts handle Vietnamese letters', async () => {
    state.weights = Array.from({ length: 80 }, (_, i) => ({
      id: i, weight_kg: '8.00', measured_date: '2026-11-10', note: 'Cân sau khi ăn',
    }));
    state.vaccinations = [{ vaccine_name: 'Rabies (Dại)', given_date: '2025-11-10', next_due_date: '2026-11-10', clinic: null }];
    state.visits = Array.from({ length: 70 }, (_, i) => ({
      id: i, visit_date: '2026-10-01', clinic: 'Phòng khám Thú y', reason: 'Khám định kỳ',
      diagnosis: null, next_visit_date: null, cost: '250000.00',
    }));
    queries.length = 0;
    const response = await get('/api/pets/4/health-report.pdf');
    assert.equal(response.status, 200);
    const body = Buffer.from(await response.arrayBuffer());
    assert.equal(pageCount(body) > 1, true);
    assert.ok(body.includes('DejaVuSans'), 'Unicode font is embedded');
    const weightQueries = queries.filter((q) => q.sql.includes('FROM weight_logs'));
    assert.ok(weightQueries.some((q) => q.params[1] === 60), 'weight history is limited to 60 rows');
  });

  await t.test('free text is cut so one record cannot flood the document', () => {
    assert.equal(clip(null), '-');
    assert.equal(clip(''), '-');
    assert.equal(clip('  a   b \n c '), 'a b c');
    const long = clip('x'.repeat(5000));
    assert.equal(long.length, 400);
    assert.ok(long.endsWith('…'));
    assert.equal(ageText(null), '-');
    assert.equal(ageText(1), '1 month');
    assert.equal(ageText(8), '8 months');
    assert.equal(ageText(24), '2 years');
    assert.equal(ageText(42), '3 years 6 mo');
  });
});
