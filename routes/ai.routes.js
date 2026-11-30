// routes/ai.routes.js - POST /api/ai/ask  { question }  → an answer about the logged-in lifter's own training
// The evaluation script may instead send X-Eval-Token with { question, username, asOf } to ask as a sample lifter.
const router = require("express").Router();
const ai = require("../services/ai.service");
const usersRepo = require("../repositories/users.repo");
const rateLimit = require("../lib/rateLimit");
const { httpError, isDate } = require("../lib/errors");

const isEval = (req) => Boolean(process.env.EVAL_TOKEN) && req.get("X-Eval-Token") === process.env.EVAL_TOKEN;

router.post("/ask", rateLimit({ limit: 15, key: (req) => req.user?.id ?? req.ip, name: "AI questions" }), async (req, res) => {
  if (isEval(req) && req.body?.username) {
    const user = await usersRepo.findByUsername(String(req.body.username));
    if (!user) throw httpError(404, "no user with that username");
    const asOf = req.body.asOf ?? null;
    if (asOf !== null && !isDate(asOf)) throw httpError(400, "asOf must be YYYY-MM-DD");
    return res.json(await ai.ask(user.id, req.body, { asOf }));
  }
  if (!req.user) throw httpError(401, "log in first");
  res.json(await ai.ask(req.user.id, req.body));
});

module.exports = router;
