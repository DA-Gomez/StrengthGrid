// repositories/users.repo.js - ALL SQL about users and sessions. Values always go in as $1, $2 …
const { db, ready } = require("../db/client");

const PUBLIC = `id, username, display_name AS "displayName", bodyweight_kg::float AS "bodyweightKg"`;

module.exports = {
  async create({ username, displayName, passwordHash, bodyweightKg }) {
    await ready;
    const sql = `INSERT INTO users (username, display_name, password_hash, bodyweight_kg) VALUES ($1, $2, $3, $4) RETURNING ${PUBLIC}`;
    return (await db.query(sql, [username, displayName, passwordHash, bodyweightKg])).rows[0];   // taken → error 23505
  },
  async findById(id) {
    await ready;
    return (await db.query(`SELECT ${PUBLIC} FROM users WHERE id = $1`, [id])).rows[0] ?? null;
  },
  async findByUsername(username) {
    await ready;
    return (await db.query(`SELECT ${PUBLIC} FROM users WHERE username = $1`, [username])).rows[0] ?? null;
  },
  async findPasswordHash(username) {
    await ready;
    return (await db.query(`SELECT id, password_hash AS "passwordHash" FROM users WHERE username = $1`, [username])).rows[0] ?? null;
  },
  async updateBodyweight(id, bodyweightKg) {
    await ready;
    return (await db.query(`UPDATE users SET bodyweight_kg = $2 WHERE id = $1 RETURNING ${PUBLIC}`, [id, bodyweightKg])).rows[0];
  },
  async count() {
    await ready;
    return (await db.query(`SELECT count(*)::int AS n FROM users`)).rows[0].n;
  },

  // sessions
  async createSession(tokenHash, userId, days) {
    await ready;
    await db.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))`, [tokenHash, userId, days]);
  },
  async findSessionUser(tokenHash) {
    await ready;
    const sql = `SELECT u.id, u.username, u.display_name AS "displayName", u.bodyweight_kg::float AS "bodyweightKg"
                 FROM sessions s JOIN users u ON u.id = s.user_id
                 WHERE s.token_hash = $1 AND s.expires_at > now()`;
    return (await db.query(sql, [tokenHash])).rows[0] ?? null;
  },
  async deleteSession(tokenHash) {
    await ready;
    await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
  },
};
