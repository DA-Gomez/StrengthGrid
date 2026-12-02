// routes/eval.routes.js - /api/eval: results for the Evaluation page (public to read; writing needs X-Eval-Token)
const router = require("express").Router();
const evals = require("../services/eval.service");
const { httpError, toId } = require("../lib/errors");

function requireToken(req, res, next) {
  if (!process.env.EVAL_TOKEN) throw httpError(503, "saving results is disabled: set EVAL_TOKEN on the server");
  if (req.get("X-Eval-Token") !== process.env.EVAL_TOKEN) throw httpError(401, "missing or wrong X-Eval-Token");
  next();
}

router.get("/runs", async (req, res) => res.json(await evals.list()));
router.get("/runs/:id", async (req, res) => res.json(await evals.get(toId(req.params.id))));
router.post("/runs", requireToken, async (req, res) => {
  const run = await evals.save(req.body);
  res.status(201).json({ id: run.id, model: run.model });
});
router.patch("/runs/:id/metrics", requireToken, async (req, res) => {
  await evals.addMetrics(toId(req.params.id), req.body);
  res.status(204).end();
});

module.exports = router;
