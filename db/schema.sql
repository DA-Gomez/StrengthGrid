-- db/schema.sql — one table for the walking skeleton. Runs on every start (IF NOT EXISTS).
CREATE TABLE IF NOT EXISTS lifts (
  id           SERIAL PRIMARY KEY,
  lifter_name  TEXT NOT NULL CHECK (length(lifter_name) BETWEEN 2 AND 40),
  exercise     TEXT NOT NULL CHECK (exercise IN ('squat', 'bench-press', 'deadlift', 'overhead-press')),
  weight_kg    NUMERIC(6,2) NOT NULL CHECK (weight_kg > 0 AND weight_kg <= 500),
  reps         INT NOT NULL CHECK (reps BETWEEN 1 AND 30),
  performed_on DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
