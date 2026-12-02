// services/eval.service.js - saving and reading evaluation runs
const evals = require("../repositories/evals.repo");
const { httpError } = require("../lib/errors");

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
};
