// services/leaderboard.service.js - rankings per lift (best e1RM) or overall (Strength Score)
const workouts = require("../repositories/workouts.repo");
const exercises = require("../repositories/exercises.repo");
const { httpError } = require("../lib/errors");
const { strengthScore } = require("../lib/strength");

const rank = (entries, limit) => entries
  .sort((a, b) => b.value - a.value || a.displayName.localeCompare(b.displayName))
  .slice(0, limit)
  .map((e, i) => ({ rank: i + 1, ...e }));

module.exports = {
  rank,

  async get({ exercise, limit }) {
    const n = limit === undefined ? 20 : Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 100) throw httpError(400, "limit must be a whole number from 1 to 100");
    const bests = await workouts.bests();
    if (exercise) {
      const ex = await exercises.findBySlug(String(exercise));
      if (!ex) throw httpError(400, `unknown exercise "${exercise}"`);
      const entries = bests.filter((b) => b.exerciseId === ex.id).map((b) => ({ userId: b.userId, displayName: b.displayName, value: b.best }));
      return { board: ex.slug, title: ex.name, unit: "kg", entries: rank(entries, n) };
    }
    const byUser = new Map();
    for (const b of bests) {
      if (!byUser.has(b.userId)) byUser.set(b.userId, { userId: b.userId, displayName: b.displayName, bodyweightKg: b.bodyweightKg, lifts: [] });
      byUser.get(b.userId).lifts.push({ best: b.best, standardRatio: b.standardRatio });
    }
    const entries = [...byUser.values()].map((u) => ({ userId: u.userId, displayName: u.displayName, value: strengthScore(u.bodyweightKg, u.lifts) }));
    return { board: "strength-score", title: "Strength Score", unit: "pts", entries: rank(entries, n) };
  },
};
