const { daysBetween } = require('./dates');

// R9: weight change alert.
// Compares the two most recent weight records of a pet.
//   NOT_ENOUGH_DATA : fewer than 2 records, or they are more than MAX_GAP_DAYS apart
//                     (a change over a long time is normal, so no alert)
//   STABLE          : change smaller than the threshold
//   CHANGED         : change of at least threshold percent
//   GROWING         : young pet (under 12 months) that gained weight, normal growth
// severity: NOTICE at the threshold, WARNING at twice the threshold.
// This is only a hint to talk to a vet, never a diagnosis.
const DEFAULT_THRESHOLD_PERCENT = 10;
const MAX_GAP_DAYS = 60;
const YOUNG_MONTHS = 12;

function round(value, digits) {
  const factor = 10 ** digits;

  return Math.round((value + Number.EPSILON) * factor) / factor;
}

// Whole months between two YYYY-MM-DD dates (never negative)
function monthsBetween(from, to) {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  let months = (ty - fy) * 12 + (tm - fm);

  if (td < fd) months -= 1;

  return Math.max(months, 0);
}

// records: newest first, each { weight_kg, measured_date: 'YYYY-MM-DD' }
function analyzeWeightTrend(records, {
  birthDate = null,
  thresholdPercent = DEFAULT_THRESHOLD_PERCENT,
} = {}) {
  const base = {
    status: 'NOT_ENOUGH_DATA',
    reason: null,
    severity: null,
    direction: null,
    threshold_percent: thresholdPercent,
    change_kg: null,
    change_percent: null,
    gap_days: null,
    latest: null,
    previous: null,
  };

  if (!records || records.length === 0) return { ...base, reason: 'NO_RECORDS' };

  const latest = {
    weight_kg: Number(records[0].weight_kg),
    measured_date: records[0].measured_date,
  };

  if (records.length < 2) return { ...base, reason: 'ONE_RECORD', latest };

  const previous = {
    weight_kg: Number(records[1].weight_kg),
    measured_date: records[1].measured_date,
  };
  const gapDays = daysBetween(previous.measured_date, latest.measured_date);
  const changeKg = round(latest.weight_kg - previous.weight_kg, 2);
  const rawChangePercent = (changeKg / previous.weight_kg) * 100;
  const changePercent = round(rawChangePercent, 1);
  const direction = changeKg > 0 ? 'UP' : changeKg < 0 ? 'DOWN' : 'NONE';

  const result = {
    ...base,
    direction,
    change_kg: changeKg,
    change_percent: changePercent,
    gap_days: gapDays,
    latest,
    previous,
  };

  if (gapDays > MAX_GAP_DAYS) return { ...result, reason: 'FAR_APART' };

  // Round only the displayed percentage, not the alert decision. A 9.96%
  // change must not cross a 10% threshold just because it displays as 10.0%.
  const absolute = Math.abs(rawChangePercent);
  const reaches = (threshold) => absolute >= threshold ||
    Math.abs(absolute - threshold) <= Number.EPSILON * Math.max(1, absolute, threshold) * 4;

  if (!reaches(thresholdPercent)) return { ...result, status: 'STABLE' };

  const young =
    birthDate && monthsBetween(birthDate, latest.measured_date) < YOUNG_MONTHS;

  if (young && direction === 'UP') return { ...result, status: 'GROWING' };

  return {
    ...result,
    status: 'CHANGED',
    severity: reaches(thresholdPercent * 2) ? 'WARNING' : 'NOTICE',
  };
}

module.exports = {
  analyzeWeightTrend,
  monthsBetween,
  DEFAULT_THRESHOLD_PERCENT,
  MAX_GAP_DAYS,
  YOUNG_MONTHS,
};
