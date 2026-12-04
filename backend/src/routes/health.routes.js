const express = require('express');
const requireAuth = require('../middleware/requireAuth');
const { DEFAULT_THRESHOLD_PERCENT } = require('../utils/weightTrend');

const {
  getPetForHealth,
  getWeightTrend,
  getHealthSummary,
} = require('../services/health.service');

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

module.exports = router;
