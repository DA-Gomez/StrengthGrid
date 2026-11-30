// services/auth.service.js - registering, logging in and out
const users = require("../repositories/users.repo");
const { hashPassword, verifyPassword, newToken, tokenHash } = require("../lib/passwords");
const { httpError } = require("../lib/errors");
const { DAYS } = require("../lib/session");

function checkBodyweight(v) {
  const bw = Number(v);
  if (!Number.isFinite(bw) || bw < 30 || bw > 300) throw httpError(400, "bodyweightKg must be a number from 30 to 300");
  return Math.round(bw * 10) / 10;
}

async function startSession(userId) {
  const token = newToken();
  await users.createSession(tokenHash(token), userId, DAYS);
  return token;
}

module.exports = {
  checkBodyweight,

  async register(body) {
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    const displayName = typeof body?.displayName === "string" ? body.displayName.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!/^[a-z0-9_]{3,20}$/.test(username)) throw httpError(400, "username must be 3–20 characters: letters, numbers or _");
    if (displayName.length < 2 || displayName.length > 40) throw httpError(400, "displayName must be 2–40 characters");
    if (password.length < 8 || password.length > 100) throw httpError(400, "password must be 8–100 characters");
    const bodyweightKg = checkBodyweight(body?.bodyweightKg);
    let user;
    try {
      user = await users.create({ username, displayName, passwordHash: await hashPassword(password), bodyweightKg });
    } catch (err) {
      if (err.code === "23505") throw httpError(409, "that username is taken");
      throw err;
    }
    return { user, token: await startSession(user.id) };
  },

  async login(body) {
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const row = username ? await users.findPasswordHash(username) : null;
    // same message whether the username or the password is wrong, so attackers can't probe for usernames
    if (!row || !(await verifyPassword(password, row.passwordHash))) throw httpError(401, "wrong username or password");
    return { user: await users.findById(row.id), token: await startSession(row.id) };
  },

  async logout(token) {
    if (token) await users.deleteSession(tokenHash(token));
  },
};
