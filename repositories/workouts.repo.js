// repositories/workouts.repo.js - workouts, sets, personal records, leaderboards, lift histories.
// LOAD = the bar for barbell lifts, bodyweight + added weight for pull-ups and dips.
const { db, ready } = require("../db/client");

const LOAD = `(s.weight_kg + CASE WHEN e.uses_bodyweight THEN u.bodyweight_kg ELSE 0 END)`;
const E1RM = `e1rm(${LOAD}, s.reps)`;
const FROM = `FROM workout_sets s
  JOIN workouts w  ON w.id = s.workout_id
  JOIN users u     ON u.id = w.user_id
  JOIN exercises e ON e.id = s.exercise_id`;

function group(rows) {
  const byId = new Map();
  for (const r of rows) {
    if (!byId.has(r.workoutId)) byId.set(r.workoutId, { id: r.workoutId, userId: r.userId, date: r.date, notes: r.notes, sets: [] });
    if (r.exerciseId) byId.get(r.workoutId).sets.push({ exerciseId: r.exerciseId, exercise: r.slug, weightKg: r.weightKg, reps: r.reps, e1rm: r.e1rm });
  }
  return [...byId.values()];
}

const SELECT_WORKOUT = `
  SELECT w.id AS "workoutId", w.user_id AS "userId", to_char(w.performed_on, 'YYYY-MM-DD') AS date, w.notes,
         s.exercise_id AS "exerciseId", e.slug, s.weight_kg::float AS "weightKg", s.reps, round(${E1RM}, 1)::float AS e1rm
  FROM workouts w
  JOIN users u ON u.id = w.user_id
  LEFT JOIN workout_sets s ON s.workout_id = w.id
  LEFT JOIN exercises e    ON e.id = s.exercise_id`;

async function insertSets(tx, workoutId, sets) {
  const params = [];
  const tuples = sets.map((s, i) => {
    params.push(workoutId, s.exerciseId, s.weightKg, s.reps);
    return `($${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4})`;
  });
  await tx.query(`INSERT INTO workout_sets (workout_id, exercise_id, weight_kg, reps) VALUES ${tuples.join(", ")}`, params);
}

module.exports = {
  // a workout and its sets in ONE transaction: all stored, or none
  async create({ userId, date, notes, sets }) {
    await ready;
    const id = await db.transaction(async (tx) => {
      const w = await tx.query(`INSERT INTO workouts (user_id, performed_on, notes) VALUES ($1, $2, $3) RETURNING id`, [userId, date, notes]);
      await insertSets(tx, w.rows[0].id, sets);
      return w.rows[0].id;
    });
    return this.findById(id);
  },

  // editing replaces the date, notes and every set, again in one transaction
  async update(id, { date, notes, sets }) {
    await ready;
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE workouts SET performed_on = $2, notes = $3 WHERE id = $1`, [id, date, notes]);
      await tx.query(`DELETE FROM workout_sets WHERE workout_id = $1`, [id]);
      await insertSets(tx, id, sets);
    });
    return this.findById(id);
  },

  async findById(id) {
    await ready;
    return group((await db.query(`${SELECT_WORKOUT} WHERE w.id = $1 ORDER BY s.id`, [id])).rows)[0] ?? null;
  },

  async findByUser(userId, limit = 30) {
    await ready;
    const sql = `${SELECT_WORKOUT}
      WHERE w.id IN (SELECT id FROM workouts WHERE user_id = $1 ORDER BY performed_on DESC, id DESC LIMIT $2)
      ORDER BY w.performed_on DESC, w.id DESC, s.id`;
    return group((await db.query(sql, [userId, limit])).rows);
  },

  async remove(id) {
    await ready;
    const r = await db.query(`DELETE FROM workouts WHERE id = $1`, [id]);
    return (r.affectedRows ?? r.rowCount ?? 0) > 0;
  },

  // best set per exercise for one user (optionally only up to a date) - a window function keeps row #1 per exercise
  async personalRecords(userId, asOf = null) {
    await ready;
    const sql = `
      SELECT "exerciseId", slug, name, "weightKg", reps, e1rm, date FROM (
        SELECT e.id AS "exerciseId", e.slug, e.name, s.weight_kg::float AS "weightKg", s.reps,
               round(${E1RM}, 1)::float AS e1rm, to_char(w.performed_on, 'YYYY-MM-DD') AS date,
               ROW_NUMBER() OVER (PARTITION BY e.id ORDER BY ${E1RM} DESC, w.performed_on) AS rn
        ${FROM}
        WHERE w.user_id = $1 AND ($2::date IS NULL OR w.performed_on <= $2::date)
      ) ranked WHERE rn = 1 ORDER BY "exerciseId"`;
    return (await db.query(sql, [userId, asOf])).rows;
  },

  // best e1RM per training day for one lift (optionally up to a date), oldest first - what the AI feature reads
  async liftHistory(userId, exerciseId, asOf = null) {
    await ready;
    const sql = `
      SELECT to_char(w.performed_on, 'YYYY-MM-DD') AS date, round(MAX(${E1RM}), 1)::float AS e1rm
      ${FROM}
      WHERE w.user_id = $1 AND s.exercise_id = $2 AND ($3::date IS NULL OR w.performed_on <= $3::date)
      GROUP BY w.performed_on ORDER BY w.performed_on`;
    return (await db.query(sql, [userId, exerciseId, asOf])).rows;
  },

  // everyone's best e1RM per exercise, optionally within a date range and/or for a set of users
  async bests({ from = null, to = null, userIds = null } = {}) {
    await ready;
    const sql = `
      SELECT u.id AS "userId", u.display_name AS "displayName", u.bodyweight_kg::float AS "bodyweightKg",
             e.id AS "exerciseId", e.slug, e.standard_ratio::float AS "standardRatio", round(MAX(${E1RM}), 1)::float AS best
      ${FROM}
      WHERE ($1::date IS NULL OR w.performed_on >= $1::date)
        AND ($2::date IS NULL OR w.performed_on <= $2::date)
        AND ($3::int[] IS NULL OR u.id = ANY($3::int[]))
      GROUP BY u.id, e.id`;
    return (await db.query(sql, [from, to, userIds])).rows;
  },
};
