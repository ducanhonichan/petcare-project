const pool = require('../config/db');
const { todayString, daysBetween } = require('../utils/dates');
const { analyzeWeightTrend, monthsBetween, MAX_GAP_DAYS } = require('../utils/weightTrend');
const { classify, getLatestDoses, getRemindBeforeDays } = require('./reminders.service');
const { getLatestFollowUps } = require('./followUps.service');

const DISCLAIMER =
  'For information only. PetCare does not diagnose. Talk to a veterinarian if you are worried about your pet.';

async function getPetForHealth(petId, userId) {
  const [rows] = await pool.query(
    `SELECT p.id, p.name, s.name AS species, p.breed, p.gender,
            DATE_FORMAT(p.birth_date, '%Y-%m-%d') AS birth_date, p.avatar_url
     FROM pets p
     JOIN species s ON s.id = p.species_id
     WHERE p.id = ? AND p.user_id = ? AND p.is_active = TRUE
     LIMIT 1`,
    [petId, userId]
  );

  return rows[0] || null;
}

// Newest first. weight_kg is converted to a number by the caller.
async function getRecentWeights(petId, limit) {
  const [rows] = await pool.query(
    `SELECT id, weight_kg, DATE_FORMAT(measured_at, '%Y-%m-%d') AS measured_date
     FROM weight_logs
     WHERE pet_id = ?
     ORDER BY measured_at DESC, id DESC
     LIMIT ?`,
    [petId, limit]
  );

  return rows;
}

// Weight history for the printable record, newest first
async function getWeightHistory(petId, limit) {
  const [rows] = await pool.query(
    `SELECT id, weight_kg, DATE_FORMAT(measured_at, '%Y-%m-%d') AS measured_date, note
     FROM weight_logs
     WHERE pet_id = ?
     ORDER BY measured_at DESC, id DESC
     LIMIT ?`,
    [petId, limit]
  );

  return rows;
}

async function getLastVisit(petId) {
  const [rows] = await pool.query(
    `SELECT id, DATE_FORMAT(visit_date, '%Y-%m-%d') AS visit_date, clinic, reason,
            diagnosis, DATE_FORMAT(next_visit_date, '%Y-%m-%d') AS next_visit_date
     FROM vet_visits
     WHERE pet_id = ?
     ORDER BY visit_date DESC, id DESC
     LIMIT 1`,
    [petId]
  );

  return rows[0] || null;
}

async function getWeightTrend(petId, birthDate, thresholdPercent) {
  const records = await getRecentWeights(petId, 2);
  const options = { birthDate };

  if (thresholdPercent !== undefined) options.thresholdPercent = thresholdPercent;

  return analyzeWeightTrend(records, options);
}

// One screen with everything an owner wants to know about a pet's health.
// "attention" lists the things that need action, most urgent first.
async function getHealthSummary(pet, userId, today = todayString()) {
  const windowDays = await getRemindBeforeDays(userId);

  const [records, doses, followUps, lastVisit] = await Promise.all([
    getRecentWeights(pet.id, 2),
    getLatestDoses(userId),
    getLatestFollowUps(userId),
    getLastVisit(pet.id),
  ]);

  const trend = analyzeWeightTrend(records, { birthDate: pet.birth_date });
  const latestWeight = records[0]
    ? {
        weight_kg: Number(records[0].weight_kg),
        measured_date: records[0].measured_date,
        days_since: daysBetween(records[0].measured_date, today),
      }
    : null;

  const vaccinations = doses
    .filter((dose) => dose.pet_id === pet.id)
    .map((dose) => ({ ...dose, ...classify(dose.next_due_date, today, windowDays) }));

  const followUp = followUps
    .filter((item) => item.pet_id === pet.id)
    .map((item) => ({ ...item, ...classify(item.next_visit_date, today, windowDays) }))[0] || null;

  const counts = { overdue: 0, due_soon: 0, later: 0, total: vaccinations.length };
  for (const dose of vaccinations) counts[dose.status.toLowerCase()] += 1;

  const attention = [];

  for (const dose of vaccinations) {
    if (dose.status === 'OVERDUE') {
      attention.push({
        type: 'VACCINATION_OVERDUE', severity: 'HIGH',
        message: `${dose.vaccine_name} was due on ${dose.next_due_date}`,
        date: dose.next_due_date,
      });
    } else if (dose.status === 'DUE_SOON') {
      attention.push({
        type: 'VACCINATION_DUE_SOON', severity: 'MEDIUM',
        message: `${dose.vaccine_name} is due on ${dose.next_due_date}`,
        date: dose.next_due_date,
      });
    }
  }

  if (followUp && followUp.status === 'OVERDUE') {
    attention.push({
      type: 'FOLLOW_UP_OVERDUE', severity: 'HIGH',
      message: `Follow-up visit was planned for ${followUp.next_visit_date}`,
      date: followUp.next_visit_date,
    });
  } else if (followUp && followUp.status === 'DUE_SOON') {
    attention.push({
      type: 'FOLLOW_UP_DUE_SOON', severity: 'MEDIUM',
      message: `Follow-up visit is planned for ${followUp.next_visit_date}`,
      date: followUp.next_visit_date,
    });
  }

  // Only worth showing while the latest weighing is recent
  if (
    trend.status === 'CHANGED' &&
    latestWeight && latestWeight.days_since <= MAX_GAP_DAYS
  ) {
    const sign = trend.change_kg > 0 ? '+' : '';
    attention.push({
      type: 'WEIGHT_CHANGED',
      severity: trend.severity === 'WARNING' ? 'HIGH' : 'LOW',
      message: `Weight changed ${sign}${trend.change_percent}% (${sign}${trend.change_kg} kg) in ${trend.gap_days} days`,
      date: trend.latest.measured_date,
    });
  }

  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  attention.sort((a, b) => rank[a.severity] - rank[b.severity] || a.date.localeCompare(b.date));

  return {
    today,
    remind_before_days: windowDays,
    pet: {
      ...pet,
      age_months: pet.birth_date ? monthsBetween(pet.birth_date, today) : null,
    },
    weight: { latest: latestWeight, trend },
    vaccinations: {
      summary: counts,
      next_due: vaccinations.find((dose) => dose.status !== 'LATER') || vaccinations[0] || null,
      items: vaccinations,
    },
    vet: { last_visit: lastVisit, follow_up: followUp },
    attention,
    needs_attention: attention.length > 0,
    disclaimer: DISCLAIMER,
  };
}

module.exports = {
  DISCLAIMER,
  getPetForHealth,
  getRecentWeights,
  getWeightHistory,
  getLastVisit,
  getWeightTrend,
  getHealthSummary,
};
