// repositories/lifts.repo.js — the data layer: ALL SQL lives here and nowhere else.
// $1, $2 … are parameters, so user input is never pasted into the SQL text (no SQL injection).
const { db, ready } = require("../db/client");

const COLUMNS = `id, lifter_name AS "lifterName", exercise, weight_kg::float AS "weightKg", reps, to_char(performed_on, 'YYYY-MM-DD') AS date`;

module.exports = {
  async findAll() {
    await ready;
    return (await db.query(`SELECT ${COLUMNS} FROM lifts ORDER BY performed_on DESC, id DESC LIMIT 100`)).rows;
  },
  async create({ lifterName, exercise, weightKg, reps, date }) {
    await ready;
    const sql = `INSERT INTO lifts (lifter_name, exercise, weight_kg, reps, performed_on)
                 VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`;
    return (await db.query(sql, [lifterName, exercise, weightKg, reps, date])).rows[0];
  },
};
