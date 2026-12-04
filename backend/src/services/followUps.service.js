const pool = require('../config/db');

// R8: for each pet only the most recent visit counts. If that visit has a
// next_visit_date it is an open follow-up; once the pet has a newer visit the
// older follow-up is considered done (same idea as R5 for vaccinations).
// Only active pets of this user.
async function getLatestFollowUps(userId) {
  const [rows] = await pool.query(
    `SELECT *
     FROM (
       SELECT v.id AS visit_id,
              v.pet_id,
              p.name AS pet_name,
              DATE_FORMAT(v.visit_date, '%Y-%m-%d') AS visit_date,
              DATE_FORMAT(v.next_visit_date, '%Y-%m-%d') AS next_visit_date,
              v.clinic,
              v.reason,
              ROW_NUMBER() OVER (
                PARTITION BY v.pet_id
                ORDER BY v.visit_date DESC, v.id DESC
              ) AS rn
       FROM vet_visits v
       JOIN pets p ON p.id = v.pet_id
       WHERE p.user_id = ? AND p.is_active = TRUE
     ) latest
     WHERE latest.rn = 1 AND latest.next_visit_date IS NOT NULL
     ORDER BY latest.next_visit_date ASC, latest.visit_id ASC`,
    [userId]
  );

  return rows.map(({ rn, ...followUp }) => followUp);
}

module.exports = { getLatestFollowUps };
