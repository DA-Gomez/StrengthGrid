// db/seed.js - loads data/fixtures.json into an empty database (through the repositories).
// Every sample account has the same demo password, SEED_PASSWORD from .env (default below).
const fs = require("fs");
const path = require("path");
const users = require("../repositories/users.repo");
const exercises = require("../repositories/exercises.repo");
const workouts = require("../repositories/workouts.repo");
const challenges = require("../repositories/challenges.repo");
const { hashPassword } = require("../lib/passwords");

async function seedIfEmpty() {
  if ((await users.count()) > 0) return false;
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", "fixtures.json"), "utf8"));
  const bySlug = Object.fromEntries((await exercises.findAll()).map((e) => [e.slug, e.id]));
  const passwordHash = await hashPassword(process.env.SEED_PASSWORD || "lift-demo-2026");   // one hash, shared by the demo accounts
  const ids = {};
  for (const u of data.users) {
    const user = await users.create({ username: u.username, displayName: u.displayName, passwordHash, bodyweightKg: u.bodyweightKg });
    ids[u.username] = user.id;
    for (const w of u.workouts) {
      await workouts.create({ userId: user.id, date: w.date, notes: null, sets: w.sets.map((s) => ({ exerciseId: bySlug[s.exercise], weightKg: s.weightKg, reps: s.reps })) });
    }
  }
  for (const c of data.challenges) {
    const created = await challenges.create({ title: c.title, exerciseId: bySlug[c.exercise], startsOn: c.startsOn, endsOn: c.endsOn, createdBy: null });
    for (const username of c.participants) await challenges.join(created.id, ids[username]);
  }
  return true;
}

module.exports = { seedIfEmpty };
