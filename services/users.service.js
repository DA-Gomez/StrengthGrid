// services/users.service.js - profiles and the Strength Score
const users = require("../repositories/users.repo");
const workouts = require("../repositories/workouts.repo");
const exercises = require("../repositories/exercises.repo");
const { httpError } = require("../lib/errors");
const { strengthScore } = require("../lib/strength");
const { checkBodyweight } = require("./auth.service");

async function get(id) {
  const user = await users.findById(id);
  if (!user) throw httpError(404, "user not found");
  return user;
}

module.exports = {
  get,

  async profile(id, asOf = null) {
    const user = await get(id);
    const [prs, all] = await Promise.all([workouts.personalRecords(id, asOf), exercises.findAll()]);
    const ratio = new Map(all.map((e) => [e.id, e.standardRatio]));
    const score = strengthScore(user.bodyweightKg, prs.map((p) => ({ best: p.e1rm, standardRatio: ratio.get(p.exerciseId) })));
    return { user, strengthScore: score, personalRecords: prs };
  },

  async updateBodyweight(id, body) {
    return users.updateBodyweight(id, checkBodyweight(body?.bodyweightKg));
  },
};
