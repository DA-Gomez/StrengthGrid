// repositories/evals.repo.js - saved evaluation runs (the Evaluation page reads these)
const { db, ready } = require("../db/client");

const RUN = `id, model, test_set AS "testSet", metrics, to_char(created_at, 'YYYY-MM-DD HH24:MI') AS "createdAt"`;

module.exports = {
  async create({ model, testSet, metrics, cases }) {
    await ready;
    const id = await db.transaction(async (tx) => {
      const r = await tx.query(`INSERT INTO eval_runs (model, test_set, metrics) VALUES ($1, $2, $3) RETURNING id`, [model, testSet, JSON.stringify(metrics)]);
      for (const c of cases) {
        await tx.query(
          `INSERT INTO eval_cases (run_id, case_id, category, question, expected, answer, correct, flags, latency_ms, input_tokens, output_tokens)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [r.rows[0].id, c.caseId, c.category, c.question, c.expected ?? null, c.answer ?? null, c.correct ?? null,
           c.flags ?? null, c.latencyMs ?? null, c.inputTokens ?? null, c.outputTokens ?? null]);
      }
      return r.rows[0].id;
    });
    return this.findById(id);
  },
  async list() {
    await ready;
    return (await db.query(`SELECT ${RUN} FROM eval_runs ORDER BY created_at DESC, id DESC`)).rows;
  },
  async findById(id) {
    await ready;
    const run = (await db.query(`SELECT ${RUN} FROM eval_runs WHERE id = $1`, [id])).rows[0];
    if (!run) return null;
    run.cases = (await db.query(
      `SELECT case_id AS "caseId", category, question, expected, answer, correct, flags, latency_ms AS "latencyMs",
              input_tokens AS "inputTokens", output_tokens AS "outputTokens"
       FROM eval_cases WHERE run_id = $1 ORDER BY id`, [id])).rows;
    return run;
  },
  async mergeMetrics(id, extra) {
    await ready;
    const r = await db.query(`UPDATE eval_runs SET metrics = metrics || $2::jsonb WHERE id = $1 RETURNING id`, [id, JSON.stringify(extra)]);
    return r.rows.length > 0;
  },
};
