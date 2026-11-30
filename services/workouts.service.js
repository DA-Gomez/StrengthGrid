// services/workouts.service.js - logging, editing and deleting workouts; new personal records
const workouts = require("../repositories/workouts.repo");
const exercises = require("../repositories/exercises.repo");
const { httpError, isDate } = require("../lib/errors");

async function validate(body) {
  if (!isDate(body?.date)) throw httpError(400, "date must be a real date in YYYY-MM-DD format");
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);   // leeway for time zones
  if (body.date > tomorrow) throw httpError(400, "date cannot be in the future");
  if (body.date < "2000-01-01") throw httpError(400, "date is too far in the past");
  if (body.notes != null && (typeof body.notes !== "string" || body.notes.length > 500)) throw httpError(400, "notes must be text of at most 500 characters");
  if (!Array.isArray(body.sets) || body.sets.length < 1 || body.sets.length > 30) throw httpError(400, "sets must be a list of 1–30 sets");

  const known = new Map((await exercises.findAll()).map((e) => [e.id, e]));
  const sets = body.sets.map((s, i) => {
    const ex = known.get(Number(s?.exerciseId));
    const weightKg = Number(s?.weightKg), reps = Number(s?.reps);
    if (!ex) throw httpError(400, `set ${i + 1}: unknown exerciseId`);
    const min = ex.usesBodyweight ? 0 : 0.5;                 // 0 kg added is fine for pull-ups and dips
    if (!Number.isFinite(weightKg) || weightKg < min || weightKg > 500)
      throw httpError(400, `set ${i + 1}: weightKg must be from ${min} to 500${ex.usesBodyweight ? " (added weight)" : ""}`);
    if (!Number.isInteger(reps) || reps < 1 || reps > 30) throw httpError(400, `set ${i + 1}: reps must be a whole number from 1 to 30`);
    return { exerciseId: ex.id, weightKg: Math.round(weightKg * 100) / 100, reps };
  });
  return { date: body.date, notes: body.notes?.trim() || null, sets };
}

async function owned(id, userId) {
  const w = await workouts.findById(id);
  if (!w) throw httpError(404, "workout not found");
  if (w.userId !== userId) throw httpError(403, "that workout belongs to someone else");
  return w;
}

module.exports = {
  history: (userId) => workouts.findByUser(userId),

  async log(userId, body) {
    const input = await validate(body);
    const before = new Map((await workouts.personalRecords(userId)).map((p) => [p.exerciseId, p.e1rm]));
    const workout = await workouts.create({ userId, ...input });
    const best = new Map();
    for (const s of workout.sets) if (!best.has(s.exerciseId) || s.e1rm > best.get(s.exerciseId).e1rm) best.set(s.exerciseId, s);
    const newPersonalRecords = [...best.values()]
      .filter((s) => !before.has(s.exerciseId) || s.e1rm > before.get(s.exerciseId))
      .map((s) => ({ exercise: s.exercise, weightKg: s.weightKg, reps: s.reps, e1rm: s.e1rm, previous: before.get(s.exerciseId) ?? null }));
    return { workout, newPersonalRecords };
  },

  async update(id, userId, body) {
    await owned(id, userId);
    return workouts.update(id, await validate(body));
  },

  async remove(id, userId) {
    await owned(id, userId);
    await workouts.remove(id);
  },
};
