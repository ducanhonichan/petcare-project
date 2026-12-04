USE petcare_db;

-- T38: follow-up (re-check) date for a veterinary visit.
-- Run ONCE on an existing database (TiDB Cloud / MySQL).
-- The column is optional, so every existing row stays valid (NULL = no follow-up).
-- A fresh install runs 001 first and then this file.
ALTER TABLE vet_visits
    ADD COLUMN next_visit_date DATE NULL;
