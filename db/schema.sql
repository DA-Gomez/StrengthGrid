-- db/schema.sql - StrengthGrid (Week 3). Runs on every start; IF NOT EXISTS keeps it idempotent.
-- The Week 2 "lifts" table is replaced by users → workouts → workout_sets.
DROP TABLE IF EXISTS lifts;

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,20}$'),
  display_name  TEXT NOT NULL CHECK (length(display_name) BETWEEN 2 AND 40),
  password_hash TEXT NOT NULL,                       -- scrypt, never the password itself
  bodyweight_kg NUMERIC(5,1) NOT NULL CHECK (bodyweight_kg BETWEEN 30 AND 300),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,                       -- SHA-256 of the cookie value
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS exercises (
  id              SERIAL PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  uses_bodyweight BOOLEAN NOT NULL DEFAULT false,    -- pull-ups, dips: load = bodyweight + added weight
  standard_ratio  NUMERIC(4,2) NOT NULL CHECK (standard_ratio > 0)   -- intermediate e1RM ÷ bodyweight
);

CREATE TABLE IF NOT EXISTS workouts (
  id           SERIAL PRIMARY KEY,
  user_id      INT  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  performed_on DATE NOT NULL,
  notes        TEXT CHECK (length(notes) <= 500)
);

CREATE TABLE IF NOT EXISTS workout_sets (
  id          SERIAL PRIMARY KEY,
  workout_id  INT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_id INT NOT NULL REFERENCES exercises(id),
  weight_kg   NUMERIC(6,2) NOT NULL CHECK (weight_kg >= 0 AND weight_kg <= 500),   -- added weight for bodyweight lifts
  reps        INT NOT NULL CHECK (reps BETWEEN 1 AND 30)
);

CREATE TABLE IF NOT EXISTS challenges (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 60),
  exercise_id INT  NOT NULL REFERENCES exercises(id),
  starts_on   DATE NOT NULL,
  ends_on     DATE NOT NULL CHECK (ends_on >= starts_on),
  created_by  INT  REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS challenge_entries (
  challenge_id INT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id      INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, user_id)
);

CREATE TABLE IF NOT EXISTS eval_runs (
  id         SERIAL PRIMARY KEY,
  model      TEXT  NOT NULL,
  test_set   TEXT  NOT NULL,
  metrics    JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS eval_cases (
  id         SERIAL PRIMARY KEY,
  run_id     INT  NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
  case_id    TEXT NOT NULL,
  category   TEXT NOT NULL,
  question   TEXT NOT NULL,
  expected   TEXT,
  answer     TEXT,
  correct    BOOLEAN,                     -- null for advice questions (no single right answer)
  flags      TEXT,                        -- numbers in the answer that are not in the data
  latency_ms INT,
  input_tokens  INT,
  output_tokens INT
);

CREATE INDEX IF NOT EXISTS idx_workouts_user ON workouts (user_id, performed_on);
CREATE INDEX IF NOT EXISTS idx_sets_workout  ON workout_sets (workout_id);
CREATE INDEX IF NOT EXISTS idx_eval_cases_run ON eval_cases (run_id);

-- Estimated one-rep max (Epley) from the total load lifted. MUST match e1rm() in lib/strength.js.
CREATE OR REPLACE FUNCTION e1rm(load NUMERIC, r INT) RETURNS NUMERIC
  LANGUAGE sql IMMUTABLE
  AS $$ SELECT CASE WHEN r = 1 THEN load ELSE load * (1 + LEAST(r, 10) / 30.0) END $$;

INSERT INTO exercises (slug, name, uses_bodyweight, standard_ratio) VALUES
  ('squat',          'Back squat',       false, 1.50),
  ('bench-press',    'Bench press',      false, 1.00),
  ('deadlift',       'Deadlift',         false, 1.75),
  ('overhead-press', 'Overhead press',   false, 0.65),
  ('pull-up',        'Weighted pull-up', true,  1.45),
  ('dip',            'Weighted dip',     true,  1.50)
ON CONFLICT (slug) DO NOTHING;
