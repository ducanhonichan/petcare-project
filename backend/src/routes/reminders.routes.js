const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const { todayString } = require('../utils/dates');

const {
  getRemindBeforeDays,
  getLatestDoses,
  classify,
} = require('../services/reminders.service');

const { getLatestFollowUps } = require('../services/followUps.service');

const router = express.Router();

// Shared by both reminder endpoints: the "days" query or the user's own window.
// Returns { windowDays } or { error } (400 message).
async function resolveWindow(req) {
  if (req.query.days === undefined) {
    return { windowDays: await getRemindBeforeDays(req.user.id) };
  }

  const windowDays = Number(req.query.days);

  if (!Number.isInteger(windowDays) || windowDays < 1 || windowDays > 365) {
    return { error: 'days must be a whole number from 1 to 365' };
  }

  return { windowDays };
}

// Group items by urgency, in the same shape for vaccinations and follow-ups.
function groupByStatus(items, dateField, today, windowDays) {
  const result = {
    today,
    remind_before_days: windowDays,
    summary: { overdue: 0, due_soon: 0, later: 0, total: items.length },
    overdue: [],
    due_soon: [],
    later: [],
  };

  for (const item of items) {
    const { status, days_until_due } = classify(item[dateField], today, windowDays);
    const key = status.toLowerCase();

    result[key].push({ ...item, status, days_until_due });
    result.summary[key] += 1;
  }

  return result;
}

// GET /api/reminders/upcoming?days=30
// Vaccinations of all my pets, grouped as overdue / due soon / later.
// "days" is optional and replaces the user's remind_before_days.
router.get('/upcoming', requireAuth, async (req, res, next) => {
  try {
    const { windowDays, error } = await resolveWindow(req);

    if (error) return res.status(400).json({ message: error });

    const doses = await getLatestDoses(req.user.id);

    return res.json(groupByStatus(doses, 'next_due_date', todayString(), windowDays));
  } catch (err) {
    next(err);
  }
});

// GET /api/reminders/follow-ups?days=30
// T38: follow-up (re-check) dates set on vet visits, grouped like /upcoming.
// Only the latest visit of each pet counts (R8).
router.get('/follow-ups', requireAuth, async (req, res, next) => {
  try {
    const { windowDays, error } = await resolveWindow(req);

    if (error) return res.status(400).json({ message: error });

    const followUps = await getLatestFollowUps(req.user.id);

    return res.json(groupByStatus(followUps, 'next_visit_date', todayString(), windowDays));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
