// services/ai.service.js - "Ask the coach": personalised answers grounded in the lifter's own workouts.
// The server reads the lifter's records from PostgreSQL, turns them into a compact DATA block, and sends DATA plus the
// question to the model. Question types it is built and tested for (the proposal's three AI uses, plus two more):
//   best · weakest · progress (plateau detection) · forecast (predicting progress) · advice (recommending adjustments)
const users = require("./users.service");
const workouts = require("../repositories/workouts.repo");
const exercises = require("../repositories/exercises.repo");
const { httpError } = require("../lib/errors");
const { callLLM, parseJson } = require("../lib/llm");
const { weeklySeries, trend, vsStandard } = require("../lib/strength");
const { unsupportedNumbers } = require("../lib/grounding");
const { answerWithRules } = require("../lib/rules");

const SYSTEM = `You are the training assistant inside StrengthGrid, a strength-training app.
Answer the lifter's QUESTION using only DATA, which comes from their own logged workouts.
Rules:
- Every number you state must come from DATA, except a forecast you were asked for. Never invent weights, dates, reps or records.
- If DATA cannot answer the question, say so plainly.
- e1RM means estimated one-rep max in kg. For pull-ups and dips it includes bodyweight.
- "Stalled" means no meaningful improvement over the last 6 weeks; week-to-week changes of about ±2% are normal noise.
  Use trendPctPerWeekLast6 and the weekly values to decide.
- "Weakest lift" means the lift with the lowest vsIntermediateStandard (1.0 = exactly at the intermediate standard for their bodyweight).
- For a forecast, estimate the e1RM on the date asked, counting from "today" in DATA. Gains usually slow down over time.
Reply with JSON only, in this shape:
{"answer": "2-4 friendly sentences for the lifter",
 "topic": "best" | "weakest" | "progress" | "forecast" | "advice" | "other",
 "exercise": the exercise slug the answer is about, or null,
 "kg": the main weight in the answer (the best e1RM or the forecast), or null,
 "status": "progressing" | "stalled" | null,
 "weakest": the slug of the weakest lift if asked, or null}`;

// DATA: everything the model may use, as of a date (asOf is only used by the evaluation, to hide later weeks)
async function buildData(userId, asOf = null) {
  const profile = await users.profile(userId, asOf);
  const lifts = [];
  for (const ex of await exercises.findAll()) {
    const pr = profile.personalRecords.find((p) => p.exerciseId === ex.id);
    if (!pr) continue;
    const series = weeklySeries(await workouts.liftHistory(userId, ex.id, asOf));
    const t = trend(series);
    lifts.push({
      exercise: ex.slug,
      name: ex.name,
      bodyweightLift: ex.usesBodyweight,
      personalBest: { e1rmKg: pr.e1rm, weightKg: pr.weightKg, reps: pr.reps, date: pr.date },
      last8WeeksBestE1rm: series.slice(-8),
      trendPctPerWeekLast6: t ? t.pctPerWeek : null,
      vsIntermediateStandard: Math.round(vsStandard(pr.e1rm, profile.user.bodyweightKg, ex.standardRatio) * 100) / 100,
    });
  }
  return {
    today: asOf ?? new Date().toISOString().slice(0, 10),
    lifter: { displayName: profile.user.displayName, bodyweightKg: profile.user.bodyweightKg, strengthScore: profile.strengthScore },
    lifts,
  };
}

const SLUGS = ["squat", "bench-press", "deadlift", "overhead-press", "pull-up", "dip"];
const slugOrNull = (v) => (SLUGS.includes(v) ? v : null);

async function ask(userId, body, { asOf = null } = {}) {
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (question.length < 3 || question.length > 300) throw httpError(400, "question must be 3–300 characters");
  const data = await buildData(userId, asOf);
  if (!data.lifts.length) throw httpError(422, "log some workouts first: there is nothing to base an answer on yet");

  const r = await callLLM({
    system: SYSTEM,
    user: `DATA:\n${JSON.stringify(data)}\n\nQUESTION: ${question}`,
    maxTokens: 1500,                                          // includes any reasoning tokens
    mock: () => JSON.stringify(answerWithRules(question, data)),
  });
  const out = parseJson(r.text);
  const answer = String(out.answer ?? "").slice(0, 2000);
  if (!answer) throw httpError(502, "the AI reply had no answer");
  const kg = Number.isFinite(Number(out.kg)) && out.kg !== null ? Math.round(Number(out.kg) * 10) / 10 : null;
  return {
    question,
    answer,
    topic: ["best", "weakest", "progress", "forecast", "advice"].includes(out.topic) ? out.topic : "other",
    exercise: slugOrNull(out.exercise),
    kg,
    status: ["progressing", "stalled"].includes(out.status) ? out.status : null,
    weakest: slugOrNull(out.weakest),
    // numbers in the answer that are not in DATA (a forecast's own number is allowed)
    flags: unsupportedNumbers(answer, data, out.topic === "forecast" && kg !== null ? [kg] : []),
    ai: { model: r.model, latencyMs: r.latencyMs, inputTokens: r.inputTokens, outputTokens: r.outputTokens },
  };
}

module.exports = { ask, buildData, SYSTEM };
