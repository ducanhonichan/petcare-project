const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const { DEFAULT_THRESHOLD_PERCENT } = require('../utils/weightTrend');

const {
  getPetForHealth,
  getWeightTrend,
  getWeightHistory,
  getHealthSummary,
} = require('../services/health.service');
const { getVaccinationsByPet } = require('../services/vaccinations.service');
const { getVisitsByPet } = require('../services/vetVisits.service');
const { buildHealthReport } = require('../services/healthReport.service');

// Printable record limits (a pet with thousands of rows would give a huge file)
const REPORT_MAX_WEIGHTS = 60;
const REPORT_MAX_ROWS = 200;

const router = express.Router();

router.use(requireAuth);

// Pet ID check + ownership (R1: someone else's pet answers 404)
async function loadPet(req, res, next) {
  try {
    const petId = Number(req.params.petId);

    if (!Number.isSafeInteger(petId) || petId <= 0) {
      return res.status(400).json({ message: 'Invalid pet ID' });
    }

    const pet = await getPetForHealth(petId, req.user.id);

    if (!pet) return res.status(404).json({ message: 'Pet not found' });

    req.pet = pet;
    next();
  } catch (error) {
    next(error);
  }
}

// GET /api/pets/:petId/weight-trend?threshold=10
// T39: has the weight changed a lot since the previous weighing? (rule R9)
router.get('/:petId/weight-trend', loadPet, async (req, res, next) => {
  try {
    let threshold = DEFAULT_THRESHOLD_PERCENT;

    if (req.query.threshold !== undefined) {
      threshold = Number(req.query.threshold);

      if (
        req.query.threshold === '' ||
        !Number.isFinite(threshold) ||
        threshold < 1 ||
        threshold > 100
      ) {
        return res.status(400).json({
          message: 'threshold must be a number from 1 to 100 (percent)',
        });
      }
    }

    const trend = await getWeightTrend(req.pet.id, req.pet.birth_date, threshold);

    res.json(trend);
  } catch (error) {
    next(error);
  }
});

// GET /api/pets/:petId/health-summary
// T39: one overview of weight, vaccinations, last visit, follow-up and what needs attention
router.get('/:petId/health-summary', loadPet, async (req, res, next) => {
  try {
    res.json(await getHealthSummary(req.pet, req.user.id));
  } catch (error) {
    next(error);
  }
});

// GET /api/pets/:petId/health-report.pdf
// T40: printable health record to take to the vet or leave with a pet sitter.
// The browser must send the Bearer token, so the frontend downloads it with fetch()
// and saves the blob; a plain link cannot carry the token.
router.get('/:petId/health-report.pdf', loadPet, async (req, res, next) => {
  try {
    const [summary, weights, vaccinations, visits] = await Promise.all([
      getHealthSummary(req.pet, req.user.id),
      getWeightHistory(req.pet.id, REPORT_MAX_WEIGHTS),
      getVaccinationsByPet(req.pet.id),
      getVisitsByPet(req.pet.id),
    ]);

    const pdf = await buildHealthReport({
      pet: req.pet,
      summary,
      weights,
      vaccinations: vaccinations.slice(0, REPORT_MAX_ROWS),
      visits: visits.slice(0, REPORT_MAX_ROWS),
      generatedAt: summary.today,
    });

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="petcare-health-record-${req.pet.id}.pdf"`,
      'Content-Length': pdf.length,
      'Cache-Control': 'no-store',
    });
    res.send(pdf);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
