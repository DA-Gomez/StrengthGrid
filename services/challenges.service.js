// services/challenges.service.js - a challenge = one lift + a date range; standings = best e1RM inside the range
const challenges = require("../repositories/challenges.repo");
const workouts = require("../repositories/workouts.repo");
const exercises = require("../repositories/exercises.repo");
const { httpError, isDate } = require("../lib/errors");
const { rank } = require("./leaderboard.service");

const today = () => new Date().toISOString().slice(0, 10);
const status = (c) => (today() < c.startsOn ? "upcoming" : today() > c.endsOn ? "finished" : "active");

async function get(id) {
  const c = await challenges.findById(id);
  if (!c) throw httpError(404, "challenge not found");
  return c;
}

module.exports = {
  async list() {
    return (await challenges.findAll()).map((c) => ({ ...c, status: status(c) }));
  },

  async detail(id, userId) {
    const c = await get(id);
    const ids = await challenges.participantIds(id);
    const bests = ids.length ? await workouts.bests({ from: c.startsOn, to: c.endsOn, userIds: ids }) : [];
    const entries = bests.filter((b) => b.exerciseId === c.exerciseId).map((b) => ({ userId: b.userId, displayName: b.displayName, value: b.best }));
    return { ...c, status: status(c), joined: userId ? ids.includes(userId) : false, standings: rank(entries, 100) };
  },

  async create(userId, body) {
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    if (title.length < 3 || title.length > 60) throw httpError(400, "title must be 3–60 characters");
    const ex = await exercises.findById(Number(body?.exerciseId));
    if (!ex) throw httpError(400, "unknown exerciseId");
    if (!isDate(body?.startsOn) || !isDate(body?.endsOn)) throw httpError(400, "startsOn and endsOn must be dates in YYYY-MM-DD format");
    if (body.endsOn < body.startsOn) throw httpError(400, "endsOn must be on or after startsOn");
    if ((Date.parse(body.endsOn) - Date.parse(body.startsOn)) / 86400000 > 90) throw httpError(400, "a challenge can last at most 90 days");
    const c = await challenges.create({ title, exerciseId: ex.id, startsOn: body.startsOn, endsOn: body.endsOn, createdBy: userId });
    await challenges.join(c.id, userId);                    // the creator takes part
    return this.detail(c.id, userId);
  },

  async join(id, userId) {
    const c = await get(id);
    if (status(c) === "finished") throw httpError(409, "this challenge has finished");
    try {
      await challenges.join(id, userId);
    } catch (err) {
      if (err.code === "23505") throw httpError(409, "you already joined this challenge");
      throw err;
    }
  },

  async leave(id, userId) {
    await get(id);
    if (!(await challenges.leave(id, userId))) throw httpError(404, "you are not in this challenge");
  },
};
