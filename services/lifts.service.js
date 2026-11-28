// services/lifts.service.js — validation and business rules. Knows nothing about HTTP or SQL.
const repo = require("../repositories/lifts.repo");

const EXERCISES = ["squat", "bench-press", "deadlift", "overhead-press"];

function badRequest(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

module.exports = {
  list: () => repo.findAll(),

  async log(body) {
    const lifterName = typeof body?.lifterName === "string" ? body.lifterName.trim() : "";
    const weightKg = Number(body?.weightKg);
    const reps = Number(body?.reps);
    const today = new Date().toISOString().slice(0, 10);
    const date = body?.date ?? today;

    if (lifterName.length < 2 || lifterName.length > 40) throw badRequest("lifterName must be 2–40 characters");
    if (!EXERCISES.includes(body?.exercise)) throw badRequest(`exercise must be one of: ${EXERCISES.join(", ")}`);
    if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 500) throw badRequest("weightKg must be more than 0 and at most 500");
    if (!Number.isInteger(reps) || reps < 1 || reps > 30) throw badRequest("reps must be a whole number from 1 to 30");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw badRequest("date must be YYYY-MM-DD");
    if (date > today) throw badRequest("date cannot be in the future");

    return repo.create({ lifterName, exercise: body.exercise, weightKg, reps, date });
  },
};
