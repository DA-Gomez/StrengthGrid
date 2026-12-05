// tests/api.test.js - Jest + supertest against the real app with a throwaway in-memory PostgreSQL (PGlite).
// Run: npm test   (AI_PROVIDER=mock: no API key, no cost)
process.env.PGLITE_DIR = "memory://";
process.env.SEED = "false";
process.env.AI_PROVIDER = "mock";
process.env.EVAL_TOKEN = "test-token";
process.env.AUTH_RATE_LIMIT = "1000";             // the tests register many accounts from one IP

const request = require("supertest");
const app = require("../server");
const { e1rm, strengthScore, weeklySeries, trend } = require("../lib/strength");
const { unsupportedNumbers } = require("../lib/grounding");
const { score } = require("../eval/score");

const lifter = (username) => ({ username, displayName: "Test Lifter", password: "correct-horse", bodyweightKg: 80 });

describe("training maths", () => {
  test("e1RM (Epley) and Strength Score", () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 5)).toBeCloseTo(116.67, 2);
    expect(e1rm(100, 15)).toBe(e1rm(100, 10));                       // reps capped at 10
    expect(strengthScore(80, [{ best: 120, standardRatio: 1.5 }])).toBe(100);
    expect(strengthScore(80, [])).toBeNull();
  });
  test("weekly series and trend", () => {
    const w = weeklySeries([{ date: "2026-11-02", e1rm: 100 }, { date: "2026-11-05", e1rm: 104 }, { date: "2026-11-09", e1rm: 103 }]);
    expect(w).toEqual([{ weekOf: "2026-11-02", e1rm: 104 }, { weekOf: "2026-11-09", e1rm: 103 }]);
    const rising = [0, 1, 2, 3, 4, 5].map((i) => ({ weekOf: `2026-10-${String(5 + i * 7).padStart(2, "0")}`.replace("10-40", "11-09"), e1rm: 100 + 2 * i }));
    expect(trend(rising.slice(0, 4)).pctPerWeek).toBeGreaterThan(1);
  });
  test("hallucination check ignores dates and allowed numbers", () => {
    expect(unsupportedNumbers("Bench 102.5 kg on 2026-11-29", { pr: 100 })).toEqual([102.5]);
    expect(unsupportedNumbers("Your best is 100 kg", { pr: 100 })).toEqual([]);
    expect(unsupportedNumbers("About 105 kg in 4 weeks", { pr: 100 }, [105])).toEqual([]);
    expect(unsupportedNumbers("Reached 84 kg in the week of November 23", { w: 84 })).toEqual([]);   // run #1's false alarms
    expect(unsupportedNumbers("About 55.3 kg around Nov 29, 2026, up from 30 kg", { pr: 55.3 }, [55.3])).toEqual([30]);
    expect(unsupportedNumbers("on November 23 you lifted 90 kg", { pr: 84 })).toEqual([90]);   // real numbers still caught
  });
  test("scoring rules", () => {
    expect(score({ category: "best", expected: { kg: 100 } }, { kg: 100.8 }).correct).toBe(true);
    expect(score({ category: "forecast", expected: { actual: 100 } }, { kg: 106 }).correct).toBe(false);
    expect(score({ category: "advice", expected: {} }, {}).correct).toBeNull();
  });
});

describe("accounts", () => {
  test("register → 201 with an HttpOnly cookie; duplicate → 409; bad input → 400", async () => {
    const res = await request(app).post("/api/auth/register").send(lifter("acct_one"));
    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty("passwordHash");
    expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly/);
    expect((await request(app).post("/api/auth/register").send(lifter("acct_one"))).status).toBe(409);
    expect((await request(app).post("/api/auth/register").send({ ...lifter("acct_two"), password: "short" })).status).toBe(400);
    expect((await request(app).post("/api/auth/register").send({ ...lifter("Bad Name!") })).status).toBe(400);
  });
  test("login: wrong password → 401, right one → 200; logout ends the session", async () => {
    await request(app).post("/api/auth/register").send(lifter("acct_three"));
    expect((await request(app).post("/api/auth/login").send({ username: "acct_three", password: "nope-nope" })).status).toBe(401);
    const agent = request.agent(app);
    expect((await agent.post("/api/auth/login").send({ username: "acct_three", password: "correct-horse" })).status).toBe(200);
    expect((await agent.get("/api/auth/me")).status).toBe(200);
    expect((await agent.post("/api/auth/logout")).status).toBe(204);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });
});

describe("workouts", () => {
  const owner = request.agent(app), other = request.agent(app);
  let workoutId;
  beforeAll(async () => {
    await owner.post("/api/auth/register").send(lifter("w_owner"));
    await other.post("/api/auth/register").send(lifter("w_other"));
  });

  test("needs a login → 401", async () => {
    expect((await request(app).get("/api/workouts")).status).toBe(401);
  });
  test("log → 201 with new personal records; validation → 400", async () => {
    const res = await owner.post("/api/workouts").send({ date: "2026-11-02", sets: [{ exerciseId: 1, weightKg: 100, reps: 5 }, { exerciseId: 5, weightKg: 0, reps: 8 }] });
    expect(res.status).toBe(201);
    expect(res.body.newPersonalRecords).toHaveLength(2);
    workoutId = res.body.workout.id;
    for (const bad of [
      { date: "2026-02-31", sets: [{ exerciseId: 1, weightKg: 50, reps: 5 }] },
      { date: "2026-11-02", sets: [{ exerciseId: 1, weightKg: 50, reps: 0 }] },
      { date: "2026-11-02", sets: [{ exerciseId: 1, weightKg: 0, reps: 5 }] },        // barbell lifts need weight
      { date: "2026-11-02", sets: [{ exerciseId: 99, weightKg: 50, reps: 5 }] },
      { date: "2026-11-02", sets: [] },
    ]) expect((await owner.post("/api/workouts").send(bad)).status).toBe(400);
  });
  test("edit and delete: owner only (403 for others), 404 when gone", async () => {
    const edit = { date: "2026-11-03", sets: [{ exerciseId: 1, weightKg: 105, reps: 5 }] };
    expect((await other.put(`/api/workouts/${workoutId}`).send(edit)).status).toBe(403);
    const ok = await owner.put(`/api/workouts/${workoutId}`).send(edit);
    expect(ok.status).toBe(200);
    expect(ok.body.date).toBe("2026-11-03");
    expect((await other.delete(`/api/workouts/${workoutId}`)).status).toBe(403);
    expect((await owner.delete(`/api/workouts/${workoutId}`)).status).toBe(204);
    expect((await owner.delete(`/api/workouts/${workoutId}`)).status).toBe(404);
  });
});

describe("leaderboard, profiles, challenges", () => {
  const a = request.agent(app);
  beforeAll(async () => {
    await a.post("/api/auth/register").send(lifter("board_a"));
    await a.post("/api/workouts").send({ date: "2026-11-10", sets: [{ exerciseId: 1, weightKg: 140, reps: 3 }] });
  });
  test("leaderboard ranks lifters; unknown exercise → 400", async () => {
    const res = await request(app).get("/api/leaderboard?exercise=squat");
    expect(res.status).toBe(200);
    expect(res.body.entries[0].rank).toBe(1);
    expect((await request(app).get("/api/leaderboard?exercise=curls")).status).toBe(400);
    expect((await request(app).get("/api/users/abc")).status).toBe(400);
    expect((await request(app).get("/api/users/99999")).status).toBe(404);
  });
  test("create, join (409 twice), standings, leave", async () => {
    const created = await a.post("/api/challenges").send({ title: "Test Squat-Off", exerciseId: 1, startsOn: "2026-11-01", endsOn: "2026-11-30" });
    expect(created.status).toBe(201);
    expect(created.body.standings[0].value).toBeGreaterThan(140);
    expect((await a.post(`/api/challenges/${created.body.id}/join`)).status).toBe(409);       // the creator is already in
    expect((await a.post("/api/challenges").send({ title: "Bad", exerciseId: 1, startsOn: "2026-12-01", endsOn: "2026-11-01" })).status).toBe(400);
    expect((await request(app).post("/api/challenges").send({ title: "No login", exerciseId: 1, startsOn: "2026-12-01", endsOn: "2026-12-02" })).status).toBe(401);
    expect((await a.delete(`/api/challenges/${created.body.id}/join`)).status).toBe(204);
    expect((await a.delete(`/api/challenges/${created.body.id}/join`)).status).toBe(404);
  });
});

describe("AI coach (mock provider)", () => {
  const coachee = request.agent(app);
  beforeAll(async () => {
    await coachee.post("/api/auth/register").send(lifter("coach_me"));
  });
  test("401 without login; 422 with no workouts; 400 for an empty question", async () => {
    expect((await request(app).post("/api/ai/ask").send({ question: "How am I doing?" })).status).toBe(401);
    expect((await coachee.post("/api/ai/ask").send({ question: "How am I doing?" })).status).toBe(422);
    expect((await coachee.post("/api/ai/ask").send({ question: "" })).status).toBe(400);
  });
  test("answers from the lifter's own data", async () => {
    for (let i = 0; i < 6; i++) {
      const date = new Date(Date.UTC(2026, 9, 5 + i * 7)).toISOString().slice(0, 10);
      await coachee.post("/api/workouts").send({ date, sets: [{ exerciseId: 3, weightKg: 150 + i * 5, reps: 5 }] });
    }
    const res = await coachee.post("/api/ai/ask").send({ question: "What's my best deadlift?" });
    expect(res.status).toBe(200);
    expect(res.body.kg).toBeCloseTo(e1rm(175, 5), 0);
    expect(res.body.flags).toEqual([]);
    expect(res.body.ai.model).toMatch(/mock/);
  });
  test("the eval token lets the script ask as a sample lifter, with asOf", async () => {
    const res = await request(app).post("/api/ai/ask").set("X-Eval-Token", "test-token")
      .send({ question: "What's my best deadlift?", username: "coach_me", asOf: "2026-10-20" });
    expect(res.status).toBe(200);
    expect(res.body.kg).toBeCloseTo(e1rm(160, 5), 0);                // later workouts are hidden
  });
});

describe("evaluation results", () => {
  const run = { model: "mock", testSet: "t.json", metrics: { accuracy: 1 }, cases: [{ caseId: "a", category: "best", question: "q", expected: "1", answer: "1", correct: true }] };
  test("saving needs the token; reading is public", async () => {
    expect((await request(app).post("/api/eval/runs").send(run)).status).toBe(401);
    const saved = await request(app).post("/api/eval/runs").set("X-Eval-Token", "test-token").send(run);
    expect(saved.status).toBe(201);
    expect((await request(app).get(`/api/eval/runs/${saved.body.id}`)).body.cases).toHaveLength(1);
    expect((await request(app).patch(`/api/eval/runs/${saved.body.id}/metrics`).set("X-Eval-Token", "test-token").send({ hallucinationRateHuman: 0.1 })).status).toBe(204);
    expect((await request(app).get(`/api/eval/runs/${saved.body.id}`)).body.metrics.hallucinationRateHuman).toBe(0.1);
  });
  test("unknown routes → 404, broken JSON → 400", async () => {
    expect((await request(app).get("/api/nope")).status).toBe(404);
    expect((await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{oops")).status).toBe(400);
  });
});
