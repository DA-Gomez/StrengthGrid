// services/eval.service.js - saving and reading evaluation runs; the peer-test questions
const fs = require("fs");
const path = require("path");
const evals = require("../repositories/evals.repo");
const usersRepo = require("../repositories/users.repo");
const ai = require("./ai.service");
const { httpError } = require("../lib/errors");

const PEER_FILE = path.join(__dirname, "..", "eval", "peer-questions.json");
const peerQuestions = fs.existsSync(PEER_FILE) ? JSON.parse(fs.readFileSync(PEER_FILE, "utf8")) : [];

module.exports = {
  list: () => evals.list(),

  async get(id) {
    const run = await evals.findById(id);
    if (!run) throw httpError(404, "evaluation run not found");
    return run;
  },

  async save(body) {
    if (typeof body?.model !== "string" || !body.model.trim() || body.model.length > 80) throw httpError(400, "model must be a short name");
    if (typeof body.testSet !== "string" || !body.testSet.trim()) throw httpError(400, "testSet is required");
    if (!body.metrics || typeof body.metrics !== "object" || Array.isArray(body.metrics)) throw httpError(400, "metrics must be an object");
    if (!Array.isArray(body.cases) || body.cases.length < 1 || body.cases.length > 2000) throw httpError(400, "cases must be a list of 1–2000 results");
    return evals.create({ model: body.model.trim(), testSet: body.testSet.trim(), metrics: body.metrics, cases: body.cases });
  },

  async addMetrics(id, body) {
    if (!body || typeof body !== "object" || Array.isArray(body)) throw httpError(400, "body must be an object of metrics");
    if (!(await evals.mergeMetrics(id, body))) throw httpError(404, "evaluation run not found");
  },

  // the 10 peer questions, without usernames' data or answers: the other group only sees who and what
  peerList: () => peerQuestions.map((q) => ({ id: q.id, displayName: q.displayName, question: q.question })),

  async peerAsk(id) {
    const q = peerQuestions.find((x) => x.id === id);
    if (!q) throw httpError(404, "no peer question with that id");
    const user = await usersRepo.findByUsername(q.username);
    if (!user) throw httpError(404, "the sample user for this question is missing; was the database seeded?");
    return ai.ask(user.id, { question: q.question }, { asOf: q.asOf ?? null });
  },
};
