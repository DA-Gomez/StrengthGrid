// repositories/challenges.repo.js
const { db, ready } = require("../db/client");

const COLUMNS = `c.id, c.title, c.exercise_id AS "exerciseId", e.slug AS exercise, e.name AS "exerciseName",
  to_char(c.starts_on, 'YYYY-MM-DD') AS "startsOn", to_char(c.ends_on, 'YYYY-MM-DD') AS "endsOn", c.created_by AS "createdBy",
  (SELECT count(*)::int FROM challenge_entries ce WHERE ce.challenge_id = c.id) AS participants`;

module.exports = {
  async findAll() {
    await ready;
    return (await db.query(`SELECT ${COLUMNS} FROM challenges c JOIN exercises e ON e.id = c.exercise_id ORDER BY c.ends_on DESC, c.id DESC`)).rows;
  },
  async findById(id) {
    await ready;
    return (await db.query(`SELECT ${COLUMNS} FROM challenges c JOIN exercises e ON e.id = c.exercise_id WHERE c.id = $1`, [id])).rows[0] ?? null;
  },
  async create({ title, exerciseId, startsOn, endsOn, createdBy }) {
    await ready;
    const r = await db.query(
      `INSERT INTO challenges (title, exercise_id, starts_on, ends_on, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [title, exerciseId, startsOn, endsOn, createdBy]);
    return this.findById(r.rows[0].id);
  },
  async join(challengeId, userId) {
    await ready;
    await db.query(`INSERT INTO challenge_entries (challenge_id, user_id) VALUES ($1, $2)`, [challengeId, userId]);   // twice → 23505
  },
  async leave(challengeId, userId) {
    await ready;
    const r = await db.query(`DELETE FROM challenge_entries WHERE challenge_id = $1 AND user_id = $2`, [challengeId, userId]);
    return (r.affectedRows ?? r.rowCount ?? 0) > 0;
  },
  async participantIds(challengeId) {
    await ready;
    return (await db.query(`SELECT user_id AS id FROM challenge_entries WHERE challenge_id = $1`, [challengeId])).rows.map((r) => r.id);
  },
};
