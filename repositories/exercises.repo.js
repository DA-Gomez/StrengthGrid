// repositories/exercises.repo.js
const { db, ready } = require("../db/client");

const COLUMNS = `id, slug, name, uses_bodyweight AS "usesBodyweight", standard_ratio::float AS "standardRatio"`;

module.exports = {
  async findAll() {
    await ready;
    return (await db.query(`SELECT ${COLUMNS} FROM exercises ORDER BY id`)).rows;
  },
  async findById(id) {
    await ready;
    return (await db.query(`SELECT ${COLUMNS} FROM exercises WHERE id = $1`, [id])).rows[0] ?? null;
  },
  async findBySlug(slug) {
    await ready;
    return (await db.query(`SELECT ${COLUMNS} FROM exercises WHERE slug = $1`, [slug])).rows[0] ?? null;
  },
};
